/**
 * `/ai-agents/`: how ChatGPT, Claude and other agents calculate with the site's engine (apps/mcp),
 * with the files to download for apps that take one, and what `npx skills add <site>` looks for
 * (all made by `nx build mcp`)
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import {
  code,
  esc,
  isPublic,
  type Options,
  page,
  publicUrl,
  ROOT,
} from './shell.mts'

const NAME = 'stellar-optimizer'
/** The command for every agent that can run one */
const RUN = `npx -y ${NAME}`
const SOURCE = 'https://github.com/s-naveen/stellar-optimizer'

const PAGE = 'ai-agents/'
const SKILL_FILE = `${NAME}.zip`
const DESKTOP_FILE = `${NAME}.mcpb`
/** Where https://github.com/vercel-labs/skills looks on a site */
const SKILL_INDEX = '.well-known/agent-skills'
/** (the skill's files without a folder around them) */
const FOR_SITES = `${NAME}-skill.zip`

export const asCommand = (tool: string, input: object) =>
  `${RUN} ${tool} '${JSON.stringify(input)}'`

const EXAMPLES = [
  'How much DPS does Raiden, Xingqiu, Bennett, Xiangling do?',
  "Is Staff of Homa or a refined Dragon's Bane better for Hu Tao in this team, and by how much?",
  'How much Energy Recharge does Xiangling need in this rotation?',
  'What does C1 change for my Neuvillette team?',
  'Find a better rotation for this team.',
  'Here is my GOOD file. Which artifacts should each of them wear?',
]

const NATIONAL = {
  members: ['Raiden', 'Xingqiu', 'Bennett', 'Xiangling'].map((character) => ({
    character,
  })),
}

/** What an agent with a shell can run as it is */
export const COMMANDS = [asCommand('simulate_team', NATIONAL), `${RUN} help`]

const forMost = `{
  "mcpServers": {
    "${NAME}": {
      "command": "npx",
      "args": ["-y", "${NAME}"]
    }
  }
}`
const forVsCode = { name: NAME, command: 'npx', args: ['-y', NAME] }
const forCodex = `[mcp_servers.${NAME}]
command = "npx"
args = ["-y", "${NAME}"]
tool_timeout_sec = 300`

const megabytes = (bytes: number) => `${(bytes / 1e6).toFixed(1)} MB`

export function agentsPage(opts: Options, downloads: Downloads | undefined) {
  const name = esc(opts.siteName)
  const site = publicUrl(opts)
  const download = (file: string) =>
    `<a href="${site}${PAGE}${file}">${file}</a> (${megabytes(downloads?.files[file].length ?? 0)})`
  const body = `<h1>Genshin Impact DPS in ChatGPT, Claude and other AI agents</h1>
<p class="lead">Ask an AI how much damage a team does, and it usually guesses from memory. With ${name} it calculates: it plays the rotation hit by hit, with the game's own numbers. Free, with no account, on your own computer.</p>
<h2>What you can ask</h2>
<ul>
${EXAMPLES.map((example) => `<li>${esc(example)}</li>`).join('\n')}
</ul>
<h2>Set it up on your computer</h2>
<p>You do this once. Then ask as you always do: the agent calculates whenever a number is needed.</p>
${
  downloads
    ? `<h3>Claude Desktop</h3>
<p>Download ${download(DESKTOP_FILE)} and open it. Claude asks whether to install it. After an update of the game, download it again.</p>
`
    : ''
}<h3>Claude Code</h3>
<p>This and the ones below need <a href="https://nodejs.org">Node.js</a> 18 or newer. The program is small and downloads on first use. If one of them can't start it on Windows, put <code>cmd /c</code> before <code>npx</code>.</p>
${code(`claude mcp add --scope user ${NAME} -- ${RUN}`)}
<h3>The ChatGPT desktop app and Codex</h3>
<p>They share their settings, so this is for both:</p>
${code(`codex mcp add ${NAME} -- ${RUN}`)}
<p>Without the <code>codex</code> command, add this to the file <code>.codex/config.toml</code> in your home folder and restart ChatGPT:</p>
${code(forCodex)}
<h3>Cursor, Windsurf, Gemini CLI and others</h3>
<p>Add this to their MCP settings:</p>
${code(forMost)}
<h3>VS Code</h3>
${code(`code --add-mcp '${JSON.stringify(forVsCode)}'`)}
${
  downloads
    ? `<h3>Any agent that uses skills</h3>
${code(`npx skills add ${site.replace(/\/$/, '')}`)}
`
    : ''
}<h2>On the web or on your phone</h2>
<p>ChatGPT and Claude have a computer of their own for each chat. The program runs there, so you need nothing on yours.</p>
<h3>ChatGPT</h3>
<p>Ask it to get the program:</p>
${code(`Install the npm package ${NAME} and calculate the team DPS of Raiden, Xingqiu, Bennett and Xiangling with it.`)}
<h3>Claude</h3>
${
  downloads
    ? `<p>The same works in Claude. To have it in every chat, add it as a skill once:</p>
<ol>
<li>Download ${download(SKILL_FILE)}.</li>
<li>In Claude's settings, turn on "Code execution and file creation".</li>
<li>Open <a href="https://claude.ai/customize/skills/yours">your skills</a>, select Add, then Upload skill, and choose the file.</li>
</ol>
`
    : '<p>The same works in Claude.</p>\n'
}<h2>What it can do</h2>
<table><tbody>
<tr><td>Calculate a team</td><td>Its DPS, what each member adds, their stats, and how much Energy Recharge each of them needs. The names are enough: builds and a rotation are filled in, and it says which.</td></tr>
<tr><td>Compare</td><td>Weapons, artifact sets, main stats, constellations, teammates and rotations, by what they do for the whole team.</td></tr>
<tr><td>Find a better rotation</td><td>It plays thousands of rotations for a team, finds builds for the good ones, and says how much the best one adds.</td></tr>
<tr><td>Use what you own</td><td>From the UID of your in-game showcase or the GOOD file of a scanner, it finds who should wear which artifact.</td></tr>
<tr><td>Look things up</td><td>Talents, constellations, weapons and artifact sets, with the numbers of the current version.</td></tr>
<tr><td>Go on by hand</td><td>It opens a team in ${name}, with its rotation and builds.</td></tr>
</tbody></table>
<h2>How right the numbers are</h2>
<p>It is the same engine as the site's: frame data, cooldowns, Energy, buffs and reactions are all part of the result. <a href="../teams/">These teams</a> are calculated with it. Each answer names what was assumed: the enemy, constellations, weapons and where the rotation is from. Other calculators and videos use other rotations, enemies and builds, so compare numbers from the same tool only.</p>
<h2>Where it runs</h2>
<p>On your own computer, or on the one that ChatGPT or Claude has for the chat. Nothing is calculated on our servers, and we don't see your teams or files. Only a UID goes online: the characters it shows in the game come from <a href="https://enka.network/">Enka.Network</a>, through this site.</p>
<h2>Agents in your browser</h2>
<p>An agent that works in your browser finds the same tools on this site. It can calculate with your characters and saved teams, save a team, and put a build on your characters. While it calculates, a note at the top of the page shows it and has a Stop button. What it changes can be undone.</p>
<p>Browsers with WebMCP offer the tools to their agent. In a script on the page:</p>
${code(`await stellarOptimizer.tools()
await stellarOptimizer.call('simulate_team', ${JSON.stringify(NATIONAL)})`)}
<h2>On the command line</h2>
<p>An agent that can run commands needs no setup at all:</p>
${code(COMMANDS.join('\n'))}
<p>The program is open source: <a href="${SOURCE}">${name} on GitHub</a>.</p>`
  return page({
    opts,
    path: PAGE,
    title: `Genshin DPS in ChatGPT, Claude & Other AI Agents | ${opts.siteName}`,
    description:
      'Let ChatGPT, Claude and other AI agents calculate Genshin Impact team DPS, builds and Energy Recharge instead of guessing. Free, on your own computer.',
    body,
    breadcrumb: [
      { name: opts.siteName, path: '' },
      { name: 'AI agents', path: PAGE },
    ],
    extraLd: [
      {
        '@type': 'SoftwareApplication',
        name: `${opts.siteName} for AI agents`,
        url: site + PAGE,
        applicationCategory: 'GameApplication',
        operatingSystem: 'macOS, Windows, Linux',
        softwareRequirements: 'Node.js 18 or newer',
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
  const skill = join(dist, `mcp/skills/${NAME}/SKILL.md`)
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
      [SKILL_FILE, DESKTOP_FILE, FOR_SITES].map((file) => [
        file,
        readFileSync(join(dist, 'mcp-downloads', file)),
      ])
    ),
  }
}

const json = (value: object) => `${JSON.stringify(value, null, 2)}\n`

/** What registries of tools for agents read of a site (https://agenticresourcediscovery.org/spec) */
const catalogOf = (opts: Options, { version, description }: Downloads) => ({
  specVersion: '1.0',
  host: {
    displayName: opts.siteName,
    documentationUrl: publicUrl(opts) + PAGE,
  },
  entries: [
    {
      identifier: `urn:air:${new URL(publicUrl(opts)).host}:skill/${NAME}`,
      displayName: `${opts.siteName}: Genshin Impact DPS calculator`,
      type: 'application/agent-skills+zip',
      url: `${publicUrl(opts)}${SKILL_INDEX}/${SKILL_FILE}`,
      version,
      description,
      capabilities: [
        'simulate_team',
        'rank_builds',
        'search_rotations',
        'find_teams',
        'optimize_artifacts',
        'get_game_data',
      ],
      representativeQueries: [
        'How much DPS does the Raiden National team do in Genshin Impact?',
        'What are the best weapon and artifacts for Hu Tao in Genshin Impact?',
        'Which of these two Genshin Impact teams does more damage?',
        'How much Energy Recharge does Xiangling need in my Genshin team?',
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
    [PAGE + SKILL_FILE]: files[SKILL_FILE],
    [PAGE + DESKTOP_FILE]: files[DESKTOP_FILE],
    [`${SKILL_INDEX}/${SKILL_FILE}`]: forSites,
    [`${SKILL_INDEX}/index.json`]: json({
      $schema: 'https://schemas.agentskills.io/discovery/0.2.0/schema.json',
      skills: [
        {
          name: NAME,
          type: 'archive',
          description,
          url: `/${SKILL_INDEX}/${SKILL_FILE}`,
          digest: `sha256:${digest}`,
        },
      ],
    }),
    // (one document under both names: some readers look for only one of them)
    '.well-known/ai-catalog.json': catalog,
    '.well-known/ard.json': catalog,
  }
}
