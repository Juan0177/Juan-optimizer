# Stellar Optimizer: repo map

Where each part of the site lives, and what may use what. `tools/check.mjs` fails when a folder
below is missing from this map, or a rule below is broken. The calculation engine has its own map
and rules: [engine/AGENTS.md](../engine/AGENTS.md).

## Layers

```
apps/frontend      the site
apps/mcp           the tools for AI agents, on the player's computer (uses gi/agent, no UI)
  libs/gi/page-*   one library per route, loaded when the route opens
    libs/gi/ui, sheets, db-ui, theme, i18n, assets, svgicons, char-cards, art-scanner, upopt,
            usage, team-link, rotation-search, team-play, share-picture, agent
      libs/common/*   generic React and UI code (no game knowledge)
      engine/         the calculation engine (`@genshin-optimizer/engine/*`, and the older
                      `gi/consts`, `gi/db`, `gi/wr`… aliases of its packages)
```

A library uses only libraries below it. Nothing imports a page (the app loads them), and
`common/*` imports no `gi/*` library.

## App

| Folder | What |
|---|---|
| `apps/frontend` | The site: routes, header, footer, banners, error pages, the service worker, the tools it offers to AI agents in the browser (`agent`); its Vite plugins make the released build (no beta content), the SEO pages (`seo`) with the team DPS calculator on one of them (`src/calculator`), the card ChatGPT and Claude show for a team (`src/chat`, see `tools/mcp-worker`) and the WebP images |
| `apps/mcp` | The MCP server and command line AI agents run on the player's computer (`npx stellar-optimizer`): `libs/gi/agent`'s tools, each call on a thread of its own; a rotation search starts more, as in a browser (`src/workers.ts`, `vite-plugin-workers.mts`). `nx build mcp` makes the npm package (no beta content), `tools/smoke.mjs` tries it as an agent would, and `.github/workflows/publish-agents.yml` puts each release on npm and in the MCP Registry once that is set up |

## Pages (`libs/gi/page-*`)

| Folder | Route |
|---|---|
| `libs/gi/page-home` | Home |
| `libs/gi/page-characters` | Characters |
| `libs/gi/page-weapons` | Weapons |
| `libs/gi/page-artifacts` | Artifacts |
| `libs/gi/page-teams` | Teams list |
| `libs/gi/page-team` | A team: its members' builds, Team optimize, KQM, rotations, investments, the enemy; also team links (`/teams/import`) |
| `libs/gi/page-archive` | Archive of characters, weapons and artifact sets |
| `libs/gi/page-doc` | Documentation |
| `libs/gi/page-scanner` | Artifact scanner |
| `libs/gi/page-tools` | Tools |
| `libs/gi/page-mcp` | MCP: how to use the site's calculations from ChatGPT, Claude and others (`apps/mcp`); its commands (`src/install.ts`) are the static page's too |
| `libs/gi/page-settings` | Settings, import and export |

## Shared site libraries (`libs/gi/*`)

| Folder | What |
|---|---|
| `libs/gi/ui` | Shared components, one folder per domain under `components/`: artifact, weapon, character, team, build (cards and tiles), loadout, enemy, database, calc (hit and reaction modes, the optimization target), sheet (a sheet's documents and fields), stat, conditional, toggles, changelog |
| `libs/gi/sheets` | The display half of every character, weapon and artifact sheet (talent text, documents, images); the formulas are in `engine/packages/formulas` |
| `libs/gi/db-ui` | React hooks and context for the database |
| `libs/gi/theme` | The MUI theme and design tokens |
| `libs/gi/i18n` | i18next setup and the language list |
| `libs/gi/localization` | The site's own translations |
| `libs/gi/assets` | Game images (characters, weapons, artifacts) and their index |
| `libs/gi/assets-data` | Generated asset metadata |
| `libs/gi/char-cards` | Character splash art for build and team cards |
| `libs/gi/svgicons` | Game icons |
| `libs/gi/art-scanner` | Reads artifacts from screenshots |
| `libs/gi/upopt` | Artifact upgrade optimizer (the odds of what an upgrade rolls) |
| `libs/gi/team-link` | The public team format (`docs/import-spec.html`): a team as JSON or as a link, read, checked and made a team of a database; no UI |
| `libs/gi/rotation-search` | A team's rotation search from its first builds to the list of rotations: which one gets builds next, how the threads are shared, what is listed; no UI (its window is page-team's) |
| `libs/gi/team-play` | What a played team's page tells and does beside its DPS, for the page and for AI agents: how long a fight lasts, its hits as a table, a team as a gcsim config and back, a team with other members (its rotation and every combination); no UI |
| `libs/gi/share-picture` | Draws the pictures of a team, or of several compared, on any canvas: layouts, colors, text; no UI (the site's dialog is `gi/ui`'s, `apps/mcp` draws them without a browser) |
| `libs/gi/agent` | What an AI agent can do here: the tools' names, descriptions and inputs (`catalog`), and each tool over a database it is given: a team played as its page plays it, rankings, rotation searches, known teams, game data, a player's own gear; no UI |
| `libs/gi/usage` | Counts what a visit uses (pages, parts, runs, languages: only the names in `names.json`) and sends its errors, to `tools/usage-worker` |
| `libs/gi/drive-sync` | Keeps the databases the same on all of a player's devices, through their own Google Drive: the versions there, how two devices' changes are put together, the results of runs, when a round runs, and its card, dialogs and icon (`ui`) |

## Datamine (build time)

| Folder | What |
|---|---|
| `libs/gi/dm` | Generates the game data from the dump (`yarn gen-file`) |
| `libs/gi/dm-localization` | Generated game text in every language |

## Generic libraries (`libs/common/*`)

| Folder | What |
|---|---|
| `libs/common/ui` | Generic MUI components |
| `libs/common/react-util` | Generic React hooks |
| `libs/common/database-ui` | React bindings for the database layer |
| `libs/common/img-util` | Canvas and image processing (for the scanner) |
| `libs/common/svgicons` | Generic icons |
| `libs/common/pipeline` | Helpers for the file generators |
| `libs/common/localization` | The localization generator (an Nx executor) |
| `libs/common/plugin` | The workspace's Nx plugin |

## Engine

| Folder | What |
|---|---|
| `engine` | The calculation engine: simulator, energy, fight model, formulas, database model and every optimizer. Map and rules in `engine/AGENTS.md` |

## Tools

| Folder | What |
|---|---|
| `tools/drive-worker` | Cloudflare worker: the sign-in with Google for `libs/gi/drive-sync` (it holds the client secret, and keeps nothing). juanlab: `juanlab.toml` sets it up for Juan-optimizer, on our own account (`README.md` there) |
| `tools/enka-worker` | Cloudflare worker: the Enka.Network import proxy |
| `tools/feedback-worker` | Cloudflare worker: the feedback button's store |
| `tools/gcsim-worker` | Cloudflare worker: the Import from gcsim share-link proxy. juanlab: `juanlab.toml` sets it up for Juan-optimizer |
| `tools/mcp-worker` | Cloudflare worker: the connector for ChatGPT, Claude and other chats on the web (`/api/mcp`). It calculates nothing: it answers from the files the SEO pages are made with (`apps/frontend/seo/facts.ts`), and its card (`apps/frontend/src/chat`) calculates any other team on the player's device |
| `tools/rotation-library` | Downloads KQM's database for the generated rotation library (juanlab) |
| `tools/share-worker` | Cloudflare worker: short links to teams (`/t/<id>`): it keeps a team link’s data. The site’s half is `libs/gi/ui/src/util/teamShare.ts` and `libs/gi/page-team/src/share`, where a link opens the team’s pages on a database of its own (`guest.ts`) |
| `tools/usage-worker` | Cloudflare worker: the usage counts' and errors' store, and what reads it for the viewer and the terminal (`viewer/`) |
| `tools/enka` | Generates the Enka id tables |
| `tools/dump-import` | Imports a game data dump, deploy script for the beta site |
| `tools/stygian` | Generates the Stygian Onslaught boss presets |
| `tools/seo-builds` | Computes what the guides say (`apps/frontend/seo-numbers`, a file for each fight of `seo/settings.ts`): known teams, all weapons and sets ranked, constellations. Other computers can help (`run.mjs`) |
| `tools/site` | Release, leak scan, SEO publish, source maps, and the owner's viewer of feedback, errors and usage (`feedback-viewer.mjs`; its pages, plain modules without a build, are in `viewer/pages/`) |
| `tools/scripts` | Node version check, publish, benchmarks |

## Elsewhere

| Folder | What |
|---|---|
| `docs` | Plans, specs and this map |
| `plugin/biome` | Nx plugin that adds Biome's lint and format tasks to every project |
| `types` | Ambient type declarations (CSS modules) |
