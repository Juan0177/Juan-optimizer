import { actionVariants, kitModels } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'

export type ConsRotationHintKind =
  | 'extraSkill'
  | 'burstResetSkill'
  | 'chargeBeams'
  | 'combo'

export interface ConsRotationHint {
  characterKey: CharacterKey
  cons: number
  kind: ConsRotationHintKind
  /** Short plain-English explanation of what this constellation unlocks */
  summary: string
  /** Concise action cue (e.g. "Add an extra E", "Use CA[beams=6]") */
  cue: string
  /** Target condensed beam count when `kind === 'chargeBeams'` */
  beams?: number
}

export const isAutoAdaptableHint = (hint: ConsRotationHint) =>
  hint.kind !== 'combo'

type CuratedHint = Omit<ConsRotationHint, 'characterKey' | 'cons'>

/**
 * Curated kit metadata for constellations whose rotation changes cannot be inferred purely from
 * `kit.charges()` or `actionVariants()`. Auto-derived kit charges & beam counts merge on top.
 */
const CURATED_CONS_HINTS: Partial<
  Record<CharacterKey, Partial<Record<number, CuratedHint>>>
> = {
  Vesna: {
    1: {
      kind: 'extraSkill',
      summary: 'First Lv. 3 Windborne Sword is free & up to 4 max-level uses',
      cue: 'Add an extra E in Armed for Action',
    },
    6: {
      kind: 'combo',
      summary: 'Unlocks Windborne Sword: Transpose tap after each Lv. 3 E',
      cue: 'Weave E or N1 Transpose after Lv. 3 E',
    },
  },
  Shenhe: {
    1: {
      kind: 'extraSkill',
      summary: 'Adds a 2nd Elemental Skill charge',
      cue: 'Add an extra E or hE',
    },
  },
  Baizhu: {
    1: {
      kind: 'extraSkill',
      summary: 'Adds a 2nd Elemental Skill charge',
      cue: 'Add an extra E',
    },
  },
  Amber: {
    4: {
      kind: 'extraSkill',
      summary: 'Adds a 2nd Baron Bunny charge & shorter Skill CD',
      cue: 'Add an extra E',
    },
  },
  KaedeharaKazuha: {
    1: {
      kind: 'burstResetSkill',
      summary: 'Elemental Burst resets Skill cooldown',
      cue: 'Add E after Q (E Q E)',
    },
  },
  Tartaglia: {
    6: {
      kind: 'burstResetSkill',
      summary: 'Melee Burst resets Skill cooldown on exit',
      cue: 'Re-enter Skill or extend melee after Q',
    },
  },
  Flins: {
    1: {
      kind: 'combo',
      summary: 'Spearstorm CD drops from 6 s to 4 s',
      cue: 'Fit an extra E Q mini-burst',
    },
  },
  Varka: {
    1: {
      kind: 'combo',
      summary: 'Grants an extra Four Winds / Azure Devour charge (+200% DMG)',
      cue: 'Add an extra E or CA in Sturm',
    },
    6: {
      kind: 'combo',
      summary: 'Free Windbound Skill / CA follow-up window for 3 s',
      cue: 'Chain E and CA follow-ups',
    },
  },
  Wriothesley: {
    1: {
      kind: 'combo',
      summary: 'N5 triggers enhanced Rebuke CA & extends Skill by 4 s',
      cue: 'Play N5 CA strings during Chilling Penalty',
    },
  },
  Yelan: {
    6: {
      kind: 'combo',
      summary: 'Unlocks 5 Breakthrough Barb shots after Burst',
      cue: 'Weave N3–N5 after Q',
    },
  },
  Xianyun: {
    6: {
      kind: 'combo',
      summary: 'Up to 8 free Skill-Plunge cycles after Burst',
      cue: 'Chain on-field E P casts after Q',
    },
  },
  Furina: {
    6: {
      kind: 'combo',
      summary: '6 Hydro-infused attacks after Skill',
      cue: 'Weave Normal Attacks after E',
    },
  },
  Ganyu: {
    6: {
      kind: 'combo',
      summary: 'Instant Charged Attack after Skill',
      cue: 'Add an instant CA right after E',
    },
  },
  HuTao: {
    1: {
      kind: 'combo',
      summary: 'Zero-stamina Charged Attacks allow faster dash cancels',
      cue: 'Switch jump cancels (J) to dash cancels (D)',
    },
  },
  Mavuika: {
    1: {
      kind: 'combo',
      summary: 'Higher Nightsoul cap extends Flamestrider field time',
      cue: 'Add extra Charged Attack spins',
    },
  },
  Neuvillette: {
    6: {
      kind: 'combo',
      summary: 'Absorbs droplets during CA to extend beam duration',
      cue: 'Extend Charged Attack duration',
    },
  },
  Xilonen: {
    6: {
      kind: 'combo',
      summary: '5 s Nightsoul Blessing immunity after sprint or NA',
      cue: 'Stay on-field for extra NAs',
    },
  },
  // biome-ignore format: single-line entry so vite-plugin-released strips it in GO_RELEASED=1
  Anastasya: { 6: { kind: 'combo', summary: 'Unlocks Love Triumph / Honor C6 follow-up trigger', cue: 'Trigger extra E or swap window' } },
  Emilie: {
    6: {
      kind: 'combo',
      summary: 'Grants Dendro infusion & extra Cleardew Cologne after E/Q',
      cue: 'Weave NAs/CAs after E or Q',
    },
  },
  Mualani: {
    2: {
      kind: 'combo',
      summary: 'Starts Nightsoul with 2 Wave Momentum stacks',
      cue: 'Faster Sharky Bites — fit extra bites or shorter field time',
    },
  },
}

const maxBeamsAt = (ck: CharacterKey, cons: number) => {
  let max = 0
  for (const w of actionVariants(ck, cons)) {
    const m = /^CA\[beams=(\d+)\]$/i.exec(w)
    if (m) max = Math.max(max, Number(m[1]))
  }
  return max
}

/** Look up rotation-changing metadata for one member at one exact constellation (`1..6`). */
export function constellationHintOf(
  characterKey: CharacterKey,
  cons: number
): ConsRotationHint | undefined {
  if (cons < 1 || cons > 6) return undefined
  const curated = CURATED_CONS_HINTS[characterKey]?.[cons]
  if (curated) return { characterKey, cons, ...curated }

  // Auto-detect extra Skill charge unlocks directly from the rotation kit model
  const kit = kitModels[characterKey]
  if (kit?.charges) {
    const prev = kit.charges(cons - 1)?.['skill'] ?? 1
    const next = kit.charges(cons)?.['skill'] ?? 1
    if (next > prev) {
      return {
        characterKey,
        cons,
        kind: 'extraSkill',
        summary: `Adds ${next === 2 ? 'a 2nd' : `a ${next}rd`} Elemental Skill charge`,
        cue: 'Add an extra E',
      }
    }
  }

  // Auto-detect higher condensed beam limits (e.g. Sandrone C1 -> CA[beams=6])
  const prevBeams = maxBeamsAt(characterKey, cons - 1)
  const nextBeams = maxBeamsAt(characterKey, cons)
  if (nextBeams > prevBeams && nextBeams > 0) {
    return {
      characterKey,
      cons,
      kind: 'chargeBeams',
      beams: nextBeams,
      summary: `Unlocks up to ${nextBeams} condensed beams per Charged Attack`,
      cue: `Use CA[beams=${nextBeams}]`,
    }
  }

  return undefined
}

/** All rotation-changing constellations for `characterKey` in `(baseCons, maxCons]`. */
export function constellationRotationHints(
  characterKey: CharacterKey,
  baseCons: number,
  maxCons = 6
): ConsRotationHint[] {
  const out: ConsRotationHint[] = []
  for (let c = Math.max(1, baseCons + 1); c <= Math.min(6, maxCons); c++) {
    const hint = constellationHintOf(characterKey, c)
    if (hint) out.push(hint)
  }
  return out
}
