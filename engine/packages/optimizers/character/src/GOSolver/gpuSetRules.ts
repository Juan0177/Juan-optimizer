import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { Setup } from '../type.js'
import type { ExclusionMasks } from './exclusion.js'

/** Dynamic set-rule overrides for reusing a compiled GPUSolver across set/pair rankings */
export type GPUSetRulesOverride = {
  /** Per-set allowed count bitmask (missing sets use `defaultMask`, default 0x3f) */
  sets?: Partial<Record<string, number>>
  /** Bitmask for any set (including empty slot) not listed in `sets` */
  defaultMask?: number
  rainbow: number
  noFour?: number
  /** Required minimum pieces of up to 2 sets (for fast outer-prefix pruning) */
  req?: readonly (readonly [string, number])[]
  /** Forbidden 2pc+2pc set pairs (up to 2 pairs) */
  forbidPairs?: readonly (readonly [string, string])[]
}

/** Set index per set (`undefined`: empty slot) and the shader's mask tables, for set rules */
export type SetRules = {
  index: Map<string | undefined, number>
  /** allowed piece counts per set index (bit `n`: `n` pieces) */
  masks: Uint32Array
  rainbow: number
  noFour: number
}

export function setRulesFor(
  setup: Setup,
  rules: ExclusionMasks | undefined,
  forceRules = false
): SetRules | undefined {
  const ALL = 0x3f // 0..5 pieces
  const ruled = rules ? Object.values(rules.sets).some((m) => m !== ALL) : false
  const hasMasks =
    !!rules &&
    (ruled || (rules.rainbow & ALL) !== ALL || (rules.noFour & ALL) !== ALL)
  if (!hasMasks && !forceRules) return undefined
  const index = new Map<string | undefined, number>()
  for (const slot of allArtifactSlotKeys)
    for (const art of setup.arts.values[slot])
      if (!index.has(art.set)) index.set(art.set, index.size)
  const masks = new Uint32Array(Math.max(1, index.size)).fill(ALL)
  if (rules) {
    for (const [set, i] of index)
      if (set !== undefined)
        masks[i] = rules.sets[set as keyof typeof rules.sets] ?? ALL
  }
  return {
    index,
    masks,
    rainbow: rules?.rainbow ?? ALL,
    noFour: rules?.noFour ?? rules?.rainbow ?? ALL,
  }
}

/** Inverse of the shader's `enc` (order-preserving f32 <-> u32) */
const f32 = new Float32Array(1),
  u32 = new Uint32Array(f32.buffer)

export function dec(u: number): number {
  u32[0] = u & 0x80000000 ? u & 0x7fffffff : ~u
  return f32[0]
}
