export interface ProviderStatus {
  meta: {
    id: string;
    name: string;
    tagline: string;
    accentColor: string;
    supportedMethods: string[];
    defaultModels: string[];
    apiKeyUrl?: string;
    cliBinary?: string;
  };
  state: 'connected' | 'detected' | 'disconnected' | 'error';
  activeMethod?: string;
  accountLabel?: string;
  detectedCli?: boolean;
  detectedLocalModels?: string[];
  defaultModel?: string;
}

export interface CliToolStatus {
  id: string;
  name: string;
  binary: string;
  installed: boolean;
  version?: string;
}

export interface ProjectEntry {
  id: string;
  name: string;
  path: string;
  color: string;
  openedAt: number;
  isActive?: boolean;
  agentCount?: number;
  workingCount?: number;
}

export interface AgentPane {
  id: string;
  sessionId: string;
  projectId: string;
  number: number;
  name: string;
  taskTitle: string;
  providerId: string;
  model: string;
  role: 'explorer' | 'architect' | 'coder' | 'reviewer';
  ownedScope: string;
  status: 'idle' | 'working' | 'done' | 'paused' | 'error';
  bypassPermissions: boolean;
  lockedFiles: string[];
  recap: string;
  tokensUsed: number;
  tokensSaved: number;
  messages: Array<{ role: string; content: string; providerId?: string; model?: string; timestamp?: number }>;
  updatedAt: number;
}

export interface AgentIndication {
  id: string;
  projectId: string;
  fromAgentId: string;
  fromAgentName: string;
  toAgentId: string;
  toAgentLabel: string;
  kind: 'hint' | 'handoff' | 'lock-warning' | 'decision';
  content: string;
  readBy: string[];
  createdAt: number;
}

export interface FileLock {
  filePath: string;
  agentId: string;
  agentName: string;
  acquiredAt: number;
}

export interface McpServerEntry {
  id: string;
  name: string;
  endpoint: string;
  token?: string;
  enabled: boolean;
  addedAt: number;
}

export interface GraphNode {
  id: string;
  label: string;
  kind: 'file' | 'symbol' | 'memory';
  cluster: string;
  path?: string;
  lines?: number;
  tokensEstimate?: number;
  symbols?: Array<{ name: string; kind: string; startLine: number; endLine: number; signature: string }>;
  degree: number;
  summary?: string;
}

export interface ProjectGraph {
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
  edges: Array<{ source: string; target: string; kind: string }>;
}

export interface MemoryNote {
  id: string;
  title: string;
  relativePath: string;
  content: string;
  wikilinks: string[];
  updatedAt: number;
}

export interface SkillDefinition {
  id: string;
  name: string;
  category: 'token-saver' | 'code-booster';
  description: string;
  impactBadge: string;
  enabled: boolean;
  slashCommand?: string;
}

export interface RouterRule {
  role: 'explorer' | 'architect' | 'coder' | 'reviewer';
  label: string;
  description: string;
  providerId: string;
  model: string;
}

export interface TokenStats {
  promptTokensUsed: number;
  completionTokensUsed: number;
  tokensSavedByGraph: number;
  tokensSavedByLogs: number;
  tokensSavedByAst: number;
  totalTokensSaved: number;
  requestsCount: number;
}

declare global {
  interface Window {
    nexusDesktop?: {
      pickFolder: () => Promise<string | null>;
    };
  }
}

export async function apiGet<T>(path: string): Promise<T> {
  const res = await fetch(path);
  if (!res.ok) throw new Error(await res.text());
  return res.json() as Promise<T>;
}

export async function apiPost<T>(path: string, body: unknown = {}): Promise<T> {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `HTTP ${res.status}`);
  return data as T;
}
