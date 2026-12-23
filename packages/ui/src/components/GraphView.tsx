import React, { useEffect, useRef, useState } from 'react';
import { apiPost, type GraphNode, type MemoryNote, type ProjectGraph } from '../api';

interface Props {
  graph: ProjectGraph | null;
  notes: MemoryNote[];
  onRefresh: () => void;
}

interface SimNode extends GraphNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export function GraphView({ graph, notes, onRefresh }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [search, setSearch] = useState('');
  const [selectedNode, setSelectedNode] = useState<GraphNode | null>(null);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteContent, setNoteContent] = useState('');
  const [newNoteName, setNewNoteName] = useState('');
  const [saving, setSaving] = useState(false);

  const simNodesRef = useRef<SimNode[]>([]);

  useEffect(() => {
    if (!graph || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = (canvas.width = canvas.parentElement?.clientWidth ?? 800);
    const height = (canvas.height = canvas.parentElement?.clientHeight ?? 600);

    const cx = width / 2;
    const cy = height / 2;

    const simNodes: SimNode[] = graph.nodes.map((n, i) => {
      const angle = (i / Math.max(1, graph.nodes.length)) * Math.PI * 2;
      const radius = n.kind === 'memory' ? 90 : 180 + (i % 5) * 28;
      return {
        ...n,
        x: cx + Math.cos(angle) * radius,
        y: cy + Math.sin(angle) * radius,
        vx: 0,
        vy: 0,
      };
    });
    simNodesRef.current = simNodes;

    const nodeMap = new Map(simNodes.map((n) => [n.id, n]));
    let animId = 0;
    let tick = 0;

    const step = () => {
      tick++;
      // Gentle force simulation for first 140 frames
      if (tick < 140) {
        for (let i = 0; i < simNodes.length; i++) {
          const a = simNodes[i];
          a.vx += (cx - a.x) * 0.002;
          a.vy += (cy - a.y) * 0.002;
          for (let j = i + 1; j < simNodes.length; j++) {
            const b = simNodes[j];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const distSq = dx * dx + dy * dy + 0.01;
            const force = 900 / distSq;
            const dist = Math.sqrt(distSq);
            const fx = (dx / dist) * force;
            const fy = (dy / dist) * force;
            a.vx -= fx;
            a.vy -= fy;
            b.vx += fx;
            b.vy += fy;
          }
        }
        for (const edge of graph.edges) {
          const s = nodeMap.get(edge.source);
          const t = nodeMap.get(edge.target);
          if (!s || !t) continue;
          const dx = t.x - s.x;
          const dy = t.y - s.y;
          const dist = Math.sqrt(dx * dx + dy * dy) || 1;
          const pull = (dist - 110) * 0.012;
          const fx = (dx / dist) * pull;
          const fy = (dy / dist) * pull;
          s.vx += fx;
          s.vy += fy;
          t.vx -= fx;
          t.vy -= fy;
        }
        for (const n of simNodes) {
          n.vx *= 0.85;
          n.vy *= 0.85;
          n.x = Math.max(30, Math.min(width - 30, n.x + n.vx));
          n.y = Math.max(55, Math.min(height - 30, n.y + n.vy));
        }
      }

      ctx.clearRect(0, 0, width, height);

      // Draw edges
      for (const edge of graph.edges) {
        const s = nodeMap.get(edge.source);
        const t = nodeMap.get(edge.target);
        if (!s || !t) continue;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(t.x, t.y);
        ctx.strokeStyle =
          edge.kind === 'wikilink' || edge.kind === 'documents'
            ? 'rgba(168, 85, 247, 0.45)'
            : 'rgba(100, 116, 139, 0.35)';
        ctx.lineWidth = edge.kind === 'wikilink' ? 1.8 : 1;
        ctx.stroke();
      }

      // Draw nodes
      const q = search.trim().toLowerCase();
      for (const n of simNodes) {
        const matches = !q || n.id.toLowerCase().includes(q) || n.label.toLowerCase().includes(q);
        const isSelected = selectedNode?.id === n.id;
        const r = Math.min(18, 6 + n.degree * 1.4 + (n.kind === 'memory' ? 3 : 0));

        ctx.beginPath();
        ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
        ctx.fillStyle =
          n.kind === 'memory'
            ? matches
              ? '#a855f7'
              : 'rgba(168,85,247,0.2)'
            : matches
              ? '#3b82f6'
              : 'rgba(59,130,246,0.2)';
        ctx.fill();

        if (isSelected) {
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }

        if (matches || isSelected) {
          ctx.font = '11px Inter, system-ui, sans-serif';
          ctx.fillStyle = isSelected ? '#ffffff' : '#cbd5e1';
          ctx.fillText(n.label, n.x + r + 5, n.y + 4);
        }
      }

      animId = requestAnimationFrame(step);
    };

    animId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(animId);
  }, [graph, search, selectedNode]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const hit = simNodesRef.current.find((n) => Math.hypot(n.x - x, n.y - y) <= 18);
    if (hit) {
      setSelectedNode(hit);
      if (hit.kind === 'memory') {
        const noteId = hit.id.replace(/^memory:/, '');
        const found = notes.find((m) => m.id === noteId);
        if (found) {
          setEditingNoteId(found.id);
          setNoteContent(found.content);
        }
      } else {
        setEditingNoteId(null);
      }
    }
  };

  const handleReindex = async () => {
    await apiPost('/api/graph/reindex');
    onRefresh();
  };

  const handleSaveNote = async () => {
    if (!editingNoteId) return;
    setSaving(true);
    try {
      await apiPost('/api/memory/save', { id: editingNoteId, content: noteContent });
      onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleCreateNote = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newNoteName.trim().replace(/\.md$/i, '');
    if (!clean) return;
    await apiPost('/api/memory/save', {
      id: clean,
      content: `# ${clean}\n\nRelié à [[overview]].\n\n## Notes\n- `,
    });
    setNewNoteName('');
    setEditingNoteId(clean);
    setNoteContent(`# ${clean}\n\nRelié à [[overview]].\n\n## Notes\n- `);
    onRefresh();
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Graphe & Mémoire .md (100 % intégré)</h2>
          <p>
            {graph
              ? `${graph.stats.fileCount} fichiers · ${graph.stats.symbolCount} symboles AST · ${graph.stats.memoryNoteCount} notes .md · ${graph.stats.edgeCount} liens (0 token d'indexation)`
              : 'Chargement du graphe…'}
          </p>
        </div>
        <button className="btn primary" onClick={handleReindex}>
          Réindexer le projet (AST)
        </button>
      </div>

      <div className="graph-shell">
        <div className="graph-canvas-wrap">
          <div className="graph-overlay">
            <input
              className="input"
              style={{ maxWidth: 260, background: 'rgba(11,13,18,0.85)' }}
              placeholder="Filtrer un fichier, symbole ou note…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 12 }}>
              <span>
                <span className="dot" style={{ display: 'inline-block', background: '#3b82f6', marginRight: 5 }} />
                Code (AST)
              </span>
              <span>
                <span className="dot" style={{ display: 'inline-block', background: '#a855f7', marginRight: 5 }} />
                Mémoire .md
              </span>
            </div>
          </div>
          <canvas
            ref={canvasRef}
            onClick={handleCanvasClick}
            style={{ width: '100%', height: '100%', cursor: 'pointer' }}
          />
        </div>

        <div className="graph-inspector">
          <h3>Notes Mémoire (.ai-nexus/memory)</h3>
          <form onSubmit={handleCreateNote} style={{ display: 'flex', gap: 8 }}>
            <input
              className="input"
              placeholder="Nouvelle note (ex: auth-flow)"
              value={newNoteName}
              onChange={(e) => setNewNoteName(e.target.value)}
            />
            <button type="submit" className="btn">
              + Note
            </button>
          </form>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {notes.map((n) => (
              <button
                key={n.id}
                className={editingNoteId === n.id ? 'btn primary' : 'btn'}
                style={{ padding: '5px 10px', fontSize: 12 }}
                onClick={() => {
                  setEditingNoteId(n.id);
                  setNoteContent(n.content);
                }}
              >
                [[{n.id}]]
              </button>
            ))}
          </div>

          {editingNoteId ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
              <div style={{ fontSize: 12, color: '#a78bfa' }}>
                Édition de <code>.ai-nexus/memory/{editingNoteId}.md</code>
              </div>
              <textarea
                className="textarea"
                style={{ flex: 1, minHeight: 240, fontFamily: 'monospace' }}
                value={noteContent}
                onChange={(e) => setNoteContent(e.target.value)}
              />
              <button className="btn primary" disabled={saving} onClick={handleSaveNote}>
                {saving ? 'Sauvegarde…' : 'Sauvegarder & mettre à jour le Graphe'}
              </button>
            </div>
          ) : selectedNode ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontWeight: 600 }}>{selectedNode.id}</div>
              <div className="muted">
                Cluster: {selectedNode.cluster} · {selectedNode.lines ?? 0} lignes · ~
                {selectedNode.tokensEstimate ?? 0} tokens
              </div>
              {selectedNode.symbols && selectedNode.symbols.length > 0 && (
                <div>
                  <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                    Symboles AST (lecture chirurgicale) :
                  </div>
                  {selectedNode.symbols.map((s) => (
                    <div
                      key={`${s.name}-${s.startLine}`}
                      style={{
                        fontSize: 12,
                        padding: '4px 8px',
                        borderRadius: 6,
                        background: 'var(--bg)',
                        marginBottom: 4,
                        fontFamily: 'monospace',
                      }}
                    >
                      {s.kind} <strong>{s.name}</strong> (L{s.startLine}-{s.endLine})
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <p className="muted">
              Clique sur un nœud du graphe ou sur une note <code>[[wikilink]]</code> ci-dessus pour l'inspecter ou l'éditer.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
