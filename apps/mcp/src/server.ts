import type {
  AgentAnswer,
  AgentToolDef,
} from '@genshin-optimizer/gi/agent/catalog'
import {
  AgentError,
  agentInstructions,
  agentTools,
  descriptionOf,
} from '@genshin-optimizer/gi/agent/catalog'
import type {
  AnsweredTeams,
  EnginePool,
} from '@genshin-optimizer/gi/agent/threads'
import { createAnsweredTeams } from '@genshin-optimizer/gi/agent/threads'
import type {
  CallToolResult,
  ServerContext,
} from '@modelcontextprotocol/server'
import { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import { agentNameOf } from './agentName'
import { openInBrowser } from './browser'
import { pictureInput } from './pictureInput'
import { SITE_URL } from './site'

declare const __VERSION__: string

const instructions = `${agentInstructions}
- Each simulated team gets a "name" ("team-3"). Offer the player to see it: open_team shows it in Stellar Optimizer in their browser, where they can change everything. A picture of it to post or send: share_picture.`

const failed = (text: string): CallToolResult => ({
  isError: true,
  content: [{ type: 'text', text }],
})

function shown(answer: AgentAnswer, teams: AnsweredTeams) {
  const { data, text, link } = answer
  const name = link && teams.add(answer)
  return {
    content: [
      { type: 'text' as const, text: name ? `${text}\nName: ${name}` : text },
    ],
    structuredContent: name ? { name, ...data } : data,
  }
}

/** Tells the client how far a call is, if it asked to be told */
function progressTo({ mcpReq }: ServerContext) {
  const progressToken = mcpReq._meta?.progressToken
  if (progressToken === undefined) return {}
  return {
    onProgress: ({
      progress,
      message,
    }: {
      progress: number
      message: string
    }) => {
      mcpReq
        .notify({
          method: 'notifications/progress',
          params: { progressToken, progress, total: 1, message },
        })
        .catch(() => {})
    },
  }
}

function register(
  server: McpServer,
  tool: AgentToolDef,
  pool: EnginePool,
  teams: AnsweredTeams
) {
  const { name, title, input, isOnline } = tool
  server.registerTool(
    name,
    {
      title,
      description: descriptionOf(tool),
      inputSchema: input,
      // (what load_inventory loads stays in this process: nothing of the player's changes)
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: !!isOnline,
      },
    },
    async (given, context) => {
      try {
        const answer = await pool.run(name, given, {
          signal: context.mcpReq.signal,
          agentName: agentNameOf(server, context),
          ...progressTo(context),
        })
        return shown(answer, teams)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        return failed(
          error instanceof AgentError
            ? message
            : `Stellar Optimizer could not finish this (${message}). That is a fault in it, not in the input: please report it with the Feedback button on ${SITE_URL}.`
        )
      }
    }
  )
}

const unknownTeam = (team: string, teams: AnsweredTeams) =>
  `There is no "${team}" in this session. ${teams.names().length ? `There are: ${teams.names().join(', ')}.` : 'Simulate a team first.'}`

function registerSharePicture(server: McpServer, teams: AnsweredTeams) {
  server.registerTool(
    'share_picture',
    {
      title: 'Make a picture of a team',
      description:
        'Use this when the player wants an image of a team to post or send: its DPS, builds, shares of the damage, Energy Recharge and rotation, with the characters’ art, as Stellar Optimizer’s own share pictures. For a team that was simulated here, or several compared in one picture. Saves a PNG and returns it. Do not draw such a picture yourself.',
      inputSchema: pictureInput,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    async (input) => {
      const asked = [input.team, ...(input.compareWith ?? [])]
      const answers = asked.map((name) => ({ name, ...teams.get(name) }))
      const unknown = answers.find(({ picture }) => !picture)
      if (unknown) return failed(unknownTeam(unknown.name, teams))
      try {
        const { drawPicture } = await import('./picture.js')
        const made = await drawPicture(
          answers.map(({ picture }) => picture!),
          input
        )
        if (!made)
          return failed(
            `Pictures can't be drawn by this installation: it lacks the package @napi-rs/canvas, which "npx -y stellar-optimizer" brings along. In Stellar Optimizer the player gets the same picture with "Share" beside the team's result: ${answers[0]!.link}`
          )
        const { shown, file, lacksArt } = made
        return {
          content: [
            {
              type: 'image',
              data: shown.toString('base64'),
              mimeType: 'image/jpeg',
            },
            {
              type: 'text',
              text: [
                file
                  ? `Saved as ${file}, larger than shown here.`
                  : 'It could not be saved: give a "folder" that can be written to.',
                ...(lacksArt
                  ? [
                      `Some art is missing, as ${SITE_URL} could not be reached.`,
                    ]
                  : []),
              ].join(' '),
            },
          ],
          structuredContent: { ...(file && { file }), lacksArt },
        }
      } catch (error) {
        if (error instanceof AgentError) return failed(error.message)
        throw error
      }
    }
  )
}

function registerOpenTeam(server: McpServer, teams: AnsweredTeams) {
  server.registerTool(
    'open_team',
    {
      title: 'Show a team in Stellar Optimizer',
      description:
        'Use this when the player wants to see, change, keep or share a team that was simulated here. Opens it in Stellar Optimizer in their browser, with its builds and rotation, and returns the link. Not for calculating: the page shows the same numbers.',
      inputSchema: z.object({
        team: z.string().describe('The name in the answer, e.g. "team-3"'),
        onlyLink: z
          .boolean()
          .optional()
          .describe('true: return the link without opening it'),
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async ({ team, onlyLink }) => {
      const link = teams.get(team)?.link
      if (!link) return failed(unknownTeam(team, teams))
      const isOpened = !onlyLink && (await openInBrowser(link))
      return {
        content: [
          {
            type: 'text',
            text: isOpened
              ? `Opened in the player's browser. Link: ${link}`
              : `${onlyLink ? '' : 'No browser could be opened here. '}Link: ${link}`,
          },
        ],
        structuredContent: { isOpened, link },
      }
    }
  )
}

/** Stellar Optimizer's tools as an MCP server; the calculations run in `pool` */
export function createServer(pool: EnginePool) {
  const server = new McpServer(
    {
      name: 'stellar-optimizer',
      title: 'Stellar Optimizer',
      version: __VERSION__,
      websiteUrl: SITE_URL,
      icons: [
        {
          src: `${SITE_URL}/android-chrome-512x512.png`,
          mimeType: 'image/png',
          sizes: ['512x512'],
        },
      ],
    },
    { instructions }
  )
  const teams = createAnsweredTeams()
  for (const tool of Object.values(agentTools))
    register(server, tool, pool, teams)
  registerSharePicture(server, teams)
  registerOpenTeam(server, teams)
  return server
}
