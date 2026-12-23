import { AuthHub, type ProviderId } from '@ai-nexus/auth';
import { NexusGraph } from '@ai-nexus/graph';
import { callProvider } from './providers.js';
import { DEFAULT_SKILLS } from './skills.js';
import type {
  AgentReply,
  ChatMessage,
  RouterRole,
  RouterRule,
  SkillDefinition,
  TokenStats,
} from './types.js';

const DEFAULT_ROUTER: RouterRule[] = [
  {
    role: 'explorer',
    label: 'Explorateur & Résumés',
    description: 'Modèle rapide/économique pour interroger le graphe et résumer',
    providerId: 'gemini',
    model: 'gemini-2.5-flash',
  },
  {
    role: 'architect',
    label: 'Architecte (/plan)',
    description: 'Modèle fort pour concevoir les plans et décisions d\'architecture',
    providerId: 'claude',
    model: 'claude-sonnet-4-20250514',
  },
  {
    role: 'coder',
    label: 'Codeur Principal',
    description: 'Modèle principal pour implémenter et corriger le code',
    providerId: 'claude',
    model: 'claude-sonnet-4-20250514',
  },
  {
    role: 'reviewer',
    label: 'Reviewer (/review)',
    description: 'Second modèle différent pour relire et chasser les bugs',
    providerId: 'openai',
    model: 'gpt-4.1',
  },
];

export class NexusAgent {
  readonly auth: AuthHub;
  readonly graph: NexusGraph;
  private skills: SkillDefinition[];
  private router: RouterRule[];
  private history: ChatMessage[] = [];
  private stats: TokenStats = {
    promptTokensUsed: 0,
    completionTokensUsed: 0,
    tokensSavedByGraph: 0,
    tokensSavedByLogs: 0,
    tokensSavedByAst: 0,
    totalTokensSaved: 0,
    requestsCount: 0,
  };

  constructor(rootDir: string, vaultDir?: string) {
    this.auth = new AuthHub(vaultDir);
    this.graph = new NexusGraph(rootDir);
    this.skills = DEFAULT_SKILLS.map((s) => ({ ...s }));
    this.router = DEFAULT_ROUTER.map((r) => ({ ...r }));
  }

  getSkills(): SkillDefinition[] {
    return this.skills;
  }

  toggleSkill(id: string, enabled?: boolean): SkillDefinition | undefined {
    const skill = this.skills.find((s) => s.id === id);
    if (!skill) return undefined;
    skill.enabled = enabled ?? !skill.enabled;
    return skill;
  }

  getRouter(): RouterRule[] {
    return this.router;
  }

  updateRouterRule(role: RouterRole, providerId: ProviderId, model: string): RouterRule[] {
    const rule = this.router.find((r) => r.role === role);
    if (rule) {
      rule.providerId = providerId;
      rule.model = model;
    }
    return this.router;
  }

  getStats(): TokenStats {
    return { ...this.stats };
  }

  getHistory(): ChatMessage[] {
    return [...this.history];
  }

  clearHistory(): void {
    this.history = [];
  }

  private detectRole(userInput: string): RouterRole {
    const lower = userInput.toLowerCase().trim();
    if (lower.startsWith('/plan') || lower.includes('architecture') || lower.includes('conception')) {
      return 'architect';
    }
    if (lower.startsWith('/review') || lower.includes('relis') || lower.includes('audit')) {
      return 'reviewer';
    }
    if (lower.startsWith('/graph') || lower.includes('où est') || lower.includes('explique')) {
      return 'explorer';
    }
    return 'coder';
  }

  private async resolveProviderForRole(
    role: RouterRole,
    override?: { providerId?: ProviderId; model?: string },
  ): Promise<{ providerId: ProviderId; model: string }> {
    if (override?.providerId && override?.model) {
      return { providerId: override.providerId, model: override.model };
    }

    const statuses = await this.auth.getProvidersStatus();
    const connected = statuses.filter((s) => s.state === 'connected');
    const rule = this.router.find((r) => r.role === role);

    if (rule && connected.some((c) => c.meta.id === rule.providerId)) {
      return { providerId: rule.providerId, model: rule.model };
    }

    if (connected.length > 0) {
      const first = connected[0];
      return {
        providerId: first.meta.id,
        model: first.defaultModel ?? first.meta.defaultModels[0],
      };
    }

    return {
      providerId: rule?.providerId ?? 'claude',
      model: rule?.model ?? 'claude-sonnet-4-20250514',
    };
  }

  async chat(
    userInput: string,
    override?: { providerId?: ProviderId; model?: string },
  ): Promise<AgentReply> {
    const roleUsed = this.detectRole(userInput);
    const { providerId, model } = await this.resolveProviderForRole(roleUsed, override);

    // 1. Graph-first context retrieval (zero-token local AST + .md memory)
    const graphSkillOn = this.skills.find((s) => s.id === 'graph-first')?.enabled ?? true;
    const graphResult = graphSkillOn ? this.graph.query(userInput, 6) : null;
    const repoMap = this.graph.buildRepoMapSummary(15);

    const activeSkillPrompts = this.skills
      .filter((s) => s.enabled && s.promptFragment)
      .map((s) => `- [${s.name}] ${s.promptFragment}`)
      .join('\n');

    const systemPrompt = [
      'Tu es AI Nexus, un agent de code expert multi-IA ultra-efficace.',
      'Réponds en français clair et précis.',
      '',
      '=== SKILLS ACTIFS ===',
      activeSkillPrompts,
      '',
      '=== REPO MAP (PRÉFIXE STABLE POUR PROMPT CACHING) ===',
      repoMap,
    ].join('\n');

    const augmentedUserInput = graphResult?.matchedNodes.length
      ? `${userInput}\n\n---\n${graphResult.compactContext}`
      : userInput;

    const messages: ChatMessage[] = [
      { role: 'system', content: systemPrompt },
      ...this.history.slice(-10),
      { role: 'user', content: augmentedUserInput },
    ];

    const result = await callProvider(this.auth, providerId, model, messages);

    const savedByGraph = graphResult?.estimatedTokensSaved ?? 0;
    this.stats.promptTokensUsed += result.promptTokens;
    this.stats.completionTokensUsed += result.completionTokens;
    this.stats.tokensSavedByGraph += savedByGraph;
    this.stats.totalTokensSaved =
      this.stats.tokensSavedByGraph +
      this.stats.tokensSavedByLogs +
      this.stats.tokensSavedByAst;
    this.stats.requestsCount += 1;

    this.history.push(
      { role: 'user', content: userInput, timestamp: Date.now() },
      {
        role: 'assistant',
        content: result.content,
        providerId,
        model,
        timestamp: Date.now(),
      },
    );

    return {
      content: result.content,
      providerId,
      model,
      roleUsed,
      graphNodesConsulted: graphResult?.matchedNodes.map((n) => n.id) ?? [],
      tokensUsed: result.promptTokens + result.completionTokens,
      tokensSaved: savedByGraph,
    };
  }
}
