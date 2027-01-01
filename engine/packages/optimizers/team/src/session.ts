import { notEmpty } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import { createGearRanking } from './gearRanking'
import { createSessionSearch } from './sessionSearch'
import type { OptimizeTeamRequest } from './solve'
import type {
  TeamOptGearComparison,
  TeamOptPick,
  TeamOptPickView,
  TeamOptResult,
  TeamOptSearchEffort,
  TeamOptSession,
} from './solveTypes'
import { teamOptSetKey } from './solveTypes'
import type { TeamSetup } from './teamSetup'
import type { TeamState } from './teamState'
import { bySlot, copyState } from './teamState'
import type { TeamSteps } from './teamSteps'

export interface SessionRequest
  extends Pick<
      OptimizeTeamRequest,
      'database' | 'rotationForWeapons' | 'solve' | 'teamOpt'
    >,
    Required<Pick<OptimizeTeamRequest, 'isCancelled'>> {
  found: TeamState
  played:
    | ReturnType<NonNullable<OptimizeTeamRequest['rotationForWeapons']>>
    | undefined
}

/**
 * The team found, to try other equipment on (`TeamOptSession`): what a member's pick (a weapon,
 * a set) makes of its build, the others as they are, and its rankings under it
 */
export function sessionOf(
  request: SessionRequest,
  run: TeamSetup & TeamSteps
): TeamOptSession & {
  rankGearComparisons(
    options: NonNullable<TeamOptResult['options']>,
    weapons: boolean
  ): Promise<TeamOptGearComparison[]>
} {
  const { found, database, rotationForWeapons } = request
  const { artsIn, evaluateIn, keepsSetRules, publishedIn, weaponsIn } = run
  const sessionSearch = createSessionSearch(run, request)
  const {
    best,
    breathe,
    keepPicked,
    memberOf,
    picked,
    pickKeyOf,
    poolIn,
    rankings,
    search,
    settle,
    teammatesEr,
  } = sessionSearch
  const pending = new Map<
    string,
    {
      listeners: (() => boolean)[]
      result: Promise<TeamState | undefined>
    }
  >()
  /** `s` with these very pieces on the member (`undefined`: a teammate has one, or it may not) */
  const withPieces = (
    s: TeamState,
    ck: CharacterKey,
    artifactIds: NonNullable<TeamOptPick['artifactIds']>
  ) => {
    const member = memberOf(ck)
    const ids = new Set(Object.values(artifactIds).filter(notEmpty))
    if (
      !member ||
      poolIn(s, member).filter((a) => ids.has(a.id)).length <
        allArtifactSlotKeys.length
    )
      return undefined
    const team = copyState(s)
    team.builds[ck] = bySlot(database, [...ids])
    return keepsSetRules(ck, artsIn(team, ck)) ? team : undefined
  }
  const withPick = async (
    s: TeamState,
    ck: CharacterKey,
    { artifactIds, ...pick }: TeamOptPick,
    cancelled: () => boolean,
    effort?: TeamOptSearchEffort
  ): Promise<TeamState | undefined> => {
    if (artifactIds) {
      const own = s.weaponIds[ck] ?? memberOf(ck)?.weaponId
      const isOwn = pick.weaponId === own && !teamOptSetKey(pick)
      const chosen = isOwn ? s : await withPick(s, ck, pick, cancelled, effort)
      return chosen && (withPieces(chosen, ck, artifactIds) ?? chosen)
    }
    const proven = pickKeyOf(s, ck, pick)
    const key = effort?.unproven ? `${proven}#unproven` : proven
    const cached = picked.get(proven) ?? picked.get(key)
    if (cached) return cached
    const shared = pending.get(key)
    if (shared) {
      shared.listeners.push(cancelled)
      return shared.result
    }
    const member = memberOf(ck)
    const weapon = database.weapons.get(pick.weaponId)
    if (!member || !weapon) return undefined
    // A newer selection may still need the same first pick.
    const listeners = [cancelled]
    const detach = () => {
      if (pending.get(key)?.listeners === listeners) pending.delete(key)
    }
    const abandoned = () => {
      if (!listeners.every((stopped) => stopped())) return false
      detach()
      return true
    }
    const result = (async () => {
      const searched = await search(s, member, weapon, pick, effort)
      if (!searched?.found || abandoned()) return undefined
      const team = copyState(s)
      team.builds[ck] = bySlot(database, searched.found.artifactIds)
      team.weaponIds[ck] = weapon.id
      if (pick.setPair)
        team.lockedPairs = { ...s.lockedPairs, [ck]: pick.setPair }
      const settled = await settle(team, s, ck, pick, abandoned, effort)
      if (abandoned()) return undefined
      keepPicked(key, settled)
      return settled
    })().finally(detach)
    pending.set(key, { listeners, result })
    return result
  }
  return {
    best,
    rankings,
    rankGearComparisons: createGearRanking(
      run,
      request,
      sessionSearch,
      withPick
    ),
    async pick(
      picks,
      ck,
      { onFigures, isCancelled: cancelled = () => false } = {}
    ) {
      if (cancelled()) return undefined
      let s: TeamState | undefined = copyState(found)
      for (const [m, pick] of Object.entries(picks) as [
        CharacterKey,
        TeamOptPick,
      ][]) {
        if (!pick || !s) continue
        s = await withPick(s, m, pick, cancelled)
        if (cancelled()) return undefined
      }
      if (!s) return undefined
      await breathe()
      if (cancelled()) return undefined
      const ev = evaluateIn(s)
      if (!ev) return undefined
      const er = teammatesEr(s)
      const played = rotationForWeapons?.(weaponsIn(s), found)
      const view: TeamOptPickView = {
        builds: s.builds,
        weapons: { ...s.weaponIds },
        after: publishedIn(s, ev),
        ...(played && {
          attacks: played.attacks,
          rotationTime: played.rotationTime,
          pace: played.pace,
          fieldTime: played.fieldTime,
        }),
        ...(er.length && { teammatesEr: er }),
      }
      onFigures?.(view)
      if (cancelled()) return undefined
      const own = picks[ck] ?? {
        weaponId: s.weaponIds[ck] ?? memberOf(ck)?.weaponId ?? '',
      }
      const ranked = await rankings(s, ck, own, cancelled)
      return ranked && { ...view, rankings: ranked }
    },
  }
}
