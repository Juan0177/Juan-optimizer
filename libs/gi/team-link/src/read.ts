import { objKeyMap } from '@genshin-optimizer/common/util'
import type {
  ArtifactRarity,
  ArtifactSlotKey,
  AscensionKey,
  CharacterKey,
  MainStatKey,
  RefinementKey,
  SubstatKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import {
  allCharacterKeys,
  allElementWithPhyKeys,
  allMainStatKeys,
  allSubstatKeys,
  allWeaponKeys,
  artifactSetKeyOf,
  artMaxLevel,
  artSlotMainKeys,
  validateCharLevelAsc,
  validateWeaponLevelAsc,
} from '@genshin-optimizer/gi/consts'
import type { Team, TeamOpt } from '@genshin-optimizer/gi/db'
import { defaultInitialWeaponKey, isInnateAura } from '@genshin-optimizer/gi/db'
import { getCharWeaponType, getWeaponStat } from '@genshin-optimizer/gi/stats'
import {
  isObject,
  TEAM_LINK_FORMAT,
  TEAM_LINK_LIMITS,
  TEAM_LINK_VERSION,
} from './format'

/**
 * Something wrong with a link or a team in it. An error keeps the team (or the whole link, without
 * `team`) from being imported; a warning says what was changed or left out.
 */
export interface TeamLinkProblem {
  level: 'error' | 'warning'
  code:
    | 'payload'
    | 'format'
    | 'version'
    | 'teams'
    | 'members'
    | 'character'
    | 'duplicate'
    | 'weapon'
    | 'weaponType'
    | 'set'
    | 'setCount'
    | 'mainStat'
    | 'stat'
    | 'number'
    | 'boolean'
    | 'choice'
    | 'element'
    | 'text'
    | 'url'
    | 'unused'
  /** Where, as a path into the JSON ("teams[0].members[1].weapon.key") */
  at: string
  /** The value at fault, or what was used instead */
  value?: string
  used?: string
  /** Which team it is about (absent: the whole link) */
  team?: number
}

export interface TeamLinkBuild {
  weapon: {
    key: WeaponKey
    level: number
    ascension: AscensionKey
    refinement: RefinementKey
  }
  sets: Partial<Record<string, 1 | 2 | 4>>
  mainStats: Record<'sands' | 'goblet' | 'circlet', MainStatKey>
  substats: Record<SubstatKey, number>
  pieces: Record<ArtifactSlotKey, { rarity: ArtifactRarity; level: number }>
}
export interface TeamLinkMember {
  characterKey: CharacterKey
  level: number
  ascension: AscensionKey
  constellation: number
  talent: { auto: number; skill: number; burst: number }
  /** Absent: the member plays with the player's own equipped weapon and artifacts */
  build?: TeamLinkBuild
  minEnergyRecharge?: number
}
export interface TeamLinkTeam {
  name: string
  description: string
  url?: string
  members: TeamLinkMember[]
  rotation?: {
    text: string
    opener: string
    pingMs?: number
    swapFrames?: number
    rotations?: number
    countOpener?: boolean
    playerSkill?: 'normal' | 'casual'
  }
  enemy?: Pick<
    Team,
    'enemyOverride' | 'enemyHp' | 'freezeImmune' | 'innateAura'
  >
  buffs?: NonNullable<TeamOpt['bonusStats']>
  reference?: {
    dps?: number
    damage?: number
    rotationSeconds?: number
    note?: string
  }
}
export interface TeamLink {
  source?: { name?: string; url?: string }
  /** The teams read, each with its problems; one with an error cannot be imported */
  teams: {
    team?: TeamLinkTeam
    /** Its name, also when it cannot be imported */
    name?: string
    problems: TeamLinkProblem[]
  }[]
  /** Problems with the link as a whole (an error: nothing in it can be imported) */
  problems: TeamLinkProblem[]
}

const BUFF_STATS: ReadonlySet<string> = new Set([
  ...allSubstatKeys,
  ...allMainStatKeys,
])
const SLOTS = ['flower', 'plume', 'sands', 'goblet', 'circlet'] as const

/** Reads a link's data (`decodeTeamLink`'s) into teams to import, with what is wrong with them */
export function readTeamLink(data: unknown): TeamLink {
  const linkProblems: TeamLinkProblem[] = []
  const fail = (code: TeamLinkProblem['code'], at = '', value?: string) => ({
    teams: [],
    problems: [{ level: 'error' as const, code, at, value }],
  })
  if (data === undefined) return fail('payload')
  if (!isObject(data) || data['format'] !== TEAM_LINK_FORMAT)
    return fail('format', 'format')
  const version = data['version']
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1)
    return fail('format', 'version')
  if (version > TEAM_LINK_VERSION)
    return fail('version', 'version', String(version))
  unused(
    data,
    ['format', 'version', 'source', 'teams', 'extensions'],
    '',
    linkProblems
  )
  const source = isObject(data['source'])
    ? {
        name: text(data['source']['name'], TEAM_LINK_LIMITS.name),
        url: url(data['source']['url'], 'source.url', linkProblems),
      }
    : undefined
  const teams = data['teams']
  if (!Array.isArray(teams) || !teams.length) return fail('teams', 'teams')
  if (teams.length > TEAM_LINK_LIMITS.teams)
    linkProblems.push({
      level: 'warning',
      code: 'teams',
      at: 'teams',
      value: String(teams.length),
      used: String(TEAM_LINK_LIMITS.teams),
    })
  return {
    ...(source?.name || source?.url ? { source } : {}),
    teams: teams
      .slice(0, TEAM_LINK_LIMITS.teams)
      .map((raw, i) => readTeam(raw, i)),
    problems: linkProblems,
  }
}

function text(value: unknown, limit: number) {
  return typeof value === 'string' ? value.trim().slice(0, limit) : undefined
}

function url(value: unknown, at: string, problems: TeamLinkProblem[]) {
  if (value === undefined) return undefined
  if (
    typeof value === 'string' &&
    value.length <= TEAM_LINK_LIMITS.url &&
    /^https:\/\/[^\s]+$/i.test(value)
  ) {
    try {
      const parsed = new URL(value)
      if (parsed.protocol === 'https:' && !parsed.username && !parsed.password)
        return parsed.href
    } catch {
      // A URL must also parse before the preview can use its hostname.
    }
  }
  problems.push({ level: 'warning', code: 'url', at, value: String(value) })
  return undefined
}

function unused(
  object: Record<string, unknown>,
  known: readonly string[],
  at: string,
  problems: TeamLinkProblem[],
  team?: number
) {
  for (const key of Object.keys(object))
    if (!known.includes(key))
      problems.push({
        level: 'warning',
        code: 'unused',
        at: at ? `${at}.${key}` : key,
        ...(team !== undefined ? { team } : {}),
      })
}

function readTeam(raw: unknown, index: number): TeamLink['teams'][number] {
  const problems: TeamLinkProblem[] = []
  const base = `teams[${index}]`
  const problem = (p: Omit<TeamLinkProblem, 'team'>) =>
    problems.push({ ...p, team: index })
  /** A number in [min, max] (rounded when `integer`), else the default, with a warning */
  const num = (
    value: unknown,
    at: string,
    min: number,
    max: number,
    fallback: number,
    integer = true
  ): number => {
    if (value === undefined) return fallback
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      problem({
        level: 'warning',
        code: 'number',
        at,
        value: String(value),
        used: String(fallback),
      })
      return fallback
    }
    const used = Math.min(
      max,
      Math.max(min, integer ? Math.round(value) : value)
    )
    if (used !== value)
      problem({
        level: 'warning',
        code: 'number',
        at,
        value: String(value),
        used: String(used),
      })
    return used
  }
  const bool = (value: unknown, at: string) => {
    if (typeof value === 'boolean' || value === undefined) return value
    problem({ level: 'warning', code: 'boolean', at, value: String(value) })
    return undefined
  }
  if (!isObject(raw)) {
    problem({ level: 'error', code: 'members', at: base })
    return { problems }
  }
  const name = text(raw['name'], TEAM_LINK_LIMITS.name) || undefined
  unused(
    raw,
    [
      'name',
      'description',
      'url',
      'members',
      'rotation',
      'enemy',
      'buffs',
      'reference',
      'extensions',
    ],
    base,
    problems,
    index
  )
  const rawMembers = raw['members']
  if (
    !Array.isArray(rawMembers) ||
    !rawMembers.length ||
    rawMembers.length > TEAM_LINK_LIMITS.members
  ) {
    problem({
      level: 'error',
      code: 'members',
      at: `${base}.members`,
      value: Array.isArray(rawMembers) ? String(rawMembers.length) : undefined,
    })
    return { name, problems }
  }
  const members: TeamLinkMember[] = []
  rawMembers.forEach((m, i) => {
    const at = `${base}.members[${i}]`
    if (!isObject(m)) {
      problem({ level: 'error', code: 'character', at })
      return
    }
    unused(
      m,
      [
        'character',
        'level',
        'ascension',
        'constellation',
        'talents',
        'weapon',
        'artifacts',
        'minEnergyRecharge',
        'extensions',
      ],
      at,
      problems,
      index
    )
    const characterKey = m['character'] as CharacterKey
    if (!allCharacterKeys.includes(characterKey)) {
      problem({
        level: 'error',
        code: 'character',
        at: `${at}.character`,
        value: String(m['character']),
      })
      return
    }
    if (members.some((x) => x.characterKey === characterKey)) {
      problem({
        level: 'error',
        code: 'duplicate',
        at: `${at}.character`,
        value: characterKey,
      })
      return
    }
    const level = num(m['level'], `${at}.level`, 1, 100, 90)
    const { level: charLevel, ascension } = validateCharLevelAsc(
      level,
      num(m['ascension'], `${at}.ascension`, 0, 6, 0) as AscensionKey
    )
    const talents = isObject(m['talents']) ? m['talents'] : {}
    const talent = objKeyMap(['auto', 'skill', 'burst'] as const, (k) =>
      num(talents[k], `${at}.talents.${k}`, 1, 10, 10)
    )
    const member: TeamLinkMember = {
      characterKey,
      level: charLevel,
      ascension,
      constellation: num(m['constellation'], `${at}.constellation`, 0, 6, 0),
      talent,
    }
    if (m['minEnergyRecharge'] !== undefined)
      member.minEnergyRecharge = num(
        m['minEnergyRecharge'],
        `${at}.minEnergyRecharge`,
        0,
        1000,
        0,
        false
      )
    if (m['weapon'] !== undefined || m['artifacts'] !== undefined) {
      const build = readBuild(characterKey, m, at, problem, num)
      if (!build) return
      member.build = build
    }
    members.push(member)
  })
  if (members.length !== rawMembers.length) return { name, problems }

  const team: TeamLinkTeam = {
    name: name ?? members.map((m) => m.characterKey).join(' / '),
    description: text(raw['description'], TEAM_LINK_LIMITS.description) ?? '',
    members,
  }
  const teamUrl = url(raw['url'], `${base}.url`, problems)
  if (teamUrl) team.url = teamUrl

  const rotation = raw['rotation']
  if (rotation !== undefined) {
    const at = `${base}.rotation`
    if (!isObject(rotation) || typeof rotation['text'] !== 'string') {
      problem({ level: 'warning', code: 'text', at: `${at}.text` })
    } else {
      unused(
        rotation,
        [
          'text',
          'opener',
          'ping',
          'swapFrames',
          'rotations',
          'countOpener',
          'playerSkill',
        ],
        at,
        problems,
        index
      )
      const long = (v: unknown, field: string) => {
        const s = typeof v === 'string' ? v : ''
        if (s.length > TEAM_LINK_LIMITS.rotation)
          problem({
            level: 'warning',
            code: 'text',
            at: `${at}.${field}`,
            value: String(s.length),
            used: String(TEAM_LINK_LIMITS.rotation),
          })
        return s.slice(0, TEAM_LINK_LIMITS.rotation).trim()
      }
      const counted = rotation['rotations']
      const countOpener = bool(rotation['countOpener'], `${at}.countOpener`)
      const skill = rotation['playerSkill']
      if (
        skill !== undefined &&
        skill !== 'pro' &&
        skill !== 'normal' &&
        skill !== 'casual'
      )
        problem({
          level: 'warning',
          code: 'choice',
          at: `${at}.playerSkill`,
          value: String(skill),
          used: 'pro',
        })
      team.rotation = {
        text: long(rotation['text'], 'text'),
        opener: long(rotation['opener'], 'opener'),
        ...(rotation['ping'] !== undefined
          ? { pingMs: num(rotation['ping'], `${at}.ping`, 0, 500, 100) }
          : {}),
        ...(rotation['swapFrames'] !== undefined
          ? {
              swapFrames: num(
                rotation['swapFrames'],
                `${at}.swapFrames`,
                0,
                60,
                12
              ),
            }
          : {}),
        ...(counted !== undefined && counted !== 'steady'
          ? { rotations: num(counted, `${at}.rotations`, 1, 6, 1) }
          : {}),
        ...(countOpener ? { countOpener } : {}),
        ...(skill === 'normal' || skill === 'casual'
          ? { playerSkill: skill }
          : {}),
      }
      if (!team.rotation.text) delete team.rotation
    }
  }

  const enemy = raw['enemy']
  if (isObject(enemy)) {
    const at = `${base}.enemy`
    unused(
      enemy,
      [
        'level',
        'resistance',
        'resistances',
        'defenseReduction',
        'defenseIgnore',
        'hp',
        'freezeImmune',
        'innateAura',
      ],
      at,
      problems,
      index
    )
    const all = num(
      enemy['resistance'],
      `${at}.resistance`,
      -200,
      200,
      10,
      false
    )
    const each = isObject(enemy['resistances']) ? enemy['resistances'] : {}
    for (const key of Object.keys(each))
      if (!(allElementWithPhyKeys as readonly string[]).includes(key))
        problem({
          level: 'warning',
          code: 'unused',
          at: `${at}.resistances.${key}`,
        })
    const enemyOverride: Team['enemyOverride'] = {
      enemyLevel: num(enemy['level'], `${at}.level`, 1, 200, 100),
      enemyDefRed_: num(
        enemy['defenseReduction'],
        `${at}.defenseReduction`,
        0,
        100,
        0,
        false
      ),
      enemyDefIgn_: num(
        enemy['defenseIgnore'],
        `${at}.defenseIgnore`,
        0,
        100,
        0,
        false
      ),
    }
    for (const ele of allElementWithPhyKeys)
      enemyOverride[`${ele}_enemyRes_`] = num(
        each[ele],
        `${at}.resistances.${ele}`,
        -200,
        200,
        all,
        false
      )
    const freezeImmune = bool(enemy['freezeImmune'], `${at}.freezeImmune`)
    const innate = enemy['innateAura']
    const innateAura = isInnateAura(innate) ? innate : undefined
    if (innate !== undefined && !innateAura)
      problem({
        level: 'warning',
        code: 'element',
        at: `${at}.innateAura`,
        value: String(innate),
      })
    team.enemy = {
      enemyOverride,
      ...(freezeImmune !== undefined ? { freezeImmune } : {}),
      ...(innateAura ? { innateAura } : {}),
    }
    if (enemy['hp'] !== undefined) {
      const hp = num(enemy['hp'], `${at}.hp`, 1, 1e12, 0)
      if (hp > 0) team.enemy.enemyHp = hp
    }
  }

  const buffs = raw['buffs']
  if (isObject(buffs)) {
    const out: NonNullable<TeamOpt['bonusStats']> = {}
    for (const [who, stats] of Object.entries(buffs)) {
      const at = `${base}.buffs.${who}`
      if (who !== 'team' && !members.some((m) => m.characterKey === who)) {
        problem({ level: 'warning', code: 'character', at, value: who })
        continue
      }
      if (!isObject(stats)) continue
      for (const [stat, value] of Object.entries(stats)) {
        if (!BUFF_STATS.has(stat)) {
          problem({
            level: 'warning',
            code: 'stat',
            at: `${at}.${stat}`,
            value: stat,
          })
          continue
        }
        const v = num(value, `${at}.${stat}`, -100_000, 100_000, 0, false)
        if (!v) continue
        const bucket = (out[who as CharacterKey | 'team'] ??= {})
        ;(bucket as Record<string, number>)[stat] = v
      }
    }
    if (Object.keys(out).length) team.buffs = out
  }

  const reference = raw['reference']
  if (isObject(reference)) {
    const at = `${base}.reference`
    const r: NonNullable<TeamLinkTeam['reference']> = {}
    for (const key of ['dps', 'damage', 'rotationSeconds'] as const)
      if (reference[key] !== undefined)
        r[key] = num(reference[key], `${at}.${key}`, 0, 1e15, 0, false)
    const note = text(reference['note'], 200)
    if (note) r.note = note
    if (Object.keys(r).length) team.reference = r
  }
  return {
    ...(problems.some((p) => p.level === 'error') ? {} : { team }),
    name: team.name,
    problems,
  }
}

function readBuild(
  characterKey: CharacterKey,
  m: Record<string, unknown>,
  at: string,
  problem: (p: Omit<TeamLinkProblem, 'team'>) => void,
  num: (
    value: unknown,
    at: string,
    min: number,
    max: number,
    fallback: number,
    integer?: boolean
  ) => number
): TeamLinkBuild | undefined {
  const weaponType = getCharWeaponType(characterKey)
  const rawWeapon = isObject(m['weapon']) ? m['weapon'] : undefined
  let weaponKey = rawWeapon?.['key'] as WeaponKey | undefined
  if (rawWeapon) {
    if (!allWeaponKeys.includes(weaponKey as WeaponKey)) {
      problem({
        level: 'error',
        code: 'weapon',
        at: `${at}.weapon.key`,
        value: String(rawWeapon['key']),
      })
      return undefined
    }
    if (getWeaponStat(weaponKey!).weaponType !== weaponType) {
      problem({
        level: 'error',
        code: 'weaponType',
        at: `${at}.weapon.key`,
        value: weaponKey,
      })
      return undefined
    }
  } else weaponKey = defaultInitialWeaponKey(weaponType)
  const rarity = getWeaponStat(weaponKey!).rarity
  const { level, ascension } = validateWeaponLevelAsc(
    num(rawWeapon?.['level'], `${at}.weapon.level`, 1, 90, 90),
    num(
      rawWeapon?.['ascension'],
      `${at}.weapon.ascension`,
      0,
      6,
      0
    ) as AscensionKey,
    rarity
  )
  const refinement = num(
    rawWeapon?.['refinement'],
    `${at}.weapon.refinement`,
    1,
    5,
    1
  ) as RefinementKey

  const arts = isObject(m['artifacts']) ? m['artifacts'] : {}
  const sets: TeamLinkBuild['sets'] = {}
  const worn: Record<string, number> = {}
  let pieces = 0
  for (const [written, count] of Object.entries(
    isObject(arts['sets']) ? arts['sets'] : {}
  )) {
    const key = artifactSetKeyOf(written)
    if (!key) {
      problem({
        level: 'error',
        code: 'set',
        at: `${at}.artifacts.sets.${written}`,
        value: written,
      })
      return undefined
    }
    const prayer = key.startsWith('PrayersFor')
    if (
      typeof count !== 'number' ||
      !Number.isInteger(count) ||
      count < 1 ||
      count > (prayer ? 1 : 5)
    ) {
      problem({
        level: 'error',
        code: 'setCount',
        at: `${at}.artifacts.sets.${written}`,
        value: String(count),
      })
      return undefined
    }
    pieces += count
    const total = (worn[key] = (worn[key] ?? 0) + count)
    if (total >= 4) sets[key] = 4
    else if (total >= 2) sets[key] = 2
    else if (prayer) sets[key] = 1
  }
  if (pieces > 5) {
    problem({
      level: 'error',
      code: 'setCount',
      at: `${at}.artifacts.sets`,
      value: String(pieces),
    })
    return undefined
  }
  const rawMains = isObject(arts['mainStats']) ? arts['mainStats'] : {}
  const mainStats = {} as TeamLinkBuild['mainStats']
  for (const slot of ['sands', 'goblet', 'circlet'] as const) {
    const key = rawMains[slot] ?? 'atk_'
    if (!(artSlotMainKeys[slot] as readonly string[]).includes(key as string)) {
      problem({
        level: 'error',
        code: 'mainStat',
        at: `${at}.artifacts.mainStats.${slot}`,
        value: String(key),
      })
      return undefined
    }
    mainStats[slot] = key as MainStatKey
  }
  const rawSubs = isObject(arts['substats']) ? arts['substats'] : {}
  const substats = objKeyMap(allSubstatKeys, () => 0)
  for (const [key, value] of Object.entries(rawSubs)) {
    if (!(allSubstatKeys as readonly string[]).includes(key)) {
      problem({
        level: 'error',
        code: 'stat',
        at: `${at}.artifacts.substats.${key}`,
        value: key,
      })
      return undefined
    }
    substats[key as SubstatKey] = num(
      value,
      `${at}.artifacts.substats.${key}`,
      0,
      100_000,
      0,
      false
    )
  }
  const rawPieces = isObject(arts['pieces']) ? arts['pieces'] : {}
  const piecesOut = objKeyMap(SLOTS, (slot) => {
    const p = isObject(rawPieces[slot]) ? rawPieces[slot] : {}
    const r = num(p['rarity'], `${at}.artifacts.pieces.${slot}.rarity`, 3, 5, 5)
    const rarity = r as ArtifactRarity
    return {
      rarity,
      level: num(
        p['level'],
        `${at}.artifacts.pieces.${slot}.level`,
        0,
        artMaxLevel[rarity],
        artMaxLevel[rarity]
      ),
    }
  })
  return {
    weapon: { key: weaponKey!, level, ascension, refinement },
    sets,
    mainStats,
    substats,
    pieces: piecesOut,
  }
}
