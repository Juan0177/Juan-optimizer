import type {
  AgentAnswer,
  AgentToolDef,
} from '@genshin-optimizer/gi/agent/catalog'
import {
  AgentError,
  agentInstructions,
  agentTools,
  descriptionOf,
  givenInput,
} from '@genshin-optimizer/gi/agent/catalog'
import type {
  AnsweredTeams,
  EnginePool,
} from '@genshin-optimizer/gi/agent/threads'
import { createAnsweredTeams } from '@genshin-optimizer/gi/agent/threads'
import type { ToolName } from '@genshin-optimizer/gi/usage'
import type {
  CallToolResult,
  ServerContext,
  StandardSchemaWithJSON,
} from '@modelcontextprotocol/server'
import { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import { agentNameOf } from './agentName'
import { openInBrowser } from './browser'
import { pictureInput } from './pictureInput'
import { SITE_URL } from './site'
import type { Usage } from './usage'

declare const __VERSION__: string

const instructions = `${agentInstructions}
- Each simulated team gets a "name" ("team-3"). Offer the player to see it: open_team shows it in Stellar Optimizer in their browser, where they can change everything. A picture of it to post or send: share_picture.`

interface Host {
  server: McpServer
  teams: AnsweredTeams
  usage: Usage | undefined
}

/** A tool's input for a client. `$schema` is left out: it names the dialect MCP has without it, in every tool */
function toldSchema<Input extends z.ZodObject>(
  input: Input
): StandardSchemaWithJSON<z.input<Input>, z.output<Input>> {
  const { jsonSchema, ...standard } = input['~standard']
  type Options = Parameters<typeof jsonSchema.input>[0]
  const without = ({ $schema: _, ...schema }: Record<string, unknown>) => schema
  return {
    '~standard': {
      ...standard,
      jsonSchema: {
        input: (options: Options) => without(jsonSchema.input(options)),
        output: (options: Options) => without(jsonSchema.output(options)),
      },
    },
  }
}

const failed = (text: string): CallToolResult => ({
  isError: true,
  content: [{ type: 'text', text }],
})

/** In an answer's `_meta`, which clients don't show: for the scripts of the site's own pages */
const KQM_FIGURES = 'stellaroptimizer.com/kqm'

function shown(
  answer: AgentAnswer,
  teams: AnsweredTeams,
  tool: AgentToolDef,
  input: unknown
) {
  const { data, text, link, kqm } = answer
  const name = link && teams.add(answer, tool, input)
  return {
    content: [
      { type: 'text' as const, text: name ? `${text}\nName: ${name}` : text },
    ],
    structuredContent: name ? { name, ...data } : data,
    ...(kqm && { _meta: { [KQM_FIGURES]: kqm } }),
  }
}

/** Runs a call of a tool: what the caller can put right, and faults, are answers too */
async function answered(
  { server, usage }: Host,
  tool: ToolName,
  context: ServerContext,
  run: () => Promise<CallToolResult>
) {
  const end = usage?.begin(tool, agentNameOf(server, context))
  try {
    const result = await run()
    end?.()
    return result
  } catch (error) {
    end?.({ error, isStopped: context.mcpReq.signal.aborted })
    const message = error instanceof Error ? error.message : String(error)
    return failed(
      error instanceof AgentError
        ? message
        : `Stellar Optimizer could not finish this (${message}). That is a fault in it, not in the input: please report it with the Feedback button on ${SITE_URL}.`
    )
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

function register(host: Host, tool: AgentToolDef<ToolName>, pool: EnginePool) {
  const { server, teams } = host
  const { name, title, isOnline } = tool
  server.registerTool(
    name,
    {
      title,
      description: descriptionOf(tool),
      inputSchema: toldSchema(givenInput(tool)),
      // (what load_inventory loads stays in this process: nothing of the player's changes)
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: !!isOnline,
      },
    },
    (given, context) =>
      answered(host, name, context, async () => {
        const input = teams.inputOf(tool, given)
        const answer = await pool.run(name, input, {
          signal: context.mcpReq.signal,
          agentName: agentNameOf(server, context),
          ...progressTo(context),
        })
        return shown(answer, teams, tool, input)
      })
  )
}

function registerSharePicture(host: Host) {
  const { server, teams } = host
  server.registerTool(
    'share_picture',
    {
      title: 'Make a picture of a team',
      description:
        'Use this when the player wants an image of a team to post or send: its DPS, builds, shares of the damage, Energy Recharge and rotation, with the characters’ art, as Stellar Optimizer’s own share pictures. For a team that was simulated here, or several compared in one picture. Saves a PNG and returns it. Do not draw such a picture yourself.',
      inputSchema: toldSchema(pictureInput),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    (input, context) =>
      answered(host, 'share_picture', context, async () => {
        const answers = [input.team, ...(input.compareWith ?? [])].map((name) =>
          teams.get(name)
        )
        const { drawPicture } = await import('./picture.js')
        const made = await drawPicture(
          answers.map(({ picture }) => picture!),
          input
        )
        if (!made)
          throw new AgentError(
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
      })
  )
}

function registerOpenTeam(host: Host) {
  const { server, teams } = host
  server.registerTool(
    'open_team',
    {
      title: 'Show a team in Stellar Optimizer',
      description:
        'Use this when the player wants to see, change, keep or share a team that was simulated here. Opens it in Stellar Optimizer in their browser, with its builds and rotation, and returns the link. Not for calculating: the page shows the same numbers.',
      inputSchema: toldSchema(
        z.object({
          team: z.string().describe('The name in the answer, e.g. "team-3"'),
          onlyLink: z
            .boolean()
            .optional()
            .describe('true: return the link without opening it'),
        })
      ),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    ({ team, onlyLink }, context) =>
      answered(host, 'open_team', context, async () => {
        const link = teams.get(team).link!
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
      })
  )
}

/** Stellar Optimizer's tools as an MCP server; the calculations run in `pool` */
export function createServer(pool: EnginePool, usage?: Usage) {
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
  const host: Host = { server, usage, teams: createAnsweredTeams() }
  for (const tool of Object.values(agentTools)) register(host, tool, pool)
  registerSharePicture(host)
  registerOpenTeam(host)
  return server
}
