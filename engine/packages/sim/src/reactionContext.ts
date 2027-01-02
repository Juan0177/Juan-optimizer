import type { CharacterKey } from '@genshin-optimizer/gi/consts'

/** What a kit reads and changes of the reactions on the enemy (part of `SimContext`) */
export interface ReactionContext {
  /** Shared Verdant + Moonridge Dew; Lauma and Columbina consume the same party resource. */
  readonly dew: number
  /** Frames until there is a Dew, if Lunar-Blooms go on (Infinity: none has come lately) */
  readonly dewWait: number
  consumeDew(amount: number): number
  addMoonridgeDew(): void
  /** Verdant Dew accrues `rate` times faster for `duration` frames from now */
  boostDew(duration: number, rate: number): void
  endDewBoost(): void
  /** Bursts every Dendro Core now (Kaveh): each blooms a frame later, owned by its creator */
  ruptureDendroCores(): void
  /** A Bloom on a Dendro object of a kit's (the Traveler's Lamp), which `owner`'s Hydro set off */
  bloomObject(owner: CharacterKey): void
  /** Keeps a Polestar Field up for `duration` frames from now, without a Stellar-Conduct (Mitya's Beacons) */
  holdPolestarField(duration: number): void
  /** Converts live Dendro Cores into Seeds of Deceit and suppresses new cores for `duration` frames. */
  suppressCores(duration: number): number
  /** Forces a Moondrift Harmony immediately (Linnea C2) with all Hydro/Geo members as contributors. */
  triggerHarmony(): void
  readonly isBurning: boolean
  /** The frames the enemy stays frozen if nothing else ends it, 0 when it is not (`isFrozen`) */
  readonly frozenFor: number
  readonly isFrozen: boolean
  readonly moondrifts: number
}
