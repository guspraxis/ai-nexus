import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ProviderId } from '@ai-nexus/auth';
import { NexusAgent } from './agent.js';
import type { ChatMessage, RouterRole } from './types.js';

export type AgentPaneStatus = 'idle' | 'working' | 'done' | 'paused' | 'error';

export interface AgentPane {
  id: string;
  sessionId: string;
  projectId: string;
  number: number;
  name: string;
  taskTitle: string;
  providerId: ProviderId;
  model: string;
  role: RouterRole;
  ownedScope: string;
  status: AgentPaneStatus;
  bypassPermissions: boolean;
  lockedFiles: string[];
  recap: string;
  tokensUsed: number;
  tokensSaved: number;
  messages: ChatMessage[];
  updatedAt: number;
}

export interface AgentIndication {
  id: string;
  projectId: string;
  fromAgentId: string;
  fromAgentName: string;
  toAgentId: string; // 'all' or specific agent pane id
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

export interface ProjectEntry {
  id: string;
  name: string;
  path: string;
  color: string;
  openedAt: number;
}

export interface McpServerEntry {
  id: string;
  name: string;
  endpoint: string;
  token?: string;
  enabled: boolean;
  addedAt: number;
}

const PROJECT_COLORS = ['#e59238', '#8b5cf6', '#3b82f6', '#10b981', '#ec4899', '#f59e0b'];

export class MultiAgentOrchestrator {
  private readonly configDir: string;
  private readonly projectsFile: string;
  private readonly mcpFile: string;

  private projects: ProjectEntry[] = [];
  private activeProjectId: string;
  private agentsByProject = new Map<string, NexusAgent>();
  private panesByProject = new Map<string, AgentPane[]>();
  private busByProject = new Map<string, AgentIndication[]>();
  private locksByProject = new Map<string, Map<string, FileLock>>();
  private mcpServers: McpServerEntry[] = [];
  private paneCounter = 1;

  constructor(initialProjectDir: string, configDir?: string) {
    this.configDir = configDir ?? path.join(os.homedir(), '.ai-nexus');
    this.projectsFile = path.join(this.configDir, 'projects.json');
    this.mcpFile = path.join(this.configDir, 'mcp.json');

    this.loadProjects();
    this.loadMcpServers();

    const absInitial = path.resolve(initialProjectDir);
    let existing = this.projects.find(
      (p) => path.resolve(p.path).toLowerCase() === absInitial.toLowerCase(),
    );
    if (!existing) {
      existing = this.registerProject(absInitial);
    }
    this.activeProjectId = existing.id;
    this.ensureProjectInitialized(existing);
  }

  private ensureConfigDir(): void {
    if (!fs.existsSync(this.configDir)) {
      fs.mkdirSync(this.configDir, { recursive: true });
    }
  }

  private loadProjects(): void {
    try {
      if (fs.existsSync(this.projectsFile)) {
        this.projects = JSON.parse(fs.readFileSync(this.projectsFile, 'utf8')) as ProjectEntry[];
      }
    } catch {
      this.projects = [];
    }
  }

  private saveProjects(): void {
    this.ensureConfigDir();
    fs.writeFileSync(this.projectsFile, JSON.stringify(this.projects, null, 2), 'utf8');
  }

  private loadMcpServers(): void {
    try {
      if (fs.existsSync(this.mcpFile)) {
        this.mcpServers = JSON.parse(fs.readFileSync(this.mcpFile, 'utf8')) as McpServerEntry[];
      }
    } catch {
      this.mcpServers = [];
    }
  }

  private saveMcpServers(): void {
    this.ensureConfigDir();
    fs.writeFileSync(this.mcpFile, JSON.stringify(this.mcpServers, null, 2), 'utf8');
  }

  registerProject(dirPath: string, customName?: string): ProjectEntry {
    const absPath = path.resolve(dirPath);
    if (!fs.existsSync(absPath)) {
      fs.mkdirSync(absPath, { recursive: true });
    }
    const existing = this.projects.find(
      (p) => path.resolve(p.path).toLowerCase() === absPath.toLowerCase(),
    );
    if (existing) {
      existing.openedAt = Date.now();
      this.saveProjects();
      this.ensureProjectInitialized(existing);
      return existing;
    }

    const entry: ProjectEntry = {
      id: crypto.randomUUID().slice(0, 8),
      name: customName?.trim() || path.basename(absPath),
      path: absPath,
      color: PROJECT_COLORS[this.projects.length % PROJECT_COLORS.length],
      openedAt: Date.now(),
    };
    this.projects.unshift(entry);
    this.saveProjects();
    this.ensureProjectInitialized(entry);
    return entry;
  }

  private ensureProjectInitialized(project: ProjectEntry): void {
    if (!this.agentsByProject.has(project.id)) {
      this.agentsByProject.set(project.id, new NexusAgent(project.path));
    }
    if (!this.locksByProject.has(project.id)) {
      this.locksByProject.set(project.id, new Map());
    }
    if (!this.busByProject.has(project.id)) {
      this.busByProject.set(project.id, []);
    }
    if (!this.panesByProject.has(project.id)) {
      // Seed 2 complementary parallel agent panes so the user immediately sees how parallel work operates
      const pane1 = this.createPaneInternal(project.id, {
        taskTitle: 'Architecture & Backend',
        providerId: 'claude',
        model: 'claude-sonnet-4-20250514',
        role: 'architect',
        ownedScope: 'packages/core/*, packages/auth/*',
        sessionId: 'session-1',
      });
      const pane2 = this.createPaneInternal(project.id, {
        taskTitle: 'UI & Expérience',
        providerId: 'openai',
        model: 'gpt-4.1',
        role: 'coder',
        ownedScope: 'packages/ui/*',
        sessionId: 'session-1',
      });
      this.panesByProject.set(project.id, [pane1, pane2]);
    }
  }

  private createPaneInternal(
    projectId: string,
    opts: {
      taskTitle: string;
      providerId: ProviderId;
      model: string;
      role: RouterRole;
      ownedScope?: string;
      sessionId?: string;
    },
  ): AgentPane {
    const num = this.paneCounter++;
    const providerLabel: Record<ProviderId, string> = {
      claude: 'Claude Code',
      openai: 'Codex',
      gemini: 'Gemini',
      grok: 'Grok Build',
      copilot: 'Copilot',
      opencode: 'OpenCode',
      openrouter: 'OpenRouter',
      deepseek: 'DeepSeek',
      ollama: 'Ollama',
      lmstudio: 'LM Studio',
    };
    return {
      id: `agent-${num}-${crypto.randomUUID().slice(0, 4)}`,
      sessionId: opts.sessionId ?? 'session-1',
      projectId,
      number: num,
      name: `${providerLabel[opts.providerId]} #${num}`,
      taskTitle: opts.taskTitle || `Tâche #${num}`,
      providerId: opts.providerId,
      model: opts.model,
      role: opts.role,
      ownedScope: opts.ownedScope || '*',
      status: 'idle',
      bypassPermissions: false,
      lockedFiles: [],
      recap: 'Prêt — utilise le Graphe AST et le Bus inter-agents pour collaborer sans conflit.',
      tokensUsed: 0,
      tokensSaved: 0,
      messages: [
        {
          role: 'assistant',
          content: `Agent prêt sur le périmètre [${opts.ownedScope || '*'}]. Je consulte le Graphe AST et les indications des autres agents avant chaque action.`,
          providerId: opts.providerId,
          model: opts.model,
          timestamp: Date.now(),
        },
      ],
      updatedAt: Date.now(),
    };
  }

  listProjects() {
    return this.projects.map((p) => {
      const panes = this.panesByProject.get(p.id) ?? [];
      const activeCount = panes.filter((a) => a.status === 'working').length;
      return {
        ...p,
        isActive: p.id === this.activeProjectId,
        agentCount: panes.length,
        workingCount: activeCount,
      };
    });
  }

  getActiveProject(): ProjectEntry {
    const proj =
      this.projects.find((p) => p.id === this.activeProjectId) ?? this.projects[0];
    this.ensureProjectInitialized(proj);
    return proj;
  }

  setActiveProject(projectId: string): ProjectEntry {
    const found = this.projects.find((p) => p.id === projectId);
    if (!found) throw new Error(`Projet introuvable: ${projectId}`);
    this.activeProjectId = found.id;
    found.openedAt = Date.now();
    this.saveProjects();
    this.ensureProjectInitialized(found);
    return found;
  }

  getActiveAgent(): NexusAgent {
    const proj = this.getActiveProject();
    this.ensureProjectInitialized(proj);
    return this.agentsByProject.get(proj.id)!;
  }

  getPanes(projectId?: string): AgentPane[] {
    const pid = projectId ?? this.activeProjectId;
    return this.panesByProject.get(pid) ?? [];
  }

  addPane(opts: {
    projectId?: string;
    taskTitle: string;
    providerId: ProviderId;
    model: string;
    role?: RouterRole;
    ownedScope?: string;
    sessionId?: string;
  }): AgentPane {
    const pid = opts.projectId ?? this.activeProjectId;
    const pane = this.createPaneInternal(pid, {
      taskTitle: opts.taskTitle,
      providerId: opts.providerId,
      model: opts.model,
      role: opts.role ?? 'coder',
      ownedScope: opts.ownedScope,
      sessionId: opts.sessionId,
    });
    const list = this.panesByProject.get(pid) ?? [];
    list.push(pane);
    this.panesByProject.set(pid, list);
    return pane;
  }

  removePane(paneId: string, projectId?: string): void {
    const pid = projectId ?? this.activeProjectId;
    const list = this.panesByProject.get(pid) ?? [];
    this.panesByProject.set(
      pid,
      list.filter((p) => p.id !== paneId),
    );
    // Release any file locks held by this agent
    const locks = this.locksByProject.get(pid);
    if (locks) {
      for (const [file, lock] of locks.entries()) {
        if (lock.agentId === paneId) locks.delete(file);
      }
    }
  }

  togglePanePause(paneId: string, projectId?: string): AgentPane | undefined {
    const pane = this.getPanes(projectId).find((p) => p.id === paneId);
    if (!pane) return undefined;
    pane.status = pane.status === 'paused' ? 'idle' : 'paused';
    pane.updatedAt = Date.now();
    return pane;
  }

  toggleBypassPermissions(paneId: string, projectId?: string): AgentPane | undefined {
    const pane = this.getPanes(projectId).find((p) => p.id === paneId);
    if (!pane) return undefined;
    pane.bypassPermissions = !pane.bypassPermissions;
    pane.updatedAt = Date.now();
    return pane;
  }

  // File Lock Manager (prevents 2 parallel agents from editing the same file)
  getLocks(projectId?: string): FileLock[] {
    const pid = projectId ?? this.activeProjectId;
    return Array.from((this.locksByProject.get(pid) ?? new Map()).values());
  }

  acquireLock(
    paneId: string,
    filePath: string,
    projectId?: string,
  ): { ok: boolean; conflict?: FileLock } {
    const pid = projectId ?? this.activeProjectId;
    const locks = this.locksByProject.get(pid) ?? new Map<string, FileLock>();
    const normalized = filePath.replace(/\\/g, '/').trim();
    const existing = locks.get(normalized);
    if (existing && existing.agentId !== paneId) {
      return { ok: false, conflict: existing };
    }
    const pane = this.getPanes(pid).find((p) => p.id === paneId);
    const lock: FileLock = {
      filePath: normalized,
      agentId: paneId,
      agentName: pane?.name ?? paneId,
      acquiredAt: Date.now(),
    };
    locks.set(normalized, lock);
    this.locksByProject.set(pid, locks);
    if (pane && !pane.lockedFiles.includes(normalized)) {
      pane.lockedFiles.push(normalized);
    }
    return { ok: true };
  }

  releaseLock(paneId: string, filePath: string, projectId?: string): void {
    const pid = projectId ?? this.activeProjectId;
    const locks = this.locksByProject.get(pid);
    const normalized = filePath.replace(/\\/g, '/').trim();
    if (locks?.get(normalized)?.agentId === paneId) {
      locks.delete(normalized);
    }
    const pane = this.getPanes(pid).find((p) => p.id === paneId);
    if (pane) {
      pane.lockedFiles = pane.lockedFiles.filter((f) => f !== normalized);
    }
  }

  // Shared Inter-Agent Bus (indications & handoffs between parallel agents)
  getIndications(projectId?: string): AgentIndication[] {
    const pid = projectId ?? this.activeProjectId;
    return this.busByProject.get(pid) ?? [];
  }

  postIndication(opts: {
    projectId?: string;
    fromAgentId: string;
    toAgentId: string; // 'all' or pane id
    kind?: AgentIndication['kind'];
    content: string;
  }): AgentIndication {
    const pid = opts.projectId ?? this.activeProjectId;
    const panes = this.getPanes(pid);
    const fromPane = panes.find((p) => p.id === opts.fromAgentId);
    const toPane = panes.find((p) => p.id === opts.toAgentId);

    const item: AgentIndication = {
      id: crypto.randomUUID().slice(0, 8),
      projectId: pid,
      fromAgentId: opts.fromAgentId,
      fromAgentName: fromPane?.name ?? 'Utilisateur',
      toAgentId: opts.toAgentId,
      toAgentLabel: opts.toAgentId === 'all' ? '@tous' : (toPane?.name ?? opts.toAgentId),
      kind: opts.kind ?? 'hint',
      content: opts.content.trim(),
      readBy: [opts.fromAgentId],
      createdAt: Date.now(),
    };

    const list = this.busByProject.get(pid) ?? [];
    list.unshift(item);
    this.busByProject.set(pid, list.slice(0, 60));

    // Persist handoff bus to .ai-nexus/memory/agent-bus.md so every AI & Obsidian/Graph sees it
    const agent = this.agentsByProject.get(pid);
    if (agent) {
      const mdLines = [
        '# Bus Inter-Agents (Indications & Handoffs)',
        '',
        'Relié à [[overview]] et [[decisions]].',
        '',
        ...list.slice(0, 20).map(
          (i) =>
            `- **${i.fromAgentName} → ${i.toAgentLabel}** _(${i.kind})_ : ${i.content}`,
        ),
      ];
      agent.graph.saveNote('agent-bus', mdLines.join('\n'));
    }

    return item;
  }

  async sendToPane(paneId: string, userMessage: string, projectId?: string): Promise<AgentPane> {
    const pid = projectId ?? this.activeProjectId;
    const pane = this.getPanes(pid).find((p) => p.id === paneId);
    if (!pane) throw new Error(`Agent introuvable: ${paneId}`);

    const nexusAgent = this.agentsByProject.get(pid)!;
    const otherPanes = this.getPanes(pid).filter((p) => p.id !== pane.id);
    const locks = this.getLocks(pid).filter((l) => l.agentId !== pane.id);
    const unreadHints = this.getIndications(pid).filter(
      (i) =>
        (i.toAgentId === 'all' || i.toAgentId === pane.id) &&
        !i.readBy.includes(pane.id),
    );

    // Build parallel coordination header so agents don't collide and receive hints automatically
    const coordContext: string[] = [
      `[Coordination Multi-Agents — Tu es "${pane.name}" (${pane.taskTitle}), périmètre attribué : ${pane.ownedScope}]`,
    ];
    if (otherPanes.length > 0) {
      coordContext.push(
        `Autres agents actifs en parallèle : ${otherPanes.map((o) => `${o.name} (périmètre: ${o.ownedScope})`).join(' | ')}`,
      );
    }
    if (locks.length > 0) {
      coordContext.push(
        `⚠️ Fichiers verrouillés par d'autres agents (NE PAS MODIFIER) : ${locks.map((l) => `${l.filePath} (${l.agentName})`).join(', ')}`,
      );
    }
    if (unreadHints.length > 0) {
      coordContext.push(
        'Indications reçues des autres agents :\n' +
          unreadHints.map((h) => `  - De ${h.fromAgentName} : ${h.content}`).join('\n'),
      );
      for (const h of unreadHints) h.readBy.push(pane.id);
    }

    pane.status = 'working';
    pane.messages.push({ role: 'user', content: userMessage, timestamp: Date.now() });
    pane.updatedAt = Date.now();

    try {
      const reply = await nexusAgent.chat(
        `${coordContext.join('\n')}\n\nInstruction utilisateur :\n${userMessage}`,
        { providerId: pane.providerId, model: pane.model },
      );

      pane.messages.push({
        role: 'assistant',
        content: reply.content,
        providerId: reply.providerId,
        model: reply.model,
        timestamp: Date.now(),
      });
      pane.tokensUsed += reply.tokensUsed;
      pane.tokensSaved += reply.tokensSaved;
      pane.status = 'done';
      pane.recap = reply.content.split('\n').find((l) => l.trim().length > 10)?.slice(0, 140) ?? 'Tâche terminée';
      pane.updatedAt = Date.now();

      // Auto-extract explicit "@indication:" lines if the model emitted a hint for siblings
      const hintMatch = reply.content.match(/^(?:@indication|@handoff|@all)\s*:?\s*(.+)$/im);
      if (hintMatch) {
        this.postIndication({
          projectId: pid,
          fromAgentId: pane.id,
          toAgentId: 'all',
          kind: 'handoff',
          content: hintMatch[1],
        });
      }

      return pane;
    } catch (err) {
      pane.status = 'error';
      pane.messages.push({
        role: 'assistant',
        content: `⚠️ ${(err as Error).message}`,
        timestamp: Date.now(),
      });
      pane.updatedAt = Date.now();
      return pane;
    }
  }

  // MCP Servers Gateway
  listMcpServers(): McpServerEntry[] {
    return this.mcpServers;
  }

  addMcpServer(name: string, endpoint: string, token?: string): McpServerEntry {
    const entry: McpServerEntry = {
      id: crypto.randomUUID().slice(0, 8),
      name: name.trim(),
      endpoint: endpoint.trim(),
      token: token?.trim() || undefined,
      enabled: true,
      addedAt: Date.now(),
    };
    this.mcpServers.push(entry);
    this.saveMcpServers();
    return entry;
  }

  removeMcpServer(id: string): void {
    this.mcpServers = this.mcpServers.filter((m) => m.id !== id);
    this.saveMcpServers();
  }
}
