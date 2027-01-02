import type { ArtifactSlotKey } from '@genshin-optimizer/gi/consts'
import { deflateSync, Inflate, strFromU8, strToU8 } from 'fflate'

/**
 * Team links: a team (its members, their builds, its rotation) from another site, in a link that
 * opens Stellar Optimizer's import page (`#/teams/import?data=…`). Everything rides in the link
 * after the `#`, so it never reaches a server. The format is documented on the site
 * (Documentation › Team link) and kept backward compatible: a new field is optional and ignored by
 * older versions, a change that is not gets a new `version`, and every version stays readable.
 */
export const TEAM_LINK_FORMAT = 'stellar-team'
export const TEAM_LINK_VERSION = 1
/** The import page's route, and the link's query parameter */
export const TEAM_LINK_PATH = '/teams/import'
export const TEAM_LINK_PARAM = 'data'
export const TEAM_LINK_LIMITS = {
  /** Characters of the encoded data in a link */
  payload: 60_000,
  /** Bytes of the JSON once decoded */
  json: 512_000,
  teams: 10,
  members: 4,
  name: 60,
  description: 2_000,
  rotation: 5_000,
  url: 500,
} as const

export interface TeamLinkMemberJson {
  character: string
  level?: number
  ascension?: number
  constellation?: number
  talents?: { auto?: number; skill?: number; burst?: number }
  weapon?: {
    key: string
    level?: number
    ascension?: number
    refinement?: number
    /** KQM Theorycrafting keeps to it (default: looks for the best one) */
    locked?: boolean
  }
  artifacts?: {
    sets?: Record<string, number>
    mainStats?: { sands?: string; goblet?: string; circlet?: string }
    substats?: Record<string, number>
    pieces?: Partial<
      Record<ArtifactSlotKey, { rarity?: number; level?: number }>
    >
  }
  /**
   * Totals as the game's character screen shows them, instead of what `artifacts` gives (its sets
   * still count): a stat left out is as the artifacts make it
   */
  stats?: Record<string, number>
  minEnergyRecharge?: number
  extensions?: Record<string, unknown>
}
export interface TeamLinkTeamJson {
  name?: string
  description?: string
  url?: string
  members: TeamLinkMemberJson[]
  rotation?: {
    text: string
    opener?: string
    ping?: number
    swapFrames?: number
    rotations?: 'steady' | number
    countOpener?: boolean
    playerSkill?: 'pro' | 'normal' | 'casual'
    /**
     * How often each Burst is used: worked out from the Energy the rotation gives ('automatic', as
     * for a team made here), or once wherever it is written (default)
     */
    energy?: 'automatic' | 'asWritten'
  }
  enemy?: {
    level?: number
    resistance?: number
    resistances?: Partial<Record<string, number>>
    defenseReduction?: number
    defenseIgnore?: number
    hp?: number
    freezeImmune?: boolean
    /** The enemy's own element: pyro, hydro, electro, cryo or dendro */
    innateAura?: string
    /**
     * A Stygian Onslaught boss, by its id in the game's data: its RES and HP are its own, its level
     * the difficulty's ('dire', the default, or 'fearless')
     */
    stygianBoss?: number
    difficulty?: string
    /** The phase its RES is of (default: the one most of its HP is taken in) */
    phase?: string
  }
  fight?: {
    /**
     * 'stygian' (default against a Stygian boss): the enemies drop no Energy particles, and the
     * fight starts with empty Energy. 'abyss' (default): 9 particles, full Energy
     */
    mode?: string
    /** Particles the enemies drop over `clearTime` seconds, instead of the mode's */
    enemyParticles?: number
    clearTime?: number
    /** How many particles Skills are counted on to make: 'average', 'safe' (default) or 'worst' */
    particleLuck?: string
    startingEnergy?: 'full' | 'empty'
    /** Members' HP at the start, % of Max HP, by character */
    startingHp?: Record<string, number>
    /** How the team plays a boss's mechanics, where its rotation cannot tell */
    wardSeconds?: number
    healSeconds?: number
    summonDefeated?: boolean
    blastShield?: string
    hitsTaken?: number
  }
  buffs?: Record<string, Record<string, number>>
  reference?: {
    dps?: number
    damage?: number
    rotationSeconds?: number
    note?: string
  }
  extensions?: Record<string, unknown>
}
export interface TeamLinkJson {
  format: typeof TEAM_LINK_FORMAT
  version: number
  source?: { name?: string; url?: string }
  teams: TeamLinkTeamJson[]
  extensions?: Record<string, unknown>
}

const toBase64Url = (bytes: Uint8Array) => {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const fromBase64Url = (text: string) => {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/')
  const binary = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

/** A team link's data for a link: `z.` + base64url of its JSON compressed (raw DEFLATE) */
export function encodeTeamLink(data: TeamLinkJson): string {
  return `z.${toBase64Url(deflateSync(strToU8(JSON.stringify(data)), { level: 9 }))}`
}

/**
 * A link's data read back: `z.` (raw DEFLATE) or `j.` (plain JSON), base64url. Undefined when it is
 * not one, or larger than the limits.
 */
export function decodeTeamLink(
  payload: string,
  limits: { payload: number; json: number } = TEAM_LINK_LIMITS
): unknown {
  const text = payload.trim()
  if (!text || text.length > limits.payload) return undefined
  const dot = text.indexOf('.')
  const kind = text.slice(0, dot)
  const body = text.slice(dot + 1)
  if (dot < 0 || !/^[A-Za-z0-9_-]*$/.test(body)) return undefined
  try {
    const bytes = fromBase64Url(body)
    const raw =
      kind === 'z'
        ? inflated(bytes, limits.json)
        : kind === 'j'
          ? bytes
          : undefined
    if (!raw || raw.length > limits.json) return undefined
    return JSON.parse(strFromU8(raw))
  } catch {
    return undefined
  }
}

/** Raw DEFLATE inflated, stopping past the JSON limit (a small link must not unpack to a huge one) */
function inflated(bytes: Uint8Array, limit: number): Uint8Array | undefined {
  const chunks: Uint8Array[] = []
  let size = 0
  const inflater = new Inflate((chunk) => {
    size += chunk.length
    if (size > limit) throw new Error('too large')
    chunks.push(chunk)
  })
  inflater.push(bytes, true)
  const out = new Uint8Array(size)
  let at = 0
  for (const chunk of chunks) {
    out.set(chunk, at)
    at += chunk.length
  }
  return out
}

/** A link to `site`'s import page with this data */
export const teamLinkUrl = (site: string, payload: string) =>
  `${site.replace(/\/+$/, '')}/#${TEAM_LINK_PATH}?${TEAM_LINK_PARAM}=${payload}`

/** The data of a team link pasted whole (its URL), or of the JSON itself; undefined if neither */
export function teamLinkFromText(text: string): unknown {
  const trimmed = text.trim()
  const match = trimmed.match(/[?&]data=([A-Za-z0-9_.-]+)/)
  if (match && trimmed.includes(TEAM_LINK_PATH)) return decodeTeamLink(match[1])
  if (!trimmed.startsWith('{')) return undefined
  try {
    const data = JSON.parse(trimmed)
    return isObject(data) && data['format'] === TEAM_LINK_FORMAT
      ? data
      : undefined
  } catch {
    return undefined
  }
}

export const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
