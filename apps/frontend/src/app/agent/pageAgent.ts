import type {
  AgentAnswer,
  AgentToolDef,
} from '@genshin-optimizer/gi/agent/catalog'
import {
  AgentError,
  agentTools,
  descriptionOf,
} from '@genshin-optimizer/gi/agent/catalog'
import type { StartEngine } from '@genshin-optimizer/gi/agent/threads'
import { createAnsweredTeams } from '@genshin-optimizer/gi/agent/threads'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { charKeyToLocGenderedCharKey } from '@genshin-optimizer/gi/consts'
import { i18n } from '@genshin-optimizer/gi/i18n'
import { readTeamLink, teamLinkFromText } from '@genshin-optimizer/gi/team-link'
import { showUndoToast } from '@genshin-optimizer/gi/ui'
import { z } from 'zod'
import type { UndoChange } from './changes'
import { addTeam, wear } from './changes'
import { createEngineThreads } from './engineThreads'
import type { AgentPage } from './page'
import type { SiteInput, SiteToolName } from './siteTools'
import { siteTools } from './siteTools'
import { agentWork } from './work'

export interface PageTool {
  name: string
  title: string
  description: string
  inputSchema: object
  /** Changes nothing of the player's */
  isReading: boolean
  /** Moves what the player has */
  isConsequential: boolean
}

export interface PageAnswer {
  /** What it is called in later calls ("team-3") */
  name?: string
  text: string
  data: Record<string, unknown>
  link?: string
}

export interface PageAgent {
  tools: readonly PageTool[]
  call: (
    name: string,
    input?: unknown,
    options?: { signal?: AbortSignal }
  ) => Promise<PageAnswer>
}

/** Shown once a call takes this long: most are over at once (ms) */
const SHOWN_AFTER = 600

const { load_inventory: _imported, ...engineTools } = agentTools

const isSiteTool = (name: string): name is SiteToolName =>
  (Object.keys(siteTools) as string[]).includes(name)

const pageTool = (tool: AgentToolDef): PageTool => ({
  name: tool.name,
  title: tool.title,
  description: descriptionOf(tool, { hasPlayerData: true }),
  inputSchema: z.toJSONSchema(tool.input),
  isReading: !isSiteTool(tool.name),
  isConsequential: tool.name === siteTools.equip_artifacts.name,
})

function read<Name extends SiteToolName>(name: Name, input: unknown) {
  const { data, error } = siteTools[name].input.safeParse(input ?? {})
  if (error)
    throw new AgentError(
      `The input of ${name} is not right:\n${z.prettifyError(error)}`
    )
  return data as SiteInput<Name>
}

/** The tools an agent has on the site, over the database of the page */
export function createPageAgent(
  page: () => AgentPage,
  start?: StartEngine
): PageAgent {
  const threads = createEngineThreads(() => page().database, start)
  const answers = createAnsweredTeams()
  /** The changes made for an agent, each until it is undone here or by the player */
  const changes: { said: string; undo: () => boolean }[] = []

  function changed(said: string, message: string, undo: UndoChange) {
    const { dbIndex } = page().database
    const change = {
      said,
      undo: () => {
        const { database } = page()
        const at = changes.indexOf(change)
        if (at < 0 || database.dbIndex !== dbIndex) return false
        changes.splice(at, 1)
        closeToast()
        undo(database)
        return true
      },
    }
    changes.push(change)
    const closeToast = showUndoToast({
      message,
      undo: () => void change.undo(),
    })
  }

  function answered(name: string) {
    const answer = answers.get(name)
    if (answer) return answer
    const names = answers.names()
    throw new AgentError(
      `There is no answer "${name}" on this page. ${names.length ? `There are: ${names.join(', ')}.` : 'Simulate a team first.'}`
    )
  }

  async function saveTeam({ answer, name }: SiteInput<'save_team'>) {
    const [read] = readTeamLink(teamLinkFromText(answered(answer).link!)).teams
    if (!read?.team) throw new Error('its team could not be read')
    const team = name ? { ...read.team, name } : read.team
    const { teamId, undo } = await addTeam(
      page(),
      team,
      i18n.t('ui:agent.buildName', 'From an AI agent')
    )
    const address = `${location.href.replace(/#.*$/, '')}#/teams/${teamId}/optimize`
    const saved = page().database.teams.get(teamId)?.name ?? team.name
    changed(
      `the team "${saved}"`,
      i18n.t('ui:agent.saved', {
        defaultValue: 'An AI agent saved the team “{{name}}”.',
        name: saved,
      }),
      undo
    )
    return {
      data: { name: saved, address },
      text: `Saved as "${saved}". Its page: ${address}`,
    }
  }

  async function equip({
    answer,
    characters,
  }: SiteInput<'equip_artifacts'>): Promise<AgentAnswer> {
    const { gear, data } = answered(answer)
    if (!gear)
      throw new AgentError(
        `"${answer}" is no answer of optimize_artifacts: there is nothing to equip.`
      )
    const members = (data['members'] as { character: string }[]).map(
      ({ character }) => character
    )
    const keys = Object.keys(gear)
    const wanted = characters?.map((character) => {
      const at = members.findIndex(
        (name) => name.toLowerCase() === character.trim().toLowerCase()
      )
      if (at < 0)
        throw new AgentError(
          `${character} is not in that team. It has: ${members.join(', ')}.`
        )
      return keys[at]!
    })
    const chosen = Object.fromEntries(
      Object.entries(gear).filter(([key]) => !wanted || wanted.includes(key))
    )
    const { moved, undo } = wear(page().database, chosen)
    if (!moved)
      return {
        data: { moved },
        text: 'They wear all of it already: nothing was moved.',
      }
    await i18n.loadNamespaces('charNames_gen')
    const names = Object.keys(chosen)
      .map((key) =>
        i18n.t(
          `charNames_gen:${charKeyToLocGenderedCharKey(key as CharacterKey, page().gender)}`
        )
      )
      .join(' · ')
    changed(
      'the artifacts equipped',
      i18n.t('ui:agent.equipped', {
        defaultValue: 'Gear changed by an AI agent: {{names}}',
        names,
      }),
      undo
    )
    return {
      data: { moved },
      text: `Done: ${moved} artifacts and weapons are elsewhere now, in Stellar Optimizer only. In the game the player still has to move them.`,
    }
  }

  function undoLast(): AgentAnswer {
    const last = changes.at(-1)
    if (!last)
      throw new AgentError(
        'There is nothing to undo: these tools changed nothing on this page, or it was undone.'
      )
    if (!last.undo())
      throw new AgentError(
        `The last change (${last.said}) is in another of the player's databases. Ask them to switch back to it in Settings, then call undo_change again.`
      )
    return { data: { undone: last.said }, text: `Undone: ${last.said}.` }
  }

  async function calculate(
    name: string,
    input: unknown,
    signal: AbortSignal | undefined
  ) {
    const stopped = new AbortController()
    let work: ReturnType<typeof agentWork.start> | undefined
    let progress = 0
    const showing = setTimeout(() => {
      work = agentWork.start(() =>
        stopped.abort(new AgentError('The player stopped this calculation.'))
      )
      work.progress(progress)
    }, SHOWN_AFTER)
    signal?.addEventListener('abort', () => stopped.abort(signal.reason))
    try {
      return await threads.run(name, input, {
        signal: stopped.signal,
        onProgress: (now) => {
          ;({ progress } = now)
          work?.progress(progress)
        },
      })
    } finally {
      clearTimeout(showing)
      work?.end()
    }
  }

  const site: {
    [Name in SiteToolName]: (
      input: SiteInput<Name>
    ) => AgentAnswer | Promise<AgentAnswer>
  } = {
    save_team: saveTeam,
    equip_artifacts: equip,
    undo_change: undoLast,
  }

  const tools = [...Object.values(engineTools), ...Object.values(siteTools)]
  return {
    tools: tools.map(pageTool),
    async call(name, input, { signal } = {}) {
      if (isSiteTool(name)) return site[name](read(name, input) as never)
      if (!Object.keys(engineTools).includes(name))
        throw new AgentError(
          `There is no tool "${name}". There are: ${tools.map((tool) => tool.name).join(', ')}.`
        )
      const answer = await calculate(name, input, signal)
      const { data, text, link } = answer
      if (!link) return { data, text }
      return { name: answers.add(answer), data, text, link }
    },
  }
}
