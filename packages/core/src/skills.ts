import type { SkillDefinition } from './types.js';

export const DEFAULT_SKILLS: SkillDefinition[] = [
  // Token Savers
  {
    id: 'graph-first',
    name: 'Graph-First Navigation',
    category: 'token-saver',
    description:
      'Consulte d\'abord le graphe AST et les fiches .md liées au lieu de lire des dizaines de fichiers bruts.',
    impactBadge: '-70% tokens exploration',
    enabled: true,
    promptFragment:
      'Utilise toujours le contexte du Graphe et les fiches mémoire .md fournis en priorité. Ne demande jamais la lecture complète d\'un fichier si sa signature AST ou son résumé suffit.',
  },
  {
    id: 'ast-slicer',
    name: 'AST Surgical Reader',
    category: 'token-saver',
    description:
      'Lit uniquement la fonction ou classe ciblée (par lignes AST) au lieu d\'injecter le fichier entier.',
    impactBadge: '-65% tokens lecture',
    enabled: true,
    promptFragment:
      'Réfère-toi aux symboles précis (nom de fonction/classe + lignes) pour cibler tes modifications de manière chirurgicale.',
  },
  {
    id: 'log-compressor',
    name: 'Shell Log Compressor (RTK)',
    category: 'token-saver',
    description:
      'Supprime les codes ANSI, déduplique les lignes répétitives et condense les logs de tests/builds.',
    impactBadge: '-80% tokens terminal',
    enabled: true,
    promptFragment:
      'Les sorties de commandes sont pré-compressées pour maximiser le signal utile.',
  },
  {
    id: 'cache-guard',
    name: 'Prompt Cache Guard',
    category: 'token-saver',
    description:
      'Maintient un préfixe système stable (Repo Map + règles) pour maximiser le Prompt Caching des providers.',
    impactBadge: '-60% coût multi-tours',
    enabled: true,
    promptFragment: '',
  },
  {
    id: 'concise-output',
    name: 'Mode Ultra-Concis',
    category: 'token-saver',
    description:
      'Réponses denses et directes sans blabla superflu (inspiré du skill Caveman).',
    impactBadge: '-60% tokens sortie',
    enabled: false,
    slashCommand: '/concise',
    promptFragment:
      'Réponds de façon extrêmement concise, dense et technique. Zéro formule de politesse, va droit au code et aux faits.',
  },

  // Code Boosters
  {
    id: 'smart-router',
    name: 'Smart Multi-IA Router',
    category: 'code-booster',
    description:
      'Choisit automatiquement le meilleur modèle selon la tâche (Exploration, Architecture, Code, Review).',
    impactBadge: 'Qualité + Coût optimisés',
    enabled: true,
    promptFragment: '',
  },
  {
    id: 'plan-first',
    name: 'Plan-First Architect',
    category: 'code-booster',
    description:
      'Force un plan concis validé avant toute modification importante du code.',
    impactBadge: '+Précision architecture',
    enabled: true,
    slashCommand: '/plan',
    promptFragment:
      'Pour toute tâche complexe, commence par un plan court numéroté (fichiers impactés, risques, vérification) avant de proposer le code.',
  },
  {
    id: 'tdd-loop',
    name: 'TDD Verification Loop',
    category: 'code-booster',
    description:
      'Écrit d\'abord le test unitaire puis l\'implémentation minimale qui le fait passer.',
    impactBadge: '-50% régressions',
    enabled: false,
    slashCommand: '/tdd',
    promptFragment:
      'Applique strictement le TDD : propose d\'abord un test qui échoue couvrant le besoin, puis l\'implémentation minimale pour le faire passer.',
  },
  {
    id: 'auto-verify',
    name: 'Auto-Verify & Lint Guard',
    category: 'code-booster',
    description:
      'Vérifie systématiquement le typage, les edge-cases et les tests avant de conclure.',
    impactBadge: '+Fiabilité code',
    enabled: true,
    promptFragment:
      'Avant de finaliser une proposition de code, vérifie les types, les imports, les cas limites et indique la commande exacte de vérification.',
  },
  {
    id: 'cross-review',
    name: 'Cross-Model Review',
    category: 'code-booster',
    description:
      'Fait relire ton code par un second modèle IA différent via /review pour détecter les bugs subtils.',
    impactBadge: 'Double vérification IA',
    enabled: true,
    slashCommand: '/review',
    promptFragment:
      'En mode review, adopte un regard critique senior : sécurité, performance, bugs silencieux, edge-cases.',
  },
  {
    id: 'file-lock-guard',
    name: 'Anti-Collision File Locks',
    category: 'code-booster',
    description:
      'Verrouille automatiquement les fichiers en cours d\'édition pour empêcher 2 agents parallèles de se marcher dessus.',
    impactBadge: '0 conflit parallèle',
    enabled: true,
    promptFragment:
      'Respecte strictement ton périmètre attribué et ne touche jamais aux fichiers verrouillés par un autre agent parallèle.',
  },
  {
    id: 'agent-handoff-bus',
    name: 'Bus d\'Indications Inter-Agents',
    category: 'code-booster',
    description:
      'Permet aux agents parallèles de s\'envoyer des indications (@handoff) automatiquement persistées dans .ai-nexus/memory/agent-bus.md.',
    impactBadge: 'Synergie multi-agents',
    enabled: true,
    promptFragment:
      'Si tu modifies une interface ou une API utile aux autres agents parallèles, termine par une ligne commençant par "@handoff:" résumant le changement en 1 phrase.',
  },
  {
    id: 'idle-compaction',
    name: 'Idle Context Compaction',
    category: 'token-saver',
    description:
      'Compacte automatiquement les sessions inactives avant l\'expiration du Prompt Cache pour garder un contexte propre.',
    impactBadge: '-50% dérive contexte',
    enabled: true,
    promptFragment: '',
  },
];

// ANSI escape stripper & log compressor (RTK-inspired)
const ANSI_RE = /\x1B\[[0-?]*[ -/]*[@-~]/g;

export function compressShellOutput(raw: string, maxLines = 60): {
  compressed: string;
  originalTokens: number;
  compressedTokens: number;
  tokensSaved: number;
} {
  const originalTokens = Math.ceil(raw.length / 4);
  const cleaned = raw.replace(ANSI_RE, '').replace(/\r\n/g, '\n');
  const lines = cleaned.split('\n');

  const deduped: string[] = [];
  let prev = '';
  let repeatCount = 0;

  for (const line of lines) {
    const trimmed = line.trimEnd();
    if (!trimmed && deduped[deduped.length - 1] === '') continue;
    if (trimmed === prev) {
      repeatCount++;
      continue;
    }
    if (repeatCount > 0) {
      deduped.push(`  ... (répété ${repeatCount} fois)`);
      repeatCount = 0;
    }
    deduped.push(trimmed);
    prev = trimmed;
  }
  if (repeatCount > 0) {
    deduped.push(`  ... (répété ${repeatCount} fois)`);
  }

  let finalLines = deduped;
  if (deduped.length > maxLines) {
    const head = Math.floor(maxLines * 0.4);
    const tail = maxLines - head;
    finalLines = [
      ...deduped.slice(0, head),
      `... [${deduped.length - maxLines} lignes intermédiaires compressées par log-compressor] ...`,
      ...deduped.slice(-tail),
    ];
  }

  const compressed = finalLines.join('\n');
  const compressedTokens = Math.ceil(compressed.length / 4);
  return {
    compressed,
    originalTokens,
    compressedTokens,
    tokensSaved: Math.max(0, originalTokens - compressedTokens),
  };
}
