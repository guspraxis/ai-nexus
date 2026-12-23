import React, { useState } from 'react';
import {
  apiPost,
  type CliToolStatus,
  type McpServerEntry,
  type ProviderStatus,
  type RouterRule,
  type SkillDefinition,
  type TokenStats,
} from '../api';
import { SkillsView } from './SkillsView';

interface Props {
  providers: ProviderStatus[];
  cliTools: CliToolStatus[];
  mcpServers: McpServerEntry[];
  skills: SkillDefinition[];
  router: RouterRule[];
  stats: TokenStats | null;
  onRefresh: () => void;
}

type SettingsTab = 'agents' | 'cli' | 'mcp' | 'skills';

export function SettingsView({
  providers,
  cliTools,
  mcpServers,
  skills,
  router,
  stats,
  onRefresh,
}: Props) {
  const [section, setSection] = useState<SettingsTab>('agents');
  const [apiModal, setApiModal] = useState<ProviderStatus | null>(null);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [modelInput, setModelInput] = useState('');
  const [deviceModal, setDeviceModal] = useState<{
    deviceCode: string;
    userCode: string;
    verificationUri: string;
  } | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // MCP form
  const [mcpName, setMcpName] = useState('');
  const [mcpEndpoint, setMcpEndpoint] = useState('');
  const [mcpToken, setMcpToken] = useState('');

  const handleSaveApiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiModal) return;
    await apiPost('/api/auth/apikey', {
      providerId: apiModal.meta.id,
      apiKey: apiKeyInput,
      defaultModel: modelInput || apiModal.meta.defaultModels[0],
    });
    setApiModal(null);
    setApiKeyInput('');
    setFeedback(`${apiModal.meta.name} connecté et chiffré.`);
    onRefresh();
  };

  const handleCliBridge = async (providerId: string, name: string) => {
    await apiPost('/api/auth/cli-bridge', { providerId });
    setFeedback(`Abonnement CLI activé pour ${name}.`);
    onRefresh();
  };

  const handleStartCopilot = async () => {
    const flow = await apiPost<{
      deviceCode: string;
      userCode: string;
      verificationUri: string;
    }>('/api/auth/oauth/copilot/start');
    setDeviceModal(flow);
    window.open(flow.verificationUri, '_blank', 'noopener');
  };

  const handlePollCopilot = async () => {
    if (!deviceModal) return;
    const res = await apiPost<{ status: string; error?: string }>(
      '/api/auth/oauth/copilot/poll',
      { deviceCode: deviceModal.deviceCode },
    );
    if (res.status === 'complete') {
      setDeviceModal(null);
      setFeedback('GitHub Copilot connecté !');
      onRefresh();
    } else {
      setFeedback(res.error ?? 'En attente de validation sur GitHub…');
    }
  };

  const handleAddMcp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mcpName.trim() || !mcpEndpoint.trim()) return;
    await apiPost('/api/mcp/add', {
      name: mcpName.trim(),
      endpoint: mcpEndpoint.trim(),
      token: mcpToken.trim() || undefined,
    });
    setMcpName('');
    setMcpEndpoint('');
    setMcpToken('');
    onRefresh();
  };

  return (
    <div className="settings-shell">
      <aside className="settings-sidebar">
        <div style={{ fontWeight: 700, fontSize: 16, padding: '4px 10px 8px' }}>Paramètres</div>
        <div className="settings-section-label">Connexions</div>
        <button
          className={`settings-nav-btn ${section === 'agents' ? 'active' : ''}`}
          onClick={() => setSection('agents')}
        >
          ⚡ Agents et outils
        </button>
        <button
          className={`settings-nav-btn ${section === 'cli' ? 'active' : ''}`}
          onClick={() => setSection('cli')}
        >
          &gt;_ Outils CLI ({cliTools.filter((t) => t.installed).length}/{cliTools.length})
        </button>
        <button
          className={`settings-nav-btn ${section === 'mcp' ? 'active' : ''}`}
          onClick={() => setSection('mcp')}
        >
          🔌 Serveurs MCP ({mcpServers.length})
        </button>

        <div className="settings-section-label">Boost & Tokens</div>
        <button
          className={`settings-nav-btn ${section === 'skills' ? 'active' : ''}`}
          onClick={() => setSection('skills')}
        >
          ✨ Skills, Mods & Router
        </button>
      </aside>

      <div className="settings-content">
        {feedback && (
          <div
            className="provider-row"
            style={{
              borderColor: 'var(--accent)',
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <span>{feedback}</span>
            <button className="btn sm" onClick={() => setFeedback(null)}>
              OK
            </button>
          </div>
        )}

        {section === 'agents' && (
          <div>
            <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 4 }}>Agents et outils</h2>
            <p className="muted" style={{ marginBottom: 20 }}>
              Chaque agent utilise ton propre compte IA (abonnement officiel CLI, OAuth ou clé API chiffrée en local).
            </p>

            {providers.map((p) => (
              <div className="provider-row" key={p.meta.id}>
                <div className="provider-row-top">
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
                      <span className="dot" style={{ background: p.meta.accentColor }} />
                      {p.meta.name}
                    </div>
                    <div className="muted" style={{ fontSize: 12.5, marginTop: 2 }}>
                      {p.meta.tagline}
                    </div>
                    {p.accountLabel && (
                      <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                        Actif : <strong>{p.accountLabel}</strong>
                        {p.defaultModel && <> · Modèle : <code>{p.defaultModel}</code></>}
                      </div>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                    {p.state === 'connected' ? (
                      <>
                        <span className="badge green">✓ Connecté</span>
                        {p.activeMethod !== 'local-auto' && (
                          <button
                            className="btn sm ghost"
                            onClick={async () => {
                              await apiPost('/api/auth/disconnect', { providerId: p.meta.id });
                              onRefresh();
                            }}
                          >
                            Déconnecter
                          </button>
                        )}
                      </>
                    ) : (
                      <span className="badge muted">
                        {p.detectedCli ? 'CLI détecté' : 'Non connecté'}
                      </span>
                    )}

                    {p.meta.id === 'copilot' && p.state !== 'connected' && (
                      <button className="btn primary sm" onClick={handleStartCopilot}>
                        OAuth GitHub
                      </button>
                    )}

                    {p.detectedCli && p.state !== 'connected' && p.meta.cliBinary && (
                      <button
                        className="btn primary sm"
                        onClick={() => handleCliBridge(p.meta.id, p.meta.name)}
                      >
                        Activer CLI ({p.meta.cliBinary})
                      </button>
                    )}

                    {p.meta.supportedMethods.includes('api-key') && (
                      <button
                        className="btn sm"
                        onClick={() => {
                          setApiModal(p);
                          setModelInput(p.defaultModel ?? p.meta.defaultModels[0] ?? '');
                        }}
                      >
                        {p.state === 'connected' ? 'Se reconnecter' : 'Clé API'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {section === 'cli' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div>
                <h2 style={{ fontSize: 22, fontWeight: 700 }}>Configuration des outils CLI</h2>
                <p className="muted">Détection automatique des agents CLI installés sur ton PC.</p>
              </div>
              <button className="btn sm" onClick={onRefresh}>
                Actualiser
              </button>
            </div>

            {cliTools.map((t) => (
              <div className="cli-row" key={t.id}>
                <div>
                  <strong>{t.name}</strong>{' '}
                  <span className="muted">
                    ({t.binary}) {t.version ?? ''}
                  </span>
                </div>
                <span className={`badge ${t.installed ? 'green' : 'muted'}`}>
                  {t.installed ? '✓ Installé' : 'Non installé'}
                </span>
              </div>
            ))}
          </div>
        )}

        {section === 'mcp' && (
          <div>
            <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 4 }}>MCP Gateway — Mes serveurs MCP</h2>
            <p className="muted" style={{ marginBottom: 18 }}>
              Connecte un serveur MCP une seule fois ici : tous tes agents parallèles y auront accès, quelle que soit leur IA.
            </p>

            <form className="provider-row" onSubmit={handleAddMcp}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 10 }}>
                <div>
                  <label className="muted">Nom</label>
                  <input
                    className="input"
                    required
                    placeholder="Ex: Obsidian / GitHub / Postgres"
                    value={mcpName}
                    onChange={(e) => setMcpName(e.target.value)}
                  />
                </div>
                <div>
                  <label className="muted">Adresse ou commande</label>
                  <input
                    className="input"
                    required
                    placeholder="http://127.0.0.1:27201/mcp ou npx -y ..."
                    value={mcpEndpoint}
                    onChange={(e) => setMcpEndpoint(e.target.value)}
                  />
                </div>
              </div>
              <div>
                <label className="muted">Jeton (facultatif)</label>
                <input
                  className="input"
                  type="password"
                  placeholder="Bearer token…"
                  value={mcpToken}
                  onChange={(e) => setMcpToken(e.target.value)}
                />
              </div>
              <div>
                <button type="submit" className="btn primary">
                  🔌 Connecter le serveur MCP
                </button>
              </div>
            </form>

            {mcpServers.map((s) => (
              <div className="cli-row" key={s.id}>
                <div>
                  <strong>{s.name}</strong> <span className="muted">{s.endpoint}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className="badge green">✓ Synchronisé</span>
                  <button
                    className="btn sm ghost"
                    onClick={async () => {
                      await apiPost('/api/mcp/remove', { id: s.id });
                      onRefresh();
                    }}
                  >
                    Retirer
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {section === 'skills' && (
          <SkillsView
            skills={skills}
            router={router}
            providers={providers}
            stats={stats}
            onRefresh={onRefresh}
          />
        )}
      </div>

      {apiModal && (
        <div className="modal-backdrop" onClick={() => setApiModal(null)}>
          <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={handleSaveApiKey}>
            <h3>Connecter {apiModal.meta.name}</h3>
            {apiModal.meta.apiKeyUrl && (
              <a
                href={apiModal.meta.apiKeyUrl}
                target="_blank"
                rel="noreferrer"
                style={{ color: 'var(--accent)', fontSize: 13 }}
              >
                Récupérer ta clé API officielle ↗
              </a>
            )}
            <input
              className="input"
              type="password"
              required
              placeholder="Clé API..."
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
            />
            <select
              className="select"
              value={modelInput}
              onChange={(e) => setModelInput(e.target.value)}
            >
              {apiModal.meta.defaultModels.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn" onClick={() => setApiModal(null)}>
                Annuler
              </button>
              <button type="submit" className="btn primary">
                Connecter
              </button>
            </div>
          </form>
        </div>
      )}

      {deviceModal && (
        <div className="modal-backdrop" onClick={() => setDeviceModal(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>Connexion GitHub Copilot</h3>
            <div className="device-code">{deviceModal.userCode}</div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <a className="btn" href={deviceModal.verificationUri} target="_blank" rel="noreferrer">
                Ouvrir GitHub ↗
              </a>
              <button className="btn primary" onClick={handlePollCopilot}>
                J'ai validé
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
