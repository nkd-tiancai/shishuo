import { learningIdentity, readLearningRecord } from "./learning-records";

export async function resolveClassroomMemory(_paperTitle: string, paperSlug: string) {
  const record = await readLearningRecord(learningIdentity("paper", paperSlug));
  return { fileName: record.exists ? record.file.split("/").pop()! : null, excerpt: record.excerpt };
}
