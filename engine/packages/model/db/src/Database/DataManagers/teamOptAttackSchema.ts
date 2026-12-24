import type {
  AdditiveReactionKey,
  AmpReactionKey,
  CharacterKey,
  ElementWithPhyKey,
  InfusionAuraElementKey,
  MultiOptHitModeKey,
} from '@genshin-optimizer/gi/consts'
import {
  allAdditiveReactions,
  allAmpReactionKeys,
  allCharacterKeys,
  allElementWithPhyKeys,
  allInfusionAuraElementKeys,
  allMultiOptHitModeKeys,
} from '@genshin-optimizer/gi/consts'
import type { InputPremodKey } from '@genshin-optimizer/gi/wr-types'
import { allInputPremodKeys } from '@genshin-optimizer/gi/wr-types'
import type {
  TeamOptAttack,
  TeamOptBuffLimit,
  TeamOptBuffOwner,
  TeamOptBuffRef,
  TeamOptBuffState,
} from './TeamOpt'
import { TEAM_OPT_MAX_ATTACKS } from './TeamOpt'

export const characterKeySet: ReadonlySet<string> = new Set(allCharacterKeys)
export const inputPremodKeySet: ReadonlySet<string> = new Set(
  allInputPremodKeys
)
const ownerKeySet: ReadonlySet<string> = new Set([...allCharacterKeys, 'team'])
const elementWithPhyKeySet: ReadonlySet<string> = new Set(allElementWithPhyKeys)
const reactionKeySet: ReadonlySet<string> = new Set([
  ...allAmpReactionKeys,
  ...allAdditiveReactions,
])
const infusionAuraKeySet: ReadonlySet<string> = new Set(
  allInfusionAuraElementKeys
)
const hitModeKeySet: ReadonlySet<string> = new Set(allMultiOptHitModeKeys)

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/** Bonus stats with valid keys and finite values; undefined when none */
export function cleanBonusStats(
  val: unknown
): Partial<Record<InputPremodKey, number>> | undefined {
  if (!isPlainObject(val)) return undefined
  let result: Partial<Record<InputPremodKey, number>> | undefined
  for (const [key, value] of Object.entries(val)) {
    if (
      inputPremodKeySet.has(key) &&
      typeof value === 'number' &&
      Number.isFinite(value)
    ) {
      result ??= {}
      result[key as InputPremodKey] = value
    }
  }
  return result
}

function parseStringPath(
  val: unknown,
  minLen: number,
  maxLen: number
): string[] | undefined {
  if (!Array.isArray(val) || val.length < minLen || val.length > maxLen)
    return undefined
  const out = new Array<string>(val.length)
  for (let i = 0; i < val.length; i++) {
    const item = val[i]
    if (typeof item !== 'string') return undefined
    out[i] = item
  }
  return out
}

/** `TeamOpt.rotationBuffs`: an empty list is a rotation that times none, no list one without it */
export function parseRotationBuffs(val: unknown): TeamOptBuffRef[] | undefined {
  if (!Array.isArray(val)) return undefined
  return val.slice(0, 300).flatMap((ref) => {
    const limit = parseBuffLimit({ ...ref, hits: 0 })
    return limit ? [{ owner: limit.owner, path: limit.path }] : []
  })
}

function parseBuffLimit(val: unknown): TeamOptBuffLimit | undefined {
  if (!isPlainObject(val)) return undefined
  const owner = val['owner']
  if (typeof owner !== 'string' || !ownerKeySet.has(owner)) return undefined
  const path = parseStringPath(val['path'], 1, 6)
  if (!path) return undefined
  const hits = val['hits']
  if (typeof hits !== 'number' || !Number.isFinite(hits) || hits < 0)
    return undefined
  return { owner: owner as TeamOptBuffOwner, path, hits }
}

function parseOffOrBuffState(val: unknown): TeamOptBuffState | undefined {
  if (!isPlainObject(val)) return undefined
  const owner = val['owner']
  if (typeof owner !== 'string' || !ownerKeySet.has(owner)) return undefined
  const path = parseStringPath(val['path'], 1, 6)
  if (!path) return undefined
  const value = val['value']
  if (typeof value !== 'string' || value.length > 60) return undefined
  return { owner: owner as TeamOptBuffOwner, path, value }
}

export function parseOffOrBuffStateList(
  val: unknown,
  maxLen: number
): TeamOptBuffState[] | undefined {
  if (!Array.isArray(val) || val.length > maxLen) return undefined
  const out = new Array<TeamOptBuffState>(val.length)
  for (let i = 0; i < val.length; i++) {
    const state = parseOffOrBuffState(val[i])
    if (!state) return undefined
    out[i] = state
  }
  return out
}

function parseReactionContributors(val: unknown): CharacterKey[] | undefined {
  if (!Array.isArray(val) || val.length < 1 || val.length > 4) return undefined
  const out = new Array<CharacterKey>(val.length)
  for (let i = 0; i < val.length; i++) {
    const ck = val[i]
    if (typeof ck !== 'string' || !characterKeySet.has(ck)) return undefined
    out[i] = ck as CharacterKey
  }
  return out
}

function parseReactionContributorStates(
  val: unknown
): Partial<Record<CharacterKey, TeamOptBuffState[]>> | undefined {
  if (!isPlainObject(val)) return undefined
  const out: Partial<Record<CharacterKey, TeamOptBuffState[]>> = {}
  for (const [key, list] of Object.entries(val)) {
    if (!characterKeySet.has(key)) return undefined
    const parsed = parseOffOrBuffStateList(list, 300)
    if (!parsed) return undefined
    out[key as CharacterKey] = parsed
  }
  return out
}

function parseHealing(
  val: unknown
): { path: string[]; count: number }[] | undefined {
  if (!Array.isArray(val) || val.length > 20) return undefined
  const out = new Array<{ path: string[]; count: number }>(val.length)
  for (let i = 0; i < val.length; i++) {
    const item = val[i]
    if (!isPlainObject(item)) return undefined
    const path = parseStringPath(item['path'], 1, 6)
    if (!path) return undefined
    const count = item['count']
    if (
      typeof count !== 'number' ||
      !Number.isFinite(count) ||
      count <= 0 ||
      count > 100
    )
      return undefined
    out[i] = { path, count }
  }
  return out
}

type StatSnapshot = NonNullable<TeamOptAttack['statSnapshots']>[number]

function parseStatSnapshots(val: unknown): StatSnapshot[] | undefined {
  if (!Array.isArray(val) || val.length > 64) return undefined
  const out = new Array<StatSnapshot>(val.length)
  for (let i = 0; i < val.length; i++) {
    const item = val[i]
    if (!isPlainObject(item)) return undefined
    const stat = item['stat']
    if (typeof stat !== 'string' || !inputPremodKeySet.has(stat))
      return undefined
    const path = parseStringPath(item['path'], 2, 7)
    if (!path) return undefined
    const onField = item['onField']
    if (typeof onField !== 'string' || !characterKeySet.has(onField))
      return undefined
    const states = parseOffOrBuffStateList(item['states'], 300)
    if (!states) return undefined

    const characterKey = item['characterKey']
    if (characterKey !== undefined) {
      if (
        typeof characterKey !== 'string' ||
        !characterKeySet.has(characterKey)
      )
        return undefined
    }
    const recipient = item['recipient']
    if (recipient !== undefined) {
      if (typeof recipient !== 'string' || !characterKeySet.has(recipient))
        return undefined
    }
    const level = item['level']
    if (level !== undefined && level !== 'total') return undefined
    let parsedBuff: StatSnapshot['buff']
    const buff = item['buff']
    if (buff !== undefined) {
      if (!isPlainObject(buff)) return undefined
      const bOwner = buff['owner']
      if (typeof bOwner !== 'string' || !ownerKeySet.has(bOwner))
        return undefined
      const bPath = parseStringPath(buff['path'], 1, 6)
      if (!bPath) return undefined
      parsedBuff = { owner: bOwner as TeamOptBuffOwner, path: bPath }
    }

    // Preserve exact Zod field order so serialized JSON matches existing IndexedDB entries byte-for-byte.
    out[i] = {
      stat: stat as InputPremodKey,
      ...(characterKey !== undefined
        ? { characterKey: characterKey as CharacterKey }
        : {}),
      ...(recipient !== undefined
        ? { recipient: recipient as CharacterKey }
        : {}),
      path,
      ...(level !== undefined ? { level } : {}),
      ...(parsedBuff !== undefined ? { buff: parsedBuff } : {}),
      onField: onField as CharacterKey,
      states,
    }
  }
  return out
}

function parseAttack(val: unknown): TeamOptAttack | undefined {
  if (!isPlainObject(val)) return undefined
  const path = parseStringPath(val['path'], 1, 6)
  if (!path) return undefined

  const rawHits = val['hits']
  const hits =
    typeof rawHits === 'number' && Number.isFinite(rawHits) && rawHits >= 0
      ? rawHits
      : 1
  const rawHitMode = val['hitMode']
  const hitMode: MultiOptHitModeKey =
    typeof rawHitMode === 'string' && hitModeKeySet.has(rawHitMode)
      ? (rawHitMode as MultiOptHitModeKey)
      : 'avgHit'

  const attack: TeamOptAttack = { path, hits, hitMode }

  const element = val['element']
  if (typeof element === 'string' && elementWithPhyKeySet.has(element))
    attack.element = element as ElementWithPhyKey

  const reaction = val['reaction']
  if (typeof reaction === 'string' && reactionKeySet.has(reaction))
    attack.reaction = reaction as AmpReactionKey | AdditiveReactionKey

  const infusionAura = val['infusionAura']
  if (typeof infusionAura === 'string' && infusionAuraKeySet.has(infusionAura))
    attack.infusionAura = infusionAura as InfusionAuraElementKey

  const bonusStats = cleanBonusStats(val['bonusStats'])
  if (bonusStats) attack.bonusStats = bonusStats

  const talentMultiplier = val['talentMultiplier']
  if (
    typeof talentMultiplier === 'number' &&
    Number.isFinite(talentMultiplier) &&
    talentMultiplier >= 0 &&
    talentMultiplier <= 100
  )
    attack.talentMultiplier = talentMultiplier

  if (val['reactionContributors'] !== undefined) {
    const rc = parseReactionContributors(val['reactionContributors'])
    if (rc) attack.reactionContributors = rc
  }
  if (val['reactionContributorStates'] !== undefined) {
    const rcs = parseReactionContributorStates(val['reactionContributorStates'])
    if (rcs) attack.reactionContributorStates = rcs
  }
  if (val['healing'] !== undefined) {
    const healing = parseHealing(val['healing'])
    if (healing) attack.healing = healing
  }
  if (val['statSnapshots'] !== undefined) {
    const statSnapshots = parseStatSnapshots(val['statSnapshots'])
    if (statSnapshots) attack.statSnapshots = statSnapshots
  }

  const rawLimits = val['limits']
  if (Array.isArray(rawLimits) && rawLimits.length) {
    const limits: TeamOptBuffLimit[] = []
    for (let i = 0; i < rawLimits.length; i++) {
      const parsed = parseBuffLimit(rawLimits[i])
      if (parsed) limits.push(parsed)
    }
    if (limits.length) attack.limits = limits
  }

  const rawStates = val['states']
  if (Array.isArray(rawStates) && rawStates.length) {
    const states: TeamOptBuffState[] = []
    for (let i = 0; i < rawStates.length; i++) {
      const parsed = parseOffOrBuffState(rawStates[i])
      if (parsed) states.push(parsed)
    }
    if (states.length) attack.states = states
  }

  const onField = val['onField']
  if (typeof onField === 'string' && characterKeySet.has(onField))
    attack.onField = onField as CharacterKey

  const description = val['description']
  if (typeof description === 'string' && description.length <= 500)
    attack.description = description

  return attack
}

/** Direct validator for `teamOpt.attacks` and `teamOpt.kqm.attacks`, avoiding per-state Zod overhead. */
export function parseTeamOptAttacks(
  val: unknown
): Partial<Record<CharacterKey, TeamOptAttack[]>> {
  if (!isPlainObject(val)) return {}
  const result: Partial<Record<CharacterKey, TeamOptAttack[]>> = {}
  for (const [key, attacks] of Object.entries(val)) {
    if (!characterKeySet.has(key) || !Array.isArray(attacks)) continue
    const list: TeamOptAttack[] = []
    for (
      let i = 0;
      i < attacks.length && list.length < TEAM_OPT_MAX_ATTACKS;
      i++
    ) {
      const parsed = parseAttack(attacks[i])
      if (parsed) list.push(parsed)
    }
    result[key as CharacterKey] = list
  }
  return result
}

/** Quick shape check to skip stringifying megabytes of attacks when keys or lengths differ. */
export function maybeEqualAttacks(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (!isPlainObject(a) || !isPlainObject(b)) return false
  const keysA = Object.keys(a)
  const keysB = Object.keys(b)
  if (keysA.length !== keysB.length) return false
  for (let i = 0; i < keysA.length; i++) {
    const key = keysA[i]
    const listA = a[key]
    const listB = b[key]
    if (!Array.isArray(listA) || !Array.isArray(listB)) return false
    if (listA.length !== listB.length) return false
  }
  return true
}
