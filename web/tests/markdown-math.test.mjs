import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { sourceLoader } from "./source-loader.mjs";

const { normalizeMath } = sourceLoader()("lib/markdown-math.ts");
const { parseDialogue } = sourceLoader()("lib/dialogue.ts");
const render = source => renderToStaticMarkup(React.createElement(ReactMarkdown, { remarkPlugins: [remarkMath], rehypePlugins: [[rehypeKatex, { trust: false }]], skipHtml: true }, normalizeMath(source)));

test("nested parentheses in character actions do not split formulas", () => {
  const Markdown = ({ children }) => React.createElement(ReactMarkdown, { remarkPlugins: [remarkMath], rehypePlugins: [rehypeKatex] }, normalizeMath(children));
  const Message = sourceLoader({ "@/app/components/Avatar": () => null, "@/app/components/Markdown": Markdown })("components/ChatMessage.tsx").default;
  const html = renderToStaticMarkup(React.createElement(Message, { role: "助教", content: String.raw`（写下 $\text{sign}(x+b)$）请解释 $b$。`, index: 0, useMarkdown: true }));
  assert.equal((html.match(/class="katex"/g) || []).length, 2);
  assert.doesNotMatch(html, /katex-error/);
});

test("all four math delimiters render and multiline matrices retain rows", () => {
  const source = String.raw`行内 \(\mathbf{w}\cdot\mathbf{x}\) 和 $b$。
\[
\begin{pmatrix}1 & 2 \\ 3 & 4\end{pmatrix}
\]

$$
\frac{a}{b}
$$`;
  const html = render(source);
  assert.equal((html.match(/class="katex"/g) || []).length, 4);
  assert.equal((html.match(/class="katex-display"/g) || []).length, 2);
  assert.doesNotMatch(html, /katex-error/);
});

test("code examples and fenced code remain literal; raw HTML is not executed", () => {
  const code = '`\\(literal\\)`\n\n```tex\n\\[code\\]\n```';
  assert.equal(normalizeMath(code), code);
  assert.doesNotMatch(render('<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>'), /<script|onerror=/);
});

test("invalid math degrades to visible error, while speaker parsing preserves multiline equations", () => {
  assert.match(render(String.raw`$\unknowncommand{x}$`), /#cc0000/);
  const messages = parseDialogue("**助教**：说明\n\n\\[\nx=1\n\\]\n**同学甲：** 追问\n[同学乙]: 另一个角度", "老师");
  assert.deepEqual(messages.map(m => m.role), ["助教", "同学甲", "同学乙"]);
  assert.match(messages[0].content, /\\\[\nx=1\n\\\]/);
});
