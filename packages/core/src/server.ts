import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { detectAllCliTools, type ProviderId } from '@ai-nexus/auth';
import { NexusAgent } from './agent.js';
import { MultiAgentOrchestrator } from './orchestrator.js';
import type { RouterRole } from './types.js';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(JSON.stringify(body));
}

async function readBody<T = Record<string, unknown>>(req: http.IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  if (chunks.length === 0) return {} as T;
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as T;
}

export interface NexusServerOptions {
  port?: number;
  uiDistDir?: string;
  initialProjectDir?: string;
}

export class NexusServer {
  readonly orchestrator: MultiAgentOrchestrator;
  private server: http.Server | null = null;
  private readonly uiDistDir?: string;

  constructor(agentOrDir: NexusAgent | string, options?: NexusServerOptions) {
    const projectDir =
      typeof agentOrDir === 'string'
        ? agentOrDir
        : options?.initialProjectDir ?? process.cwd();
    this.orchestrator = new MultiAgentOrchestrator(projectDir);
    this.uiDistDir = options?.uiDistDir;
  }

  get agent(): NexusAgent {
    return this.orchestrator.getActiveAgent();
  }

  async start(port = 4310): Promise<{ port: number; url: string }> {
    this.server = http.createServer(async (req, res) => {
      if (req.method === 'OPTIONS') {
        res.writeHead(204, {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
        });
        res.end();
        return;
      }

      const urlObj = new URL(req.url ?? '/', `http://127.0.0.1:${port}`);
      const pathname = urlObj.pathname;

      try {
        if (pathname === '/api/health' && req.method === 'GET') {
          return sendJson(res, 200, { ok: true, name: 'AI Nexus', version: '0.2.0' });
        }

        // Projects
        if (pathname === '/api/projects' && req.method === 'GET') {
          return sendJson(res, 200, {
            projects: this.orchestrator.listProjects(),
            activeProject: this.orchestrator.getActiveProject(),
          });
        }
        if (pathname === '/api/projects/open' && req.method === 'POST') {
          const body = await readBody<{ path: string; name?: string }>(req);
          const project = this.orchestrator.registerProject(body.path, body.name);
          this.orchestrator.setActiveProject(project.id);
          return sendJson(res, 200, { project });
        }
        if (pathname === '/api/projects/select' && req.method === 'POST') {
          const body = await readBody<{ projectId: string }>(req);
          const project = this.orchestrator.setActiveProject(body.projectId);
          return sendJson(res, 200, { project });
        }

        // Parallel Agent Panes
        if (pathname === '/api/panes' && req.method === 'GET') {
          return sendJson(res, 200, {
            panes: this.orchestrator.getPanes(),
            locks: this.orchestrator.getLocks(),
            indications: this.orchestrator.getIndications(),
          });
        }
        if (pathname === '/api/panes/add' && req.method === 'POST') {
          const body = await readBody<{
            taskTitle: string;
            providerId: ProviderId;
            model: string;
            role?: RouterRole;
            ownedScope?: string;
            sessionId?: string;
          }>(req);
          const pane = this.orchestrator.addPane(body);
          return sendJson(res, 200, { pane });
        }
        if (pathname === '/api/panes/remove' && req.method === 'POST') {
          const body = await readBody<{ paneId: string }>(req);
          this.orchestrator.removePane(body.paneId);
          return sendJson(res, 200, { ok: true });
        }
        if (pathname === '/api/panes/pause' && req.method === 'POST') {
          const body = await readBody<{ paneId: string }>(req);
          const pane = this.orchestrator.togglePanePause(body.paneId);
          return sendJson(res, 200, { pane });
        }
        if (pathname === '/api/panes/bypass' && req.method === 'POST') {
          const body = await readBody<{ paneId: string }>(req);
          const pane = this.orchestrator.toggleBypassPermissions(body.paneId);
          return sendJson(res, 200, { pane });
        }
        if (pathname === '/api/panes/send' && req.method === 'POST') {
          const body = await readBody<{ paneId: string; message: string }>(req);
          const pane = await this.orchestrator.sendToPane(body.paneId, body.message);
          return sendJson(res, 200, { pane });
        }

        // File Locks & Inter-Agent Bus
        if (pathname === '/api/locks/acquire' && req.method === 'POST') {
          const body = await readBody<{ paneId: string; filePath: string }>(req);
          return sendJson(res, 200, this.orchestrator.acquireLock(body.paneId, body.filePath));
        }
        if (pathname === '/api/locks/release' && req.method === 'POST') {
          const body = await readBody<{ paneId: string; filePath: string }>(req);
          this.orchestrator.releaseLock(body.paneId, body.filePath);
          return sendJson(res, 200, { ok: true });
        }
        if (pathname === '/api/bus' && req.method === 'GET') {
          return sendJson(res, 200, { indications: this.orchestrator.getIndications() });
        }
        if (pathname === '/api/bus/post' && req.method === 'POST') {
          const body = await readBody<{
            fromAgentId: string;
            toAgentId: string;
            kind?: 'hint' | 'handoff' | 'lock-warning' | 'decision';
            content: string;
          }>(req);
          const item = this.orchestrator.postIndication(body);
          return sendJson(res, 200, { indication: item });
        }

        // CLI Tools & MCP Gateway
        if (pathname === '/api/cli-tools' && req.method === 'GET') {
          const tools = await detectAllCliTools();
          return sendJson(res, 200, { tools });
        }
        if (pathname === '/api/mcp' && req.method === 'GET') {
          return sendJson(res, 200, { servers: this.orchestrator.listMcpServers() });
        }
        if (pathname === '/api/mcp/add' && req.method === 'POST') {
          const body = await readBody<{ name: string; endpoint: string; token?: string }>(req);
          const server = this.orchestrator.addMcpServer(body.name, body.endpoint, body.token);
          return sendJson(res, 200, { server });
        }
        if (pathname === '/api/mcp/remove' && req.method === 'POST') {
          const body = await readBody<{ id: string }>(req);
          this.orchestrator.removeMcpServer(body.id);
          return sendJson(res, 200, { ok: true });
        }

        // Auth Hub Routes
        if (pathname === '/api/auth/status' && req.method === 'GET') {
          const providers = await this.agent.auth.getProvidersStatus();
          return sendJson(res, 200, { providers });
        }
        if (pathname === '/api/auth/apikey' && req.method === 'POST') {
          const body = await readBody<{
            providerId: ProviderId;
            apiKey: string;
            defaultModel?: string;
            baseUrl?: string;
          }>(req);
          this.agent.auth.saveApiKey(body.providerId, body.apiKey, body.defaultModel, body.baseUrl);
          return sendJson(res, 200, { ok: true });
        }
        if (pathname === '/api/auth/cli-bridge' && req.method === 'POST') {
          const body = await readBody<{ providerId: ProviderId }>(req);
          await this.agent.auth.enableCliBridge(body.providerId);
          return sendJson(res, 200, { ok: true });
        }
        if (pathname === '/api/auth/oauth/copilot/start' && req.method === 'POST') {
          const flow = await this.agent.auth.startCopilotDeviceFlow();
          return sendJson(res, 200, flow);
        }
        if (pathname === '/api/auth/oauth/copilot/poll' && req.method === 'POST') {
          const body = await readBody<{ deviceCode: string }>(req);
          const result = await this.agent.auth.pollCopilotDeviceFlow(body.deviceCode);
          return sendJson(res, 200, result);
        }
        if (pathname === '/api/auth/disconnect' && req.method === 'POST') {
          const body = await readBody<{ providerId: ProviderId }>(req);
          this.agent.auth.disconnect(body.providerId);
          return sendJson(res, 200, { ok: true });
        }
        if (pathname === '/api/auth/test' && req.method === 'POST') {
          const body = await readBody<{ providerId: ProviderId }>(req);
          const result = await this.agent.auth.testConnection(body.providerId);
          return sendJson(res, 200, result);
        }

        // Graph & Memory Routes
        if (pathname === '/api/graph' && req.method === 'GET') {
          return sendJson(res, 200, this.agent.graph.getGraph());
        }
        if (pathname === '/api/graph/reindex' && req.method === 'POST') {
          return sendJson(res, 200, this.agent.graph.reindex());
        }
        if (pathname === '/api/graph/query' && req.method === 'POST') {
          const body = await readBody<{ query: string; limit?: number }>(req);
          return sendJson(res, 200, this.agent.graph.query(body.query ?? '', body.limit ?? 8));
        }
        if (pathname === '/api/memory' && req.method === 'GET') {
          return sendJson(res, 200, { notes: this.agent.graph.listNotes() });
        }
        if (pathname === '/api/memory/save' && req.method === 'POST') {
          const body = await readBody<{ id: string; content: string }>(req);
          const note = this.agent.graph.saveNote(body.id, body.content);
          return sendJson(res, 200, { note });
        }

        // Skills, Router & Stats Routes
        if (pathname === '/api/skills' && req.method === 'GET') {
          return sendJson(res, 200, { skills: this.agent.getSkills() });
        }
        if (pathname === '/api/skills/toggle' && req.method === 'POST') {
          const body = await readBody<{ id: string; enabled?: boolean }>(req);
          const skill = this.agent.toggleSkill(body.id, body.enabled);
          return sendJson(res, 200, { skill });
        }
        if (pathname === '/api/router' && req.method === 'GET') {
          return sendJson(res, 200, { rules: this.agent.getRouter() });
        }
        if (pathname === '/api/router' && req.method === 'POST') {
          const body = await readBody<{ role: RouterRole; providerId: ProviderId; model: string }>(req);
          const rules = this.agent.updateRouterRule(body.role, body.providerId, body.model);
          return sendJson(res, 200, { rules });
        }
        if (pathname === '/api/stats' && req.method === 'GET') {
          return sendJson(res, 200, this.agent.getStats());
        }
        if (pathname === '/api/chat' && req.method === 'POST') {
          const body = await readBody<{
            message: string;
            providerId?: ProviderId;
            model?: string;
          }>(req);
          const reply = await this.agent.chat(body.message, {
            providerId: body.providerId,
            model: body.model,
          });
          return sendJson(res, 200, reply);
        }

        // Static UI hosting
        if (this.uiDistDir && fs.existsSync(this.uiDistDir)) {
          const safePath = pathname === '/' ? '/index.html' : pathname;
          let filePath = path.join(this.uiDistDir, safePath);
          if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
            filePath = path.join(this.uiDistDir, 'index.html');
          }
          if (fs.existsSync(filePath)) {
            const ext = path.extname(filePath).toLowerCase();
            res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream' });
            fs.createReadStream(filePath).pipe(res);
            return;
          }
        }

        sendJson(res, 404, { error: 'Route introuvable' });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        sendJson(res, 500, { error: message });
      }
    });

    return new Promise((resolve, reject) => {
      this.server!.once('error', reject);
      this.server!.listen(port, '127.0.0.1', () => {
        resolve({ port, url: `http://127.0.0.1:${port}` });
      });
    });
  }

  async stop(): Promise<void> {
    if (!this.server) return;
    await new Promise<void>((resolve) => this.server!.close(() => resolve()));
    this.server = null;
  }
}
