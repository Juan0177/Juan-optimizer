/**
 * `/mcp/`: how ChatGPT, Claude and other agents calculate with the site's engine (apps/mcp),
 * with the files to download for apps that take one, and what `npx skills add <site>` looks for
 * (all made by `nx build mcp`)
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
// biome-ignore lint/style/noRestrictedImports: build-time Node code tells the same commands as the app's page
import * as install from '../../../libs/gi/page-mcp/src/install'
import { doc } from './doc.mts'
import {
  CALCULATOR_PATH,
  code,
  esc,
  isPublic,
  type Options,
  page,
  publicUrl,
  ROOT,
} from './shell.mts'
import type { Teams } from './teams.mts'

export const { CONNECTOR } = install
const {
  chatGptForm,
  claudeFile,
  claudeLink,
  commands,
  cursorLink,
  PACKAGE,
  RUN,
  settingsJson,
  skillFile,
  vsCodeLink,
} = install
const SOURCE = 'https://github.com/s-naveen/stellar-optimizer'

const PAGE = 'mcp/'
/** Where https://github.com/vercel-labs/skills looks on a site */
const SKILL_INDEX = '.well-known/agent-skills'
/** (the skill's files without a folder around them) */
const FOR_SITES = `${PACKAGE}-skill.zip`

export const asCommand = (tool: string, input: object) =>
  `${RUN} ${tool} '${JSON.stringify(input)}'`

const EXAMPLES = [
  'How much DPS does Raiden, Xingqiu, Bennett, Xiangling do?',
  "Is Staff of Homa or a refined Dragon's Bane better for Hu Tao in this team, and by how much?",
  'How much Energy Recharge does Xiangling need in this rotation?',
  'What does C1 change for my Neuvillette team?',
]

const NATIONAL = {
  members: ['Raiden', 'Xingqiu', 'Bennett', 'Xiangling'].map((character) => ({
    character,
  })),
}

/** What an agent with a shell can run as it is */
export const COMMANDS = [asCommand('simulate_team', NATIONAL), `${RUN} help`]

const moreTime = `[mcp_servers.${PACKAGE}]
tool_timeout_sec = 300`

/** Where on the page an app's setup is */
const SETUPS: Record<string, Record<string, string>> = {
  'On the web or on your phone': {
    ChatGPT: 'chatgpt',
    Claude: 'claude',
    Gemini: 'more-chats',
    Grok: 'more-chats',
    Perplexity: 'more-chats',
    'Le Chat': 'more-chats',
  },
  'On your computer': {
    'ChatGPT app': 'chatgpt-app',
    'Claude Desktop': 'claude-desktop',
    'Claude Code': 'claude-code',
    Codex: 'codex',
    Cursor: 'cursor',
    'VS Code': 'vs-code',
    Windsurf: 'more-apps',
    'Gemini CLI': 'more-apps',
  },
}

const megabytes = (bytes: number) => `${(bytes / 1e6).toFixed(1)} MB`

export function agentsPage(
  opts: Options,
  { teams, game }: Teams,
  downloads: Downloads | undefined
) {
  const name = esc(opts.siteName)
  const site = publicUrl(opts)
  const download = (file: string) =>
    `<a href="${site}${PAGE}${file}">${file}</a> (${megabytes(downloads?.files[file].length ?? 0)})`
  const body = doc(
    `<h1>Genshin Impact DPS in ChatGPT, Claude and other AI agents</h1>
<p class="lead"><strong>${name} is a free MCP server for Genshin Impact.</strong> Ask an AI how much damage a team does, and it usually guesses from memory. With this it answers with calculated numbers: each team is played hit by hit, with the game's own data. It needs no account.</p>
<dl class="setups">
${Object.entries(SETUPS)
  .map(
    ([where, apps]) =>
      `<div><dt>${where}</dt><dd class="jump">${Object.entries(apps)
        .filter(([, id]) => downloads || id !== 'claude-desktop')
        .map(([app, id]) => `<a href="#${id}">${app}</a>`)
        .join('')}</dd></div>`
  )
  .join('\n')}
</dl>`,
    `<h2>What you can ask</h2>
<ul>
${EXAMPLES.map((example) => `<li>${esc(example)}</li>`).join('\n')}
</ul>
<p>You set it up once. Then ask as you always do.</p>
<h2>On the web or on your phone</h2>
<p>Add this address to the chat as a connector:</p>
${code(CONNECTOR)}
<p>It answers from ${teams.length} <a href="../teams/">calculated teams</a> (version ${game}). For any other team it shows a card in the chat, which calculates it on your device in 10 to 30 seconds.</p>
<h3 id="chatgpt">ChatGPT</h3>
<ol>
<li>On <a href="https://chatgpt.com/plugins">ChatGPT's Plugins page</a>, select the plus button, then "Add custom MCP server".</li>
<li>Enter the name ${name}, the address above as the server URL, and "No authentication".</li>
<li>Confirm, select "Create as a plugin" and install it. In a new chat, type @ to pick it.</li>
</ol>
<p>Not every plan has this. Where it is missing, ask ChatGPT to get the program below:</p>
${code(`Install the npm package ${PACKAGE} and calculate the team DPS of Raiden, Xingqiu, Bennett and Xiangling with it.`)}
<h3 id="claude">Claude</h3>
<p><a href="${esc(claudeLink)}">Add it to Claude</a>: the name and the address are filled in, so you only confirm. On the free plan you can have one connector of this kind. On a Team or Enterprise plan, an owner adds it.</p>
<h3 id="more-chats">Gemini, Grok, Perplexity and Le Chat</h3>
<table><tbody>
<tr><td>Gemini</td><td>On <a href="https://gemini.google.com">gemini.google.com</a>, open Settings, then "Connected Apps", and select "Add a custom app". So far only in the US, for adults, in English.</td></tr>
<tr><td>Grok</td><td>On <a href="https://grok.com/connectors">grok.com/connectors</a>, select "New Connector", then "Custom".</td></tr>
<tr><td>Perplexity</td><td>Open "Plugins", select "Add custom", "Add MCP connector", then "Remote". Under "Advanced", set the authentication to "None".</td></tr>
<tr><td>Le Chat</td><td>On its Connectors page, select "Add Connector", then "Custom MCP Connector". The name has to be one word: StellarOptimizer.</td></tr>
</tbody></table>
<h2>On your computer</h2>
<p>The program does more than the connector. You can also ask it to find a better rotation, or give it your GOOD file or UID and ask who should wear which of your artifacts.</p>
<h3 id="chatgpt-app">The ChatGPT desktop app</h3>
<p>In its settings, open "MCP servers", select "Add server" and enter this. Then save it and restart ChatGPT.</p>
<table><tbody>
${chatGptForm.map(([field, values]) => `<tr><td>${field}</td><td>${values.map((value) => `<code>${value}</code>`).join('<br>')}</td></tr>`).join('\n')}
</tbody></table>
<p>It needs <a href="https://nodejs.org">Node.js</a> 18 or newer. The program is small and downloads on first use.</p>
${
  downloads
    ? `<h3 id="claude-desktop">Claude Desktop</h3>
<p>Download ${download(claudeFile)} and open it. Claude asks whether to install it. If nothing happens, drag the file into Claude's window. After an update of the game, download it again.</p>
`
    : ''
}<h3 id="claude-code">Claude Code</h3>
<p>This and the ones below need Node.js 18 or newer too.</p>
${code(commands.claudeCode)}
<h3 id="codex">Codex</h3>
<p>It shares its settings with the ChatGPT app, so this adds it to both:</p>
${code(commands.codex)}
<p>They stop a tool after 60 seconds. On a slow computer, give it longer in the file <code>.codex/config.toml</code> in your home folder:</p>
${code(moreTime)}
<h3 id="cursor">Cursor</h3>
<p><a href="${esc(cursorLink)}">Add it to Cursor</a>, or add this to the file <code>.cursor/mcp.json</code> in your home folder:</p>
${code(settingsJson)}
<h3 id="vs-code">VS Code</h3>
<p><a href="${esc(vsCodeLink)}">Add it to VS Code</a>, or run "MCP: Add Server" from the Command Palette, select "Command (stdio)" and enter <code>${RUN}</code>.</p>
<h3 id="more-apps">Windsurf, Gemini CLI and others</h3>
<p>Add what Cursor's file has above to their MCP settings.</p>
${
  downloads
    ? `<h3>Any agent that uses skills</h3>
${code(commands.skill)}
`
    : ''
}${
  downloads
    ? `<h3>The program in Claude on the web</h3>
<p>Claude has a computer of its own for each chat, and the program can run there. Add it as a skill:</p>
<ol>
<li>Download ${download(skillFile)}.</li>
<li>In Claude's settings, turn on "Code execution and file creation".</li>
<li>Open "Plugins" (or "Customize", then "Skills"), select "Add" and upload the file.</li>
</ol>
`
    : ''
}<h2>What the program can do</h2>
<table><tbody>
<tr><td>Calculate a team</td><td>Its DPS, what each member adds, their stats, and how much Energy Recharge each of them needs. The names are enough: builds and a rotation are filled in, and it says which.</td></tr>
<tr><td>Compare</td><td>Weapons, artifact sets, main stats, constellations, teammates and rotations, by what they do for the whole team.</td></tr>
<tr><td>Find a better rotation</td><td>It plays thousands of rotations for a team, finds builds for the good ones, and says how much the best one adds.</td></tr>
<tr><td>Use what you own</td><td>From the UID of your in-game showcase or the GOOD file of a scanner, it finds who should wear which artifact.</td></tr>
<tr><td>Look things up</td><td>Talents, constellations, weapons and artifact sets, with the numbers of the current version.</td></tr>
<tr><td>Go on by hand</td><td>It opens a team in ${name}, with its rotation and builds.</td></tr>
</tbody></table>
<h2>How right the numbers are</h2>
<p>It is the same engine as the site's: frame data, cooldowns, Energy, buffs and reactions are all part of the result. Each answer names what was assumed: the enemy, constellations, weapons and where the rotation is from. Other calculators and videos use other rotations, enemies and builds, so compare numbers from the same tool only.</p>
<h2>Where it runs</h2>
<p>Nothing is calculated on our servers. The connector gets the names you ask about, answers from numbers it has, and keeps none of it; its card calculates on your device. The program runs on your own computer, and we don't see your teams or files. A UID goes online: the characters it shows in the game come from <a href="https://enka.network/">Enka.Network</a>, through this site. The program also counts which tools are used, never with what; <a href="../privacy/">how to turn that off</a>.</p>
<p>Without an agent, the <a href="../${CALCULATOR_PATH}">team DPS calculator</a> does the same in your browser.</p>
<h2>Agents in your browser</h2>
<p>An agent that works in your browser finds the same tools on this site. It can calculate with your characters and saved teams, save a team, and put a build on your characters. While it calculates, a note at the top of the page shows it and has a Stop button. What it changes can be undone.</p>
<p>Browsers with WebMCP offer the tools to their agent. In a script on the page:</p>
${code(`await stellarOptimizer.tools()
await stellarOptimizer.call('simulate_team', ${JSON.stringify(NATIONAL)})`)}
<h2>On the command line</h2>
<p>An agent that can run commands needs no setup at all:</p>
${code(COMMANDS.join('\n'))}
<p>The program is open source: <a href="${SOURCE}">${name} on GitHub</a>. To open a team with its builds and rotation in ${name} from your own site or tool, use the <a href="../import-spec/">team link format</a>.</p>`
  )
  return page({
    opts,
    path: PAGE,
    title: 'Genshin Impact MCP Server: Team DPS in ChatGPT & Claude',
    description:
      'A free MCP server that lets ChatGPT, Claude, Gemini and other AI agents answer Genshin Impact team DPS, builds and Energy Recharge with calculated numbers.',
    body,
    breadcrumb: [
      { name: opts.siteName, path: '' },
      { name: 'MCP', path: PAGE },
    ],
    extraLd: [
      {
        '@type': 'SoftwareApplication',
        name: `${opts.siteName} for AI agents`,
        url: site + PAGE,
        applicationCategory: 'GameApplication',
        operatingSystem: 'Web, macOS, Windows, Linux',
        license: 'https://www.gnu.org/licenses/agpl-3.0.html',
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      },
    ],
  })
}

/** The built files, by name, and what the skill says of itself */
export interface Downloads {
  version: string
  description: string
  files: Record<string, Buffer>
}

/** Nothing where the package has not been built */
export function readDownloads(): Downloads | undefined {
  const dist = resolve(ROOT, 'dist/apps')
  const skill = join(dist, `mcp/skills/${PACKAGE}/SKILL.md`)
  if (!existsSync(skill)) {
    console.warn(
      '[seo-pages] nothing to download for AI agents on this site: `nx build mcp` makes it'
    )
    return undefined
  }
  const [, description] =
    readFileSync(skill, 'utf8').match(/^description: (.*)$/m) ?? []
  if (!description) throw new Error('[seo-pages] SKILL.md has no description')
  const { version } = JSON.parse(
    readFileSync(join(dist, 'mcp/package.json'), 'utf8')
  ) as { version: string }
  return {
    version,
    description,
    files: Object.fromEntries(
      [skillFile, claudeFile, FOR_SITES].map((file) => [
        file,
        readFileSync(join(dist, 'mcp-downloads', file)),
      ])
    ),
  }
}

const json = (value: object) => `${JSON.stringify(value, null, 2)}\n`

const QUESTIONS = [
  'How much DPS does the Raiden National team do in Genshin Impact?',
  'What are the best weapon and artifacts for Hu Tao in Genshin Impact?',
  'Which of these two Genshin Impact teams does more damage?',
  'How much Energy Recharge does Xiangling need in my Genshin team?',
]

/** What registries of tools for agents read of a site (https://agenticresourcediscovery.org/spec) */
const catalogOf = (opts: Options, { version, description }: Downloads) => ({
  specVersion: '1.0',
  host: {
    displayName: opts.siteName,
    documentationUrl: publicUrl(opts) + PAGE,
  },
  entries: [
    {
      identifier: `urn:air:${new URL(publicUrl(opts)).host}:mcp:${PACKAGE}`,
      displayName: `${opts.siteName}: Genshin Impact team DPS`,
      type: 'application/mcp-server-card+json',
      url: `${CONNECTOR}/server-card`,
      capabilities: [
        'get_team_dps',
        'get_character_build',
        'get_gear_users',
        'get_dps_ranking',
      ],
      representativeQueries: QUESTIONS,
    },
    {
      identifier: `urn:air:${new URL(publicUrl(opts)).host}:skill/${PACKAGE}`,
      displayName: `${opts.siteName}: Genshin Impact DPS calculator`,
      type: 'application/agent-skills+zip',
      url: `${publicUrl(opts)}${SKILL_INDEX}/${skillFile}`,
      version,
      description,
      capabilities: [
        'simulate_team',
        'rank_builds',
        'rank_upgrades',
        'compare_bursts',
        'compare_teammates',
        'stat_sensitivity',
        'list_attacks',
        'energy_recharge',
        'search_rotations',
        'find_teams',
        'optimize_artifacts',
        'get_game_data',
        'export_gcsim',
        'import_gcsim',
      ],
      representativeQueries: [
        ...QUESTIONS,
        'Which of my Genshin artifacts should each character wear?',
      ],
    },
  ],
})

/** The files on the public site, by path */
export function downloadFiles(
  opts: Options,
  downloads: Downloads
): Record<string, string | Uint8Array> {
  if (!isPublic(opts)) return {}
  const { description, files } = downloads
  const forSites = files[FOR_SITES]
  const digest = createHash('sha256').update(forSites).digest('hex')
  const catalog = json(catalogOf(opts, downloads))
  return {
    [PAGE + skillFile]: files[skillFile],
    [PAGE + claudeFile]: files[claudeFile],
    [`${SKILL_INDEX}/${skillFile}`]: forSites,
    [`${SKILL_INDEX}/index.json`]: json({
      $schema: 'https://schemas.agentskills.io/discovery/0.2.0/schema.json',
      skills: [
        {
          name: PACKAGE,
          type: 'archive',
          description,
          url: `/${SKILL_INDEX}/${skillFile}`,
          digest: `sha256:${digest}`,
        },
      ],
    }),
    // (one document under both names: some readers look for only one of them)
    '.well-known/ai-catalog.json': catalog,
    '.well-known/ard.json': catalog,
  }
}
