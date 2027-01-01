import type { CallToolResult } from '@modelcontextprotocol/server'
import { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import { TEAM_REPLY } from '../../../apps/frontend/seo/facts'
import { CARD_ADDRESS, CARD_TYPE, card } from './card'
import { characterBuild } from './character'
import { gearUsers } from './gear'
import { ICON } from './icon'
import { dpsRanking } from './ranking'
import { TITLE, VERSION } from './serverCard'
import type { Site } from './site'
import { QuestionError, teamDps } from './team'

const instructions = `Genshin Impact damage and builds, calculated by Stellar Optimizer hit by hit with the game's own data: how much DPS a team does, a character's best weapons, artifact sets and main stats, how much Energy Recharge they need, what a constellation or their signature weapon adds, and who does the most damage.
- A number is for the constellations and weapons named with it, standard artifacts and one enemy. It changes with each of them, so the player needs to know them too.
- Less than about 2% apart is a tie.
- Every answer names the page its numbers are from.`

const readsOnly = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
}
const character = z.string().max(60)

const teamQuestion = z.object({
  team: z
    .string()
    .max(60)
    .optional()
    .describe(
      'What players call the team, e.g. "Raiden National". Only when the player named no members'
    ),
  members: z
    .array(
      z.object({
        character: character.describe(
          'As the player writes it, short names too: "Hu Tao", "XL", "Pyro Traveler"'
        ),
        constellation: z
          .number()
          .int()
          .min(0)
          .max(6)
          .optional()
          .describe('Only one the player named, else left out'),
        weapon: z.string().max(60).optional().describe('e.g. "Staff of Homa"'),
        refinement: z
          .number()
          .int()
          .min(1)
          .max(5)
          .optional()
          .describe("The weapon's, only one the player named"),
      })
    )
    .min(1)
    .max(4)
    .optional()
    .describe('The characters in the team, one to four'),
  rotation: z
    .string()
    .max(2000)
    .optional()
    .describe(
      'The loop, only one the player gave, e.g. "Furina E Q > Yelan E Q > Hu Tao E N2CJ x9"'
    ),
  opener: z
    .string()
    .max(2000)
    .optional()
    .describe(
      'What is played once, before the loop: the first rotation, where the player starts another way. e.g. "Furina E". Only with "rotation"'
    ),
})
const characterQuestion = z.object({
  character: character.describe('e.g. "Raiden Shogun"'),
})
const gearQuestion = z.object({
  name: z.string().max(80).describe('e.g. "Staff of Homa" or "Golden Troupe"'),
})
const rankingQuestion = z.object({
  of: z
    .enum(['teams', 'characters'])
    .describe('Whole teams, or main DPS characters, each in their best team'),
  with: z
    .array(character)
    .max(4)
    .optional()
    .describe('Only teams with all of these, or only these characters'),
  element: z
    .enum(['pyro', 'hydro', 'anemo', 'electro', 'dendro', 'cryo', 'geo'])
    .optional()
    .describe('Only teams with someone of it, or only characters of it'),
  maxFiveStars: z
    .number()
    .int()
    .min(0)
    .max(4)
    .optional()
    .describe(
      'Only teams with no more 5★ characters than this, besides the Traveler: 0 for a free-to-play team'
    ),
  constellation: z
    .number()
    .int()
    .min(0)
    .max(6)
    .optional()
    .describe("Characters' constellation, 0 if left out"),
  limit: z
    .number()
    .int()
    .min(1)
    .max(40)
    .optional()
    .describe('How many to list, 10 if left out'),
})

/** The answer in words; what the chat can put right is said so, the rest is ours */
async function answered(
  answer: () => Promise<CallToolResult>,
  onEnd: (ending: Ending) => void
): Promise<CallToolResult> {
  try {
    const found = await answer()
    onEnd('done')
    return found
  } catch (error) {
    const isAsked = error instanceof QuestionError
    onEnd(isAsked ? 'asked' : 'broke')
    const text = isAsked
      ? error.message
      : 'The numbers could not be loaded. Try once more in a moment.'
    return { isError: true, content: [{ type: 'text', text }] }
  }
}
const inWords = (text: string): CallToolResult => ({
  content: [{ type: 'text', text }],
})

/** How a tool answered: `asked`, that the question has to be put another way */
export type Ending = 'done' | 'asked' | 'broke'

/**
 * `hasCard`: whether an answer comes with the card. Not every app lets it load. `onAnswer`: told of
 * each answer, never with what was asked.
 */
export function createServer(
  site: Site,
  hasCard: boolean,
  onAnswer: (tool: string, ending: Ending) => void = () => {}
) {
  const answer = (tool: string, work: () => Promise<CallToolResult>) =>
    answered(work, (ending) => onAnswer(tool, ending))
  const server = new McpServer(
    {
      name: 'stellar-optimizer',
      title: TITLE,
      version: VERSION,
      websiteUrl: `${site.url}/`,
      icons: [{ src: ICON, mimeType: 'image/png', sizes: ['128x128'] }],
    },
    { instructions }
  )

  server.registerTool(
    'get_team_dps',
    {
      title: 'Genshin team DPS',
      description:
        'The damage per second of one Genshin Impact team: in total and by character, with the builds, Energy Recharge and rotation behind it. Use it for how much damage a team does, and once per team or weapon to compare. Leave out constellations and weapons the player did not name: the usual ones are used.',
      inputSchema: teamQuestion,
      annotations: readsOnly,
      ...(hasCard && {
        _meta: {
          ui: { resourceUri: CARD_ADDRESS },
          'openai/toolInvocation/invoking': 'Looking the team up',
          'openai/toolInvocation/invoked': 'Team DPS',
        },
      }),
    },
    (question) =>
      answer('get_team_dps', async () => {
        const { text, reply } = await teamDps(question, site, hasCard)
        return {
          ...inWords(text),
          ...(hasCard && { _meta: { [TEAM_REPLY]: reply } }),
        }
      })
  )

  server.registerTool(
    'get_character_build',
    {
      title: 'Genshin character build',
      description:
        "A Genshin Impact character's best weapons, artifact sets and main stats, each with how much of the team's DPS it keeps, the Energy Recharge they need, what each constellation and their signature weapon add, and the teams they are in.",
      inputSchema: characterQuestion,
      annotations: readsOnly,
    },
    (question) =>
      answer('get_character_build', async () =>
        inWords(await characterBuild(question, site))
      )
  )

  server.registerTool(
    'get_gear_users',
    {
      title: 'Who a Genshin weapon or artifact set is for',
      description:
        "The Genshin Impact characters a weapon or artifact set is best for, and others it is good for, by their team's DPS with it. For the best weapon or set of one character, get_character_build has more.",
      inputSchema: gearQuestion,
      annotations: readsOnly,
    },
    (question) =>
      answer('get_gear_users', async () =>
        inWords(await gearUsers(question, site))
      )
  )

  server.registerTool(
    'get_dps_ranking',
    {
      title: 'Genshin DPS ranking',
      description:
        'Genshin Impact teams, or main DPS characters in their best team, in order of team DPS. Use it for who does the most damage, the best teams with someone or without 5★ characters, and what a constellation changes in the order.',
      inputSchema: rankingQuestion,
      annotations: readsOnly,
    },
    (question) =>
      answer('get_dps_ranking', async () =>
        inWords(await dpsRanking(question, site))
      )
  )

  if (hasCard)
    server.registerResource(
      'team',
      CARD_ADDRESS,
      { title: 'Team DPS', mimeType: CARD_TYPE },
      async () => ({ contents: [card(site)] })
    )
  return server
}
