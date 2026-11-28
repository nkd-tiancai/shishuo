import OpenAI from "openai";
import { stripModelReasoning } from "./model-output";
import { desktopProvider } from "./desktop-providers";

export type LLMType = "deepseek" | "minimax" | "openai";

export const DEEPSEEK_DEFAULT_MODEL = "deepseek-v4-flash";
export const MINIMAX_DEFAULT_MODEL = "MiniMax-M3";
export const OPENAI_DEFAULT_MODEL = "gpt-4o-mini";

// ── Per-type LLM client (lazy, validated) ───────────────────────────────────

const _clientCache: Partial<Record<LLMType, OpenAI>> = {};

const CLIENT_CONFIG: Record<LLMType, { key: string | undefined; baseURL: string }> = {
  deepseek: { key: process.env.DEEPSEEK_API_KEY, baseURL: process.env.DEEPSEEK_BASE_URL ?? "https://api.deepseek.com/v1" },
  minimax:  { key: process.env.MINIMAX_API_KEY,  baseURL: process.env.MINIMAX_BASE_URL  ?? "https://api.minimaxi.com/v1" },
  openai:   { key: process.env.OPENAI_API_KEY,   baseURL: process.env.OPENAI_BASE_URL   ?? "https://api.openai.com/v1" },
};

function getClient(type: LLMType): OpenAI {
  if (_clientCache[type]) return _clientCache[type]!;
  const config = CLIENT_CONFIG[type];
  if (!config.key) throw new Error(`${type} API key not configured — check .env.local`);
  const client = new OpenAI({ apiKey: config.key, baseURL: config.baseURL, timeout: 60000 });
  _clientCache[type] = client;
  return client;
}

const MODEL_MAP: Record<LLMType, string> = {
  deepseek: DEEPSEEK_DEFAULT_MODEL,
  minimax:  MINIMAX_DEFAULT_MODEL,
  openai:   OPENAI_DEFAULT_MODEL,
};

type ChatRequestBody = Parameters<OpenAI["chat"]["completions"]["create"]>[0];
const MAX_MINIMAX_RETRY_TOKENS = 16384;

function buildChatRequest(
  isMiniMax: boolean,
  model: string,
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>,
  temperature: number,
  maxTokens: number,
): ChatRequestBody {
  const base = { model, messages, temperature };
  if (isMiniMax) {
    // MiniMax-M3 enables adaptive thinking by default and may put it in content.
    return {
      ...base,
      thinking: { type: "disabled" },
      max_completion_tokens: maxTokens,
    } as unknown as ChatRequestBody;
  }
  return { ...base, max_tokens: maxTokens } as ChatRequestBody;
}

async function createChatCompletion(
  client: OpenAI,
  isMiniMax: boolean,
  model: string,
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>,
  temperature: number,
  maxTokens: number,
) {
  let response = await client.chat.completions.create(buildChatRequest(
    isMiniMax,
    model,
    messages,
    temperature,
    maxTokens,
  ));

  if (process.env.SOCRATOPIA_DESKTOP !== "1" && isMiniMax && "choices" in response && response.choices[0]?.finish_reason === "length") {
    const retryTokens = Math.min(MAX_MINIMAX_RETRY_TOKENS, Math.max(maxTokens * 2, 4096));
    if (retryTokens > maxTokens) {
      console.warn(`[llm-router] MiniMax output hit the ${maxTokens}-token limit; retrying with ${retryTokens}`);
      response = await client.chat.completions.create(buildChatRequest(
        true,
        model,
        messages,
        temperature,
        retryTokens,
      ));
    }
  }
  return response;
}

export function getModel(type: LLMType): string {
  return MODEL_MAP[type];
}

/** 费曼模式固定使用 MiniMax，避免不同页面悄悄切换模型。 */
export function routeForFeynman(): LLMType {
  return "minimax";
}

// ── Core chat ────────────────────────────────────────────────────────────────

export async function chat(
  type: LLMType,
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>,
  options?: { temperature?: number; maxTokens?: number; model?: string; purpose?: string }
): Promise<string> {
  if (process.env.SOCRATOPIA_DESKTOP === "1") {
    return chatWithProvider(await desktopProvider(options?.purpose), messages, options);
  }
  const client = getClient(type);
  const model = options?.model || getModel(type);

  const response = await createChatCompletion(
    client,
    type === "minimax",
    model,
    messages,
    options?.temperature ?? 0.8,
    options?.maxTokens ?? 4096,
  );

  if (!("choices" in response)) return "";
  return stripModelReasoning(response.choices[0]?.message?.content ?? "");
}

// ── Routing helpers ───────────────────────────────────────────────────────────

export function routeForClassroom(): LLMType {
  return "minimax";
}

export function routeForGroupChat(): LLMType {
  return "minimax";
}

export function routeForPrivateExplicit(): LLMType {
  return "minimax";
}

// ── Dynamic provider support (LRU-cached) ───────────────────────────────────

interface ProviderConfig {
  baseURL: string;
  apiKey: string;
  model: string;
}

function normalizeProviderModel(config: ProviderConfig): string {
  const model = config.model.trim();
  if (/minimax/i.test(`${config.baseURL} ${model}`) && (!model || model === "v4 flash" || /deepseek/i.test(model))) {
    return MINIMAX_DEFAULT_MODEL;
  }
  if (/deepseek/i.test(config.baseURL) && (!model || model === "deepseek-chat")) {
    return DEEPSEEK_DEFAULT_MODEL;
  }
  return model || MINIMAX_DEFAULT_MODEL;
}

const MAX_DYNAMIC_CLIENTS = 10;
const dynamicClients = new Map<string, OpenAI>();
const clientAccessOrder: string[] = [];

export function getDynamicClient(config: ProviderConfig): OpenAI {
  if (!config.apiKey) throw new Error("API key not configured");
  const cacheKey = `${config.baseURL}||${config.apiKey}`;
  if (dynamicClients.has(cacheKey)) {
    // LRU: move to end of access order
    const idx = clientAccessOrder.indexOf(cacheKey);
    if (idx >= 0) clientAccessOrder.splice(idx, 1);
    clientAccessOrder.push(cacheKey);
    return dynamicClients.get(cacheKey)!;
  }
  if (dynamicClients.size >= MAX_DYNAMIC_CLIENTS) {
    const oldest = clientAccessOrder.shift();
    if (oldest) dynamicClients.delete(oldest);
  }
  const client = new OpenAI({
    apiKey: config.apiKey,
    baseURL: config.baseURL,
    timeout: 120000,
    ...(process.env.SOCRATOPIA_DESKTOP === "1" ? { maxRetries: 0 } : {}),
  });
  dynamicClients.set(cacheKey, client);
  clientAccessOrder.push(cacheKey);
  return client;
}

export async function chatWithProvider(
  config: ProviderConfig,
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>,
  options?: { temperature?: number; maxTokens?: number }
): Promise<string> {
  const client = getDynamicClient(config);
  const model = process.env.SOCRATOPIA_DESKTOP === "1" ? config.model : normalizeProviderModel(config);
  const response = await createChatCompletion(
    client,
    /minimax/i.test(`${config.baseURL} ${model}`),
    model,
    messages,
    options?.temperature ?? 0.8,
    options?.maxTokens ?? 4096,
  ).catch(error => {
    if (process.env.SOCRATOPIA_DESKTOP !== "1") throw error;
    const status = Number.isInteger(error?.status) ? ` (${error.status})` : "";
    throw new Error(`模型服务调用失败${status}，请检查 API 设置后重试`);
  });
  if (!("choices" in response)) return "";
  if (process.env.SOCRATOPIA_DESKTOP === "1" && response.choices[0]?.finish_reason === "length") throw new Error("模型输出被截断，未自动重试；请调整输出长度后主动重试");
  return stripModelReasoning(response.choices[0]?.message?.content ?? "");
}

// ── Connection test (uses /v1/models — no token wasted) ─────────────────────

export async function testProviderConnection(config: ProviderConfig): Promise<{
  ok: boolean; model?: string; error?: string;
}> {
  if (!config.apiKey) return { ok: false, error: "API key is empty" };
  try {
    const res = await fetch(`${config.baseURL.replace(/\/+$/, "")}/models`, {
      headers: { Authorization: `Bearer ${config.apiKey}` },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      if (res.status === 401 || /incorrect|invalid|unauthorized|wrong/i.test(errText)) {
        return { ok: false, error: "API Key 无效（401 Unauthorized）" };
      }
      if (res.status === 403) return { ok: false, error: "API Key 无权限（403 Forbidden）" };
      return { ok: false, error: `服务器返回 ${res.status}: ${errText.slice(0, 120)}` };
    }
    return { ok: true, model: config.model };
  } catch (e: any) {
    if (e.name === "TimeoutError") return { ok: false, error: "连接超时（10s）" };
    return { ok: false, error: `网络错误: ${e?.message || String(e)}` };
  }
}
