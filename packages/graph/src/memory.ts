import fs from 'node:fs';
import path from 'node:path';
import type { MemoryNote } from './types.js';

const WIKILINK_RE = /\[\[([^\]]+)\]\]/g;

export function getMemoryDir(rootDir: string): string {
  return path.join(path.resolve(rootDir), '.ai-nexus', 'memory');
}

export function extractWikilinks(content: string): string[] {
  const links = new Set<string>();
  let match: RegExpExecArray | null;
  while ((match = WIKILINK_RE.exec(content)) !== null) {
    const raw = match[1].split('|')[0].split('#')[0].trim();
    if (raw) links.add(raw);
  }
  return Array.from(links);
}

export function ensureDefaultMemory(rootDir: string): void {
  const memDir = getMemoryDir(rootDir);
  if (fs.existsSync(memDir) && fs.readdirSync(memDir).length > 0) {
    return;
  }
  fs.mkdirSync(memDir, { recursive: true });
  const projectName = path.basename(path.resolve(rootDir));

  const overview = `# Vue d'ensemble — ${projectName}

> Fiche mémoire partagée par toutes tes IA. Maintiens ce fichier concis pour éviter les relectures coûteuses.

## Architecture
Voir [[architecture]] et [[decisions]].

## Points d'entrée clés
- Ajoute ici les fichiers critiques avec des liens \`[[chemin/vers/fichier.ts]]\`.
`;

  const architecture = `# Architecture — ${projectName}

Relié à [[overview]] et [[decisions]].

## Modules principaux
- Décris ici la structure des dossiers et les responsabilités.
`;

  const decisions = `# Décisions techniques (ADR)

Relié à [[overview]] et [[architecture]].

## Conventions
- Préférer la lecture par symbole AST (\`read_symbol\`) plutôt que les fichiers complets.
- Mettre à jour cette fiche avec \`/save\` après chaque décision structurante.
`;

  fs.writeFileSync(path.join(memDir, 'overview.md'), overview, 'utf8');
  fs.writeFileSync(path.join(memDir, 'architecture.md'), architecture, 'utf8');
  fs.writeFileSync(path.join(memDir, 'decisions.md'), decisions, 'utf8');
}

export function listMemoryNotes(rootDir: string): MemoryNote[] {
  ensureDefaultMemory(rootDir);
  const memDir = getMemoryDir(rootDir);
  const notes: MemoryNote[] = [];

  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile() && entry.name.endsWith('.md')) {
        const relFromMem = path.relative(memDir, full).split(path.sep).join('/');
        const id = relFromMem.replace(/\.md$/i, '');
        const content = fs.readFileSync(full, 'utf8');
        const stat = fs.statSync(full);
        const h1 = content.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? id;
        notes.push({
          id,
          title: h1,
          relativePath: `.ai-nexus/memory/${relFromMem}`,
          content,
          wikilinks: extractWikilinks(content),
          updatedAt: stat.mtimeMs,
        });
      }
    }
  };

  walk(memDir);
  return notes;
}

export function readMemoryNote(rootDir: string, noteId: string): MemoryNote | undefined {
  const safeId = noteId.replace(/\.md$/i, '').replace(/\.\./g, '');
  const fullPath = path.join(getMemoryDir(rootDir), `${safeId}.md`);
  if (!fs.existsSync(fullPath)) return undefined;
  const content = fs.readFileSync(fullPath, 'utf8');
  const stat = fs.statSync(fullPath);
  const h1 = content.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? safeId;
  return {
    id: safeId,
    title: h1,
    relativePath: `.ai-nexus/memory/${safeId}.md`,
    content,
    wikilinks: extractWikilinks(content),
    updatedAt: stat.mtimeMs,
  };
}

export function writeMemoryNote(rootDir: string, noteId: string, content: string): MemoryNote {
  const safeId = noteId.replace(/\.md$/i, '').replace(/\.\./g, '').replace(/^\/+/, '');
  const fullPath = path.join(getMemoryDir(rootDir), `${safeId}.md`);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, content, 'utf8');
  return readMemoryNote(rootDir, safeId)!;
}
