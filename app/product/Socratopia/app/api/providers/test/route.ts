import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authErrorResponse, requireUser } from "@/lib/require-user";
import { configLimiter } from "@/lib/rate-limit";
import { testProviderConnection } from "@/lib/llm-client";
import { getProviderById } from "@/lib/provider-store";

const testSchema = z.object({
  id: z.string().optional(),
  baseURL: z.string().trim().url(),
  apiKey: z.string().trim().optional(),
  model: z.string().trim().min(1),
});

export async function POST(request: NextRequest) {
  try {
    const user = await requireUser();

    if (!await configLimiter.check(user.id)) {
      return NextResponse.json({ error: "请求过于频繁" }, { status: 429 });
    }

    const body = await request.json().catch(() => ({}));
    const parsed = testSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "参数格式不正确" }, { status: 400 });
    }

    const saved = parsed.data.id ? await getProviderById(user.id, parsed.data.id) : null;
    if (parsed.data.id && !saved) {
      return NextResponse.json({ ok: false, error: "Provider 不存在或未配置密钥" }, { status: 404 });
    }
    // 不把保存的密钥发往用户刚修改而尚未保存的新地址。
    if (!parsed.data.apiKey && saved && parsed.data.baseURL.replace(/\/+$/, "") !== saved.baseURL.replace(/\/+$/, "")) {
      return NextResponse.json({ ok: false, error: "地址已修改，请先保存后再测试" }, { status: 400 });
    }
    const result = await testProviderConnection({
      baseURL: parsed.data.baseURL,
      apiKey: parsed.data.apiKey || saved?.apiKey || "",
      model: parsed.data.model,
    });

    return NextResponse.json(result);
  } catch (error) {
    const authResponse = authErrorResponse(error);
    if (authResponse) return authResponse;
    console.error("/api/providers/test error:", error);
    return NextResponse.json({ ok: false, error: "测试连接失败" }, { status: 500 });
  }
}
