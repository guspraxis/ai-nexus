import type { ProviderId } from '@ai-nexus/auth';

export type SkillCategory = 'token-saver' | 'code-booster';

export interface SkillDefinition {
  id: string;
  name: string;
  category: SkillCategory;
  description: string;
  impactBadge: string;
  enabled: boolean;
  slashCommand?: string;
  promptFragment: string;
}

export type RouterRole = 'explorer' | 'architect' | 'coder' | 'reviewer';

export interface RouterRule {
  role: RouterRole;
  label: string;
  description: string;
  providerId: ProviderId;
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

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
  providerId?: ProviderId;
  model?: string;
  timestamp?: number;
}

export interface AgentReply {
  content: string;
  providerId: ProviderId;
  model: string;
  roleUsed: RouterRole;
  graphNodesConsulted: string[];
  tokensUsed: number;
  tokensSaved: number;
}
