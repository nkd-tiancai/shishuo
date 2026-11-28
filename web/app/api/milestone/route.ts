import { NextRequest, NextResponse } from "next/server";
import { chat } from "@/lib/llm-router";
import { extractJson } from "@/lib/llm-json";
import fs from "fs/promises";
import path from "path";
import { pathOrThrow } from "@/lib/env";
import { atomicWriteJson, readJsonFile, fileLock, safeFilePart } from "@/lib/server-storage";

interface Milestone {
  day: number;
  summary: string;
  timestamp: number;
}

interface MilestoneFile {
  character: string;
  currentDay: number;
  currentState: string;
  milestones: Milestone[];
}

async function readMilestones(character: string): Promise<MilestoneFile> {
  const dir = pathOrThrow("teacherDir");
  const filepath = path.join(dir, `milestone_${character}.json`);
  return readJsonFile(filepath, { character, currentDay: 0, currentState: "初始", milestones: [] });
}

async function writeMilestones(data: MilestoneFile): Promise<void> {
  const dir = pathOrThrow("teacherDir");
  const filepath = path.join(dir, `milestone_${data.character}.json`);
  await atomicWriteJson(filepath, data);
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { character, recentMessages, seed } = body as {
      character: string;
      recentMessages: string;
      seed?: boolean;
    };

    if (typeof character !== "string" || !character || safeFilePart(character) !== character || (recentMessages !== undefined && typeof recentMessages !== "string")) {
      return NextResponse.json({ error: "Missing character" }, { status: 400 });
    }

    if (!seed && !recentMessages) {
      return NextResponse.json({ error: "Missing recentMessages" }, { status: 400 });
    }

    return await fileLock.run(`milestone:${character}`, async () => {
    const data = await readMilestones(character);

    // Seed mode: retroactively analyze existing history
    if (seed && recentMessages) {
      const prevState = data.currentState;
      const prompt = `你是一位情感发展观察者。以下是${character}与用户之间已有的完整私密对话片段。请从中识别出3-5个关键的关系发展节点，每个节点一句话总结。

对话片段：
${recentMessages.slice(0, 4000)}

请按时间顺序列出关系发展的关键里程碑。返回严格JSON：
{"state": "当前关系状态（不超过15字）", "milestones": [{"summary": "关系节点总结"}, ...]}`;

      const reply = await chat("minimax", [
        { role: "user", content: prompt },
      ], { temperature: 0.7, maxTokens: 512 });

      const parsed = extractJson(reply, { state: data.currentState, milestones: [] as Array<{ summary: string }> });
      if (parsed.state) data.currentState = parsed.state;
      if (parsed.milestones) {
        for (const m of parsed.milestones) {
          data.currentDay++;
          data.milestones.push({
            day: data.currentDay,
            summary: `Day ${data.currentDay}: ${m.summary}`,
            timestamp: Date.now(),
          });
        }
      }

      await writeMilestones(data);
      return NextResponse.json({ ok: true, seeded: true, state: data.currentState, milestones: data.milestones });
    }

    // Normal mode: incremental milestone
    if (!recentMessages) {
      return NextResponse.json({ error: "Missing recentMessages" }, { status: 400 });
    }

    data.currentDay++;

    const prevState = data.currentState;
    const prevMilestones = data.milestones.slice(-3).map(m => m.summary).join("\n");

    const prompt = `你是一位情感发展观察者。根据以下私密对话的最新片段，用一句话总结两人关系的新进展。

角色：${character}
之前的关系状态：${prevState}
最近的里程碑：
${prevMilestones || "（尚无）"}

最新对话片段：
${recentMessages.slice(0, 1500)}

请更新以下两点：
1. 一个不超过15字的关系状态描述（如"亲密但仍有羞耻感"、"从被动到默认陪伴"）
2. 一条不超过40字的里程碑总结（描述本段对话中关系的变化）

返回严格JSON（不要markdown代码块）：
{"state": "新的关系状态", "summary": "里程碑总结"}`;

    const reply = await chat("minimax", [
      { role: "user", content: prompt },
    ], { temperature: 0.7, maxTokens: 256 });

    let state = prevState;
    let summary = `Day ${data.currentDay}: 继续发展`;

    const parsed = extractJson(reply, { state: prevState, summary: "" });
    if (parsed.state) state = parsed.state;
    if (parsed.summary) summary = `Day ${data.currentDay}: ${parsed.summary}`;

    data.currentState = state;
    data.milestones.push({ day: data.currentDay, summary, timestamp: Date.now() });
    await writeMilestones(data);

    return NextResponse.json({ ok: true, state, summary, day: data.currentDay });
    });
  } catch (error) {
    console.error("/api/milestone error:", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
