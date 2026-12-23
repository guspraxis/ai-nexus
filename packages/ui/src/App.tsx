import React, { useCallback, useEffect, useState } from 'react';
import {
  apiGet,
  apiPost,
  type AgentIndication,
  type AgentPane,
  type CliToolStatus,
  type FileLock,
  type McpServerEntry,
  type MemoryNote,
  type ProjectEntry,
  type ProjectGraph,
  type ProviderStatus,
  type RouterRule,
  type SkillDefinition,
  type TokenStats,
} from './api';
import { GraphView } from './components/GraphView';
import { ProjectsView } from './components/ProjectsView';
import { SettingsView } from './components/SettingsView';
import { SkillsView } from './components/SkillsView';
import { WorkspaceAgentsView } from './components/WorkspaceAgentsView';

type TopView = 'home' | 'project' | 'settings';
type ProjectSubTab = 'agents' | 'graph' | 'skills';

export default function App() {
  const [topView, setTopView] = useState<TopView>(() => {
    const hash = window.location.hash.replace('#', '');
    if (hash === 'auth' || hash === 'settings') return 'settings';
    if (hash === 'home') return 'home';
    return 'project';
  });
  const [projectTab, setProjectTab] = useState<ProjectSubTab>(() => {
    const hash = window.location.hash.replace('#', '');
    return hash === 'graph' ? 'graph' : 'agents';
  });

  const [projects, setProjects] = useState<ProjectEntry[]>([]);
  const [activeProject, setActiveProject] = useState<ProjectEntry | null>(null);
  const [panes, setPanes] = useState<AgentPane[]>([]);
  const [locks, setLocks] = useState<FileLock[]>([]);
  const [indications, setIndications] = useState<AgentIndication[]>([]);
  const [providers, setProviders] = useState<ProviderStatus[]>([]);
  const [cliTools, setCliTools] = useState<CliToolStatus[]>([]);
  const [mcpServers, setMcpServers] = useState<McpServerEntry[]>([]);
  const [graph, setGraph] = useState<ProjectGraph | null>(null);
  const [notes, setNotes] = useState<MemoryNote[]>([]);
  const [skills, setSkills] = useState<SkillDefinition[]>([]);
  const [router, setRouter] = useState<RouterRule[]>([]);
  const [stats, setStats] = useState<TokenStats | null>(null);

  const loadAll = useCallback(async () => {
    const [
      projRes,
      panesRes,
      authRes,
      cliRes,
      mcpRes,
      graphRes,
      memRes,
      skillsRes,
      routerRes,
      statsRes,
    ] = await Promise.all([
      apiGet<{ projects: ProjectEntry[]; activeProject: ProjectEntry }>('/api/projects'),
      apiGet<{ panes: AgentPane[]; locks: FileLock[]; indications: AgentIndication[] }>('/api/panes'),
      apiGet<{ providers: ProviderStatus[] }>('/api/auth/status'),
      apiGet<{ tools: CliToolStatus[] }>('/api/cli-tools'),
      apiGet<{ servers: McpServerEntry[] }>('/api/mcp'),
      apiGet<ProjectGraph>('/api/graph'),
      apiGet<{ notes: MemoryNote[] }>('/api/memory'),
      apiGet<{ skills: SkillDefinition[] }>('/api/skills'),
      apiGet<{ rules: RouterRule[] }>('/api/router'),
      apiGet<TokenStats>('/api/stats'),
    ]);
    setProjects(projRes.projects);
    setActiveProject(projRes.activeProject);
    setPanes(panesRes.panes);
    setLocks(panesRes.locks);
    setIndications(panesRes.indications);
    setProviders(authRes.providers);
    setCliTools(cliRes.tools);
    setMcpServers(mcpRes.servers);
    setGraph(graphRes);
    setNotes(memRes.notes);
    setSkills(skillsRes.skills);
    setRouter(routerRes.rules);
    setStats(statsRes);
  }, []);

  useEffect(() => {
    loadAll().catch(console.error);
  }, [loadAll]);

  const handleSelectProject = async (projectId: string) => {
    await apiPost('/api/projects/select', { projectId });
    await loadAll();
    setTopView('project');
    setProjectTab('agents');
  };

  const connectedProviders = providers.filter((p) => p.state === 'connected').length;

  return (
    <div className="app-shell">
      {/* Top Bar (VibeStarter style) */}
      <header className="topbar">
        <div className="topbar-left">
          <button
            className={`tab-chip ${topView === 'home' ? 'active' : ''}`}
            onClick={() => setTopView('home')}
          >
            🏠 Accueil
          </button>

          {activeProject && (
            <button
              className={`tab-chip ${topView === 'project' ? 'active' : ''}`}
              onClick={() => setTopView('project')}
            >
              <span className="dot" style={{ background: activeProject.color }} />
              {activeProject.name}
              <span className="pill-count">{panes.length}</span>
            </button>
          )}
        </div>

        <div className="topbar-right">
          <span className="badge green" title="Tokens économisés par Graphe AST & Skills">
            ⚡ -{(stats?.totalTokensSaved ?? 0).toLocaleString('fr-FR')} tokens
          </span>
          <button
            className={`tab-chip ${topView === 'settings' ? 'active' : ''}`}
            onClick={() => setTopView('settings')}
          >
            ⚙ Agents & Paramètres ({connectedProviders}/{providers.length})
          </button>
        </div>
      </header>

      {/* Project Sub-Toolbar */}
      {topView === 'project' && (
        <div className="subbar">
          <div className="subbar-group">
            <span className="badge amber">● Session 1</span>
          </div>

          <div className="subbar-group">
            <button
              className={`tab-chip ${projectTab === 'agents' ? 'active' : ''}`}
              onClick={() => setProjectTab('agents')}
            >
              🤖 Agents ({panes.length})
            </button>
            <button
              className={`tab-chip ${projectTab === 'graph' ? 'active' : ''}`}
              onClick={() => setProjectTab('graph')}
            >
              🕸 Graphe & .md ({graph?.nodes.length ?? 0})
            </button>
            <button
              className={`tab-chip ${projectTab === 'skills' ? 'active' : ''}`}
              onClick={() => setProjectTab('skills')}
            >
              ✨ Skills & Mods ({skills.filter((s) => s.enabled).length})
            </button>
          </div>

          <div className="subbar-group">
            <span className="muted" style={{ fontSize: 12 }}>
              {activeProject?.path}
            </span>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="workspace-body">
        {topView === 'home' && (
          <ProjectsView
            projects={projects}
            onSelectProject={handleSelectProject}
            onRefresh={loadAll}
          />
        )}

        {topView === 'project' && projectTab === 'agents' && (
          <WorkspaceAgentsView
            panes={panes}
            locks={locks}
            indications={indications}
            providers={providers}
            onRefresh={loadAll}
          />
        )}

        {topView === 'project' && projectTab === 'graph' && (
          <div className="scroll-page">
            <GraphView graph={graph} notes={notes} onRefresh={loadAll} />
          </div>
        )}

        {topView === 'project' && projectTab === 'skills' && (
          <div className="scroll-page">
            <SkillsView
              skills={skills}
              router={router}
              providers={providers}
              stats={stats}
              onRefresh={loadAll}
            />
          </div>
        )}

        {topView === 'settings' && (
          <SettingsView
            providers={providers}
            cliTools={cliTools}
            mcpServers={mcpServers}
            skills={skills}
            router={router}
            stats={stats}
            onRefresh={loadAll}
          />
        )}
      </div>
    </div>
  );
}
