"use client";

import ReactMarkdown from "react-markdown";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { normalizeMath } from "@/lib/markdown-math";

export default function Markdown({ children }: { children: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkMath]}
      rehypePlugins={[[rehypeKatex, { trust: false, strict: "ignore" }]]}
      skipHtml
    >
      {normalizeMath(children)}
    </ReactMarkdown>
  );
}
