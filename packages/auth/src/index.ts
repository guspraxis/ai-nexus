import {
  detectAllCliTools,
  detectLmStudioModels,
  detectOllamaModels,
  isCliAvailable,
} from './detector.js';
import { pollGithubDeviceFlow, startGithubDeviceFlow } from './oauth.js';
import {
  PROVIDER_CATALOG,
  type DeviceFlowStart,
  type ProviderId,
  type ProviderMeta,
  type ProviderStatus,
  type StoredCredential,
} from './types.js';
import { CredentialVault } from './vault.js';

export * from './types.js';
export { CredentialVault } from './vault.js';
export { detectAllCliTools } from './detector.js';

export class AuthHub {
  private readonly vault: CredentialVault;

  constructor(vaultDir?: string) {
    this.vault = new CredentialVault(vaultDir);
  }

  getCatalog(): ProviderMeta[] {
    return PROVIDER_CATALOG;
  }

  getCredential(providerId: ProviderId): StoredCredential | undefined {
    return this.vault.get(providerId);
  }

  async getProvidersStatus(): Promise<ProviderStatus[]> {
    const stored = this.vault.getAll();

    const [ollamaModels, lmStudioModels, cliResults] = await Promise.all([
      detectOllamaModels(),
      detectLmStudioModels(),
      Promise.all(
        PROVIDER_CATALOG.map(async (p) => ({
          id: p.id,
          available: p.cliBinary ? await isCliAvailable(p.cliBinary) : false,
        })),
      ),
    ]);

    const cliMap = new Map(cliResults.map((r) => [r.id, r.available]));

    return PROVIDER_CATALOG.map((meta): ProviderStatus => {
      const cred = stored[meta.id];
      const detectedCli = cliMap.get(meta.id) ?? false;

      if (meta.id === 'ollama') {
        const connected = ollamaModels.length > 0;
        return {
          meta,
          state: connected ? 'connected' : 'disconnected',
          activeMethod: connected ? 'local-auto' : undefined,
          detectedLocalModels: ollamaModels,
          defaultModel: cred?.defaultModel ?? ollamaModels[0] ?? meta.defaultModels[0],
          accountLabel: connected ? `${ollamaModels.length} modèle(s) local(aux)` : undefined,
        };
      }

      if (meta.id === 'lmstudio') {
        const connected = lmStudioModels.length > 0;
        return {
          meta,
          state: connected ? 'connected' : 'disconnected',
          activeMethod: connected ? 'local-auto' : undefined,
          detectedLocalModels: lmStudioModels,
          defaultModel: cred?.defaultModel ?? lmStudioModels[0] ?? meta.defaultModels[0],
          accountLabel: connected ? `${lmStudioModels.length} modèle(s) chargé(s)` : undefined,
        };
      }

      if (cred) {
        return {
          meta,
          state: 'connected',
          activeMethod: cred.method,
          accountLabel: cred.accountLabel ?? (cred.method === 'cli-bridge' ? `CLI ${cred.cliBinary}` : 'Connecté'),
          detectedCli,
          defaultModel: cred.defaultModel ?? meta.defaultModels[0],
        };
      }

      if (detectedCli) {
        return {
          meta,
          state: 'detected',
          detectedCli: true,
          defaultModel: meta.defaultModels[0],
        };
      }

      return {
        meta,
        state: 'disconnected',
        detectedCli: false,
        defaultModel: meta.defaultModels[0],
      };
    });
  }

  saveApiKey(providerId: ProviderId, apiKey: string, defaultModel?: string, baseUrl?: string): void {
    const meta = PROVIDER_CATALOG.find((p) => p.id === providerId);
    if (!meta) throw new Error(`Fournisseur inconnu: ${providerId}`);
    const trimmed = apiKey.trim();
    if (!trimmed) throw new Error('Clé API vide');

    const masked =
      trimmed.length > 8
        ? `${trimmed.slice(0, 4)}…${trimmed.slice(-4)}`
        : 'Clé enregistrée';

    this.vault.set({
      providerId,
      method: 'api-key',
      apiKey: trimmed,
      baseUrl,
      defaultModel: defaultModel ?? meta.defaultModels[0],
      accountLabel: `API (${masked})`,
      updatedAt: Date.now(),
    });
  }

  async enableCliBridge(providerId: ProviderId): Promise<void> {
    const meta = PROVIDER_CATALOG.find((p) => p.id === providerId);
    if (!meta?.cliBinary) {
      throw new Error(`Aucun pont CLI disponible pour ${providerId}`);
    }
    const available = await isCliAvailable(meta.cliBinary);
    if (!available) {
      throw new Error(`Le CLI "${meta.cliBinary}" n'est pas détecté dans le PATH.`);
    }
    this.vault.set({
      providerId,
      method: 'cli-bridge',
      cliBinary: meta.cliBinary,
      defaultModel: meta.defaultModels[0],
      accountLabel: `Abonnement via CLI (${meta.cliBinary})`,
      updatedAt: Date.now(),
    });
  }

  async startCopilotDeviceFlow(): Promise<DeviceFlowStart> {
    return startGithubDeviceFlow();
  }

  async pollCopilotDeviceFlow(deviceCode: string): Promise<{ status: 'pending' | 'complete' | 'expired'; error?: string }> {
    const result = await pollGithubDeviceFlow(deviceCode);
    if (result.status === 'complete' && result.accessToken) {
      this.vault.set({
        providerId: 'copilot',
        method: 'oauth',
        accessToken: result.accessToken,
        defaultModel: 'gpt-4o',
        accountLabel: 'GitHub OAuth connecté',
        updatedAt: Date.now(),
      });
      return { status: 'complete' };
    }
    return { status: result.status, error: result.error };
  }

  disconnect(providerId: ProviderId): void {
    this.vault.delete(providerId);
  }

  async testConnection(providerId: ProviderId): Promise<{ ok: boolean; message: string }> {
    const cred = this.vault.get(providerId);
    if (providerId === 'ollama') {
      const models = await detectOllamaModels();
      return models.length > 0
        ? { ok: true, message: `Ollama actif (${models.length} modèle(s))` }
        : { ok: false, message: 'Ollama non joignable sur 127.0.0.1:11434' };
    }
    if (providerId === 'lmstudio') {
      const models = await detectLmStudioModels();
      return models.length > 0
        ? { ok: true, message: `LM Studio actif (${models.length} modèle(s))` }
        : { ok: false, message: 'LM Studio non joignable sur 127.0.0.1:1234' };
    }
    if (!cred) {
      return { ok: false, message: 'Non connecté' };
    }
    if (cred.method === 'cli-bridge' && cred.cliBinary) {
      const ok = await isCliAvailable(cred.cliBinary);
      return ok
        ? { ok: true, message: `CLI "${cred.cliBinary}" prêt` }
        : { ok: false, message: `CLI "${cred.cliBinary}" introuvable` };
    }
    if (cred.method === 'oauth' && cred.accessToken) {
      return { ok: true, message: 'Token OAuth actif dans le coffre chiffré' };
    }
    if (cred.method === 'api-key' && cred.apiKey) {
      return { ok: true, message: 'Clé API enregistrée et chiffrée' };
    }
    return { ok: false, message: 'Configuration incomplète' };
  }
}
