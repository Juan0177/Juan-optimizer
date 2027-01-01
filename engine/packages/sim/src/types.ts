import type {
  AdditiveReactionKey,
  AmpReactionKey,
  CharacterKey,
} from '@genshin-optimizer/gi/consts'
import type { TeamOptAttack } from '@genshin-optimizer/gi/db'
import type { InputPremodKey } from '@genshin-optimizer/gi/wr-types'
import type { DamageOutcome } from './calculation'
import type { ChargeRule } from './chargedAttacks'
import type { BondChange, HpChange, PendingHeal } from './healthEvents'
import type { NormalStateStart } from './normalStates'
import type { RotationAction } from './parse'
import type { HeldButtons } from './playerSkill'
import type { StaminaContext, StaminaKit } from './stamina'
import type { InfusionSource } from './weaponInfusion'

export type { DamageOutcome, RotationCalculation } from './calculation'
export type { BondChange, HpChange, PendingHeal } from './healthEvents'
export { type NormalStateStart, SPECIAL_NORMAL } from './normalStates'
export type { SimGear } from './simGear'

/** Frames per second: every time in the simulation is a frame count (as in the game and gcsim) */
export const FPS = 60

/** A member's talent levels as the formulas index them: the level − 1, boosts in */
export interface TalentIndices {
  auto: number
  skill: number
  burst: number
}

/** How the game tags a damage instance (what buffs and mechanics key on) */
export type HitTag =
  | 'normal'
  | 'charged'
  | 'plunge'
  | 'skill'
  | 'burst'
  /** Direct Lunar-Crystallize damage (counted as a Lunar-Crystallize reaction, no DMG%) */
  | 'directLunarCrystallize'
  /** Lunar-Crystallize reaction damage */
  | 'reactionLunarCrystallize'
  | 'directStellarSwirl'
  | 'directStellarConduct'
  | 'other'

export type HitElement =
  | 'physical'
  | 'geo'
  | 'hydro'
  | 'electro'
  | 'dendro'
  | 'pyro'
  | 'cryo'
  | 'anemo'

/** One damage instance in the timeline */
export interface SimHit {
  /** Frame it lands */
  t: number
  /** When the hit that sets it off landed: it counts in that one's rotation (`hitsWithin`) */
  follows?: number
  /** Who deals it */
  characterKey: CharacterKey
  /** Its node in the character's sheet (e.g. ['skill', 'stride2Dmg']) */
  path: string[]
  tag: HitTag
  element: HitElement
  /** The user's own infusion on this Physical hit alone (Pingmo's C6): the party's replace it */
  infused?: HitElement
  /**
   * What a state of its user makes of it as it lands (the game swaps an attack's pattern while the
   * state is up); no infusion overrides that
   */
  convert?: (ctx: SimContext) => Partial<SimHit> | undefined
  /** false: no damage (gcsim's zero-damage hit, for what triggers on a hit): no attack of its own */
  damage?: false
  /** Applies its element (durability > 0): can trigger reactions */
  applies?: boolean
  /** Skill damage that cannot trigger Composed (e.g. Mona's A1 phantom). */
  noSacrificial?: boolean
  /** Its element application's durability (default 25) */
  durability?: number
  /** Its ICD tag: 'none' (always applies) or a name; hits of one tag share a counter */
  icd?: string
  /**
   * Its gcsim ICD group (reset time and application pattern, see icdGroups.ts), when not the
   * default (2.5 s, every 3rd hit); otherwise taken from `icd` when that names a group
   */
  icdGroup?: string
  /** How many hits it counts as (expected extra hits: 1.33) */
  weight?: number
  /**
   * An extra hit of a weapon or set the member only tries (`SimGear.candidates`): damage for the
   * builds that have it (its node is no one else's), nothing else sees it (`SimulationResult.tried`)
   */
  tried?: true
  /** This instance's pause of the attacker's character-task clock. */
  animationPause?: number
  /**
   * A hitlag marker from a triggered effect (not part of the action's own frames): when it lands
   * during its character's current action, that action lasts this much longer (gcsim pauses the
   * actor's animation)
   */
  extendsAction?: boolean
  /**
   * When its action queued it: a hitlag marker landing in a later action pauses that one, and it
   * orders a hit and its ICD counter's reset on the same frame
   */
  queuedAt?: number
  /** Full target pause, before overlapping pauses on the attacker are deduplicated. */
  enemyAnimationPause?: number
  poiseDamage?: number
  blunt?: boolean
  /** Native AttackTagNightsoul, independent of the ordinary attack tag. */
  nightsoul?: boolean
  /** An aimed shot's hit on a weak point (`CA[weakspot]`): Prototype Crescent's trigger */
  weakspot?: boolean
  /** Sea-Dyed Foam: the healing nodes and how often they contributed to this bubble. */
  healing?: { path: string[]; count: number }[]
  /** Explicit recipients for a heal; otherwise active/whole-party defaults apply. */
  healTargets?: CharacterKey[]
  /**
   * On a tracked HP marker (`_marker.hpChange.<drain|heal>`, `_marker.healed`): what changed, the
   * heal's overflow and Bond of Life share included
   */
  hpChange?: HpChange
  /** On a Bond of Life marker (`_marker.bondOfLife.<gain|loss|clear>`): what changed */
  bondChange?: BondChange
  /** Talent that triggered a reaction marker, for source-specific passives. */
  reactionSource?: { path: string[]; label: string }
  /** On a Swirl marker: the durability of the element it spreads to what is around the enemy */
  spread?: number
  /** A Freeze marker on an enemy that can't be frozen: the reaction, but no Frozen aura */
  noFrozen?: true
  /** A reaction on a party gadget (Guoba), not on the enemy: its marker, or the DMG it spreads */
  onGadget?: true
  /**
   * gcsim's snapshotDelay: the attacker's own stats are taken this many frames after the hit is
   * queued (0: at the cast), not when it lands; enemy debuffs still count at impact.
   */
  snapshotDelay?: number
  /** Frames from its arrow's release to this hit, for Amos' Bow (gcsim's default 10) */
  travel?: number
  /** The talent it comes from when its path is a passive's (Mizuki's Revelation clouds: her Skill) */
  talent?: 'skill' | 'burst'
  /** (set by the simulation) frame and active member of that snapshot */
  snapshotT?: number
  snapshotOnField?: CharacterKey
  /** Actual queue-event conditions; later same-frame procs cannot change this capture. */
  snapshotStates?: SimSnapshot['states']
  /** Specific conditions snapshotted when a resource-consuming hit is queued. */
  states?: { owner: SimBuffOwner; path: string[]; value: string }[]
  statSnapshots?: (SimSnapshot & {
    characterKey?: CharacterKey
    recipient?: CharacterKey
    stat: InputPremodKey
    path: string[]
    level?: 'total'
    /** The buff it snapshots (`TeamOptAttack`'s) */
    buff?: { owner: SimBuffOwner; path: string[] }
  })[]
  talentMultiplier?: number
  bonusStats?: TeamOptAttack['bonusStats']
  /** It triggers Moondrift Harmony itself (Linnea C2: Lumi's Hammer) */
  triggersHarmony?: boolean
  /** Who is on the field when it lands */
  onField?: CharacterKey
  /** The amplifying or additive reaction it triggers (set by the simulation's reactions) */
  reaction?: AmpReactionKey | AdditiveReactionKey
  /**
   * A Lunar or Stellar Swirl reaction hit: the members contributing to it. Each one's own node
   * counts 0.6 / 0.3 / 0.05 / 0.05 of a hit, by rank (gcsim's contributor multipliers)
   */
  contributors?: CharacterKey[]
  /** Readable name, for the breakdown */
  label: string
}

/** Whose conditional a buff is: a member's, or the team's own (reactions: `['reaction', …]`) */
export type SimBuffOwner = CharacterKey | 'team'

/** Conditions captured at a queue event, before a hit can grant new buffs on the same frame. */
export interface SimSnapshot {
  t: number
  onField: CharacterKey
  states?: { owner: SimBuffOwner; path: string[]; value: string }[]
}

/**
 * A buff whose amount the game takes from its owner's stats when it is applied (a modifier
 * property computed from the caster's stats on attach): each hit it covers takes this node of the
 * owner's as it was then
 */
export interface SimBuffSnapshot {
  /** The recipient's stat the buff adds to */
  stat: InputPremodKey
  /** The owner's node that is the buff's amount (its sheet's display node) */
  path: string[]
  /** The buff is a total in the sheet: other effects do not scale off it */
  level?: 'total'
  /** The members it reaches (all by default) */
  recipients?: readonly CharacterKey[]
  /** It reaches only the member on the field */
  activeOnly?: true
}

/** A conditional (buff) that is on during [start, end) */
export interface SimBuffWindow {
  owner: SimBuffOwner
  /** The conditional's path in the owner's sheet (e.g. ['Zibai', 'a1Moonfall']) */
  path: string[]
  /** The state it has while on */
  value: string
  start: number
  end: number
  /** Stacking buffs: the most stacks counted (default 3) */
  max?: number
  /** A recipient-specific effect; other members do not inherit it. */
  recipient?: CharacterKey
  /** Buff duration uses the recipient's character clock rather than world time. */
  hitlag?: 'recipient' | 'enemy'
  /**
   * Written when its effect closes, after the frames it covers (a set's or weapon's window in
   * gearEffects): a hit that took its stats at its cast, before it was written, still counts it
   */
  late?: true
  /**
   * The effect of a weapon or set the member doesn't hold (being protected by a shield, Thrilling
   * Tales' swap-out; timed for any it could): it counts only where the member has its switch
   * saved, so it adds no parts
   */
  offOnly?: true
  /** Its amounts, taken from the owner's stats at `snapshotT` */
  snapshot?: readonly SimBuffSnapshot[]
  /** (set by the simulation) the frame of the snapshot and who was on the field then */
  snapshotT?: number
  snapshotOnField?: CharacterKey
}

/** How a kit resource reads on the timeline (`SimContext.resource`) */
export interface SimResourceDisplay {
  max: number
  /** How its value reads when not as a number ("1 +3/6") */
  text?: string
  /** What fills and spends it */
  about?: string
}

/** A kit meter's value now (`KitModel.meters`): shown on the timeline as a resource */
export interface SimMeter extends SimResourceDisplay {
  name: string
  value: number
}

/** A kit resource's value during [start, end): shown on the timeline, never a conditional */
export interface SimResourceWindow extends SimResourceDisplay {
  owner: CharacterKey
  name: string
  value: number
  start: number
  end: number
}

/**
 * A buff that covers a number of hits rather than a time (e.g. Illuga's 21 Nightingale's Songs):
 * the hits it covered, by index into the run's hits
 */
export interface SimCountedBuff {
  owner: CharacterKey
  path: string[]
  value: string
  hits: Set<number>
}

/** What a character's action does to the timeline */
export interface ActionResult {
  /** Frames until the next action can start (by default; see `framesInto`) */
  frames: number
  /**
   * Starts of the string's Normal Attack states, when they aren't evenly spread or some presses are
   * other attacks (none: no press is a Normal Attack)
   */
  normalStarts?: NormalStateStart[]
  /** How long its state lasts with nothing after it, if not `frames`: ATK SPD doesn't shorten it */
  stateFrames?: number
  /**
   * Frames until a specific next action can start (cancels); swap = it is another member's, walk =
   * a written walk ("WK")
   */
  framesInto?: Partial<Record<RotationAction['kind'] | 'swap' | 'walk', number>>
  /**
   * A written wait after this action is a walk (Mualani on Sharky in her blessing): it starts at
   * this frame, gcsim's walk cancel, rather than at the earliest cancel (gcsim's wait)
   */
  walkFrames?: number
  /** The action could not be done (e.g. not enough Phase Shift Radiance): why */
  failed?: string
  /**
   * The cooldown it starts: `delay` frames after the action starts, lasting `frames`. A Skill
   * cooldown's start is a use of the Skill (the ER calculator's), unless `use` is false (it ends
   * what an earlier use began: Tartaglia's return to the Ranged Stance)
   */
  cooldown?: { key: string; frames: number; delay?: number; use?: false }
  /** Channel duration can grow when resource events land during the action (Mitya). */
  duration?: (next?: RotationAction['kind'] | 'swap' | 'walk') => number
  /** A kit-driven swap (Chiori's Tapestry), which bypasses the ordinary swap cooldown. */
  forcedSwap?: CharacterKey
}

/** The simulation, as a character's kit sees it */
export interface SimContext extends StaminaContext {
  frameTrace?: import('./frameTrace').FrameTrace
  hitlagEdit?: Record<string, number>
  /** Frame the current action started */
  readonly now: number
  /** …this long after it could: pressed late, it goes on from the action before as if in time */
  readonly late: number
  readonly onField: CharacterKey
  readonly members: readonly CharacterKey[]
  /** Independent draws in [0, 1); injectable for mechanics tests. */
  random(): number
  readonly constellation: (characterKey: CharacterKey) => number
  readonly partyCount: (element: HitElement) => number
  /**
   * Continue the current normal combo, wrapping at its length. Non-normal actions reset it.
   * `stance`: the combo of a stance that counts its attacks apart from the ordinary ones
   */
  normalSequence(length: number, count: number, stance?: boolean): number
  /**
   * What is scheduled from here on belongs to a press `delay` frames from now, a later one of a
   * string: hits are queued then, and hitlag before it moves them all
   */
  queueFrom(delay: number): void
  /** The frame now on a clock that triggered hitlag stops while it holds an action on the field */
  readonly actionFrame: number
  readonly attackSpeed: number
  /** Normal-only buffs may require an already active normal state. Later steps
   * in one grouped string pass `continuing`, like separate native attacks. */
  normalAttackSpeed(continuing: boolean): number
  normalAnimationDelay(
    characterKey: CharacterKey,
    kind: 'xingqiu' | 'yelan'
  ): number
  readonly target: { radius: number; distance: number; maxHp?: number }
  /** A swap's frames (gcsim's swap delay) */
  readonly swapFrames: number
  /** How long the particles a member's hit makes travel, frames */
  particleDelay(maker: CharacterKey): number
  resonanceDelay(trigger: CharacterKey): number
  /**
   * The enemy's current absorbable aura, in Pyro > Hydro > Electro > Cryo priority. With `player`
   * (an absorb whose area covers the player, gcsim's AbsorbCheck), each element in turn from the
   * enemy or the player's own aura.
   */
  absorb(
    priority?: readonly HitElement[],
    opts?: { player?: boolean }
  ): HitElement | undefined
  /** An aura on the player (gcsim's ApplySelfInfusion): `durability` decaying over `frames` */
  selfInfuse(element: HitElement, durability: number, frames: number): void
  hasBuff(owner: SimBuffOwner, path: string[]): boolean
  /** Emit an additional Nightsoul Burst (e.g. Xilonen A4), independent of the team cooldown. */
  nightsoulBurst(): void
  /** Report an explicit resource spend, including one that immediately exits the blessing. */
  consumeNightsoul(amount: number, actor?: CharacterKey): void
  readonly teamNightsoul: number
  readonly healthTracked: boolean
  readonly damageTracked: boolean
  hpRatio(characterKey: CharacterKey): number | undefined
  /** Bond of Life as a share of Max HP (0 when HP is not tracked) */
  bondRatio(characterKey: CharacterKey): number
  /**
   * Lowers a member's HP by `fraction` of Max HP (of current HP with `ofCurrent`), only while it is
   * above `threshold`, never below `floor`: the HP lost
   */
  drainHp(
    characterKey: CharacterKey,
    fraction: number,
    threshold?: number,
    options?: { floor?: number; ofCurrent?: boolean }
  ): number
  healPercent(
    source: CharacterKey,
    fraction: number,
    targets?: readonly CharacterKey[]
  ): void
  /** Heals a member by an amount (bonuses included): a heal no sheet node gives (Arlecchino's Burst) */
  healAmount(
    source: CharacterKey,
    target: CharacterKey,
    amount: number,
    label?: string
  ): void
  /** Bond of Life, as shares of the member's Max HP (no-ops when HP is not tracked) */
  addBond(characterKey: CharacterKey, fraction: number, cap?: number): void
  consumeBond(characterKey: CharacterKey, fraction: number): void
  clearBond(characterKey: CharacterKey): void
  calculate(characterKey: CharacterKey, path: string[]): number | undefined
  /** Capture the current conditions for offensive stat snapshots, including event order. */
  snapshot(characterKey?: CharacterKey): SimSnapshot
  /** Shared Verdant + Moonridge Dew; Lauma and Columbina consume the same party resource. */
  readonly dew: number
  /** Frames until there is a Dew, if Lunar-Blooms go on (Infinity: none has come lately) */
  readonly dewWait: number
  consumeDew(amount: number): number
  addMoonridgeDew(): void
  /** Whether a member is in their own Nightsoul's Blessing now */
  inNightsoul(member: CharacterKey): boolean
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
  readonly isFrozen: boolean
  readonly moondrifts: number
  /** Geo constructs up now, and created so far, replacements included (kqmsim's OnConstructSpawned) */
  readonly constructs: number
  readonly constructsSpawned: number
  /**
   * A Geo construct appears for `duration` frames (kqmsim's Constructs.New). One of a `kind`
   * replaces the newest standing one of that kind (kqmsim's refresh: Albedo's Solar Isotoma,
   * Ningguang's Jade Screen, Itto's Ushi), unless `replace` is false (Zhongli's steles below his
   * maximum) or `'all'` (his Burst at C2)
   */
  construct(
    duration: number,
    options?: { kind?: string; replace?: boolean | 'all' }
  ): void
  readonly moonsign: number
  /** The Stellar Radiance currently active on the party (Conduct takes precedence). */
  readonly radiance: 'conduct' | 'swirl' | undefined
  /** Swirl radiance can coexist with Conduct, even when a kit gives Conduct priority. */
  readonly hasStellarSwirl: boolean
  /** Schedule a hit from now. scheduledTravel describes flight already spent in a task. */
  hit(
    delay: number,
    hit: Omit<SimHit, 't' | 'characterKey' | 'onField'> & {
      characterKey?: CharacterKey
    },
    scheduledTravel?: number
  ): void
  /** Turn a conditional on for `duration` frames from `delay` frames from now */
  buff(
    owner: SimBuffOwner,
    path: string[],
    value: string,
    delay: number,
    duration: number,
    /** Stacking buffs: the most stacks (default 3) */
    options?:
      | number
      | {
          max?: number
          recipient?: CharacterKey
          hitlag?: 'recipient' | 'enemy'
          offOnly?: true
          /** Its amounts snapshot the owner's stats (`SimBuffSnapshot`) */
          snapshot?: readonly SimBuffSnapshot[]
          /** Frames from now the snapshot is taken (default: when the buff starts) */
          snapshotDelay?: number
        }
  ): void
  /**
   * Replace a continuously tracked conditional at this frame, closing its previous interval.
   * `snapshot`: its amounts snapshot the owner's stats as it turns on (`SimBuffSnapshot`).
   */
  state(
    owner: SimBuffOwner,
    path: string[],
    value: string,
    snapshot?: readonly SimBuffSnapshot[]
  ): void
  /**
   * A kit resource's value from this frame until changed, only shown (the timeline's meter, e.g.
   * Vesna's Sword Essence): the damage never reads it
   */
  resource(
    owner: CharacterKey,
    name: string,
    value: number,
    display: SimResourceDisplay
  ): void
  /**
   * Infuse the on-field Sword, Claymore and Polearm users' Physical normal, charged and plunge hits
   * with `element` for `duration` frames from `delay` (Chongyun's field, Candace's burst, Bennett
   * C6: gcsim's AddWeaponInfuse on the active character). Hits a kit gives an element keep it.
   * `source`: a member's own infusion gives way to the party's, unless it's `fixed`.
   */
  infuse(
    element: HitElement,
    delay: number,
    duration: number,
    recipient?: CharacterKey,
    source?: InfusionSource
  ): void
  /**
   * Run `fn` at `delay` frames from now. Same-frame tasks run in the order they were scheduled
   * (gcsim's task queue): a callback scheduled after a same-frame `hit` runs after it.
   */
  at(delay: number, fn: (ctx: SimContext) => void): void
  /**
   * On the enemy's task queue (gcsim's QueueEnemyTask): enemy hitlag (frozen frames) pushes it
   * back, e.g. Burning ticks, Blood Blossom
   */
  atEnemy(delay: number, fn: (ctx: SimContext) => void): void
  /** Elapsed frames on the enemy's clock, excluding its hitlag freezes (statuses on it). */
  enemyFrame(): number
  /** A character's task clock pauses during that character's hitlag. */
  atCharacter(
    characterKey: CharacterKey,
    delay: number,
    fn: (ctx: SimContext) => void
  ): void
  /** Elapsed frames on a member's clock, excluding its hitlag pauses. */
  characterFrame(characterKey: CharacterKey): number
  /**
   * A cooldown of a member (default: the one acting) is ready `frames` from now, e.g. Xilonen's skill
   * from the moment she leaves the field
   */
  setCooldown(key: string, frames: number, characterKey?: CharacterKey): void
  /** Consume a charge when a character task reaches its recharge start. */
  spendCooldown(key: string, frames: number, characterKey?: CharacterKey): void
  /** Restart an active recharge and start recharging all currently ready charges. */
  restartCooldown(
    key: string,
    frames: number,
    characterKey?: CharacterKey
  ): void
  cooldownReadyAt(key: string, characterKey?: CharacterKey): number
  /** Refresh one additive modifier on a recipient's hitlag-paused clock. */
  modifyCooldown(
    source: string,
    amount: number,
    duration: number,
    recipient?: CharacterKey
  ): void
  modifyAttackSpeed(
    source: string,
    amount: number,
    duration: number,
    recipient?: CharacterKey
  ): void
  /** Shorten a member's running cooldown by `frames` (e.g. Thundering Fury) */
  reduceCooldown(key: string, frames: number, characterKey?: CharacterKey): void
  /** Restore charges immediately (one per consumed Sakura for Yae's A1). */
  resetCooldown(key: string, count?: number, characterKey?: CharacterKey): void
  /**
   * The Crystallize shards there now that can be picked up when they reach the actor `arrive`
   * frames from now (Navia's Skill pulls them): picked up then, with their shields; how many
   */
  takeShards(arrive: number): number
  /** Whether a member wears a set's 4 pieces, or a KQM candidate set (for the states of its hits) */
  opens(characterKey: CharacterKey, set: string): boolean
  /** Note shown with the result (e.g. an assumption) */
  note(text: string): void
  warn(text: string): void
}

/**
 * A version of an action that a member's state makes it: a mode or stance doing something else with
 * the same button (Zibai's E in Lunar Phase Shift is Spirit Steed's Stride). Its frame data and
 * frame edits are its own (`actionFrameKey(action, variant)`).
 */
export interface ActionVariant {
  /** Short id, unique for the kit: the frame-data key's suffix (`skill@stride`) */
  key: string
  /** What the action is in this version ("Spirit Steed's Stride") */
  label: string
  /** The mode or stance it belongs to ("Lunar Phase Shift") */
  mode?: string
}

export const defineKit = <S>(kit: KitModel<S>) => kit

/** A character's kit: what its actions do, and what it reacts to */
export interface KitModel<S = unknown>
  extends ChargeRule<S>,
    HeldButtons<S>,
    StaminaKit<S> {
  characterKey: CharacterKey
  /** gcsim fields a condition reads ("bolratio", "status.x"), now (method-typed: any kit's state) */
  gcsimFields?: Record<
    string,
    { read(ctx: SimContext, s: S): number | undefined }['read']
  >
  /**
   * Its timeline has random parts (ctx.random): rotations with it are averaged over seeded samples
   * (simulateRotationSamples), as the reference simulators average over trials. A number: the
   * samples its randomness needs (a small one plays a rotation fewer times; true: 64). A function:
   * by its constellation, for randomness a constellation adds (Mitya's C6 refunds)
   */
  sampled?: boolean | number | ((constellation: number) => boolean | number)
  /** Moonsign levels it adds to the party */
  moonsign?: number
  element: HitElement
  /** Where its frame data comes from (credited in the UI) */
  source: string
  /** Per-character state for one run (fresh each simulation) */
  init?(): S
  onStart?(ctx: SimContext, state: S): void
  onHpChange?(ctx: SimContext, state: S, change: HpChange): void
  onBondChange?(ctx: SimContext, state: S, change: BondChange): void
  /**
   * A heal about to land on this kit's member: the HP it may restore (Arlecchino's heal immunity: 0;
   * Clorinde's Night Vigil turns it into Bond of Life and returns 0). Unset: the heal as it is.
   */
  onBeforeHeal?(
    ctx: SimContext,
    state: S,
    heal: PendingHeal
  ): number | undefined
  /** Shared recharge queues (single charges by default); `members`: party-given charges (Accord) */
  charges?(
    constellation: number,
    members?: readonly CharacterKey[]
  ): Record<string, number>
  normalAttackSpeed?(
    ctx: SimContext,
    state: S,
    attacker: CharacterKey,
    alreadyNormal: boolean
  ): number
  /**
   * `previous`: what the member is still doing as the action starts, written waits aside. None from
   * idle: straight after a swap, or once the last animation is over (a wait for Stamina). A plunge
   * gets the member's last action either way
   */
  act(
    ctx: SimContext,
    state: S,
    action: RotationAction,
    previous: RotationAction | undefined
  ): ActionResult
  /**
   * The variant key of its short Burst, one that spends part of the Energy (Varesa's 'apex' Kablam,
   * Flins' 'symphony'): it still plays in a rotation copy without the member's full Burst
   */
  shortBurstVariant?: string
  timingVariant?(
    ctx: SimContext,
    state: S,
    action: RotationAction,
    previous: RotationAction | undefined
  ): ActionVariant | undefined
  /**
   * The version an action is in the member's current state, asked just before it is played (no
   * side effects): undefined for the ordinary one
   */
  variant?(
    ctx: SimContext,
    state: S,
    action: RotationAction
  ): ActionVariant | undefined
  /** Whether its dash now is outside the game's limit of two in a row (an alternate sprint) */
  freeDash?(ctx: SimContext, state: S): boolean
  /** Next possible frame for a resource-gated action; rechecked as queued events land. */
  actionReadyAt?(ctx: SimContext, state: S, action: RotationAction): number
  /**
   * Why an action had to wait, when the kit can say more than "waited for its cooldown" (no side
   * effects; asked once, at the frame it started waiting): a note for the player
   */
  waitNote?(
    state: S,
    action: RotationAction,
    now: number,
    again: boolean
  ): string | undefined
  /** Evaluate impact-dependent conditions before capturing the damage context. */
  onBeforeHit?(ctx: SimContext, state: S, hit: SimHit): void
  /** Called for every hit that lands (anyone's), in time order: for triggered mechanics */
  onHit?(ctx: SimContext, state: S, hit: SimHit, index: number): void
  /** Shared reactions snapshot before their delayed damage; hit-count pools spend on impact. */
  onReactionSnapshot?(ctx: SimContext, state: S, hit: SimHit): void
  onHitlag?(ctx: SimContext, state: S, frames: number): void
  /** After reactions resolve, with the pre-hit buff context and actual crit outcomes. */
  onDamage?(
    ctx: SimContext,
    state: S,
    hit: SimHit,
    outcomes: DamageOutcome[] | undefined
  ): void
  observesDamage?(ctx: SimContext, state: S, hit: SimHit): boolean
  onNightsoulBurst?(ctx: SimContext, state: S): void
  /**
   * Read the actual resource at this frame without changing the kit state (`max`: its gauge's
   * most, for the timeline's Nightsoul meter)
   */
  nightsoul?(
    ctx: SimContext,
    state: S
  ): { active: boolean; points: number; max?: number }
  /**
   * Its meters on the timeline (gauges the game shows, as `SimContext.resource` records them):
   * read every frame with a light context (`now` and `constellation`) and never changing the kit
   * state, so a meter that moves on its own between events (a drain, a ticker) reads true
   */
  meters?(ctx: SimContext, state: S): SimMeter[]
  onNightsoulConsume?(
    ctx: SimContext,
    state: S,
    actor: CharacterKey,
    amount: number
  ): void
  onNightsoulGain?(
    ctx: SimContext,
    state: S,
    actor: CharacterKey,
    amount: number
  ): void
  /**
   * The cooldown an action waits for (default: 'skill' / 'burst' for those kinds); undefined:
   * none (e.g. Zibai's Stride, gated by radiance instead)
   */
  cooldownKey?(
    state: S,
    action: RotationAction,
    now: number
  ): string | undefined
  /**
   * Cooldowns reduced and reset along with another one (gcsim's Cyno: a change to his Skill's
   * cooldown reaches Mortuary Rite's too, as Thundering Fury's −1 s does)
   */
  linkedCooldowns?: Record<string, string[]>
  /** Its plunge plays "HP" / "LP" (gcsim's high_plunge / low_plunge) and the collision hit */
  plungeHeights?: boolean
  /** Called when the member swaps out */
  onSwapOut?(ctx: SimContext, state: S): void
  /**
   * Called when the member waits (a W step), before its `frames` pass: what the time does for the
   * kit (e.g. Mualani walking on Sharky in her blessing, gcsim's walk)
   */
  onWait?(
    ctx: SimContext,
    state: S,
    frames: number,
    action: RotationAction
  ): void
  /** What a W step still has the member doing (Mizuki's Dreamdrifter): not idle on the timeline */
  waitDuring?(state: S, now: number): string | undefined
  /**
   * First frame this (on-field) character can be swapped out, e.g. not while airborne; the swap
   * waits for it and it is rechecked as queued events land
   */
  swapOutReadyAt?(ctx: SimContext, state: S): number
  /** Notify all kits when a party member changes, including forced swaps. */
  onPartySwap?(
    ctx: SimContext,
    state: S,
    from: CharacterKey,
    to: CharacterKey
  ): void
  /** An automatic entry action, before the requested action (Danica's entry / Triumph). */
  onSwapIn?(ctx: SimContext, state: S): ActionResult | undefined
  /**
   * Why a swap-in played no entry action (`onSwapIn` gave none): noted when the step only swaps
   * in ("Danica", "Danica entry", "Danica W1")
   */
  noEntryReason?(state: S, now: number): string | undefined
  /** Earliest frame this member can be swapped in; rechecked as queued events run. */
  swapReadyAt?(state: S, now: number): number
  /**
   * Called when any member acts, itself included (at the action's start, after its `act`, with
   * how long it lasts before the next action): for mechanics that watch the active character
   * (Xingqiu's Raincutter on normal attacks: see `watchAction` in kits/normalWatcher.ts)
   */
  onPartyAction?(
    ctx: SimContext,
    state: S,
    actor: CharacterKey,
    action: RotationAction,
    frames: number,
    normalStarts?: readonly NormalStateStart[],
    stateFrames?: number
  ): void
  /** The party gains Grand Accord (enlightened.ts) */
  onGrandAccord?(ctx: SimContext, state: S): void
  /**
   * Its buffs (paths in its sheet) that only its actions turn on: when the rotation never does,
   * they are off for every hit, whatever its loadout's conditionals say
   */
  simOnlyBuffs?(
    constellation: number,
    members: readonly CharacterKey[]
  ): string[][]
  /** Hits it adds to the counted buffs (Illuga's Songs): run after the timeline */
  countedBuffs?(
    hits: readonly SimHit[],
    constellation: number,
    members?: readonly CharacterKey[]
  ): { buffs: SimCountedBuff[]; extraHits: SimHit[] }
}
