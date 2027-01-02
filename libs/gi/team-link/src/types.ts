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
import type {
  DirectStatKey,
  Team,
  TeamOpt,
  TeamOptEnergyCalculator,
} from '@genshin-optimizer/gi/db'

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
  /** Totals on the character screen, over what the artifacts make them */
  stats?: Partial<Record<DirectStatKey, number>>
}
export interface TeamLinkMember {
  characterKey: CharacterKey
  level: number
  ascension: AscensionKey
  constellation: number
  talent: { auto: number; skill: number; burst: number }
  /** Absent: the member plays with the player's own equipped weapon and artifacts */
  build?: TeamLinkBuild
  /** KQM's settings keep to the weapon of its build */
  isWeaponLocked?: true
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
    automaticEnergy?: true
  }
  enemy?: Pick<
    Team,
    | 'enemyOverride'
    | 'enemyPreset'
    | 'enemyHp'
    | 'fightSettings'
    | 'freezeImmune'
    | 'innateAura'
  >
  /** What the Energy Recharge calculator counts, where it is not what a new team's does */
  energy?: Partial<
    Pick<TeamOptEnergyCalculator, 'enemyParticles' | 'clearTime' | 'rng'>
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
