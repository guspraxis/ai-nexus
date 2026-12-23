# AI Nexus

Application desktop Windows (`.exe`) et CLI multi-IA réunissant tous tes abonnements IA, un espace **multi-agents en parallèle** (anti-collision + bus d'indications), un moteur **Graphe AST + Mémoire `.md` 100 % intégré** (style Obsidian × Graphify), une passerelle **MCP** et des **Skills & Mods** de réduction de tokens et de boost de code.

## Fonctionnalités clés

- **Application Desktop `.exe` (Electron)** : lance `release/AI-Nexus-Portable.exe` directement sur Windows.
- **Multi-Agents en parallèle sans se marcher dessus** :
  - Vue split-pane côte à côte (plusieurs agents Claude / Codex / Gemini / Grok / Copilot / Ollama sur le même projet).
  - **Périmètre de fichiers par agent** + **Anti-Collision File Locks** (verrous fichiers en temps réel).
  - **Bus d'indications inter-agents (`@handoff`)** persisté automatiquement dans `.ai-nexus/memory/agent-bus.md` pour que les agents se passent des consignes sans tout relire.
- **Auth Hub & Paramètres (façon VibeStarter)** :
  - Connexion 1-clic (OAuth GitHub Device Flow, pont CLI `claude` / `codex` / `gemini` / `grok` / `opencode` / `agy`, auto-détection Ollama / LM Studio, clés API chiffrées AES-256-GCM dans `~/.ai-nexus/vault.enc`).
  - **MCP Gateway** : ajoute un serveur MCP une seule fois et partage-le entre tous tes agents.
- **Graphe AST + Mémoire `.md` (0 token d'indexation)** :
  - Indexe automatiquement fichiers, classes, fonctions et imports en local + notes Markdown liées par `[[wikilinks]]`.
  - Vue Graphe interactive + éditeur `.md` intégré.
- **Skills & Mods** :
  - *Token Savers* : `graph-first`, `ast-slicer`, `log-compressor` (RTK), `cache-guard`, `concise-output`, `idle-compaction`.
  - *Code & Parallel Boosters* : `smart-router`, `file-lock-guard`, `agent-handoff-bus`, `plan-first`, `tdd-loop`, `auto-verify`, `cross-review`.

## Développement & Build du `.exe`

```powershell
# Installer les dépendances
npm install

# Compiler tous les packages
npm run build

# Générer l'exécutable Windows portable (release/AI-Nexus-Portable.exe)
npm run build:exe

# Lancer le CLI interactif
node packages/cli/dist/index.js
```

## Structure du monorepo

- `packages/auth` — Auth Hub, détection CLI/versions, OAuth Device Flow, coffre chiffré AES-256-GCM.
- `packages/graph` — Indexation AST locale (0 token), mémoire `.ai-nexus/memory/*.md`, `[[wikilinks]]`, lecture chirurgicale par symbole.
- `packages/core` — Orchestrateur multi-agents, verrous fichiers, Bus d'indications, Smart Router, Skills & Mods, MCP Registry, serveur HTTP local.
- `packages/ui` — Interface React + Vite (Projets, Split-Pane Agents, Graphe Canvas + éditeur `.md`, Paramètres Agents/CLI/MCP/Skills).
- `packages/cli` — CLI interactif terminal (`login`, `ui`, `index`, `status`).
- `packages/desktop` — Wrapper Electron + packaging `electron-builder` Windows `.exe`.
