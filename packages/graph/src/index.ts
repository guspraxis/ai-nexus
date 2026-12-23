import fs from 'node:fs';
import path from 'node:path';
import { indexProject } from './indexer.js';
import {
  ensureDefaultMemory,
  listMemoryNotes,
  readMemoryNote,
  writeMemoryNote,
} from './memory.js';
import { queryGraph, readSymbolSlice } from './query.js';
import type { GraphQueryResult, MemoryNote, ProjectGraph } from './types.js';

export * from './types.js';
export { indexProject } from './indexer.js';
export {
  ensureDefaultMemory,
  extractWikilinks,
  listMemoryNotes,
  readMemoryNote,
  writeMemoryNote,
} from './memory.js';
export { queryGraph, readSymbolSlice } from './query.js';

export class NexusGraph {
  private readonly rootDir: string;
  private cachedGraph: ProjectGraph | null = null;

  constructor(rootDir: string) {
    this.rootDir = path.resolve(rootDir);
  }

  getGraph(forceReindex = false): ProjectGraph {
    if (!forceReindex && this.cachedGraph) {
      return this.cachedGraph;
    }
    const graphFile = path.join(this.rootDir, '.ai-nexus', 'graph.json');
    if (!forceReindex && fs.existsSync(graphFile)) {
      try {
        this.cachedGraph = JSON.parse(fs.readFileSync(graphFile, 'utf8')) as ProjectGraph;
        return this.cachedGraph;
      } catch {
        // Reindex if corrupted
      }
    }
    this.cachedGraph = indexProject(this.rootDir);
    return this.cachedGraph;
  }

  reindex(): ProjectGraph {
    this.cachedGraph = indexProject(this.rootDir);
    return this.cachedGraph;
  }

  query(q: string, limit = 8): GraphQueryResult {
    return queryGraph(this.getGraph(), q, limit);
  }

  readSymbol(relPath: string, symbolName: string) {
    return readSymbolSlice(this.rootDir, this.getGraph(), relPath, symbolName);
  }

  listNotes(): MemoryNote[] {
    return listMemoryNotes(this.rootDir);
  }

  readNote(id: string): MemoryNote | undefined {
    return readMemoryNote(this.rootDir, id);
  }

  saveNote(id: string, content: string): MemoryNote {
    const note = writeMemoryNote(this.rootDir, id, content);
    this.reindex();
    return note;
  }

  buildRepoMapSummary(maxNodes = 20): string {
    const g = this.getGraph();
    const topFiles = g.nodes
      .filter((n) => n.kind === 'file')
      .sort((a, b) => b.degree - a.degree)
      .slice(0, maxNodes);

    const memNotes = g.nodes.filter((n) => n.kind === 'memory');
    const lines = [
      `Projet: ${path.basename(this.rootDir)} (${g.stats.fileCount} fichiers, ${g.stats.symbolCount} symboles, ${g.stats.memoryNoteCount} notes .md)`,
      'Notes mémoire (.ai-nexus/memory/): ' + memNotes.map((m) => `[[${m.id.replace('memory:', '')}]]`).join(', '),
      'Fichiers centraux (Repo Map):',
      ...topFiles.map(
        (f) =>
          `  - ${f.id} (${f.lines}L)${f.symbols?.length ? ` : ${f.symbols.slice(0, 5).map((s) => s.name).join(', ')}` : ''}`,
      ),
    ];
    return lines.join('\n');
  }
}
