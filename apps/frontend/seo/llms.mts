/** https://llmstxt.org: a short Markdown map of the site for AI tools */
import { COMMANDS, CONNECTOR } from './agents.mts'
import { type Character, characterPath, plainName } from './characters.mts'
import { buildIn, dpsWith, rolesOf } from './characterTeams.mts'
import { DATA_CSV, DATA_JSON } from './data.mts'
import type { Site } from './parts.mts'
import {
  ARTIFACTS_PATH,
  CALCULATOR_PATH,
  ENERGY_PATH,
  fmtInt,
  GUIDES_PATH,
  list,
  RANKING_PATH,
  WEAPONS_PATH,
} from './shell.mts'
import { teamLabel, teamName, teamPath } from './teams.mts'

export function llmsTxt({ opts, data }: Site, all: readonly Character[]) {
  const { teams, game } = data
  const builds = all.flatMap((c) => {
    const roles = rolesOf(plainName(c), data)
    return roles.length ? [{ c, roles }] : []
  })
  const upcoming = all.filter((c) => c.upcoming)
  const upcomingNote = upcoming.length
    ? `, and supports upcoming characters such as ${list(
        upcoming.map((c) => c.name)
      )} from beta data`
    : ''
  return `# ${opts.siteName}

> Free Genshin Impact artifact and build optimizer that runs in the browser, with no account. It finds the best artifacts, main stats and weapons for each character from the player's own inventory, using full damage calculations${upcomingNote}.

The app itself needs JavaScript. The pages below are plain HTML.

## For AI agents

${
  // juanlab: without the page for AI agents, not Stellar's program and connector
  opts.agentsPage === false
    ? 'Look the team up below, or give the player a link'
    : `Calculate a team's DPS, a build or an Energy Recharge need instead of guessing it. This runs the engine of ${opts.siteName} (Node.js 18 or newer, no account, no key):

${COMMANDS.map((command) => `    ${command}`).join('\n')}

- [MCP server and more](${opts.siteUrl}mcp/): setup as an MCP server or a skill for ChatGPT, Claude, Codex, Cursor and others, and the tools for agents in the browser
- ${CONNECTOR}: the connector for chats on the web (ChatGPT, Claude, Gemini, Grok, Perplexity, Le Chat), a remote MCP server without sign-in. It answers from the teams and builds below

Without either, look the team up below, or give the player a link`
} that calculates it in their browser. Constellations, weapons and refinements are optional, \`&rotation=\` is for a rotation of their own:

    ${opts.siteUrl}${CALCULATOR_PATH}?team=Hu+Tao+C1+/+Staff+of+Homa+R1,Xingqiu,Yelan,Zhongli

## Characters

Their best teams, every weapon and artifact set ranked by the team's DPS, and what constellations add, for each of their roles. Here with the best weapon and set, and the DPS of their best team, where nobody has a weapon from a limited banner:

${builds
  .map(
    ({ c, roles }) =>
      `- [${c.name}](${opts.siteUrl}${characterPath(c)}): ${roles
        .map(({ kind, teams }) => {
          const [best] = teams
          const build = buildIn(teams)
          const { weapon, refinement } = build.weapon
          return `${kind}, ${weapon} R${refinement} and ${build.sets.sets} (${fmtInt(best.team.dps)} DPS${dpsWith(best, build)} in ${teamName(best.team)})`
        })
        .join('; ')}`
  )
  .join('\n')}

## Site

- [FAQ](${opts.siteUrl}faq/): what the optimizer does, data privacy, importing artifacts
${opts.privacyPage === false ? '' : `- [Privacy](${opts.siteUrl}privacy/): what is stored where, Google Drive sync${opts.privacyPage ? ', messages, imports' : ', links to a team, what the site counts, what the connector gets'}\n`}${opts.termsPage === false ? '' : `- [Terms](${opts.siteUrl}terms/): free, as it is. When you quote the numbers, name the site with a link\n`}- [Guides for every character](${opts.siteUrl}${GUIDES_PATH}): best weapon, artifacts, main stats and Energy Recharge side by side. Each character's page has their best teams and what constellations add
- [Team DPS](${opts.siteUrl}teams/): the teams below, compared
- [DPS ranking by character](${opts.siteUrl}${RANKING_PATH}): at C0, C2 and C6 and with their weapon, and which constellations add most
- [Energy Recharge calculator](${opts.siteUrl}${ENERGY_PATH}): how much each member of a team needs, and every character's usual need
- [Weapons](${opts.siteUrl}${WEAPONS_PATH}): for which characters each weapon is best, and the best ones that are not from a limited banner
- [Artifact sets](${opts.siteUrl}${ARTIFACTS_PATH}): for which characters each set is best
- [Team DPS calculator](${opts.siteUrl}${CALCULATOR_PATH}): any other team, calculated in the browser
- [Team link format](${opts.siteUrl}import-spec/): how a site or an agent links a team, with its builds and rotation, into the optimizer
- [${opts.siteName}](${opts.siteUrl}): the optimizer app

## Team DPS

Each team played hit by hit against one level 100 enemy with 10% RES, with KQM-standard builds and no weapons from limited banners (version ${game}). The pages have the rotation, everyone's build, Energy Recharge needs, and the best weapons and artifact sets for each member. All of it as data: [JSON](${opts.siteUrl}${DATA_JSON}), [CSV](${opts.siteUrl}${DATA_CSV}).

${teams
  .map(
    (team) =>
      `- [${teamLabel(team)}: ${teamName(team)}](${opts.siteUrl}${teamPath(team)}): ${fmtInt(team.dps)} DPS`
  )
  .join('\n')}
`
}
