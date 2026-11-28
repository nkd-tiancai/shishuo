import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import type { KnowledgeGraph, GraphNode } from "@/lib/graph-types";
import { PATHS } from "@/lib/env";
import { getConcept } from "@/lib/knowledge-index";

async function loadGraph(): Promise<KnowledgeGraph | null> {
  const gPath = PATHS.graphJson;
  if (!gPath) return null;
  try {
    await fs.access(gPath);
  } catch {
    return null;
  }
  try {
    const content = await fs.readFile(gPath, "utf-8");
    return JSON.parse(content) as KnowledgeGraph;
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  const graph = await loadGraph();
  if (!graph) {
    return NextResponse.json({ error: "Graph not built yet. POST /api/graphify first." }, { status: 404 });
  }

  const { searchParams } = new URL(request.url);
  graph.nodes = graph.nodes.map(node => ({ ...node, prerequisites: getConcept(node.slug || node.id)?.prerequisites || node.prerequisites || [] }));
  const nodeId = searchParams.get("node");

  if (nodeId) {
    const node = graph.nodes.find((n) => n.id === nodeId);
    if (!node) return NextResponse.json({ error: "Node not found" }, { status: 404 });
    const neighbors = graph.edges
      .filter((e) => e.source === nodeId || e.target === nodeId)
      .map((e) => {
        const other = e.source === nodeId ? e.target : e.source;
        const neighbor = graph.nodes.find((n) => n.id === other);
        return neighbor ? { ...neighbor, relation: e.relation } : null;
      })
      .filter(Boolean) as GraphNode[];
    return NextResponse.json({ node, neighbors });
  }

  return NextResponse.json(graph, {
    headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" },
  });
}
