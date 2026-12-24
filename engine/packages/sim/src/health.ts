import type { CharacterKey } from '@genshin-optimizer/gi/consts'

/** What an HP drain or heal did, as shares of the member's Max HP */
export interface HealthChange {
  /** HP actually lost or restored */
  amount: number
  ratio: number
  /** Requested healing beyond full HP (drains: 0) */
  overheal: number
  /** Healing that paid off Bond of Life instead of restoring HP */
  bondAbsorbed: number
  before: number
  after: number
}

/** What a Bond of Life change did, as shares of the member's Max HP */
export interface BondChange {
  before: number
  after: number
  /** Bond paid off since it last grew from 0, as an amount (Finale of the Deep, Flowing Purity) */
  cleared: number
}

export interface DrainOptions {
  /** Drains only while HP is above this share */
  threshold?: number
  /** Never drains below this share */
  floor?: number
  /** `fraction` is of current HP, not of Max HP */
  ofCurrent?: boolean
}

/** Bond of Life is capped at twice Max HP (kqmsim) */
const BOND_CAP = 2
/** Shares closer than this are equal: float noise, not a change */
const EPSILON = 1e-9
/** An amount a kit asks for: none when it isn't a positive number */
const amountOf = (x: number) => (Number.isFinite(x) && x > 0 ? x : 0)

/**
 * HP bookkeeping, separate from damage. HP is kept as a share of Max HP, so a Max HP change keeps it
 * (kqmsim's hp.go); Bond of Life is an HP debt that healing pays off first (kqmsim's ReceiveHeal).
 */
export class Health {
  private current = new Map<CharacterKey, number>()
  private bond = new Map<CharacterKey, number>()
  private bondCleared = new Map<CharacterKey, number>()
  constructor(
    private readonly maximum: (key: CharacterKey) => number,
    private readonly start: (key: CharacterKey) => number | undefined = () =>
      undefined
  ) {}

  max(key: CharacterKey) {
    const max = this.maximum(key)
    if (!Number.isFinite(max) || max <= 0)
      throw new Error(
        `${key}: health tracking requires a positive, finite Max HP`
      )
    return max
  }
  ratio(key: CharacterKey) {
    let ratio = this.current.get(key)
    if (ratio === undefined) {
      const start = this.start(key)
      ratio = start !== undefined && start > 0 ? Math.min(1, start) : 1
      this.current.set(key, ratio)
    }
    return ratio
  }
  bondRatio(key: CharacterKey) {
    return this.bond.get(key) ?? 0
  }
  drain(key: CharacterKey, fraction: number, options: DrainOptions = {}) {
    const { threshold = 0, floor = 0, ofCurrent = false } = options
    const before = this.ratio(key)
    const wanted = amountOf(fraction) * (ofCurrent ? before : 1)
    const taken =
      before > threshold + EPSILON
        ? Math.max(0, Math.min(wanted, before - floor))
        : 0
    const ratio = taken > EPSILON ? taken : 0
    this.current.set(key, before - ratio)
    return this.change(key, ratio, 0, 0, before)
  }
  heal(key: CharacterKey, requested: number): HealthChange {
    const max = this.max(key)
    const before = this.ratio(key)
    const wanted = amountOf(requested) / max
    const debt = this.bondRatio(key)
    const paid = Math.min(debt, wanted)
    if (paid > 0) this.payBond(key, paid, debt, max)
    const ratio = Math.min(1 - before, wanted - paid)
    this.current.set(key, before + ratio)
    return this.change(key, ratio, wanted - paid - ratio, paid, before, max)
  }
  /** Adds Bond of Life (a share of Max HP), up to its cap */
  addBond(key: CharacterKey, fraction: number, cap = BOND_CAP): BondChange {
    const before = this.bondRatio(key)
    const after = Math.max(before, Math.min(cap, before + amountOf(fraction)))
    if (before <= 0 && after > 0) this.bondCleared.set(key, 0)
    this.bond.set(key, after)
    return { before, after, cleared: this.bondClearedOf(key) }
  }
  /** Lowers Bond of Life by a share of Max HP (consumed, not healed off) */
  consumeBond(key: CharacterKey, fraction: number): BondChange {
    const before = this.bondRatio(key)
    return this.payBond(key, Math.min(before, amountOf(fraction)), before)
  }
  clearBond(key: CharacterKey): BondChange {
    return this.consumeBond(key, this.bondRatio(key))
  }
  private payBond(
    key: CharacterKey,
    fraction: number,
    before = this.bondRatio(key),
    max = this.max(key)
  ) {
    const after = Math.max(0, before - fraction)
    this.bond.set(key, after)
    this.bondCleared.set(
      key,
      (this.bondCleared.get(key) ?? 0) + (before - after) * max
    )
    return { before, after, cleared: this.bondClearedOf(key) }
  }
  /** Bond paid off since it last grew from 0, as an amount */
  bondClearedOf(key: CharacterKey) {
    return this.bondCleared.get(key) ?? 0
  }
  private change(
    key: CharacterKey,
    ratio: number,
    overhealRatio: number,
    bondRatio: number,
    before: number,
    max = this.max(key)
  ): HealthChange {
    return {
      amount: ratio * max,
      ratio,
      overheal: Math.max(0, overhealRatio) * max,
      bondAbsorbed: bondRatio * max,
      before,
      after: this.ratio(key),
    }
  }
}
