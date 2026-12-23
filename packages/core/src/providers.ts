import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { AuthHub, ProviderId } from '@ai-nexus/auth';
import type { ChatMessage } from './types.js';

const execFileAsync = promisify(execFile);

export interface LlmCallResult {
  content: string;
  promptTokens: number;
  completionTokens: number;
}

export async function callProvider(
  auth: AuthHub,
  providerId: ProviderId,
  model: string,
  messages: ChatMessage[],
): Promise<LlmCallResult> {
  const cred = auth.getCredential(providerId);

  // Local Ollama
  if (providerId === 'ollama') {
    const baseUrl = cred?.baseUrl ?? 'http://127.0.0.1:11434';
    const res = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: messages.map((m) => ({ role: m.role, content: m.content })),
        stream: false,
      }),
    });
    if (!res.ok) throw new Error(`Ollama erreur ${res.status}: ${await res.text()}`);
    const data = (await res.json()) as {
      message?: { content?: string };
      prompt_eval_count?: number;
      eval_count?: number;
    };
    const content = data.message?.content ?? '';
    return {
      content,
      promptTokens: data.prompt_eval_count ?? estimateMessagesTokens(messages),
      completionTokens: data.eval_count ?? Math.ceil(content.length / 4),
    };
  }

  // Local LM Studio (OpenAI-compatible)
  if (providerId === 'lmstudio') {
    const baseUrl = cred?.baseUrl ?? 'http://127.0.0.1:1234/v1';
    return callOpenAiCompatible(`${baseUrl}/chat/completions`, 'lm-studio', model, messages);
  }

  if (!cred) {
    throw new Error(
      `Le fournisseur "${providerId}" n'est pas encore connecté. Ouvre l'Auth Hub (nexus login) pour le connecter en 1 clic.`,
    );
  }

  // CLI Bridge (Claude Code / Gemini CLI / Codex CLI)
  if (cred.method === 'cli-bridge' && cred.cliBinary) {
    const prompt = messages
      .map((m) => `[${m.role.toUpperCase()}]\n${m.content}`)
      .join('\n\n');
    const args =
      cred.cliBinary === 'claude'
        ? ['-p', prompt]
        : cred.cliBinary === 'gemini'
          ? ['-p', prompt]
          : [prompt];
    const { stdout } = await execFileAsync(cred.cliBinary, args, {
      timeout: 120_000,
      maxBuffer: 10 * 1024 * 1024,
    });
    const content = stdout.trim();
    return {
      content,
      promptTokens: estimateMessagesTokens(messages),
      completionTokens: Math.ceil(content.length / 4),
    };
  }

  // Anthropic Messages API
  if (providerId === 'claude' && cred.apiKey) {
    const systemMsg = messages.find((m) => m.role === 'system')?.content ?? '';
    const chatMsgs = messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({ role: m.role, content: m.content }));

    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': cred.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model,
        max_tokens: 4096,
        system: systemMsg,
        messages: chatMsgs,
      }),
    });
    if (!res.ok) throw new Error(`Anthropic API ${res.status}: ${await res.text()}`);
    const data = (await res.json()) as {
      content?: Array<{ text?: string }>;
      usage?: { input_tokens?: number; output_tokens?: number };
    };
    const content = data.content?.map((c) => c.text ?? '').join('') ?? '';
    return {
      content,
      promptTokens: data.usage?.input_tokens ?? estimateMessagesTokens(messages),
      completionTokens: data.usage?.output_tokens ?? Math.ceil(content.length / 4),
    };
  }

  // Google Gemini API
  if (providerId === 'gemini' && cred.apiKey) {
    const systemMsg = messages.find((m) => m.role === 'system')?.content;
    const contents = messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      }));

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(cred.apiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: systemMsg ? { parts: [{ text: systemMsg }] } : undefined,
        contents,
      }),
    });
    if (!res.ok) throw new Error(`Gemini API ${res.status}: ${await res.text()}`);
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
    };
    const content =
      data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
    return {
      content,
      promptTokens: data.usageMetadata?.promptTokenCount ?? estimateMessagesTokens(messages),
      completionTokens: data.usageMetadata?.candidatesTokenCount ?? Math.ceil(content.length / 4),
    };
  }

  // OpenAI / OpenRouter / DeepSeek / GitHub Models (OpenAI-compatible)
  const token = cred.apiKey ?? cred.accessToken ?? '';
  const endpointMap: Partial<Record<ProviderId, string>> = {
    openai: 'https://api.openai.com/v1/chat/completions',
    grok: 'https://api.x.ai/v1/chat/completions',
    openrouter: 'https://openrouter.ai/api/v1/chat/completions',
    deepseek: 'https://api.deepseek.com/v1/chat/completions',
    copilot: 'https://models.inference.ai.azure.com/chat/completions',
  };
  const endpoint = cred.baseUrl
    ? `${cred.baseUrl.replace(/\/$/, '')}/chat/completions`
    : endpointMap[providerId];

  if (!endpoint) {
    throw new Error(`Endpoint introuvable pour ${providerId}`);
  }
  return callOpenAiCompatible(endpoint, token, model, messages);
}

async function callOpenAiCompatible(
  endpoint: string,
  token: string,
  model: string,
  messages: ChatMessage[],
): Promise<LlmCallResult> {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      'HTTP-Referer': 'http://localhost:4310',
      'X-Title': 'AI Nexus',
    },
    body: JSON.stringify({
      model,
      messages: messages.map((m) => ({ role: m.role, content: m.content })),
    }),
  });
  if (!res.ok) {
    throw new Error(`Erreur provider (${res.status}): ${await res.text()}`);
  }
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  const content = data.choices?.[0]?.message?.content ?? '';
  return {
    content,
    promptTokens: data.usage?.prompt_tokens ?? estimateMessagesTokens(messages),
    completionTokens: data.usage?.completion_tokens ?? Math.ceil(content.length / 4),
  };
}

function estimateMessagesTokens(messages: ChatMessage[]): number {
  return Math.ceil(messages.reduce((sum, m) => sum + m.content.length, 0) / 4);
}
