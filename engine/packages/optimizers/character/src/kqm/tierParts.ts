import { allSubstatKeys } from '@genshin-optimizer/gi/consts'
import type { KqmMains, KqmMainValues, KqmSets } from './pieces.js'
import { kqmFourStarPieces, slotMains } from './pieces.js'
import type { KqmTier } from './standards.js'
import type { PieceSpec, TierPacker, tierStats } from './tierPacking.js'
import {
  createTierPacker,
  isUniformPieces,
  pieceSpecs,
  placedLimits,
} from './tierPacking.js'

/** A tier's five pieces with some main stats, taken apart by rarity */
export interface TierParts {
  specs: readonly PieceSpec[]
  /** No random roll lands on a stat the build reads */
  uniform: boolean
  /** Whether it has pieces of both rarities */
  mixed: boolean
  /** Its 5★ and its 4★ pieces' places */
  idx5: readonly number[]
  idx4: readonly number[]
  /** Lays rolls on all five; where rarities mix, on those of one (`packer5`: all if they don't) */
  allPacker: TierPacker
  specs5: readonly PieceSpec[]
  packer5: TierPacker
  specs4: readonly PieceSpec[]
  packer4?: TierPacker
  placed: ReturnType<typeof placedLimits>
}

const partsKept = new WeakMap<KqmTier, Map<string, TierParts>>()
const PARTS_KEPT = 1024

/** The pieces hang on the main stats, the 4★ ones among them and the stats rolls are wanted on */
export function tierParts(
  tier: KqmTier,
  limits: ReturnType<typeof tierStats>,
  sets: KqmSets,
  mains: KqmMains,
  mainValues: KqmMainValues
): TierParts {
  const { wantedIndices, wantedMask } = limits
  let known = partsKept.get(tier)
  if (!known) partsKept.set(tier, (known = new Map()))
  const four = kqmFourStarPieces(sets, mainValues)
  const id = `${wantedMask}|${four}|${mains.off}|${slotMains(mains)}`
  const own = known.get(id)
  if (own) return own
  const read = new Set(wantedIndices.map((j) => allSubstatKeys[j]))
  const specs = pieceSpecs(sets, mains, mainValues, tier, read)
  const idx5 = specs.flatMap((spec, i) => (spec.scale === 1 ? i : []))
  const idx4 = specs.flatMap((spec, i) => (spec.scale === 1 ? [] : i))
  const mixed = idx4.length > 0 && idx5.length > 0
  const specs5 = mixed ? idx5.map((i) => specs[i]) : specs
  const specs4 = mixed ? idx4.map((i) => specs[i]) : []
  const placed = placedLimits(limits, wantedIndices)
  const allPacker = createTierPacker(specs, wantedIndices, placed.bounds)
  const parts: TierParts = {
    specs,
    uniform:
      isUniformPieces(specs5, wantedMask) &&
      isUniformPieces(specs4, wantedMask),
    mixed,
    idx5,
    idx4,
    allPacker,
    specs5,
    packer5: mixed
      ? createTierPacker(specs5, wantedIndices, placed.rarityBounds)
      : allPacker,
    specs4,
    ...(mixed && {
      packer4: createTierPacker(specs4, wantedIndices, placed.rarityBounds),
    }),
    placed,
  }
  if (known.size >= PARTS_KEPT) known.clear()
  known.set(id, parts)
  return parts
}
