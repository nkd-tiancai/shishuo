import type { FeynmanSession } from "./types";

export const MIN_FEYNMAN_USER_TURNS = 2;

export function getFeynmanUserMessages<T extends { role: string; content: string }>(
  messages: T[]
): T[] {
  return messages.filter((message) =>
    message.role === "user" &&
    message.content.trim().length > 0 &&
    message.content.trim() !== "(开始会话)"
  );
}

export function hasFailedFeynmanEvaluation(session: FeynmanSession): boolean {
  return session.goldenEggDraft?.content === "评价失败，请重试" &&
    session.evalSnapshot?.clarity.missing === "评价失败" &&
    session.evalSnapshot?.completeness.missing === "评价失败" &&
    session.evalSnapshot?.depth.missing === "评价失败";
}
