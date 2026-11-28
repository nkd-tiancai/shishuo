"use client";
import { useEffect, useState } from "react";
import PracticePanel from "@/components/PracticePanel";
import Markdown from "@/app/components/Markdown";
export default function QuizPage() {
  const [course, setCourse] = useState(""), [id, setId] = useState<string>(), [legacy, setLegacy] = useState("");
  const [question, setQuestion] = useState<string>();
  const [focusId, setFocusId] = useState<string>();
  const [oldRecords, setOldRecords] = useState<Array<{id: string; content: string; warning: string}>>([]), [legacyError, setLegacyError] = useState("");
  useEffect(() => {
    const q = new URLSearchParams(location.search), slug = q.get("concept") || "";
    setCourse(slug); setId(q.get("practice") || undefined);
    setQuestion(q.get("question") || undefined);
    setFocusId(q.get("focus") || undefined);
    try {
      const question = localStorage.getItem("quiz-questions:" + slug), answer = localStorage.getItem("quiz-answers:" + slug);
      if (question || answer) setLegacy(`## 旧题目\n${question || ""}\n\n## 原答案草稿\n${answer || ""}`);
    } catch {}
    if (slug) fetch(`/api/quiz?concept=${encodeURIComponent(slug)}`).then(async response => {
      const data = await response.json(); if (!response.ok) throw new Error(data.error);
      setOldRecords(data.records); setLegacyError(data.warnings.join("；"));
    }).catch(e => setLegacyError(e.message));
  }, []);
  return <main style={{ maxWidth: 850, padding: "1.5rem", margin: "0 auto" }}>
    <h1 style={{ fontSize: "1.5rem" }}>练习</h1>
    {course ? <PracticePanel key={course + id + focusId} conceptSlug={course} initialId={id} initialQuestion={question} focusId={focusId} /> : <p>选择课程后开始练习。<a href="/library">打开知识库</a></p>}
    {legacy && <details><summary>旧版浏览器题目与草稿（保留原文）</summary><Markdown>{legacy}</Markdown></details>}
    {legacyError && <p role="alert">旧测验：{legacyError}</p>}
    {!!oldRecords.length && <section style={{ marginTop: 24 }}><h2 style={{ fontSize: "1.1rem" }}>旧测验记录</h2>{oldRecords.map(record => <details key={record.id}><summary>{record.id}</summary><p>{record.warning}</p><Markdown>{record.content}</Markdown></details>)}</section>}
  </main>;
}
