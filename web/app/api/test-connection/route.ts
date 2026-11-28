import { NextRequest, NextResponse } from "next/server";
import { testProviderConnection } from "@/lib/llm-router";
import { readDesktopProviders } from "@/lib/desktop-providers";

export async function POST(request: NextRequest) {
  const { id, baseURL, model, apiKey: inputKey } = await request.json();
  let apiKey = inputKey;
  if (process.env.SOCRATOPIA_DESKTOP === "1" && !apiKey) {
    try {
      const saved = (await readDesktopProviders()).find(provider => provider.id === id && provider.baseURL === baseURL);
      apiKey = saved?.apiKey;
    } catch { return NextResponse.json({ ok: false, error: "无法解锁 API 配置" }, { status: 500 }); }
  }
  if (!baseURL || !apiKey || !model) {
    return NextResponse.json({ ok: false, error: "Missing baseURL/apiKey/model" });
  }
  const result = await testProviderConnection({ baseURL, apiKey, model });
  if (process.env.SOCRATOPIA_DESKTOP === "1" && !result.ok) result.error = "连接测试失败，请检查服务地址、密钥和网络；未消耗生成额度";
  return NextResponse.json(result);
}
