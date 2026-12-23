import type { CharacterKey } from '@genshin-optimizer/gi/consts'

export interface HpChange {
  kind: 'heal' | 'drain'
  characterKey: CharacterKey
  source: CharacterKey
  amount: number
  ratio: number
  /** Healing beyond full HP the target received (not what its kit blocked) */
  overheal: number
  /** Healing the target's kit withheld (`onBeforeHeal`: Arlecchino's immunity, Night Vigil) */
  blocked?: number
  party: boolean
  /** HP before and after, as shares of Max HP */
  before: number
  after: number
  /** Healing that paid off Bond of Life instead of restoring HP */
  bondAbsorbed: number
}

/** A Bond of Life change, as shares of the member's Max HP */
export interface BondChange {
  kind: 'gain' | 'loss'
  characterKey: CharacterKey
  source: CharacterKey
  before: number
  after: number
  /** Bond paid off since it last grew from 0, as an amount (Finale of the Deep, Flowing Purity) */
  cleared: number
}

/** A heal about to land: the target's kit may lower or block it (`onBeforeHeal`) */
export interface PendingHeal {
  characterKey: CharacterKey
  source: CharacterKey
  /** HP it would restore, bonuses included */
  amount: number
  /** What gave it, when a kit needs to tell its own heals apart (Arlecchino's Burst) */
  label?: string
}
