import { z } from 'zod'
import type { AgentInput, AgentToolName } from './catalog'
import { agentTools } from './catalog'
import type { AgentAnswer, AgentProgress } from './catalog/types'
import { AgentError } from './catalog/types'
import type { AgentCall, AgentHost } from './context'
import type { AgentNames } from './names'
import { loadNames } from './names'
import { compareBurstUse } from './tools/compareBursts'
import { compareTeammates } from './tools/compareTeammates'
import { energyRecharge } from './tools/energyRecharge'
import { exportGcsim } from './tools/exportGcsim'
import { findTeams } from './tools/findTeams'
import { getGameData, searchGameData } from './tools/gameData'
import { getGuide } from './tools/guide'
import { importGcsim } from './tools/importGcsim'
import { listInventory, loadInventory } from './tools/inventory'
import { listAttacks } from './tools/listAttacks'
import { optimizeArtifacts } from './tools/optimizeArtifacts'
import { rankBuilds } from './tools/rankBuilds'
import { rankUpgrades } from './tools/rankUpgrades'
import { listTeams } from './tools/savedTeams'
import { searchRotations } from './tools/searchRotations'
import { simulateTeam } from './tools/simulateTeam'
import { statSensitivity } from './tools/statSensitivity'

type AgentTool<Name extends AgentToolName> = (
  input: AgentInput<Name>,
  call: AgentCall
) => AgentAnswer | Promise<AgentAnswer>

const tools: { [Name in AgentToolName]: AgentTool<Name> } = {
  simulate_team: simulateTeam,
  rank_builds: rankBuilds,
  rank_upgrades: rankUpgrades,
  compare_bursts: compareBurstUse,
  compare_teammates: compareTeammates,
  stat_sensitivity: statSensitivity,
  list_attacks: listAttacks,
  export_gcsim: exportGcsim,
  import_gcsim: importGcsim,
  energy_recharge: energyRecharge,
  search_rotations: searchRotations,
  find_teams: findTeams,
  search_game_data: searchGameData,
  get_game_data: getGameData,
  load_inventory: loadInventory,
  list_inventory: listInventory,
  list_teams: listTeams,
  optimize_artifacts: optimizeArtifacts,
  get_guide: getGuide,
}

export interface AgentCallOptions {
  onProgress?: (progress: AgentProgress) => void
  isCancelled?: () => boolean
  agentName?: string
}

export interface Agent {
  /** Runs a tool. What the caller can put right comes as an `AgentError`. */
  call: (
    name: string,
    input: unknown,
    options?: AgentCallOptions
  ) => Promise<AgentAnswer>
}

const isTool = (name: string): name is AgentToolName =>
  Object.keys(agentTools).includes(name)

/** Stellar Optimizer's tools for an agent, with the player's data and texts of `host` */
export function createAgent(host: AgentHost): Agent {
  let names: Promise<AgentNames> | undefined

  async function run<Name extends AgentToolName>(
    name: Name,
    input: unknown,
    { onProgress, isCancelled = () => false, agentName }: AgentCallOptions
  ) {
    const read = agentTools[name].input.safeParse(input ?? {})
    if (!read.success)
      throw new AgentError(
        `The input of ${name} is not right:\n${z.prettifyError(read.error)}`
      )
    names ??= loadNames(host.text)
    let furthest = 0
    return tools[name](read.data as AgentInput<Name>, {
      host,
      names: await names,
      isCancelled,
      agentName,
      report: ({ progress, message }) => {
        furthest = Math.max(furthest, Math.min(1, progress))
        onProgress?.({ progress: furthest, message })
      },
    })
  }

  return {
    async call(name, input, options = {}) {
      if (!isTool(name))
        throw new AgentError(
          `There is no tool "${name}". There are: ${Object.keys(agentTools).join(', ')}.`
        )
      return run(name, input, options)
    },
  }
}
