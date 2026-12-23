import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import type { GraphEdge, GraphNode, ProjectGraph, SymbolInfo } from './types.js';
import { listMemoryNotes } from './memory.js';

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.next',
  '.nuxt',
  '.ai-nexus',
  'coverage',
  '.venv',
  '__pycache__',
  'target',
]);

const CODE_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.py',
  '.go',
  '.rs',
]);

function walkFiles(rootDir: string, currentDir: string, acc: string[] = []): string[] {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(currentDir, { withFileTypes: true });
  } catch {
    return acc;
  }

  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (!IGNORED_DIRS.has(entry.name) && !entry.name.startsWith('.')) {
        walkFiles(rootDir, path.join(currentDir, entry.name), acc);
      }
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (CODE_EXTENSIONS.has(ext)) {
        acc.push(path.join(currentDir, entry.name));
      }
    }
  }
  return acc;
}

function parseTsJs(filePath: string, content: string): { symbols: SymbolInfo[]; imports: string[] } {
  const sourceFile = ts.createSourceFile(
    filePath,
    content,
    ts.ScriptTarget.Latest,
    true,
  );
  const symbols: SymbolInfo[] = [];
  const imports: string[] = [];

  const getLine = (pos: number) =>
    sourceFile.getLineAndCharacterOfPosition(pos).line + 1;

  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      imports.push(node.moduleSpecifier.text);
    } else if (ts.isFunctionDeclaration(node) && node.name) {
      const startLine = getLine(node.getStart(sourceFile));
      const endLine = getLine(node.getEnd());
      const firstLine = content.split('\n')[startLine - 1]?.trim() ?? `function ${node.name.text}`;
      symbols.push({
        name: node.name.text,
        kind: 'function',
        startLine,
        endLine,
        signature: firstLine.slice(0, 120),
      });
    } else if (ts.isClassDeclaration(node) && node.name) {
      const startLine = getLine(node.getStart(sourceFile));
      const endLine = getLine(node.getEnd());
      symbols.push({
        name: node.name.text,
        kind: 'class',
        startLine,
        endLine,
        signature: `class ${node.name.text}`,
      });
    } else if (ts.isInterfaceDeclaration(node)) {
      const startLine = getLine(node.getStart(sourceFile));
      const endLine = getLine(node.getEnd());
      symbols.push({
        name: node.name.text,
        kind: 'interface',
        startLine,
        endLine,
        signature: `interface ${node.name.text}`,
      });
    } else if (ts.isTypeAliasDeclaration(node)) {
      const startLine = getLine(node.getStart(sourceFile));
      const endLine = getLine(node.getEnd());
      symbols.push({
        name: node.name.text,
        kind: 'type',
        startLine,
        endLine,
        signature: `type ${node.name.text}`,
      });
    }
    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return { symbols, imports };
}

function parseGenericCode(content: string): { symbols: SymbolInfo[]; imports: string[] } {
  const lines = content.split('\n');
  const symbols: SymbolInfo[] = [];
  const imports: string[] = [];

  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    const pyDef = trimmed.match(/^(?:async\s+)?def\s+([a-zA-Z0-9_]+)/);
    if (pyDef) {
      symbols.push({
        name: pyDef[1],
        kind: 'function',
        startLine: idx + 1,
        endLine: Math.min(lines.length, idx + 25),
        signature: trimmed.slice(0, 120),
      });
    }
    const pyClass = trimmed.match(/^class\s+([a-zA-Z0-9_]+)/);
    if (pyClass) {
      symbols.push({
        name: pyClass[1],
        kind: 'class',
        startLine: idx + 1,
        endLine: Math.min(lines.length, idx + 40),
        signature: trimmed.slice(0, 120),
      });
    }
    const goFn = trimmed.match(/^func\s+(?:\([^)]+\)\s*)?([a-zA-Z0-9_]+)/);
    if (goFn) {
      symbols.push({
        name: goFn[1],
        kind: 'function',
        startLine: idx + 1,
        endLine: Math.min(lines.length, idx + 30),
        signature: trimmed.slice(0, 120),
      });
    }
    const rsFn = trimmed.match(/^(?:pub\s+)?(?:async\s+)?fn\s+([a-zA-Z0-9_]+)/);
    if (rsFn) {
      symbols.push({
        name: rsFn[1],
        kind: 'function',
        startLine: idx + 1,
        endLine: Math.min(lines.length, idx + 30),
        signature: trimmed.slice(0, 120),
      });
    }
    const pyImport = trimmed.match(/^(?:from\s+([a-zA-Z0-9_.]+)\s+import|import\s+([a-zA-Z0-9_.]+))/);
    if (pyImport) {
      imports.push(pyImport[1] ?? pyImport[2]);
    }
  });

  return { symbols, imports };
}

function resolveRelativeImport(
  fromRelPath: string,
  specifier: string,
  fileIdSet: Set<string>,
): string | undefined {
  if (!specifier.startsWith('.')) return undefined;
  const baseDir = path.posix.dirname(fromRelPath);
  const cleaned = specifier.replace(/\.(js|mjs|cjs)$/, '');
  const candidateBase = path.posix.normalize(path.posix.join(baseDir, cleaned));
  const candidates = [
    candidateBase,
    `${candidateBase}.ts`,
    `${candidateBase}.tsx`,
    `${candidateBase}.js`,
    `${candidateBase}.jsx`,
    `${candidateBase}/index.ts`,
    `${candidateBase}/index.tsx`,
    `${candidateBase}/index.js`,
  ];
  return candidates.find((c) => fileIdSet.has(c));
}

export function indexProject(rootDir: string): ProjectGraph {
  const absRoot = path.resolve(rootDir);
  const files = walkFiles(absRoot, absRoot);

  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  const fileImports = new Map<string, string[]>();
  const fileIdSet = new Set<string>();

  let totalLines = 0;
  let totalSymbols = 0;
  let totalChars = 0;

  for (const absFile of files) {
    const relPath = path.relative(absRoot, absFile).split(path.sep).join('/');
    let content = '';
    try {
      content = fs.readFileSync(absFile, 'utf8');
    } catch {
      continue;
    }

    const lines = content.split('\n').length;
    totalLines += lines;
    totalChars += content.length;
    const tokensEstimate = Math.ceil(content.length / 4);

    const ext = path.extname(absFile).toLowerCase();
    const isTsJs = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'].includes(ext);
    const parsed = isTsJs ? parseTsJs(absFile, content) : parseGenericCode(content);

    totalSymbols += parsed.symbols.length;
    fileIdSet.add(relPath);
    fileImports.set(relPath, parsed.imports);

    const parts = relPath.split('/');
    const cluster = parts.length > 2 ? `${parts[0]}/${parts[1]}` : parts[0] ?? 'root';

    nodes.push({
      id: relPath,
      label: path.posix.basename(relPath),
      kind: 'file',
      cluster,
      path: relPath,
      lines,
      tokensEstimate,
      symbols: parsed.symbols,
      degree: 0,
      summary:
        parsed.symbols.length > 0
          ? `Symboles: ${parsed.symbols.slice(0, 6).map((s) => s.name).join(', ')}`
          : `${lines} lignes`,
    });
  }

  // Resolve import edges
  for (const [relPath, imports] of fileImports.entries()) {
    for (const spec of imports) {
      const target = resolveRelativeImport(relPath, spec, fileIdSet);
      if (target && target !== relPath) {
        edges.push({ source: relPath, target, kind: 'imports' });
      }
    }
  }

  // Merge integrated .ai-nexus/memory/*.md notes into the graph
  const notes = listMemoryNotes(absRoot);
  const noteIdSet = new Set(notes.map((n) => `memory:${n.id}`));

  for (const note of notes) {
    const nodeId = `memory:${note.id}`;
    nodes.push({
      id: nodeId,
      label: note.title,
      kind: 'memory',
      cluster: 'memory',
      path: note.relativePath,
      lines: note.content.split('\n').length,
      tokensEstimate: Math.ceil(note.content.length / 4),
      degree: 0,
      summary: note.content
        .split('\n')
        .filter((l) => l.trim() && !l.startsWith('#'))
        .slice(0, 2)
        .join(' ')
        .slice(0, 140),
    });

    for (const link of note.wikilinks) {
      const normalized = link.replace(/\.md$/i, '').trim();
      if (noteIdSet.has(`memory:${normalized}`)) {
        edges.push({ source: nodeId, target: `memory:${normalized}`, kind: 'wikilink' });
      } else if (fileIdSet.has(link)) {
        edges.push({ source: nodeId, target: link, kind: 'documents' });
      } else {
        // Fuzzy match by filename
        const matchedFile = Array.from(fileIdSet).find(
          (f) => f.endsWith(`/${link}`) || f === link,
        );
        if (matchedFile) {
          edges.push({ source: nodeId, target: matchedFile, kind: 'documents' });
        }
      }
    }
  }

  // Compute degrees
  const degreeMap = new Map<string, number>();
  for (const edge of edges) {
    degreeMap.set(edge.source, (degreeMap.get(edge.source) ?? 0) + 1);
    degreeMap.set(edge.target, (degreeMap.get(edge.target) ?? 0) + 1);
  }
  for (const node of nodes) {
    node.degree = degreeMap.get(node.id) ?? 0;
  }

  const graph: ProjectGraph = {
    version: 1,
    rootDir: absRoot,
    indexedAt: Date.now(),
    stats: {
      fileCount: files.length,
      symbolCount: totalSymbols,
      memoryNoteCount: notes.length,
      edgeCount: edges.length,
      totalLines,
      estimatedFullRepoTokens: Math.ceil(totalChars / 4),
    },
    nodes,
    edges,
  };

  const nexusDir = path.join(absRoot, '.ai-nexus');
  fs.mkdirSync(nexusDir, { recursive: true });
  fs.writeFileSync(path.join(nexusDir, 'graph.json'), JSON.stringify(graph, null, 2), 'utf8');

  return graph;
}
