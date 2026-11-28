export function allowedDesktopRequest(mode: string | undefined, expected: string | undefined, actual: string | null): boolean {
  return mode !== "1" || (!!expected && actual === expected);
}
