import { objMap } from '@genshin-optimizer/common/util'
import type { IConditionalValues } from '@genshin-optimizer/engine/formulas'
import {
  ENLIGHTENED_CHARACTERS,
  HEXEREI_CHARACTERS,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  Team,
  TeamOpt,
  TeamOptAttack,
  TeamOptBuffOwner,
  TeamOptBuffState,
} from '@genshin-optimizer/gi/db'
import { onFieldByHand } from '@genshin-optimizer/gi/db'
import { pagesRotation } from './assumedRotation'
import { changing, mergeConditionals, withoutOff } from './data'
import { isEnemyHpCondition } from './lowHpUptime'
import type { MemberRotation } from './memberRotation'
import { memberRotation } from './memberRotation'
import type { BuffRef, TeamOptMember } from './members'
import { buffStateKey, switchCopies, teamOptMembers } from './members'
import type { StateByHand } from './polestarField'
import {
  fieldByHand,
  isFieldState,
  releasedFor,
  statesOver,
  withStateSet,
} from './polestarField'
import {
  countedSwitches,
  isRotationBuff,
  SHEET_SWITCHES,
} from './rotationBuffs'
import { teamRuleConditionals } from './ruleConditionals'
import { sheetStatesByHand } from './statesByHand'

/** The state a member's own pages show a buff in */
export interface MemberPageState {
  /** '' = off */
  value: string
  /**
   * What it is while it is not set by hand, and what decides that: the rotation, a rule, the
   * enemy's HP in a fight, for the member's own pages its switch on Team optimize, or there the
   * Polestar Field set by hand (nothing: off)
   */
  automatic: {
    value: string
    from?: 'rotation' | 'rule' | 'enemyHp' | 'teamOpt' | 'field'
    /** The part of the member's hits that have it so in the rotation, or `on` (`MemberRotation`) */
    share?: number
    on?: number
  }
  /** Set by hand to something else */
  byHand: boolean
  /** By hand for the member's own pages only (`Team.buffsByHand`) */
  onPage?: true
  /** The rotation times it: nobody sets it */
  timed: boolean
}

/** What a member's own pages count its team in: the member's hits, as most of them are in the rotation */
export interface MemberPage {
  /** Each member's switches */
  conditionals: Partial<Record<CharacterKey, IConditionalValues>>
  teamConditional: Team['conditional']
  onField: CharacterKey
  stateOf: (ref: BuffRef) => MemberPageState
}

/** A rotation's states in the sheets' own switches */
function sheetStates(states: MemberRotation['states']) {
  const shown = new Map<string, MemberRotation['states'][number]>()
  const put = (state: MemberRotation['states'][number]) => {
    const key = buffStateKey(state)
    if (!shown.get(key)?.value) shown.set(key, state)
  }
  for (const state of states) {
    const [item, cond] = state.path
    const switches = SHEET_SWITCHES[`${item}.${cond}`]
    for (const [sheet, value] of switches ?? [])
      put({
        ...state,
        path: [item, sheet],
        value: state.value ? value : '',
      })
    if (!switches && cond !== 'timeline') put(state)
  }
  return shown
}

/** The member uses its moves, where no rotation says which */
const EVERY_MOVE: TeamOptAttack[] = [
  'normal',
  'charged',
  'plunging',
  'skill',
  'burst',
].map((talent) => ({ path: [talent], hits: 1, hitMode: 'avgHit' }))
const assumed = new WeakMap<object, Map<string, TeamOpt['attacks']>>()
function attacksOrEveryMove(
  attacks: TeamOpt['attacks'],
  members: readonly TeamOptMember[]
) {
  const without = members
    .map((m) => m.characterKey)
    .filter((key) => !attacks[key]?.length)
  if (!without.length) return attacks
  let kept = assumed.get(attacks)
  if (!kept) assumed.set(attacks, (kept = new Map()))
  const key = without.join()
  let all = kept.get(key)
  if (!all)
    kept.set(
      key,
      (all = {
        ...attacks,
        ...Object.fromEntries(without.map((k) => [k, EVERY_MOVE])),
      })
    )
  return all
}
const NO_ATTACKS: TeamOpt['attacks'] = {}

const valueAt = (
  values: IConditionalValues | undefined,
  [item, cond]: readonly string[]
) =>
  (values as Record<string, Record<string, string>> | undefined)?.[item]?.[cond]

/**
 * What `characterKey`'s own pages count its team in: each buff the rotation times in the state most
 * of the member's hits have it in, gear effects by rule, over them the members' switches, and over
 * all of it what is set by hand for them (`byHand`). For a team without a rotation, the one assumed
 * for it (`assumeRotation`)
 */
export function memberPage(
  database: ArtCharDatabase,
  teamId: string,
  characterKey: CharacterKey,
  byHand: readonly TeamOptBuffState[] = database.teams.get(teamId)
    ?.buffsByHand?.[characterKey] ?? []
): MemberPage | undefined {
  const members = teamOptMembers(database, teamId)
  const page = playedPage(database, teamId, characterKey, members)
  return page && byHand.length
    ? pageByHand(
        page,
        byHand,
        members,
        fieldEnergy(database, teamId, characterKey)
      )
    : page
}
/** What a Polestar Field set by hand has released on `characterKey`'s pages */
const fieldEnergy = (
  database: ArtCharDatabase,
  teamId: string,
  characterKey: CharacterKey
) =>
  releasedFor(
    pagesRotation(database, teamId)?.attacks ?? NO_ATTACKS,
    characterKey
  )

/** A state as one to set for the member's own pages: set on Team optimize, it is automatic there */
export const ownPageState = (state: MemberPageState): MemberPageState =>
  state.byHand && !state.onPage
    ? {
        ...state,
        automatic: { value: state.value, from: 'teamOpt' },
        byHand: false,
      }
    : state

/** What a buff is in where it is not set by hand itself: as `page` has it, or as `field` puts it */
function unsetState(
  page: MemberPage,
  field: readonly StateByHand[],
  ref: BuffRef
): MemberPageState {
  const state = page.stateOf(ref)
  const key = buffStateKey(ref)
  const [inField] = statesOver(
    field.filter((other) => buffStateKey(other) === key),
    () => state.value
  )
  if (!inField) return state
  const { value } = inField
  // (every hit has it so anyway)
  if (value === state.value && (state.automatic.share ?? 1) === 1) return state
  return {
    value,
    automatic: { value, from: 'field' },
    byHand: false,
    timed: false,
  }
}

function pageByHand(
  page: MemberPage,
  byHand: readonly TeamOptBuffState[],
  members: readonly TeamOptMember[],
  released: string
): MemberPage {
  const states = sheetStatesByHand(byHand, members, undefined, released)
  const field = fieldByHand(byHand, members, released)
  const own = new Map(byHand.map((state) => [buffStateKey(state), state.value]))
  const setIn = <T extends object>(owner: TeamOptBuffOwner, conditional: T) => {
    const values = changing(conditional)
    for (const state of statesOver(
      states.filter((state) => state.owner === owner),
      ({ path }) => valueAt(conditional as IConditionalValues, path)
    ))
      if (state.value) values.set(state.path, state.value)
      else values.remove(state.path)
    return values.result
  }
  return {
    conditionals: objMap(page.conditionals, (conditional, owner) =>
      setIn(owner, conditional)
    ),
    teamConditional: setIn('team', page.teamConditional),
    onField: page.onField,
    stateOf(ref) {
      const value = own.get(buffStateKey(ref))
      if (value === undefined) return unsetState(page, field, ref)
      const others = withStateSet(byHand, ref, undefined)
      const state = unsetState(
        page,
        fieldByHand(others, members, released),
        ref
      )
      return {
        value,
        automatic: { ...ownPageState(state).automatic, value: state.value },
        byHand: value !== state.value,
        onPage: true,
        timed: false,
      }
    },
  }
}

function playedPage(
  database: ArtCharDatabase,
  teamId: string,
  characterKey: CharacterKey,
  members: readonly TeamOptMember[]
): MemberPage | undefined {
  const team = database.teams.get(teamId)
  if (!team || !members.some((m) => m.characterKey === characterKey))
    return undefined
  const teamOpt = pagesRotation(database, teamId)
  const attacks = teamOpt?.attacks ?? NO_ATTACKS
  const rotation = memberRotation(teamOpt, characterKey)
  const timed = sheetStates(rotation?.states ?? [])
  const rules = teamRuleConditionals(
    database,
    teamId,
    attacksOrEveryMove(attacks, members)
  )
  const isTimed = (ref: BuffRef) =>
    timed.has(buffStateKey(ref)) || isRotationBuff(teamOpt, ref)

  type Switches = Partial<Record<TeamOptBuffOwner, IConditionalValues>>
  const switches: Switches = {
    team: team.conditional as IConditionalValues,
    ...Object.fromEntries(
      members.map((m) => [m.characterKey, m.teamChar.conditional])
    ),
  }
  const defaults: Switches = Object.fromEntries(
    members.map(({ characterKey: key }) => [
      key,
      mergeConditionals(rules[key], {
        [key]: {
          ...(HEXEREI_CHARACTERS.includes(key) && { lockHomework: 'on' }),
          ...(ENLIGHTENED_CHARACTERS.includes(key) && {
            lockEnlightened: 'on',
          }),
        },
      }),
    ])
  )

  const shown = (owner: TeamOptBuffOwner) => {
    const counted = countedSwitches(teamOpt, owner, switches[owner] ?? {})
    const values = changing(mergeConditionals(defaults[owner], counted))
    for (const state of timed.values())
      if (state.owner === owner) values.set(state.path, state.value)
    return withoutOff(values.result)
  }

  return {
    conditionals: Object.fromEntries(
      members.map((m) => [m.characterKey, shown(m.characterKey)])
    ),
    teamConditional: shown('team') as Team['conditional'],
    onField:
      rotation?.onField ??
      defaultOnField(
        teamOpt,
        characterKey,
        members.map((m) => m.characterKey)
      ),
    stateOf(ref) {
      if (isTimed(ref)) {
        const { value = '', share, on } = timed.get(buffStateKey(ref)) ?? {}
        return {
          value,
          automatic: {
            value,
            from: 'rotation',
            ...(share !== undefined && { share }),
            ...(on !== undefined && { on }),
          },
          byHand: false,
          timed: true,
        }
      }
      const rule = valueAt(defaults[ref.owner], ref.path)
      const from = rule
        ? ('rule' as const)
        : isEnemyHpCondition(ref.path)
          ? ('enemyHp' as const)
          : teamOpt?.rotationBuffs && ('rotation' as const)
      const automatic = { value: rule ?? '', ...(from && { from }) }
      const hand = switchCopies(ref, members)
        .map(({ owner, path }) => valueAt(switches[owner], path))
        .find((value) => value !== undefined)
      return {
        value: hand ?? automatic.value,
        automatic,
        byHand: hand !== undefined && hand !== automatic.value,
        timed: false,
      }
    },
  }
}

/**
 * Who is on the field where no rotation says: for a member's attacks entered by hand whoever they
 * count (`onFieldByHand`), else the member
 */
function defaultOnField(
  teamOpt: Pick<TeamOpt, 'attacks' | 'onField'> | undefined,
  characterKey: CharacterKey,
  members: readonly CharacterKey[]
) {
  const own = teamOpt?.attacks[characterKey]
  if (!teamOpt || !own?.length) return characterKey
  return (
    own.find((a) => a.onField)?.onField ??
    onFieldByHand(teamOpt, members) ??
    characterKey
  )
}

/**
 * Sets the state a buff is in (undefined: automatic again): its owner's switch, which the team's
 * damage counts too. One the rotation times stays as the rotation has it
 */
export function setMemberPageState(
  database: ArtCharDatabase,
  teamId: string,
  characterKey: CharacterKey,
  ref: BuffRef,
  value: string | undefined
) {
  const page = memberPage(database, teamId, characterKey, [])
  if (!page) return
  const { automatic, timed } = page.stateOf(ref)
  if (timed) return
  const next = value === automatic.value ? undefined : value
  const members = teamOptMembers(database, teamId)
  const changed = <T extends object>(
    own: T,
    path: readonly string[],
    to: string | undefined
  ): T => {
    const values = changing(own)
    if (to === undefined) values.remove(path)
    else values.set(path, to)
    return values.result
  }
  if (ref.owner === 'team') {
    database.teams.set(teamId, (team) => {
      team.conditional = changed(team.conditional, ref.path, next)
    })
    return
  }
  // (of a party switch's copies one is enough for on, and off is all of them off)
  for (const { owner, path } of switchCopies(ref, members)) {
    const member = members.find((m) => m.characterKey === owner)
    const to = owner === ref.owner ? next : undefined
    if (!member || valueAt(member.teamChar.conditional, path) === to) continue
    database.teamChars.set(member.teamCharId, (teamChar) => {
      // (nothing is left of a switch that is automatic again: the same switches as before it)
      teamChar.conditional = Object.fromEntries(
        Object.entries(changed(teamChar.conditional, path, to)).filter(
          ([, conds]) => Object.keys(conds ?? {}).length
        )
      )
    })
  }
}

/**
 * Sets buffs by hand for the own pages of `characterKeys` only (each undefined: as the rotation has
 * it again). One that is as they all have it anyway is not kept; one that some of them have
 * otherwise is, for them all: the rotation can change. Of a Polestar Field the last one set counts
 * (`withStateSet`)
 */
export function setBuffsByHand(
  database: ArtCharDatabase,
  teamId: string,
  characterKeys: CharacterKey | readonly CharacterKey[],
  changes: readonly { ref: BuffRef; value: string | undefined }[]
) {
  const members = teamOptMembers(database, teamId)
  const buffsByHand = { ...database.teams.get(teamId)?.buffsByHand }
  const changed = new Set(changes.map(({ ref }) => buffStateKey(ref)))
  const pages = ([characterKeys].flat() as CharacterKey[]).flatMap((key) => {
    const page = memberPage(database, teamId, key, [])
    const byHand = (buffsByHand[key] ?? []).filter(
      (state) => !changed.has(buffStateKey(state))
    )
    const released = fieldEnergy(database, teamId, key)
    return page ? [{ key, page, released, byHand }] : []
  })
  // (a Polestar Field first: the characters follow it)
  for (const { ref, value } of [
    ...changes.filter(({ ref }) => isFieldState(ref)),
    ...changes.filter(({ ref }) => !isFieldState(ref)),
  ]) {
    if (value === undefined) continue
    const next = pages.map(({ page, released, byHand }) => {
      const states = withStateSet(byHand, ref, value)
      const others = withStateSet(states, ref, undefined)
      const field = fieldByHand(others, members, released)
      const kept = unsetState(page, field, ref).value !== value
      return { states, others, kept }
    })
    const keep = next.some(({ kept }) => kept)
    next.forEach(({ states, others }, i) => {
      pages[i].byHand = keep ? states : others
    })
  }
  for (const { key, byHand } of pages)
    if (byHand.length) buffsByHand[key] = byHand
    else delete buffsByHand[key]
  database.teams.set(teamId, (team) => {
    team.buffsByHand = buffsByHand
  })
}
