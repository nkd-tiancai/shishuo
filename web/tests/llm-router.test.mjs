import assert from "node:assert/strict";
import test from "node:test";
import { sourceLoader } from "./source-loader.mjs";

test('desktop uses the configured model without silent fallback or billed retries', async () => {
  const calls = [], clients = [];
  class FakeOpenAI {
    constructor(config) {
      clients.push(config);
      this.chat = { completions: { create: async body => {
        calls.push(body);
        return { choices: [{ finish_reason: 'stop', message: { content: 'answer' } }] };
      } } };
    }
  }
  process.env.SOCRATOPIA_DESKTOP = '1';
  try {
    const { chat } = sourceLoader({ openai: FakeOpenAI, './desktop-providers': {
      desktopProvider: async () => ({ baseURL: 'https://example.com/v1', apiKey: 'fake', model: 'my-exact-model' }),
    } })('lib/llm-router.ts');
    assert.equal(await chat('minimax', [{ role: 'user', content: 'hello' }]), 'answer');
    assert.equal(calls[0].model, 'my-exact-model');
    assert.equal(clients[0].maxRetries, 0);
    assert.equal(calls.length, 1);
  } finally { delete process.env.SOCRATOPIA_DESKTOP; }
});

test('desktop truncation does not trigger another request and provider errors do not expose secrets', async () => {
  let calls = 0;
  class FakeOpenAI {
    constructor() {
      this.chat = { completions: { create: async () => {
        calls++;
        if (calls === 2) throw Object.assign(new Error('fixture-secret-key'), { status: 401 });
        return { choices: [{ finish_reason: 'length', message: { content: 'partial' } }] };
      } } };
    }
  }
  process.env.SOCRATOPIA_DESKTOP = '1';
  try {
    const { chatWithProvider } = sourceLoader({ openai: FakeOpenAI })('lib/llm-router.ts');
    const provider = { apiKey: 'fixture-secret-key', baseURL: 'https://api.minimaxi.com/v1', model: 'selected-model' };
    await assert.rejects(chatWithProvider(provider, []), /截断/);
    assert.equal(calls, 1);
    await assert.rejects(chatWithProvider(provider, []), error => !error.message.includes(provider.apiKey) && error.message.includes('401'));
    assert.equal(calls, 2);
  } finally { delete process.env.SOCRATOPIA_DESKTOP; }
});

test("MiniMax M3 requests disable visible thinking and use the current token field", async () => {
  const calls = [];
  class FakeOpenAI {
    constructor() {
      this.chat = {
        completions: {
          create: async (body) => {
            calls.push(body);
            return { choices: [{ message: { content: "<think>secret</think>答案" } }] };
          },
        },
      };
    }
  }

  const previousKey = process.env.MINIMAX_API_KEY;
  process.env.MINIMAX_API_KEY = "test-key";
  try {
    const { chat, chatWithProvider } = sourceLoader({ openai: FakeOpenAI })("lib/llm-router.ts");
    assert.equal(await chat("minimax", [{ role: "user", content: "问题" }], { maxTokens: 1200 }), "答案");
    await chatWithProvider(
      { baseURL: "https://api.minimaxi.com/v1", apiKey: "test-key", model: "MiniMax-M3" },
      [{ role: "user", content: "问题" }],
      { maxTokens: 900 },
    );

    assert.equal(calls.length, 2);
    assert.deepEqual(calls[0].thinking, { type: "disabled" });
    assert.equal(calls[0].max_completion_tokens, 1200);
    assert.equal(calls[0].max_tokens, undefined);
    assert.deepEqual(calls[1].thinking, { type: "disabled" });
    assert.equal(calls[1].max_completion_tokens, 900);
  } finally {
    if (previousKey === undefined) delete process.env.MINIMAX_API_KEY;
    else process.env.MINIMAX_API_KEY = previousKey;
  }
});

test("a MiniMax length stop retries before returning a partial answer", async () => {
  const calls = [];
  class FakeOpenAI {
    constructor() {
      this.chat = {
        completions: {
          create: async (body) => {
            calls.push(body);
            const truncated = calls.length === 1;
            return {
              choices: [{
                finish_reason: truncated ? "length" : "stop",
                message: { content: truncated ? "半截" : "完整回答" },
              }],
            };
          },
        },
      };
    }
  }

  const previousKey = process.env.MINIMAX_API_KEY;
  process.env.MINIMAX_API_KEY = "test-key";
  try {
    const { chat } = sourceLoader({ openai: FakeOpenAI })("lib/llm-router.ts");
    const reply = await chat("minimax", [{ role: "user", content: "问题" }], { maxTokens: 1200 });
    assert.equal(reply, "完整回答");
    assert.equal(calls.length, 2);
    assert.equal(calls[0].max_completion_tokens, 1200);
    assert.equal(calls[1].max_completion_tokens, 4096);
  } finally {
    if (previousKey === undefined) delete process.env.MINIMAX_API_KEY;
    else process.env.MINIMAX_API_KEY = previousKey;
  }
});
