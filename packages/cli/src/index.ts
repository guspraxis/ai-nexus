#!/usr/bin/env node
import { exec } from 'node:child_process';
import path from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { fileURLToPath } from 'node:url';
import { NexusAgent, NexusServer } from '@ai-nexus/core';

const C = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  purple: '\x1b[35m',
  cyan: '\x1b[36m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
};

function openBrowser(url: string): void {
  const cmd =
    process.platform === 'win32'
      ? `start "" "${url}"`
      : process.platform === 'darwin'
        ? `open "${url}"`
        : `xdg-open "${url}"`;
  exec(cmd);
}

function resolveUiDistDir(): string {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(__dirname, '../../ui/dist');
}

function printBanner(cwd: string): void {
  console.log(`\n${C.purple}${C.bold}  ⚡ AI NEXUS${C.reset} ${C.dim}v0.1.0 — Multi-IA · Graphe AST · Skills${C.reset}`);
  console.log(`${C.dim}  Projet : ${cwd}${C.reset}`);
  console.log(
    `${C.dim}  Commandes : /login  /ui  /graph <terme>  /skills  /plan  /review  /stats  /help  /exit${C.reset}\n`,
  );
}

async function runUiServer(agent: NexusAgent, hash: string, port = 4310): Promise<void> {
  const server = new NexusServer(agent, { uiDistDir: resolveUiDistDir() });
  const { url } = await server.start(port);
  const fullUrl = `${url}/#${hash}`;
  console.log(`${C.green}✓ Serveur local AI Nexus démarré sur ${C.bold}${fullUrl}${C.reset}`);
  console.log(`${C.dim}  Appuie sur Ctrl+C pour arrêter le serveur.${C.reset}`);
  openBrowser(fullUrl);
}

async function printStatus(agent: NexusAgent): Promise<void> {
  const providers = await agent.auth.getProvidersStatus();
  const graph = agent.graph.getGraph();
  console.log(`\n${C.bold}Comptes IA :${C.reset}`);
  for (const p of providers) {
    const icon =
      p.state === 'connected'
        ? `${C.green}● Connecté${C.reset}`
        : p.state === 'detected'
          ? `${C.cyan}◐ CLI détecté${C.reset}`
          : `${C.dim}○ Non connecté${C.reset}`;
    console.log(
      `  ${p.meta.name.padEnd(28)} ${icon}${p.accountLabel ? ` ${C.dim}(${p.accountLabel})${C.reset}` : ''}`,
    );
  }
  console.log(
    `\n${C.bold}Graphe Projet :${C.reset} ${graph.stats.fileCount} fichiers, ${graph.stats.symbolCount} symboles AST, ${graph.stats.memoryNoteCount} notes .md, ${graph.stats.edgeCount} liens.\n`,
  );
}

async function runInteractiveRepl(agent: NexusAgent): Promise<void> {
  const cwd = process.cwd();
  printBanner(cwd);
  await printStatus(agent);

  let uiServer: NexusServer | null = null;
  const rl = readline.createInterface({ input, output });

  while (true) {
    let line: string;
    try {
      line = (await rl.question(`${C.purple}nexus>${C.reset} `)).trim();
    } catch {
      break;
    }

    if (!line) continue;
    if (line === '/exit' || line === '/quit') break;

    if (line === '/help') {
      console.log(`
${C.bold}Commandes disponibles :${C.reset}
  ${C.cyan}/login${C.reset}           Ouvre l'Auth Hub visuel (connexion 1-clic)
  ${C.cyan}/ui${C.reset}              Ouvre l'interface complète (Auth + Graphe + Skills)
  ${C.cyan}/status${C.reset}          Affiche tes comptes IA connectés et le graphe
  ${C.cyan}/index${C.reset}           Réindexe le projet en AST (0 token)
  ${C.cyan}/graph <terme>${C.reset}   Interroge le graphe local + notes .md
  ${C.cyan}/skills${C.reset}          Liste les skills actifs
  ${C.cyan}/stats${C.reset}           Affiche les tokens économisés
  ${C.cyan}/plan <tâche>${C.reset}    Demande un plan via le rôle Architecte
  ${C.cyan}/review <sujet>${C.reset}  Demande une relecture via le rôle Reviewer
  ${C.cyan}/exit${C.reset}            Quitte AI Nexus
`);
      continue;
    }

    if (line === '/login' || line === '/ui') {
      const hash = line === '/login' ? 'auth' : 'graph';
      if (!uiServer) {
        uiServer = new NexusServer(agent, { uiDistDir: resolveUiDistDir() });
        const { url } = await uiServer.start(4310);
        console.log(`${C.green}✓ UI ouverte sur ${url}/#${hash}${C.reset}`);
        openBrowser(`${url}/#${hash}`);
      } else {
        openBrowser(`http://127.0.0.1:4310/#${hash}`);
      }
      continue;
    }

    if (line === '/status') {
      await printStatus(agent);
      continue;
    }

    if (line === '/index') {
      const g = agent.graph.reindex();
      console.log(
        `${C.green}✓ Projet réindexé : ${g.stats.fileCount} fichiers, ${g.stats.symbolCount} symboles, ${g.stats.memoryNoteCount} notes .md.${C.reset}`,
      );
      continue;
    }

    if (line.startsWith('/graph')) {
      const q = line.replace(/^\/graph\s*/, '').trim() || 'overview';
      const res = agent.graph.query(q);
      console.log(`\n${C.cyan}${res.compactContext}${C.reset}`);
      console.log(
        `${C.green}→ ~${res.estimatedTokensSaved} tokens économisés vs exploration brute.${C.reset}\n`,
      );
      continue;
    }

    if (line === '/skills') {
      console.log(`\n${C.bold}Skills :${C.reset}`);
      for (const s of agent.getSkills()) {
        const status = s.enabled ? `${C.green}[ON] ${C.reset}` : `${C.dim}[OFF]${C.reset}`;
        console.log(`  ${status} ${s.name.padEnd(28)} ${C.dim}${s.impactBadge}${C.reset}`);
      }
      console.log('');
      continue;
    }

    if (line === '/stats') {
      const st = agent.getStats();
      console.log(
        `\n${C.green}Tokens économisés : ${st.totalTokensSaved}${C.reset} | Utilisés : ${st.promptTokensUsed + st.completionTokensUsed} | Requêtes : ${st.requestsCount}\n`,
      );
      continue;
    }

    try {
      process.stdout.write(`${C.dim}Réflexion (Graphe + Smart Router)…${C.reset}`);
      const reply = await agent.chat(line);
      process.stdout.write('\r\x1b[2K');
      console.log(
        `\n${C.dim}[${reply.providerId}/${reply.model} · rôle: ${reply.roleUsed} · -${reply.tokensSaved} tokens économisés]${C.reset}`,
      );
      console.log(`${reply.content}\n`);
    } catch (err) {
      process.stdout.write('\r\x1b[2K');
      console.log(`${C.red}✗ ${(err as Error).message}${C.reset}\n`);
    }
  }

  rl.close();
  if (uiServer) await uiServer.stop();
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const cmd = args[0];
  const cwd = process.cwd();
  const agent = new NexusAgent(cwd);

  if (cmd === 'login') {
    await runUiServer(agent, 'auth');
    return;
  }

  if (cmd === 'ui') {
    await runUiServer(agent, 'graph');
    return;
  }

  if (cmd === 'index') {
    const g = agent.graph.reindex();
    console.log(
      `${C.green}✓ Indexation AST terminée : ${g.stats.fileCount} fichiers, ${g.stats.symbolCount} symboles, ${g.stats.memoryNoteCount} notes .md (.ai-nexus/graph.json).${C.reset}`,
    );
    return;
  }

  if (cmd === 'status') {
    await printStatus(agent);
    return;
  }

  await runInteractiveRepl(agent);
}

main().catch((err) => {
  console.error(`${C.red}Erreur fatale:${C.reset}`, err);
  process.exit(1);
});
