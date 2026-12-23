import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { CliToolStatus } from './types.js';

const execFileAsync = promisify(execFile);

export async function isCliAvailable(binary: string): Promise<boolean> {
  const cmd = process.platform === 'win32' ? 'where.exe' : 'which';
  try {
    await execFileAsync(cmd, [binary], { timeout: 1500 });
    return true;
  } catch {
    return false;
  }
}

export async function getCliVersion(binary: string): Promise<string | undefined> {
  try {
    const { stdout } = await execFileAsync(binary, ['--version'], { timeout: 2000 });
    const firstLine = stdout.trim().split(/\r?\n/)[0]?.trim();
    return firstLine?.slice(0, 60);
  } catch {
    return undefined;
  }
}

export async function detectAllCliTools(): Promise<CliToolStatus[]> {
  const tools = [
    { id: 'claude', name: 'Claude Code', binary: 'claude' },
    { id: 'agy', name: 'Antigravity CLI', binary: 'agy' },
    { id: 'codex', name: 'Codex CLI', binary: 'codex' },
    { id: 'gemini', name: 'Gemini CLI', binary: 'gemini' },
    { id: 'grok', name: 'Grok Build', binary: 'grok' },
    { id: 'opencode', name: 'OpenCode', binary: 'opencode' },
    { id: 'gh', name: 'GitHub CLI', binary: 'gh' },
    { id: 'git', name: 'Git', binary: 'git' },
    { id: 'node', name: 'Node.js', binary: 'node' },
  ];

  return Promise.all(
    tools.map(async (t) => {
      const installed = await isCliAvailable(t.binary);
      const version = installed ? await getCliVersion(t.binary) : undefined;
      return { ...t, installed, version };
    }),
  );
}

export async function detectOllamaModels(baseUrl = 'http://127.0.0.1:11434'): Promise<string[]> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 800);
    const res = await fetch(`${baseUrl}/api/tags`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return [];
    const json = (await res.json()) as { models?: Array<{ name: string }> };
    return (json.models ?? []).map((m) => m.name);
  } catch {
    return [];
  }
}

export async function detectLmStudioModels(baseUrl = 'http://127.0.0.1:1234'): Promise<string[]> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 800);
    const res = await fetch(`${baseUrl}/v1/models`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return [];
    const json = (await res.json()) as { data?: Array<{ id: string }> };
    return (json.data ?? []).map((m) => m.id);
  } catch {
    return [];
  }
}
