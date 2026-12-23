import fs from 'node:fs';
import path from 'node:path';
import type { GraphNode, GraphQueryResult, ProjectGraph } from './types.js';
import { readMemoryNote } from './memory.js';

export function queryGraph(
  graph: ProjectGraph,
  query: string,
  limit = 8,
): GraphQueryResult {
  const terms = query
    .toLowerCase()
    .split(/[\s,;/]+/)
    .filter((t) => t.length >= 2);

  const scored = graph.nodes
    .map((node) => {
      let score = 0;
      const haystack = [
        node.id,
        node.label,
        node.cluster,
        node.summary ?? '',
        ...(node.symbols?.map((s) => s.name) ?? []),
      ]
        .join(' ')
        .toLowerCase();

      for (const term of terms) {
        if (node.label.toLowerCase().includes(term)) score += 6;
        if (node.id.toLowerCase().includes(term)) score += 4;
        if (haystack.includes(term)) score += 2;
      }
      // Boost well-connected hubs and memory notes slightly
      if (score > 0) {
        score += Math.min(node.degree, 5) * 0.5;
        if (node.kind === 'memory') score += 2;
      }
      return { node, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  const matchedIds = new Set(scored.map((s) => s.node.id));
  const neighborIds = new Set<string>();

  for (const edge of graph.edges) {
    if (matchedIds.has(edge.source)) neighborIds.add(edge.target);
    if (matchedIds.has(edge.target)) neighborIds.add(edge.source);
  }

  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
  const matchedNodes: GraphNode[] = scored.map((s) => s.node);
  const relatedMemoryNotes: Array<{ id: string; title: string; excerpt: string }> = [];

  for (const id of [...matchedIds, ...neighborIds]) {
    if (id.startsWith('memory:')) {
      const noteId = id.slice('memory:'.length);
      const note = readMemoryNote(graph.rootDir, noteId);
      if (note && !relatedMemoryNotes.some((n) => n.id === note.id)) {
        relatedMemoryNotes.push({
          id: note.id,
          title: note.title,
          excerpt: note.content.slice(0, 400),
        });
      }
    }
  }

  const lines: string[] = [
    `[Graphe Projet — ${matchedNodes.length} nœuds pertinents sur ${graph.stats.fileCount} fichiers]`,
  ];

  for (const n of matchedNodes) {
    const syms = n.symbols?.slice(0, 8).map((s) => `${s.name}(L${s.startLine}-${s.endLine})`).join(', ');
    lines.push(
      `- [${n.kind}] ${n.id}${syms ? ` -> ${syms}` : n.summary ? ` -> ${n.summary}` : ''}`,
    );
  }

  if (relatedMemoryNotes.length > 0) {
    lines.push('\n[Notes Mémoire .md liées]');
    for (const note of relatedMemoryNotes.slice(0, 3)) {
      lines.push(`### ${note.title} ([[${note.id}]])\n${note.excerpt}`);
    }
  }

  const compactContext = lines.join('\n');
  const estimatedTokensUsed = Math.ceil(compactContext.length / 4);
  const rawTokensOfMatched = matchedNodes.reduce(
    (sum, n) => sum + (n.tokensEstimate ?? 200),
    0,
  );
  // Compare against naive exploration (reading matched + 1-hop files fully)
  const naiveTokens = Math.max(
    rawTokensOfMatched * 2,
    Math.min(graph.stats.estimatedFullRepoTokens, 12000),
  );
  const estimatedTokensSaved = Math.max(0, naiveTokens - estimatedTokensUsed);

  return {
    query,
    matchedNodes,
    relatedMemoryNotes,
    compactContext,
    estimatedTokensUsed,
    estimatedTokensSaved,
  };
}

export function readSymbolSlice(
  rootDir: string,
  graph: ProjectGraph,
  relPath: string,
  symbolName: string,
): { code: string; startLine: number; endLine: number; tokensSaved: number } | null {
  const node = graph.nodes.find((n) => n.id === relPath && n.kind === 'file');
  const sym = node?.symbols?.find(
    (s) => s.name.toLowerCase() === symbolName.toLowerCase(),
  );
  const absPath = path.resolve(rootDir, relPath);
  if (!fs.existsSync(absPath)) return null;
  const fullContent = fs.readFileSync(absPath, 'utf8');
  const allLines = fullContent.split('\n');

  if (!sym) return null;
  const slice = allLines.slice(sym.startLine - 1, sym.endLine).join('\n');
  const fullTokens = Math.ceil(fullContent.length / 4);
  const sliceTokens = Math.ceil(slice.length / 4);

  return {
    code: slice,
    startLine: sym.startLine,
    endLine: sym.endLine,
    tokensSaved: Math.max(0, fullTokens - sliceTokens),
  };
}
