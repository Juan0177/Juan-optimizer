import { text } from 'node:stream/consumers'
import { parseArgs } from 'node:util'
import type { AgentToolDef } from '@genshin-optimizer/gi/agent/catalog'
import {
  AgentError,
  agentTools,
  descriptionOf,
} from '@genshin-optimizer/gi/agent/catalog'
import type { EnginePool } from '@genshin-optimizer/gi/agent/threads'
import type { ToolName } from '@genshin-optimizer/gi/usage'
import { z } from 'zod'
import { openInBrowser } from './browser'
import { changeSettings } from './settings'
import { SITE_URL } from './site'
import type { Usage } from './usage'
import { isCounting } from './usage'

declare const __VERSION__: string

const HELP = `Stellar Optimizer ${__VERSION__}: Genshin Impact team DPS for AI agents (${SITE_URL})

  stellar-optimizer                    Starts the MCP server: what an agent's settings run
  stellar-optimizer <tool> '<input>'   Uses one tool and prints its answer. The input is JSON;
                                       "-" reads it from standard input
  stellar-optimizer help [tool]        The tools, or one tool's input
  stellar-optimizer usage [on|off]     Whether it tells ${SITE_URL} which tools are used

  --inventory <UID or GOOD file>       Loads the player's characters and gear first
  --json                               Prints the answer as JSON
  --picture <folder>                   Saves a picture of the team there, to post or send
  --open                               Opens the team in Stellar Optimizer in the browser

Example:
  stellar-optimizer simulate_team '{"members": [{"character": "Raiden"}, {"character": "Xingqiu"}, {"character": "Bennett"}, {"character": "Xiangling"}]}'
`

const toolList = Object.values<AgentToolDef<ToolName>>(agentTools)

export const helpText = () =>
  [
    HELP,
    'Tools:',
    ...toolList.map((tool) => `  ${tool.name}: ${descriptionOf(tool)}`),
    '',
  ].join('\n')

function toolHelp(name: string) {
  const found = toolList.find((tool) => tool.name === name)
  if (!found)
    throw new AgentError(
      `There is no tool "${name}". There are: ${toolList.map((tool) => tool.name).join(', ')}.`
    )
  const schema = JSON.stringify(z.toJSONSchema(found.input), null, 2)
  return `${found.name}: ${descriptionOf(found)}\n\nInput, as JSON Schema:\n${schema}\n`
}

async function inputOf(given = '{}') {
  const json = given === '-' ? await text(process.stdin) : given
  try {
    return JSON.parse(json) as unknown
  } catch (error) {
    throw new AgentError(`The input is not JSON: ${(error as Error).message}`)
  }
}

const COUNTED =
  'which tools are used, how often, how long they take and how they end; the app that uses them, the version and the system, and whether that is in a container; whether it is the first time today, this week, this month or ever, which only this computer remembers; and for a fault of the program, the kind of error and where in it. Never a team, a character, a UID, a file or a question, nor who you are'

/** Says whether tools used are counted, or changes it for every app on this computer */
function usageText(wanted: string | undefined) {
  if (wanted && !['on', 'off'].includes(wanted))
    throw new AgentError('Write "usage on" or "usage off".')
  const file = wanted && changeSettings({ usage: wanted === 'on' })
  const isOn = isCounting()
  return [
    `Usage counts are ${isOn ? 'on' : 'off'}.${file ? ` Saved in ${file}.` : ''}`,
    ...(wanted === 'on' && !isOn
      ? [
          'An environment variable keeps them off: DO_NOT_TRACK, STELLAR_OPTIMIZER_USAGE or CI.',
        ]
      : []),
    `What they are: ${COUNTED}.`,
    ...(isOn ? ['"stellar-optimizer usage off" turns them off.'] : []),
    '',
  ].join('\n')
}

const inventoryInput = (given: string) =>
  /^\d+$/.test(given) ? { uid: given } : { file: given }

/** One tool from the command line, for agents with a shell and no MCP. Returns the exit code. */
export async function runCommand(
  args: string[],
  pool: EnginePool,
  usage?: Usage
) {
  let end: ReturnType<Usage['begin']> | undefined
  try {
    const { values, positionals } = parseArgs({
      args,
      allowPositionals: true,
      options: {
        inventory: { type: 'string' },
        json: { type: 'boolean' },
        open: { type: 'boolean' },
        picture: { type: 'string' },
        help: { type: 'boolean', short: 'h' },
        version: { type: 'boolean', short: 'v' },
      },
    })
    const [name, input] = positionals
    if (values.version) {
      process.stdout.write(`${__VERSION__}\n`)
      return 0
    }
    if (!name || name === 'help' || values.help) {
      const about = name === 'help' ? input : name
      process.stdout.write(about ? toolHelp(about) : helpText())
      return 0
    }
    if (name === 'usage') {
      process.stdout.write(usageText(input))
      return 0
    }
    const tool = toolList.find((one) => one.name === name)
    if (tool) end = usage?.begin(tool.name, 'Command line')
    if (values.inventory)
      await pool.run('load_inventory', inventoryInput(values.inventory))
    const answer = await pool.run(name, await inputOf(input))
    const { data, link, picture } = answer
    process.stdout.write(
      values.json
        ? `${JSON.stringify({ ...data, ...(link && { link }) }, null, 2)}\n`
        : `${answer.text}\n${link ? `Link: ${link}\n` : ''}`
    )
    if (values.picture && picture) {
      const { drawPicture } = await import('./picture.js')
      const made = await drawPicture([picture], { folder: values.picture })
      if (!made?.file)
        throw new AgentError(
          made
            ? `No picture could be saved in ${values.picture}.`
            : 'Pictures need the package @napi-rs/canvas: "npx -y stellar-optimizer" brings it along.'
        )
      // (JSON is all that standard output has with --json)
      process[values.json ? 'stderr' : 'stdout'].write(
        `Picture: ${made.file}\n`
      )
    }
    if (values.open && link) await openInBrowser(link)
    end?.()
    return 0
  } catch (error) {
    end?.({ error })
    process.stderr.write(
      `${error instanceof Error ? error.message : String(error)}\n`
    )
    return 1
  } finally {
    await Promise.all([pool.close(), usage?.tell()])
  }
}
