export type ProviderId =
  | 'claude'
  | 'openai'
  | 'gemini'
  | 'grok'
  | 'copilot'
  | 'opencode'
  | 'openrouter'
  | 'deepseek'
  | 'ollama'
  | 'lmstudio';

export type AuthMethod = 'oauth' | 'cli-bridge' | 'local-auto' | 'api-key';

export type ConnectionState = 'connected' | 'detected' | 'disconnected' | 'error';

export interface ProviderMeta {
  id: ProviderId;
  name: string;
  tagline: string;
  accentColor: string;
  supportedMethods: AuthMethod[];
  defaultModels: string[];
  apiKeyUrl?: string;
  cliBinary?: string;
  localEndpoint?: string;
}

export interface StoredCredential {
  providerId: ProviderId;
  method: AuthMethod;
  apiKey?: string;
  accessToken?: string;
  refreshToken?: string;
  expiresAt?: number;
  baseUrl?: string;
  cliBinary?: string;
  defaultModel?: string;
  accountLabel?: string;
  updatedAt: number;
}

export interface ProviderStatus {
  meta: ProviderMeta;
  state: ConnectionState;
  activeMethod?: AuthMethod;
  accountLabel?: string;
  detectedCli?: boolean;
  detectedCliVersion?: string;
  detectedLocalModels?: string[];
  defaultModel?: string;
  error?: string;
}

export interface CliToolStatus {
  id: string;
  name: string;
  binary: string;
  installed: boolean;
  version?: string;
}

export interface DeviceFlowStart {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  expiresIn: number;
  interval: number;
}

export const PROVIDER_CATALOG: ProviderMeta[] = [
  {
    id: 'claude',
    name: 'Claude Code (Anthropic)',
    tagline: 'Utilise ton abonnement Claude (Pro ou Max) via le CLI officiel ou une clé API.',
    accentColor: '#D97757',
    supportedMethods: ['cli-bridge', 'api-key'],
    defaultModels: ['claude-sonnet-4-20250514', 'claude-3-7-sonnet-latest', 'claude-3-5-haiku-latest'],
    apiKeyUrl: 'https://console.anthropic.com/settings/keys',
    cliBinary: 'claude',
  },
  {
    id: 'openai',
    name: 'Codex / ChatGPT (OpenAI)',
    tagline: 'Utilise ton abonnement ChatGPT (Plus ou Pro) via Codex CLI ou une clé API OpenAI.',
    accentColor: '#10A37F',
    supportedMethods: ['cli-bridge', 'api-key'],
    defaultModels: ['gpt-4.1', 'o3-mini', 'gpt-4o-mini'],
    apiKeyUrl: 'https://platform.openai.com/api-keys',
    cliBinary: 'codex',
  },
  {
    id: 'gemini',
    name: 'Gemini / Antigravity (Google)',
    tagline: 'Fenêtre de contexte massive et vitesse Flash via CLI Google ou clé Gemini API.',
    accentColor: '#4285F4',
    supportedMethods: ['cli-bridge', 'api-key'],
    defaultModels: ['gemini-2.5-pro', 'gemini-2.5-flash'],
    apiKeyUrl: 'https://aistudio.google.com/apikey',
    cliBinary: 'gemini',
  },
  {
    id: 'grok',
    name: 'Grok Build (xAI)',
    tagline: 'Utilise ton abonnement Grok via Grok CLI ou une clé API xAI.',
    accentColor: '#E5E7EB',
    supportedMethods: ['cli-bridge', 'api-key'],
    defaultModels: ['grok-3', 'grok-3-mini'],
    apiKeyUrl: 'https://console.x.ai/',
    cliBinary: 'grok',
  },
  {
    id: 'copilot',
    name: 'GitHub Copilot',
    tagline: 'Connexion OAuth GitHub en 1 clic avec ton abonnement Copilot.',
    accentColor: '#8B5CF6',
    supportedMethods: ['oauth', 'cli-bridge'],
    defaultModels: ['gpt-4o', 'claude-3.5-sonnet', 'o3-mini'],
    cliBinary: 'gh',
  },
  {
    id: 'opencode',
    name: 'OpenCode',
    tagline: 'Agent CLI multi-fournisseurs (abonnement OpenCode Go ou clé API).',
    accentColor: '#E59238',
    supportedMethods: ['cli-bridge'],
    defaultModels: ['opencode-default'],
    cliBinary: 'opencode',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    tagline: 'Accès unifié à 200+ modèles avec une seule clé API.',
    accentColor: '#6366F1',
    supportedMethods: ['api-key'],
    defaultModels: ['anthropic/claude-sonnet-4', 'google/gemini-2.5-pro', 'deepseek/deepseek-chat-v3'],
    apiKeyUrl: 'https://openrouter.ai/keys',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    tagline: 'Performance code & raisonnement imbattable à coût minimal.',
    accentColor: '#3B82F6',
    supportedMethods: ['api-key'],
    defaultModels: ['deepseek-chat', 'deepseek-reasoner'],
    apiKeyUrl: 'https://platform.deepseek.com/api_keys',
  },
  {
    id: 'ollama',
    name: 'Ollama (Local)',
    tagline: '100 % gratuit et privé sur ta machine — détection automatique.',
    accentColor: '#F59E0B',
    supportedMethods: ['local-auto'],
    defaultModels: ['qwen2.5-coder:7b', 'deepseek-coder-v2', 'llama3.2'],
    localEndpoint: 'http://127.0.0.1:11434',
  },
  {
    id: 'lmstudio',
    name: 'LM Studio (Local)',
    tagline: 'Serveur local compatible OpenAI — détection automatique.',
    accentColor: '#EC4899',
    supportedMethods: ['local-auto'],
    defaultModels: ['local-model'],
    localEndpoint: 'http://127.0.0.1:1234',
  },
];
