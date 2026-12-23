import React from 'react';
import {
  apiPost,
  type ProviderStatus,
  type RouterRule,
  type SkillDefinition,
  type TokenStats,
} from '../api';

interface Props {
  skills: SkillDefinition[];
  router: RouterRule[];
  providers: ProviderStatus[];
  stats: TokenStats | null;
  onRefresh: () => void;
}

export function SkillsView({ skills, router, providers, stats, onRefresh }: Props) {
  const tokenSavers = skills.filter((s) => s.category === 'token-saver');
  const codeBoosters = skills.filter((s) => s.category === 'code-booster');

  const handleToggle = async (id: string) => {
    await apiPost('/api/skills/toggle', { id });
    onRefresh();
  };

  const handleRouterChange = async (role: string, providerId: string, model: string) => {
    await apiPost('/api/router', { role, providerId, model });
    onRefresh();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h2>Skills & Smart Router Multi-IA</h2>
          <p>
            Active les skills de réduction de tokens et configure quel abonnement IA gère chaque rôle.
          </p>
        </div>
        {stats && (
          <div className="card" style={{ padding: '10px 16px', flexDirection: 'row', gap: 18 }}>
            <div>
              <div className="muted" style={{ fontSize: 11 }}>Tokens économisés</div>
              <div style={{ fontSize: 18, fontWeight: 700, color: '#4ade80' }}>
                {stats.totalTokensSaved.toLocaleString('fr-FR')}
              </div>
            </div>
            <div>
              <div className="muted" style={{ fontSize: 11 }}>Requêtes</div>
              <div style={{ fontSize: 18, fontWeight: 700 }}>{stats.requestsCount}</div>
            </div>
          </div>
        )}
      </div>

      <section>
        <h3 style={{ marginBottom: 12 }}>Smart Router — Attribution par rôle</h3>
        <div className="grid-cards">
          {router.map((rule) => {
            const currentProvider = providers.find((p) => p.meta.id === rule.providerId);
            const models =
              currentProvider?.detectedLocalModels?.length
                ? currentProvider.detectedLocalModels
                : currentProvider?.meta.defaultModels ?? [rule.model];

            return (
              <div className="card" key={rule.role}>
                <div style={{ fontWeight: 600 }}>{rule.label}</div>
                <p className="muted">{rule.description}</p>
                <div style={{ display: 'flex', gap: 8 }}>
                  <select
                    className="select"
                    value={rule.providerId}
                    onChange={(e) => {
                      const nextP = providers.find((p) => p.meta.id === e.target.value);
                      const nextModel =
                        nextP?.defaultModel ?? nextP?.meta.defaultModels[0] ?? rule.model;
                      handleRouterChange(rule.role, e.target.value, nextModel);
                    }}
                  >
                    {providers.map((p) => (
                      <option key={p.meta.id} value={p.meta.id}>
                        {p.meta.name} {p.state === 'connected' ? '●' : ''}
                      </option>
                    ))}
                  </select>
                  <select
                    className="select"
                    value={rule.model}
                    onChange={(e) => handleRouterChange(rule.role, rule.providerId, e.target.value)}
                  >
                    {models.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section>
        <h3 style={{ marginBottom: 12 }}>Skills — Réduction de Tokens</h3>
        <div className="grid-cards">
          {tokenSavers.map((skill) => (
            <div className="card" key={skill.id}>
              <div className="card-top">
                <strong>{skill.name}</strong>
                <label className="switch">
                  <input
                    type="checkbox"
                    checked={skill.enabled}
                    onChange={() => handleToggle(skill.id)}
                  />
                  <span className="slider" />
                </label>
              </div>
              <p className="muted">{skill.description}</p>
              <div>
                <span className="badge connected">{skill.impactBadge}</span>
                {skill.slashCommand && (
                  <code style={{ marginLeft: 8, fontSize: 12, color: '#94a3b8' }}>
                    {skill.slashCommand}
                  </code>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section>
        <h3 style={{ marginBottom: 12 }}>Skills — Boost de Code</h3>
        <div className="grid-cards">
          {codeBoosters.map((skill) => (
            <div className="card" key={skill.id}>
              <div className="card-top">
                <strong>{skill.name}</strong>
                <label className="switch">
                  <input
                    type="checkbox"
                    checked={skill.enabled}
                    onChange={() => handleToggle(skill.id)}
                  />
                  <span className="slider" />
                </label>
              </div>
              <p className="muted">{skill.description}</p>
              <div>
                <span className="badge detected">{skill.impactBadge}</span>
                {skill.slashCommand && (
                  <code style={{ marginLeft: 8, fontSize: 12, color: '#94a3b8' }}>
                    {skill.slashCommand}
                  </code>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
