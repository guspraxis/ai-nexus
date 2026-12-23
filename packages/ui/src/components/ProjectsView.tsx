import React, { useState } from 'react';
import { apiPost, type ProjectEntry } from '../api';

interface Props {
  projects: ProjectEntry[];
  onSelectProject: (projectId: string) => void;
  onRefresh: () => void;
}

export function ProjectsView({ projects, onSelectProject, onRefresh }: Props) {
  const [showModal, setShowModal] = useState(false);
  const [folderPath, setFolderPath] = useState('');
  const [projectName, setProjectName] = useState('');

  const handleBrowseNative = async () => {
    if (window.nexusDesktop?.pickFolder) {
      const picked = await window.nexusDesktop.pickFolder();
      if (picked) {
        setFolderPath(picked);
        if (!projectName) {
          const base = picked.split(/[\\/]/).filter(Boolean).pop() ?? '';
          setProjectName(base);
        }
      }
    }
  };

  const handleOpenProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!folderPath.trim()) return;
    const res = await apiPost<{ project: ProjectEntry }>('/api/projects/open', {
      path: folderPath.trim(),
      name: projectName.trim() || undefined,
    });
    setShowModal(false);
    setFolderPath('');
    setProjectName('');
    onRefresh();
    onSelectProject(res.project.id);
  };

  return (
    <div className="scroll-page">
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 22,
        }}
      >
        <div>
          <h2 style={{ fontSize: 22, fontWeight: 700 }}>Projets</h2>
          <p className="muted">
            Ouvre un projet pour lancer plusieurs agents IA en parallèle avec Graphe AST et Bus d'indications.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn" onClick={onRefresh}>
            Actualiser
          </button>
          <button className="btn primary" onClick={() => setShowModal(true)}>
            + Nouveau projet / Dossier
          </button>
        </div>
      </div>

      <div className="grid-projects">
        {projects.map((p) => (
          <div
            key={p.id}
            className="card"
            style={{
              cursor: 'pointer',
              borderColor: p.isActive ? 'rgba(229, 146, 56, 0.5)' : undefined,
            }}
            onClick={() => onSelectProject(p.id)}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 10,
                  background: p.color,
                  color: '#141210',
                  display: 'grid',
                  placeItems: 'center',
                  fontWeight: 800,
                  fontSize: 15,
                  flexShrink: 0,
                }}
              >
                {p.name.slice(0, 2).toUpperCase()}
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{p.name}</div>
                <div
                  className="muted"
                  style={{
                    fontSize: 11.5,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {p.path}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
              <span className="badge green">
                {p.agentCount ?? 0} agent(s) {(p.workingCount ?? 0) > 0 ? '· en cours' : '· prêts'}
              </span>
              <span style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 500 }}>
                Ouvrir ici →
              </span>
            </div>
          </div>
        ))}
      </div>

      {showModal && (
        <div className="modal-backdrop" onClick={() => setShowModal(false)}>
          <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={handleOpenProject}>
            <h3>Ouvrir ou créer un projet local</h3>
            <p className="muted">
              Indique le chemin d'un dossier existant ou d'un nouveau projet. L'indexation AST démarre automatiquement.
            </p>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                className="input"
                required
                placeholder="C:\Users\...\mon-projet"
                value={folderPath}
                onChange={(e) => setFolderPath(e.target.value)}
              />
              {window.nexusDesktop?.pickFolder && (
                <button type="button" className="btn" onClick={handleBrowseNative}>
                  Parcourir
                </button>
              )}
            </div>
            <input
              className="input"
              placeholder="Nom affiché (facultatif)"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn" onClick={() => setShowModal(false)}>
                Annuler
              </button>
              <button type="submit" className="btn primary">
                Ouvrir le projet
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
