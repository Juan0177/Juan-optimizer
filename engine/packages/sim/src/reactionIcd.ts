import { icdGroups as gcsimGroups } from './icdGroups'
import type { SimHit } from './types'

/**
 * ICD groups no reference sim has: from the game's attack data (application group, its timer and
 * applications)
 */
const ownGroups: Record<string, { reset: number; apply: number[] }> = {
  // Pingmo_GadgetAttack: her Vista triggers and Enigma manifestations, one application per 1.5 s
  PingmoGadgetAttack: { reset: 90, apply: [1, 0] },
  LohenElementalArt: {
    reset: 300,
    apply: [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0],
  },
  VentiConstellation1: { reset: 90, apply: [1, 0] },
}

const icdGroups = { ...gcsimGroups, ...ownGroups }

const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, '')

const groupByName = new Map(
  Object.keys(icdGroups).map((g) => [norm(g), g] as const)
)

const ALIASES: Record<string, string> = {
  poleextra: 'PoleExtraAttack',
  poleextraattack: 'PoleExtraAttack',
}

/** The gcsim ICD group of a hit: its `icdGroup`, or its `icd` name when that names a group */
export function icdGroupOf(hit: SimHit): string {
  if (hit.icdGroup && icdGroups[hit.icdGroup]) return hit.icdGroup
  const n = norm(hit.icd ?? '')
  return ALIASES[n] ?? groupByName.get(n) ?? 'Default'
}

/**
 * Characters whose Normal Attacks are tasks of their own in gcsim (`QueueCharTask`): it runs those
 * before the frame's other tasks, the ICD counters' resets among them
 */
const OWN_TASK_NORMALS = new Set<string>([
  'Aino',
  'Alyosha',
  'Arlecchino',
  'KamisatoAyaka',
  'KamisatoAyato',
  'Dahlia',
  'Dori',
  'Durin',
  'Escoffier',
  'Eula',
  'Flins',
  'Furina',
  'HuTao',
  'Ifa',
  'Illuga',
  'Ineffa',
  'KaedeharaKazuha',
  'Keqing',
  'Kirara',
  'Lynette',
  'Mika',
  'Noelle',
  'Odette',
  'Qiqi',
  'RaidenShogun',
  'Rosaria',
  'Sayu',
  'Sethos',
  'Shenhe',
  'Skirk',
  'Thoma',
  'Varka',
  'Wriothesley',
  'Xiangling',
  'Xiao',
  'Xingqiu',
  'YunJin',
  'Zibai',
])

/**
 * gcsim's element application ICD (pkg/target/icd.go): one counter per character, ICD tag and
 * group; its timer starts at the first hit and resets the counter after the group's time; past
 * the group's pattern, its last value.
 */
export function icdTracker() {
  const icds = new Map<string, { start: number; count: number }>()
  return (hit: SimHit, characterKey: string = hit.characterKey) => {
    const tag = hit.icd ?? 'none'
    if (tag === 'none') return true
    const group = icdGroupOf(hit)
    const { reset, apply } = icdGroups[group]
    const key = `${characterKey}.${tag}.${group}`
    let icd = icds.get(key)
    // (gcsim resets the counter reset - 1 frames after the timer starts: on that frame, before a
    // hit queued since then, after an older one)
    const resetFirst =
      !!icd &&
      (hit.queuedAt ?? -1) >= icd.start &&
      !(hit.tag === 'normal' && OWN_TASK_NORMALS.has(characterKey))
    if (!icd || hit.t - icd.start >= reset - (resetFirst ? 1 : 0)) {
      icd = { start: hit.t, count: 0 }
      icds.set(key, icd)
    }
    const v = apply[Math.min(icd.count, apply.length - 1)]
    icd.count++
    return v > 0
  }
}
