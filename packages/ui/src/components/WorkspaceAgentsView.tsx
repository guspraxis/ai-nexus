import React, { useState } from 'react';
import {
  apiPost,
  type AgentIndication,
  type AgentPane,
  type FileLock,
  type ProviderStatus,
} from '../api';

interface Props {
  panes: AgentPane[];
  locks: FileLock[];
  indications: AgentIndication[];
  providers: ProviderStatus[];
  onRefresh: () => void;
}

export function WorkspaceAgentsView({
  panes,
  locks,
  indications,
  providers,
  onRefresh,
}: Props) {
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showHintModal, setShowHintModal] = useState<AgentPane | null>(null);
  const [showBusDrawer, setShowBusDrawer] = useState(false);

  // Add agent form state
  const [newTask, setNewTask] = useState('');
  const [newProvider, setNewProvider] = useState('claude');
  const [newModel, setNewModel] = useState('claude-sonnet-4-20250514');
  const [newScope, setNewScope] = useState('packages/*');
  const [newRole, setNewRole] = useState<'coder' | 'architect' | 'explorer' | 'reviewer'>('coder');

  // Hint form state
  const [hintTarget, setHintTarget] = useState('all');
  const [hintContent, setHintContent] = useState('');
  const [lockInput, setLockInput] = useState('');

  const handleSend = async (pane: AgentPane, e: React.FormEvent) => {
    e.preventDefault();
    const text = (inputs[pane.id] ?? '').trim();
    if (!text || sendingId === pane.id) return;
    setInputs((prev) => ({ ...prev, [pane.id]: '' }));
    setSendingId(pane.id);
    try {
      await apiPost('/api/panes/send', { paneId: pane.id, message: text });
      onRefresh();
    } finally {
      setSendingId(null);
    }
  };

  const handleAddAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiPost('/api/panes/add', {
      taskTitle: newTask.trim() || 'Nouvel agent',
      providerId: newProvider,
      model: newModel,
      role: newRole,
      ownedScope: newScope.trim() || '*',
    });
    setShowAddModal(false);
    setNewTask('');
    onRefresh();
  };

  const handleSendHint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!showHintModal || !hintContent.trim()) return;
    await apiPost('/api/bus/post', {
      fromAgentId: showHintModal.id,
      toAgentId: hintTarget,
      kind: 'handoff',
      content: hintContent.trim(),
    });
    setHintContent('');
    setShowHintModal(null);
    onRefresh();
  };

  const handleAcquireLock = async (paneId: string) => {
    if (!lockInput.trim()) return;
    const res = await apiPost<{ ok: boolean; conflict?: FileLock }>('/api/locks/acquire', {
      paneId,
      filePath: lockInput.trim(),
    });
    if (!res.ok && res.conflict) {
      alert(`Conflit évité ! Ce fichier est déjà verrouillé par ${res.conflict.agentName}.`);
    } else {
      setLockInput('');
      onRefresh();
    }
  };

  const handleReleaseLock = async (paneId: string, filePath: string) => {
    await apiPost('/api/locks/release', { paneId, filePath });
    onRefresh();
  };

  const selectedProviderMeta = providers.find((p) => p.meta.id === newProvider);
  const availableModels =
    selectedProviderMeta?.detectedLocalModels?.length
      ? selectedProviderMeta.detectedLocalModels
      : selectedProviderMeta?.meta.defaultModels ?? [newModel];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
      {/* Coordination Strip */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '6px 12px',
          background: '#171411',
          borderBottom: '1px solid var(--border)',
          fontSize: 12,
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span className="badge green">Anti-collision actif</span>
          <span className="muted">
            🔒 {locks.length} verrou(s) fichier · 💬 {indications.length} indication(s) inter-agents
          </span>
          {indications[0] && (
            <span style={{ color: '#e59238' }}>
              Dernière indication : <strong>{indications[0].fromAgentName} → {indications[0].toAgentLabel}</strong> : « {indications[0].content.slice(0, 70)} »
            </span>
          )}
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn sm" onClick={() => setShowBusDrawer((v) => !v)}>
            {showBusDrawer ? 'Masquer Bus' : `Bus & Verrous (${indications.length})`}
          </button>
          <button className="btn primary sm" onClick={() => setShowAddModal(true)}>
            + Ajouter un agent
          </button>
        </div>
      </div>

      {/* Collapsible Bus & Locks Panel */}
      {showBusDrawer && (
        <div
          style={{
            background: '#181512',
            borderBottom: '1px solid var(--border)',
            padding: '10px 14px',
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 14,
            maxHeight: 190,
            overflowY: 'auto',
          }}
        >
          <div>
            <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
              💬 Bus d'indications (persisté dans .ai-nexus/memory/agent-bus.md)
            </div>
            {indications.length === 0 ? (
              <div className="muted" style={{ fontSize: 12 }}>
                Aucune indication encore. Clique sur « 💬 Indication » dans un agent pour coordonner un handoff.
              </div>
            ) : (
              indications.slice(0, 8).map((i) => (
                <div key={i.id} style={{ fontSize: 12, marginBottom: 4 }}>
                  <span style={{ color: 'var(--accent)', fontWeight: 600 }}>
                    {i.fromAgentName} → {i.toAgentLabel}
                  </span>{' '}
                  : {i.content}
                </div>
              ))
            )}
          </div>
          <div>
            <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
              🔒 Verrous fichiers actifs (empêche 2 agents d'éditer le même fichier)
            </div>
            {locks.length === 0 ? (
              <div className="muted" style={{ fontSize: 12 }}>
                Aucun fichier verrouillé pour l'instant.
              </div>
            ) : (
              locks.map((l) => (
                <div
                  key={l.filePath}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    fontSize: 12,
                    marginBottom: 4,
                  }}
                >
                  <span>
                    <code>{l.filePath}</code> — <strong>{l.agentName}</strong>
                  </span>
                  <button
                    className="btn sm ghost"
                    onClick={() => handleReleaseLock(l.agentId, l.filePath)}
                  >
                    Libérer
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Parallel Split-Pane Agents */}
      <div className="split-grid">
        {panes.map((pane) => {
          const isWorking = sendingId === pane.id || pane.status === 'working';
          return (
            <div className={`agent-pane ${isWorking ? 'working' : ''}`} key={pane.id}>
              <div className="pane-header">
                <div className="pane-title">
                  <span style={{ color: 'var(--accent)' }}>&gt;_</span>
                  <span className="muted">{pane.name}</span>
                  <strong>{pane.taskTitle}</strong>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <span
                    className={`badge ${
                      isWorking
                        ? 'amber'
                        : pane.status === 'done'
                          ? 'green'
                          : pane.status === 'error'
                            ? 'red'
                            : 'muted'
                    }`}
                  >
                    {isWorking
                      ? 'En cours…'
                      : pane.status === 'done'
                        ? '✓ Terminé'
                        : pane.status === 'paused'
                          ? 'En pause'
                          : 'Prêt'}
                  </span>
                  <button
                    className="btn ghost sm"
                    title="Envoyer une indication à un autre agent"
                    onClick={() => {
                      setShowHintModal(pane);
                      setHintTarget('all');
                    }}
                  >
                    💬
                  </button>
                  <button
                    className="btn ghost sm"
                    title="Fermer cet agent"
                    onClick={async () => {
                      await apiPost('/api/panes/remove', { paneId: pane.id });
                      onRefresh();
                    }}
                  >
                    ✕
                  </button>
                </div>
              </div>

              <div className="pane-body">
                {pane.messages.map((m, idx) => (
                  <div key={idx} className={`pane-msg ${m.role} selectable`}>
                    {m.role === 'user' ? `> ${m.content}` : `• ${m.content}`}
                  </div>
                ))}
                {isWorking && (
                  <div className="pane-msg assistant" style={{ color: 'var(--accent)' }}>
                    * Réflexion via {pane.providerId}/{pane.model} (Graphe AST + Bus)…
                  </div>
                )}
                <div className="pane-recap">
                  ※ recap: {pane.recap}
                  {pane.tokensSaved > 0 && ` · -${pane.tokensSaved} tokens économisés`}
                </div>
              </div>

              <div className="pane-footer">
                <form className="pane-input-row" onSubmit={(e) => handleSend(pane, e)}>
                  <span style={{ color: 'var(--accent)', fontFamily: 'var(--mono)' }}>&gt;</span>
                  <input
                    placeholder="Donne une tâche à cet agent…"
                    value={inputs[pane.id] ?? ''}
                    onChange={(e) =>
                      setInputs((prev) => ({ ...prev, [pane.id]: e.target.value }))
                    }
                  />
                  <button className="btn sm" type="submit" disabled={isWorking}>
                    Envoyer
                  </button>
                </form>

                <div className="pane-status-line">
                  <span
                    style={{
                      color: pane.bypassPermissions ? '#f87171' : '#a8a29e',
                      cursor: 'pointer',
                    }}
                    onClick={async () => {
                      await apiPost('/api/panes/bypass', { paneId: pane.id });
                      onRefresh();
                    }}
                  >
                    ▶▶ {pane.bypassPermissions ? 'auto-apply on' : `périmètre: ${pane.ownedScope}`}
                  </span>
                  <span>
                    {pane.lockedFiles.length > 0 ? `🔒 ${pane.lockedFiles.length} verrou` : pane.model}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Add Parallel Agent Modal */}
      {showAddModal && (
        <div className="modal-backdrop" onClick={() => setShowAddModal(false)}>
          <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={handleAddAgent}>
            <h3>+ Ajouter un agent en parallèle</h3>
            <p className="muted">
              Attribue-lui un périmètre précis pour qu'il travaille en parallèle sans marcher sur les autres agents.
            </p>
            <div>
              <label className="muted">Nom de la tâche</label>
              <input
                className="input"
                required
                placeholder="Ex: Refactor API Auth / Tests unitaires / UI Graphe"
                value={newTask}
                onChange={(e) => setNewTask(e.target.value)}
              />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div>
                <label className="muted">Fournisseur IA</label>
                <select
                  className="select"
                  value={newProvider}
                  onChange={(e) => {
                    const pid = e.target.value;
                    setNewProvider(pid);
                    const p = providers.find((x) => x.meta.id === pid);
                    setNewModel(p?.defaultModel ?? p?.meta.defaultModels[0] ?? '');
                  }}
                >
                  {providers.map((p) => (
                    <option key={p.meta.id} value={p.meta.id}>
                      {p.meta.name} {p.state === 'connected' ? '✓' : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="muted">Modèle</label>
                <select
                  className="select"
                  value={newModel}
                  onChange={(e) => setNewModel(e.target.value)}
                >
                  {availableModels.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div>
                <label className="muted">Rôle</label>
                <select
                  className="select"
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as typeof newRole)}
                >
                  <option value="coder">Codeur</option>
                  <option value="architect">Architecte (/plan)</option>
                  <option value="explorer">Explorateur</option>
                  <option value="reviewer">Reviewer (/review)</option>
                </select>
              </div>
              <div>
                <label className="muted">Périmètre fichiers (anti-collision)</label>
                <input
                  className="input"
                  placeholder="ex: packages/ui/*"
                  value={newScope}
                  onChange={(e) => setNewScope(e.target.value)}
                />
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn" onClick={() => setShowAddModal(false)}>
                Annuler
              </button>
              <button type="submit" className="btn primary">
                Lancer l'agent
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Inter-Agent Indication & File Lock Modal */}
      {showHintModal && (
        <div className="modal-backdrop" onClick={() => setShowHintModal(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>Coordination depuis {showHintModal.name}</h3>
            <form onSubmit={handleSendHint} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <label className="muted">Destinataire de l'indication</label>
              <select
                className="select"
                value={hintTarget}
                onChange={(e) => setHintTarget(e.target.value)}
              >
                <option value="all">@tous les agents parallèles</option>
                {panes
                  .filter((p) => p.id !== showHintModal.id)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.taskTitle})
                    </option>
                  ))}
              </select>
              <textarea
                className="textarea"
                rows={3}
                required
                placeholder="Ex: J'ai renommé UserConfig en AccountConfig dans types.ts, utilise le nouveau type."
                value={hintContent}
                onChange={(e) => setHintContent(e.target.value)}
              />
              <button type="submit" className="btn primary">
                Envoyer l'indication au Bus
              </button>
            </form>

            <hr style={{ border: 'none', borderTop: '1px solid var(--border)' }} />

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <label className="muted">🔒 Verrouiller un fichier pour cet agent</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="input"
                  placeholder="ex: packages/core/src/agent.ts"
                  value={lockInput}
                  onChange={(e) => setLockInput(e.target.value)}
                />
                <button
                  type="button"
                  className="btn"
                  onClick={() => handleAcquireLock(showHintModal.id)}
                >
                  Verrouiller
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
