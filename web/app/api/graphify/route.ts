import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import { atomicWriteJson } from "@/lib/server-storage";
import type { KnowledgeGraph, GraphNode, GraphEdge } from "@/lib/graph-types";
import { getConcept } from "@/lib/knowledge-index";

// Types for knowledge-index.json structure
interface KBConcept {
  slug: string;
  title: string;
  file: string;
  section?: string;
  concepts: string[];
  prerequisites: string[];
  professor: string;
  difficulty: number;
}

interface KnowledgeBase {
  label?: string;
  concepts: Record<string, KBConcept>;
}

interface KnowledgeIndexData {
  knowledgeBases: Record<string, KnowledgeBase>;
}
import { PATHS } from "@/lib/env";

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
    const parsed = JSON.parse(content) as KnowledgeGraph;
    // Empty graph.json → auto-rebuild
    if (!parsed.nodes || parsed.nodes.length === 0) {
      return null;
    }
    return parsed;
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

  return NextResponse.json(graph);
}

export async function POST() {
  const kiPath = PATHS.knowledgeIndex;
  if (!kiPath) {
    return NextResponse.json({ error: "knowledgeIndex path not configured" }, { status: 500 });
  }

  let kiData: KnowledgeIndexData;
  try {
    const content = await fs.readFile(kiPath, "utf-8");
    kiData = JSON.parse(content);
  } catch {
    return NextResponse.json({ error: "Failed to read knowledge-index.json" }, { status: 500 });
  }

  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  const slugSet = new Set<string>();

  // knowledgeBases is an OBJECT (Record<string, KnowledgeBase>)
  for (const kb of Object.values(kiData.knowledgeBases || {})) {
    // kb.concepts is an OBJECT (Record<string, KBConcept>)
    for (const [slug, entry] of Object.entries(kb.concepts || {})) {
      if (slugSet.has(slug)) continue;
      slugSet.add(slug);

      nodes.push({
        id: slug,
        label: entry.title || slug,
        file_type: "document",
        source_file: entry.file || "",
        source_location: null,
        confidence: "EXTRACTED",
        community: 0,
        slug: entry.slug || slug,
        professor: entry.professor || "主讲教师",
        difficulty: entry.difficulty ?? 3,
        concepts: entry.concepts || [],
        prerequisites: entry.prerequisites || [],
      });
    }
  }

  // Build prerequisite edges from entry.prerequisites
  for (const kb of Object.values(kiData.knowledgeBases || {})) {
    for (const [slug, entry] of Object.entries(kb.concepts || {})) {
      for (const prereq of (entry.prerequisites || [])) {
        if (slugSet.has(prereq)) {
          edges.push({
            source: prereq,
            target: slug,
            relation: "prerequisite_of",
            weight: 1,
            confidence: "EXTRACTED",
            confidence_score: 1.0,
          });
        }
      }
    }
  }

  const gPath = PATHS.graphJson;
  if (!gPath) {
    return NextResponse.json({ error: "graphJson path not configured" }, { status: 500 });
  }

  const graph: KnowledgeGraph = {
    nodes,
    edges,
    communities: [],
    metadata: {
      corpus: "knowledge-index",
      builtAt: new Date().toISOString(),
      totalNodes: nodes.length,
      totalEdges: edges.length,
      totalCommunities: 0,
    },
  };

  await atomicWriteJson(gPath, graph);
  return NextResponse.json({ ok: true, nodes: nodes.length, edges: edges.length });
}
