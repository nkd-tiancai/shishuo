// 输入校验工具

export const EGG_CONTENT_MIN = 1;
export const EGG_CONTENT_MAX = 200;

export function sanitizeEggContent(v: unknown): string {
  if (typeof v !== "string") {
    throw new Error("content 必须是字符串");
  }
  const trimmed = v.trim();
  if (trimmed.length < EGG_CONTENT_MIN) {
    throw new Error("content 不能为空");
  }
  if (trimmed.length > EGG_CONTENT_MAX) {
    throw new Error(`content 不能超过 ${EGG_CONTENT_MAX} 字符`);
  }
  return trimmed;
}

export function isNonEmptyString(v: unknown): v is string {
  return typeof v === "string" && v.trim().length > 0;
}
