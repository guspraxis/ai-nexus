import React, { useState } from 'react';
import { apiPost, type ProviderStatus } from '../api';

interface Props {
  providers: ProviderStatus[];
  onRefresh: () => void;
}

export function AuthHubView({ providers, onRefresh }: Props) {
  const [apiModal, setApiModal] = useState<ProviderStatus | null>(null);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [modelInput, setModelInput] = useState('');
  const [deviceModal, setDeviceModal] = useState<{
    deviceCode: string;
    userCode: string;
    verificationUri: string;
  } | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleSaveApiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiModal) return;
    setBusyId(apiModal.meta.id);
    try {
      await apiPost('/api/auth/apikey', {
        providerId: apiModal.meta.id,
        apiKey: apiKeyInput,
        defaultModel: modelInput || apiModal.meta.defaultModels[0],
      });
      setApiModal(null);
      setApiKeyInput('');
      setFeedback(`${apiModal.meta.name} connecté et chiffré dans ton coffre local.`);
      onRefresh();
    } catch (err) {
      setFeedback(`Erreur: ${(err as Error).message}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleCliBridge = async (providerId: string, name: string) => {
    setBusyId(providerId);
    try {
      await apiPost('/api/auth/cli-bridge', { providerId });
      setFeedback(`Pont abonnement CLI activé pour ${name}.`);
      onRefresh();
    } catch (err) {
      setFeedback(`Erreur: ${(err as Error).message}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleStartCopilotOAuth = async () => {
    setBusyId('copilot');
    try {
      const flow = await apiPost<{
        deviceCode: string;
        userCode: string;
        verificationUri: string;
      }>('/api/auth/oauth/copilot/start');
      setDeviceModal(flow);
      window.open(flow.verificationUri, '_blank', 'noopener');
    } catch (err) {
      setFeedback(`Erreur OAuth GitHub: ${(err as Error).message}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleCheckCopilotOAuth = async () => {
    if (!deviceModal) return;
    setBusyId('copilot');
    try {
      const res = await apiPost<{ status: string; error?: string }>(
        '/api/auth/oauth/copilot/poll',
        { deviceCode: deviceModal.deviceCode },
      );
      if (res.status === 'complete') {
        setDeviceModal(null);
        setFeedback('GitHub Copilot connecté avec succès via OAuth !');
        onRefresh();
      } else if (res.status === 'pending') {
        setFeedback('En attente de validation sur github.com/login/device…');
      } else {
        setFeedback(res.error ?? 'Code expiré, relance la connexion.');
        setDeviceModal(null);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDisconnect = async (providerId: string) => {
    await apiPost('/api/auth/disconnect', { providerId });
    onRefresh();
  };

  const handleTest = async (providerId: string) => {
    const res = await apiPost<{ ok: boolean; message: string }>('/api/auth/test', { providerId });
    setFeedback(`${res.ok ? '✅' : '⚠️'} ${res.message}`);
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Auth Hub — Connecte tes abonnements IA</h2>
          <p>
            Connexion 1-clic via OAuth, pont automatique vers tes CLI déjà connectés, détection Ollama/LM Studio et coffre-fort chiffré AES-256.
          </p>
        </div>
        <button className="btn" onClick={onRefresh}>
          Actualiser la détection
        </button>
      </div>

      {feedback && (
        <div
          className="card"
          style={{
            marginBottom: 18,
            padding: '12px 16px',
            borderColor: 'rgba(124,108,246,0.5)',
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span>{feedback}</span>
          <button className="btn" onClick={() => setFeedback(null)}>
            OK
          </button>
        </div>
      )}

      <div className="grid-cards">
        {providers.map((p) => {
          const isBusy = busyId === p.meta.id;
          return (
            <div className="card" key={p.meta.id}>
              <div className="card-top">
                <div className="provider-title">
                  <span className="dot" style={{ background: p.meta.accentColor }} />
                  {p.meta.name}
                </div>
                <span className={`badge ${p.state}`}>
                  {p.state === 'connected'
                    ? 'Connecté'
                    : p.state === 'detected'
                      ? 'CLI détecté'
                      : 'Non connecté'}
                </span>
              </div>

              <p className="muted">{p.meta.tagline}</p>

              {p.accountLabel && (
                <div style={{ fontSize: 12, color: '#cbd5e1' }}>
                  Compte actif : <strong>{p.accountLabel}</strong>
                  {p.defaultModel && <> · Modèle : <code>{p.defaultModel}</code></>}
                </div>
              )}

              <div className="btn-row">
                {p.meta.id === 'copilot' && p.state !== 'connected' && (
                  <button
                    className="btn primary"
                    disabled={isBusy}
                    onClick={handleStartCopilotOAuth}
                  >
                    Connexion GitHub 1-clic
                  </button>
                )}

                {p.detectedCli && p.state !== 'connected' && p.meta.cliBinary && (
                  <button
                    className="btn primary"
                    disabled={isBusy}
                    onClick={() => handleCliBridge(p.meta.id, p.meta.name)}
                  >
                    Activer CLI ({p.meta.cliBinary})
                  </button>
                )}

                {p.meta.supportedMethods.includes('api-key') && (
                  <button
                    className={p.state === 'connected' ? 'btn' : 'btn primary'}
                    onClick={() => {
                      setApiModal(p);
                      setModelInput(p.defaultModel ?? p.meta.defaultModels[0] ?? '');
                    }}
                  >
                    {p.state === 'connected' ? 'Modifier clé' : 'Connecter Clé API'}
                  </button>
                )}

                {p.state === 'connected' && (
                  <>
                    <button className="btn" onClick={() => handleTest(p.meta.id)}>
                      Tester
                    </button>
                    {p.activeMethod !== 'local-auto' && (
                      <button
                        className="btn danger"
                        onClick={() => handleDisconnect(p.meta.id)}
                      >
                        Déconnecter
                      </button>
                    )}
                  </>
                )}

                {p.meta.supportedMethods.includes('local-auto') && p.state !== 'connected' && (
                  <span className="muted" style={{ fontSize: 12 }}>
                    Lance {p.meta.name} sur ton PC puis clique sur Actualiser.
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {apiModal && (
        <div className="modal-backdrop" onClick={() => setApiModal(null)}>
          <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={handleSaveApiKey}>
            <h3>Connecter {apiModal.meta.name}</h3>
            <p className="muted">
              Ta clé est chiffrée localement dans <code>~/.ai-nexus/vault.enc</code> (AES-256-GCM).
            </p>
            {apiModal.meta.apiKeyUrl && (
              <a
                href={apiModal.meta.apiKeyUrl}
                target="_blank"
                rel="noreferrer"
                style={{ color: '#818cf8', fontSize: 13 }}
              >
                Ouvrir la page officielle pour récupérer ta clé ↗
              </a>
            )}
            <div>
              <label className="muted">Clé API</label>
              <input
                className="input"
                type="password"
                required
                placeholder="sk-..."
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
              />
            </div>
            <div>
              <label className="muted">Modèle par défaut</label>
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
            </div>
            <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn" onClick={() => setApiModal(null)}>
                Annuler
              </button>
              <button type="submit" className="btn primary">
                Enregistrer & Connecter
              </button>
            </div>
          </form>
        </div>
      )}

      {deviceModal && (
        <div className="modal-backdrop" onClick={() => setDeviceModal(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>Connexion GitHub Copilot (1 clic)</h3>
            <p className="muted">
              Entre ce code sur GitHub puis clique sur « J'ai validé » :
            </p>
            <div className="device-code">{deviceModal.userCode}</div>
            <div className="btn-row" style={{ justifyContent: 'space-between' }}>
              <a
                className="btn"
                href={deviceModal.verificationUri}
                target="_blank"
                rel="noreferrer"
                style={{ textDecoration: 'none' }}
              >
                Ouvrir GitHub ↗
              </a>
              <button className="btn primary" onClick={handleCheckCopilotOAuth}>
                J'ai validé
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
