export function replaceLatestDiaryGain(
  raw: string,
  date: string,
  newContent: string
): string | null {
  const lines = raw.split("\n");
  const datePattern = new RegExp(`^## ${date.replaceAll("-", "[-/]")}(?:\\s|$)`);

  let sectionStart = -1;
  for (let i = lines.length - 1; i >= 0; i--) {
    if (datePattern.test(lines[i].trim())) {
      sectionStart = i;
      break;
    }
  }
  if (sectionStart === -1) return null;

  let sectionEnd = lines.length;
  for (let i = sectionStart + 1; i < lines.length; i++) {
    if (/^## /.test(lines[i])) {
      sectionEnd = i;
      break;
    }
  }

  const gainHeading = lines.findIndex(
    (line, index) =>
      index > sectionStart &&
      index < sectionEnd &&
      line.trim() === "### 课堂收获"
  );
  if (gainHeading === -1) return null;

  let gainEnd = sectionEnd;
  for (let i = gainHeading + 1; i < sectionEnd; i++) {
    if (/^### /.test(lines[i])) {
      gainEnd = i;
      break;
    }
  }

  const replacement = ["", newContent.trim(), ""];
  lines.splice(gainHeading + 1, gainEnd - gainHeading - 1, ...replacement);
  return lines.join("\n");
}
