export type NodeKind = 'file' | 'symbol' | 'memory';

export type EdgeKind = 'imports' | 'defines' | 'wikilink' | 'documents';

export interface SymbolInfo {
  name: string;
  kind: 'function' | 'class' | 'interface' | 'type' | 'const' | 'method';
  startLine: number;
  endLine: number;
  signature: string;
}

export interface GraphNode {
  id: string;
  label: string;
  kind: NodeKind;
  cluster: string;
  path?: string;
  lines?: number;
  tokensEstimate?: number;
  symbols?: SymbolInfo[];
  degree: number;
  summary?: string;
}

export interface GraphEdge {
  source: string;
  target: string;
  kind: EdgeKind;
}

export interface ProjectGraph {
  version: 1;
  rootDir: string;
  indexedAt: number;
  stats: {
    fileCount: number;
    symbolCount: number;
    memoryNoteCount: number;
    edgeCount: number;
    totalLines: number;
    estimatedFullRepoTokens: number;
  };
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface MemoryNote {
  id: string;
  title: string;
  relativePath: string;
  content: string;
  wikilinks: string[];
  updatedAt: number;
}

export interface GraphQueryResult {
  query: string;
  matchedNodes: GraphNode[];
  relatedMemoryNotes: Array<{ id: string; title: string; excerpt: string }>;
  compactContext: string;
  estimatedTokensUsed: number;
  estimatedTokensSaved: number;
}
