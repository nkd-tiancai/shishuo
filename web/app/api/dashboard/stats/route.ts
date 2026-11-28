import { NextRequest, NextResponse } from "next/server";
import { getAllConcepts } from "@/lib/knowledge-index";
import { getProgress, markConceptLearned } from "@/lib/progress-store";

export async function GET() {
  const progress = await getProgress();
  const totalConcepts = getAllConcepts().length;
  return NextResponse.json({
    learnedCount: progress.learned.length,
    totalConcepts,
    streak: progress.streak,
    lastClassAt: progress.lastClassAt,
    learned: progress.learned,
  });
}

export async function POST(request: NextRequest) {
  try {
    const { conceptSlug, timestamp } = (await request.json().catch(() => ({}))) as {
      conceptSlug?: string;
      timestamp?: number;
    };

    if (typeof conceptSlug !== "string" || !getAllConcepts().some(c => c.slug === conceptSlug)) {
      return NextResponse.json({ error: "Missing conceptSlug" }, { status: 400 });
    }

    const updated = await markConceptLearned(conceptSlug, Date.now());
    return NextResponse.json({
      ok: true,
      streak: updated.streak,
      learnedCount: updated.learned.length,
      learned: updated.learned,
    });
  } catch (error) {
    console.error("/api/dashboard/stats POST error:", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
