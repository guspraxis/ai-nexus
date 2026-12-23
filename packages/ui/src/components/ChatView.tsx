import React, { useState } from 'react';
import { apiPost } from '../api';

interface ChatItem {
  role: 'user' | 'assistant';
  content: string;
  meta?: string;
}

export function ChatView({ onStatsChanged }: { onStatsChanged: () => void }) {
  const [messages, setMessages] = useState<ChatItem[]>([
    {
      role: 'assistant',
      content:
        'Bienvenue dans AI Nexus ! Utilise /plan, /review, /tdd ou pose une question sur ton projet : je consulte d\'abord ton Graphe AST + tes notes .md pour économiser tes tokens.',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || loading) return;
    setInput('');
    setMessages((prev) => [...prev, { role: 'user', content: text }]);
    setLoading(true);
    try {
      const reply = await apiPost<{
        content: string;
        providerId: string;
        model: string;
        roleUsed: string;
        graphNodesConsulted: string[];
        tokensUsed: number;
        tokensSaved: number;
      }>('/api/chat', { message: text });

      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: reply.content,
          meta: `${reply.providerId}/${reply.model} · rôle: ${reply.roleUsed} · ${reply.graphNodesConsulted.length} nœuds graphe · -${reply.tokensSaved} tokens économisés`,
        },
      ]);
      onStatsChanged();
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: `⚠️ ${(err as Error).message}`,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="chat-wrap">
      <div className="chat-messages">
        {messages.map((m, i) => (
          <div key={i} className={`msg ${m.role}`}>
            {m.meta && <div className="msg-meta">{m.meta}</div>}
            {m.content}
          </div>
        ))}
        {loading && <div className="msg assistant">Réflexion via Smart Router + Graphe…</div>}
      </div>
      <form className="chat-form" onSubmit={handleSend}>
        <input
          className="input"
          placeholder="Ex: /plan ajoute un système de cache Redis (ou pose une question)…"
          value={input}
          onChange={(e) => setInput(e.target.value)}
        />
        <button className="btn primary" type="submit" disabled={loading}>
          Envoyer
        </button>
      </form>
    </div>
  );
}
