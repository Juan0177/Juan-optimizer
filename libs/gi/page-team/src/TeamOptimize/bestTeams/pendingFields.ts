// juanlab: find the best teams, fields the search is about to give, optional until it does
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { BestTeamsOutcome } from './search'
import type { BestTeamRow, RowSource } from './searchRows'

/** Teams not calculated whose estimate is close to third place */
export const closeTeams = (outcome: BestTeamsOutcome) =>
  (outcome as { close?: number }).close ?? 0

/** Members with more attacks than Team optimize keeps */
export const overCap = (row: BestTeamRow) =>
  (row as { overCap?: CharacterKey[] }).overCap ?? []

/** The team an own member's saved effects come from */
export const savedInTeam = (source: RowSource | undefined) =>
  source?.kind === 'own' ? (source as { team?: string }).team : undefined
