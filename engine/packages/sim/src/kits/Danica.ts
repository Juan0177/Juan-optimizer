import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { seconds } from '../timing'
import type {
  ActionResult,
  SimBuffSnapshot,
  SimContext,
  SimHit,
} from '../types'
import { defineKit } from '../types'
import {
  KQMSIM,
  type NormalHit,
  normalString,
  particleMarker,
  shieldMarker,
  templateJump,
} from './common'

/* Adapted from KQM-git/kqmsim (AGPLv3), commit 7bdf45f, internal/characters/danica.
 * The pinned source has no Anchor Normal Attacks, On-Field Skill E2 / Battle Maid or C2 Toast;
 * those follow the game text (and the Excitement tooltip), with the frames marked ESTIMATE. */
/**
 * kqmsim's hitmarks and the game's pauses; hit to next hit from live 7.3 recordings (pauses
 * included): N2→N3 44, N3→N4 87, N4→N1 72, and N3's second instance ("×2" in the game data, one in
 * kqmsim) 28 after the first.
 */
const normals: NormalHit[] = [
  {
    hitmarks: [27],
    hitlag: [9],
    toNormal: 39,
    toCharged: 41,
    toAbil: 27,
    frames: 54,
  },
  {
    hitmarks: [24],
    hitlag: [10],
    toNormal: 39,
    toCharged: 48,
    toAbil: 24,
    frames: 66,
  },
  {
    hitmarks: [19, 38],
    hitlag: [9, 9],
    toNormal: 47,
    toCharged: 40,
    toAbil: 19,
    frames: 72,
  },
  {
    hitmarks: [41],
    hitlag: [11],
    toNormal: 75,
    toCharged: 109,
    toAbil: 41,
    frames: 112,
  },
]
/**
 * The Anchor's Normal Attacks, hit to next hit from live 7.3 recordings: N1→N2 38, N2→N3 47,
 * N3→N4 75, N4→N1 64, N3's second hit 25 after its first. ESTIMATE: each lands 21 frames into
 * its swing.
 */
const anchorNormals: NormalHit[] = [
  { hitmarks: [21], toNormal: 38, toCharged: 38, toAbil: 21, frames: 48 },
  { hitmarks: [21], toNormal: 47, toCharged: 47, toAbil: 21, frames: 63 },
  {
    hitmarks: [21, 46],
    worldTimeHits: true,
    toNormal: 75,
    toCharged: 75,
    toAbil: 21,
    frames: 92,
  },
  { hitmarks: [21], toNormal: 64, toCharged: 64, toAbil: 21, frames: 92 },
]
/** Live 7.3 hit log: the first two Anchor hits out of Burst land at Q+125 and Q+167. */
const anchorAfterBurst = { ...anchorNormals[0], toNormal: 42 }
/** Live 7.3 hit logs: N3's two hits at two A4 stacks are 14–16 frames apart. */
const anchorThirdAtTwoStacks = { ...anchorNormals[2], hitmarks: [21, 36] }
/** Live 7.3: the Purge icon returns to cooldown 2–4 frames after the filling Anchor hit. */
const PURGE_AFTER_ANCHOR_HIT = 3
/** Live 7.3: about 44 frames from icon change to damage, even at full A4. */
const ON_FIELD_HITMARK = 44
/** Live 7.3: consecutive Purges hit 59.4 frames apart. */
const ON_FIELD_FRAMES = 59
/** Live 7.3: Purge hit to next Anchor hit ≈60 frames, including the Anchor's 21-frame swing. */
const ON_FIELD_INTO_NORMAL = ON_FIELD_HITMARK + 60 - 21
const ANCHOR_DURATION = 1500
/**
 * Her Burst's hits (live 7.3 hit logs), and how long each pauses her own timers, off the field too:
 * what puts those frames later than the game file has them, and the last hit's own. Recorded with
 * her Burst in it: Will to Protect's cooldown 16.3–16.6 s (16.0 without), the Burst's state
 * 20.2–20.5 s, the Anchor still out after 25.2 s.
 */
const BURST_HITS = [102, 109, 118, 137, 168]
const BURST_HOLDS = [1, 3, 7, 5, 4]
const BURST_HELD = BURST_HOLDS.reduce((a, b) => a + b)
/** Her E's Anchor lands this long after the press (live 7.3; kqmsim 22) */
const ANCHOR_HITMARK = 23
/** Entry Skill E2 (Will to Protect) cooldown: 16 s */
const ENTRY_CD = 960
/** Noted when her E is cast with a Storm Anchor out: it keeps its time (beta 7.2.53) */
const E_KEEPS_ANCHOR_TIME =
  "Danica: her E with the Storm Anchor still out didn't refresh it, as the 7.2.53 beta text says: the Anchor runs out 25 s after it was summoned or refreshed by Will to Protect, so a swap-in after that gets no Will to Protect."
/** C2 Toast: 10 stacks per member; Danica consumes up to 2 of hers in Battle Maid */
const TOAST_STACKS = 10
const TOAST_SELF_MAX = 2
/** C2 Cleansing Edict: 6 s from the entry's Will to Protect (dump UNIQUE_Danica_C2_PostEntryWindow) */
const EDICT_WINDOW = 360
/** Normal Attack held this long plays its Will to Purge (dump ExtraAttack hold time 0.25 s) */
const EDICT_HOLD = 15
/** Noted when her E ends Royal Guard: the in-game behaviour players don't expect */
const E_ENDS_ROYAL_GUARD =
  "Danica: her E ended Maid: Royal Guard and with it her Burst's party ATK bonus, as in the game (her E ends either Maid form and the Burst's form effects, and doesn't refresh a Storm Anchor already out). To keep the bonus, skip her E on later turns: with Will to Cleanse full, a swap-in enters Royal Guard again (Will to Protect) and refreshes the Anchor, so \"Danica Q\" is enough."

const NO_ANCHOR =
  'Danica: her Burst came with no Storm Anchor out, and none was summoned before it, so she had no Maid form: no party ATK from Royal Guard and no Will to Purge bonus from Cleaner. Her E summons the Anchor; one E is enough (a first-rotation-only "Danica E"), as her swap-ins with Will to Cleanse full then refresh it (Will to Protect).'

type Maid = '' | 'defense' | 'battle'
interface State {
  anchorEnd: number
  anchorId: number
  excite: number
  exciteReady: number
  coordReady: number
  entryReady: number
  maid: Maid
  /** On-Field Skill E2 uses in the current Battle Maid (5 end it) */
  battleUses: number
  /** A4 Battle Maid stacks (max 3) */
  a4: number
  /** Battle Maid combo: the next stage within the current round */
  comboNext: number
  /** Burst enhancement of the current Maid Form (lit by `syncMaid`) */
  enhanced: boolean
  /** End of the Burst's FormalDress_State (20 s from the cast; -1: none) */
  burstEnd: number
  /** End of the open Royal Aegis shield marker (-1: none) */
  aegisEnd: number
  /** C2 Toast stacks per member */
  toast: Partial<Record<CharacterKey, number>>
  /** The enemy can drop her particles again from this frame (16 s after the last drop) */
  ballReady: number
  /** Why her last swap-in with the Anchor out gave no Will to Protect (none: it did) */
  lastBlock?: string
  /** The Anchor her last Purge in Cleaner ended: it did not run out */
  purgedId: number
  /** What notes said of Anchors that ran out: her `lastBlock` then ('': none) */
  expirySaid: string[]
  /** When the Anchor her E threw lands: her Normal Attacks are the Anchor's from the press */
  anchorLands: number
  /** C2: her next swap-in plays Will to Protect (once per fight) */
  c2Entry: boolean
  /** C2 Cleansing Edict: a held Normal Attack is Will to Purge until this frame (-1: none) */
  edictEnd: number
  /** A Burst with no Anchor ever out was noted */
  noAnchorNoted: boolean
}
const hit = (
  c: SimContext,
  delay: number,
  path: string[],
  label: string,
  applies = false,
  tag: SimHit['tag'] = 'directStellarConduct',
  /** A heavy hit's poise */
  poise?: number
) =>
  c.hit(delay, {
    path,
    label,
    tag,
    element: tag === 'normal' ? 'physical' : 'electro',
    applies,
    icd: 'none',
    ...(poise && { blunt: true, poiseDamage: poise }),
  })
/** Her anchor's Normal Attacks' poise (they are heavy hits, as are her Skill's) */
const ANCHOR_POISE = [84.9, 77.7, 50.6, 124.1]
const set = (c: SimContext, name: string, value: string) =>
  c.state('Danica', ['Danica', name], value)
const radiance = (c: SimContext) =>
  set(c, 'a0StellarRadianceSc', c.radiance === 'conduct' ? 'on' : '')
/** Royal Guard's party ATK, as a total (its sheet node) */
const GUARD_SNAPSHOT: SimBuffSnapshot[] = [
  { stat: 'atk', path: ['display', 'burst', 'defenseAtk'], level: 'total' },
]
/**
 * The form's conditionals. The Burst's enhancement is live (dump UNIQUE_Danica_FormalDress_State,
 * 20 s from the cast in any form): while Danica is in a form and in Radiance (its StarMode_State,
 * checked every 0.1 s), the form's Guard_State or Combat_State is on, and Combat_State's onAdded
 * fills Will to Cleanse. Guard_State's onAdded sets the party's ATK bonus from her
 * FIGHT_PROP_CUR_ATTACK once: it keeps that value while it lasts (`_royalGuard`).
 */
function syncMaid(c: SimContext, s: State) {
  const lit = !!s.maid && c.now < s.burstEnd && c.radiance === 'conduct'
  if (lit && !s.enhanced && s.maid === 'battle') s.excite = 100
  s.enhanced = lit
  set(c, 'maidForm', s.maid)
  set(c, 'burstEnhanced', lit ? 'on' : '')
  set(c, 'a4Stacks', s.maid === 'battle' && s.a4 ? String(s.a4) : '')
  c.state(
    'Danica',
    ['Danica', '_royalGuard'],
    lit && s.maid === 'defense' ? 'on' : '',
    GUARD_SNAPSHOT
  )
}
/** The Royal Aegis (UNIQUE_Danica_GuardMaid_Shield_Main, a party shield) until the Anchor ends */
function aegisOn(c: SimContext, s: State, label: string) {
  const frames = Math.max(0, s.anchorEnd - c.now)
  shieldMarker(c, 0, frames, label)
  s.aegisEnd = c.now + frames
}
/** The Royal Aegis removed early: a 0-frame shield of the same kind ends the open one */
function aegisOff(c: SimContext, s: State) {
  if (c.now < s.aegisEnd) shieldMarker(c, 0, 0, 'Royal Aegis ends')
  s.aegisEnd = -1
}
function endMaid(c: SimContext, s: State) {
  if (s.maid === 'battle') c.modifyAttackSpeed('DanicaA4', 0, 1, 'Danica')
  // (the shield goes with the form: the Anchor handler's removal, or C4's attached one)
  if (s.maid) aegisOff(c, s)
  // (a form's onRemoved also removes the Burst's FormalDress_State)
  if (s.maid) s.burstEnd = -1
  s.maid = ''
  s.enhanced = false
  s.a4 = 0
  s.battleUses = 0
  syncMaid(c, s)
}
function anchor(c: SimContext, s: State, duration: number) {
  const id = ++s.anchorId
  s.anchorEnd = c.now + duration
  set(c, 'anchor', 'on')
  // C2: (re)summoning or refreshing the Anchor resets everyone's Toast to 10 stacks.
  if (c.constellation('Danica') >= 2)
    s.toast = Object.fromEntries(c.members.map((m) => [m, TOAST_STACKS]))
  const tick = (c: SimContext) => {
    if (id !== s.anchorId) return
    radiance(c)
    syncMaid(c, s)
    if (c.now >= s.anchorEnd) {
      set(c, 'anchor', '')
      s.toast = {}
      endMaid(c, s)
      return
    }
    c.at(Math.min(30, s.anchorEnd - c.now), tick)
  }
  tick(c)
}
/** A4: +20% ATK SPD per On-Field Skill E2 (max 3) until Battle Maid ends */
const a4Speed = (c: SimContext, s: State) =>
  c.modifyAttackSpeed(
    'DanicaA4',
    0.2 * s.a4,
    Math.max(1, s.anchorEnd - c.now),
    'Danica'
  )
/** A pause of her own holds each of her timers still running */
function holdTimers(c: SimContext, s: State, frames: number) {
  for (const timer of [
    'anchorEnd',
    'burstEnd',
    'entryReady',
    'edictEnd',
  ] as const)
    if (s[timer] > c.now) s[timer] += frames
  if (s.a4) a4Speed(c, s)
}
/** Whether the Anchor she had ran out, with none summoned since */
const ranOut = (s: State, now: number) =>
  now >= s.anchorEnd && s.anchorId > 0 && s.anchorId !== s.purgedId
const addExcite = (s: State, amount: number) => {
  s.excite = Math.min(100, s.excite + amount)
}
/**
 * Her particles (dump Avatar_Danica_ElementalArt_DropBall_Handler): a hit with the
 * Danica_ElementalArt_DropBall tag, the Anchor Skill's (InsertClaymore) or the Entry Skill's
 * (E2_Enter_Attack), gives the enemy the Unique Avatar_Danica_ElementalArt_DropBall, whose
 * onAdded drops 15 Energy of Electro particles (5, the ER sheet's "Press"): once per 16 s from
 * either Skill (14 s before beta 7.2.53)
 */
function dropBall(c: SimContext, s: State, delay: number, skill: string) {
  c.at(delay, (c2) => {
    if (c2.now < s.ballReady) {
      c2.note(
        `Danica: her ${skill} dropped no particles: either Skill's particles drop once per 16 s, as in the game, and the last drop was ${((c2.now - s.ballReady + 960) / 60).toFixed(1)} s before.`
      )
      return
    }
    s.ballReady = c2.now + 960
    particleMarker(c2, 0, 'Danica particles', undefined, 'Danica')
  })
}

/** On-Field Skill E2: consumes all Excitement, enters (or continues) Battle Maid. */
function onFieldE2(c: SimContext, s: State, edict = false): ActionResult {
  s.excite = 0
  if (s.maid !== 'battle') {
    s.maid = 'battle'
    s.a4 = 0
    s.battleUses = 0
    s.comboNext = 0
    // C4: entering Cleaner also creates a Royal Aegis (UNIQUE_Danica_CombatMaid_Form's onAdded),
    // until she leaves the form or the field
    if (c.constellation('Danica') >= 4) aegisOn(c, s, 'Royal Aegis (C4)')
  }
  s.battleUses++
  s.a4 = Math.min(3, s.a4 + 1)
  a4Speed(c, s)
  // (entering Cleaner inside a lit Burst window fills Will to Cleanse again: Combat_State)
  syncMaid(c, s)
  const lastPurge = s.battleUses >= 5
  c.at(ON_FIELD_HITMARK, (c2) => {
    radiance(c2)
    // The strike still has Cleaner's live Burst enhancement and any remaining Toast.
    syncMaid(c2, s)
    if (edict)
      hit(
        c2,
        0,
        ['skill', 'decreeDmg'],
        'Will to Purge (C2 Cleansing Edict, Stellar-Conduct)'
      )
    else
      hit(
        c2,
        0,
        ['skill', 'onFieldDmg'],
        'On-Field Skill E2 (Stellar-Conduct)',
        false,
        undefined,
        100
      )
    if (lastPurge)
      c2.at(1, (after) => {
        s.anchorEnd = after.now
        s.purgedId = ++s.anchorId
        set(after, 'anchor', '')
        s.toast = {}
        endMaid(after, s)
      })
  })
  return {
    frames: ON_FIELD_FRAMES,
    framesInto: { normal: ON_FIELD_INTO_NORMAL },
  }
}
/** Entry Skill E2 (Will to Protect) at a swap-in */
function willToProtect(ctx: SimContext, s: State): ActionResult {
  s.excite = 0
  s.entryReady = ctx.now + ENTRY_CD
  // Entry Skill E2: Defense Maid and a refreshed Anchor; a Burst window still open lights it
  // (Guard_State)
  anchor(ctx, s, ANCHOR_DURATION)
  s.maid = 'defense'
  s.a4 = 0
  syncMaid(ctx, s)
  // Defense Maid's party shield (kqmsim newShield), until the form ends: 25 s from the Entry
  // Skill's refreshed Anchor at most
  aegisOn(ctx, s, 'Defense Maid shield')
  // (live 7.3 hit log: the hit 52 frames and the Burst 72 after the swap, less its 15 at that ping)
  hit(
    ctx,
    37,
    ['skill', 'entryDmg'],
    'Entry Skill (Stellar-Conduct)',
    false,
    undefined,
    100
  )
  dropBall(ctx, s, 37, 'Entry Skill')
  return { frames: 57 }
}
/**
 * C2 Cleansing Edict (dump Avatar_Danica_ExtraAttack and AnchorAttack_ButtonHold): Normal Attack
 * held inside the window plays Will to Purge once (FieldSkillEmpowerPending: 150%), its
 * E2_Initialize taking Royal Guard into Maid: Cleaner and resetting Raise a Chorus. ESTIMATE: the
 * hold, then the recorded Will to Purge's frames.
 */
function cleansingEdict(c: SimContext, s: State): ActionResult {
  s.edictEnd = -1
  c.at(EDICT_HOLD, (c2) => {
    if (s.maid === 'defense') endMaid(c2, s)
    if (c2.now < s.anchorEnd)
      s.toast = Object.fromEntries(c2.members.map((m) => [m, TOAST_STACKS]))
    onFieldE2(c2, s, true)
  })
  return {
    frames: EDICT_HOLD + ON_FIELD_FRAMES,
    framesInto: { normal: EDICT_HOLD + ON_FIELD_INTO_NORMAL },
  }
}
/** Her Normal Attacks are the Anchor's while it is out, or thrown by her E and still landing */
const anchorNormal = (s: State, now: number) =>
  now < s.anchorEnd || now < s.anchorLands
const onFieldReady = (s: State, now: number) =>
  now < s.anchorEnd && s.excite >= 100 && s.maid !== 'defense'
/** The anchor string with Battle Maid skips: each new round starts at stage min(uses, 3). */
function anchorString(
  c: SimContext,
  s: State,
  count: number,
  afterBurst: boolean,
  from?: number
) {
  const engineFirst = c.normalSequence(4, count)
  const skip = s.maid === 'battle' ? Math.min(3, s.battleUses) : 0
  // ("N3-4": written to carry on from its 3rd hit)
  let stage = from
    ? (from - 1) % 4
    : s.maid === 'battle'
      ? engineFirst === 0 || s.comboNext === 0
        ? skip
        : s.comboNext
      : engineFirst
  const stages: number[] = []
  for (let i = 0; i < count; i++) {
    stages.push(stage)
    stage = (stage + 1) % 4
    if (stage === 0 && s.maid === 'battle') stage = skip
  }
  s.comboNext = stage === skip ? 0 : stage
  const ordered = new Proxy(c, {
    get: (target, prop) =>
      prop === 'normalSequence' ? () => 0 : Reflect.get(target, prop),
  })
  // Will to Cleanse fills once per attack, even on N3's double hit.
  const gain = s.maid === 'defense' ? 0 : 25 * (1 + s.a4)
  const result = normalString(
    stages.map((i, step) => {
      if (afterBurst && step === 0 && i === 0) return anchorAfterBurst
      if (i === 2 && s.a4 === 2) return anchorThirdAtTwoStacks
      return anchorNormals[i]
    }),
    count,
    (step, t, j) => {
      const i = stages[step]
      c.hit(t, {
        path: ['skill', `anchor${i}`],
        blunt: true,
        poiseDamage: ANCHOR_POISE[i],
        tag: 'normal',
        element: 'electro',
        applies: true,
        icd: 'normal',
        label: `Anchor N${i + 1}`,
      })
      if (j === 0 && gain)
        c.at(t, (c2) => {
          if (c2.now < s.anchorEnd) addExcite(s, gain)
        })
    },
    ordered
  )
  const beforeLast = s.excite + (count - 1) * gain
  if (
    beforeLast < 100 &&
    beforeLast + gain >= 100 &&
    result.framesInto?.skill !== undefined
  )
    result.framesInto.skill += PURGE_AFTER_ANCHOR_HIT
  return result
}

export const kit = defineKit({
  characterKey: 'Danica',
  element: 'electro',
  source: `${KQMSIM}/danica`,
  init: (): State => ({
    anchorEnd: -1,
    anchorId: 0,
    excite: 0,
    exciteReady: -1,
    coordReady: -1,
    entryReady: -1,
    maid: '',
    battleUses: 0,
    a4: 0,
    comboNext: 0,
    enhanced: false,
    burstEnd: -1,
    aegisEnd: -1,
    toast: {},
    ballReady: -1,
    purgedId: 0,
    expirySaid: [],
    anchorLands: -1,
    c2Entry: false,
    edictEnd: -1,
    noAnchorNoted: false,
  }),
  onStart(c, s: State) {
    for (const name of ['c2Toast', 'c2SelfToast']) set(c, name, '')
    // Dump Avatar_Danica_Constellation_2: entering combat removes Will to Protect's cooldown and
    // adds UNIQUE_Danica_C2_EntryReady, whose switch-in listener plays Will to Protect whatever her
    // Anchor, Will to Cleanse or form; its Cleansing Edict window removes it
    s.c2Entry = c.constellation('Danica') >= 2
    if (s.c2Entry)
      c.note(
        'Danica C2: her first swap-in of the fight plays Will to Protect (Maid: Royal Guard and a Storm Anchor) without a full Will to Cleanse or an Anchor out. Her CA in the 6 s after it, before she leaves the field, is the Cleansing Edict: Will to Purge at 150% DMG, into Maid: Cleaner (it ends Royal Guard and its Burst bonus).'
      )
  },
  // With the Anchor out her normal attacks are the Anchor's (estimated frames of their own), and
  // at full Excitement her E is On-Field Skill E2 (Battle Maid; estimated frames of its own)
  variant(ctx, s: State, action) {
    if (action.kind === 'skill')
      return onFieldReady(s, ctx.now)
        ? { key: 'battleMaid', label: 'On-Field Skill E2', mode: 'Battle Maid' }
        : undefined
    if (action.kind === 'normal' && anchorNormal(s, ctx.now))
      return { key: 'anchor', label: 'Anchor Normal Attack', mode: 'Anchor' }
    if (action.kind === 'charged' && ctx.now < s.edictEnd)
      return {
        key: 'cleansingEdict',
        label: 'Will to Purge',
        mode: 'C2 Cleansing Edict',
      }
    return undefined
  },
  act(ctx, s: State, action, previous) {
    radiance(ctx)
    if (action.kind === 'charged' && ctx.now < s.edictEnd)
      return cleansingEdict(ctx, s)
    switch (action.kind) {
      case 'skill':
        if (onFieldReady(s, ctx.now)) return onFieldE2(ctx, s)
        hit(
          ctx,
          ANCHOR_HITMARK,
          ['skill', 'dmg'],
          'Anchor Skill',
          true,
          'skill'
        )
        dropBall(ctx, s, ANCHOR_HITMARK, 'Anchor Skill')
        s.anchorLands = ctx.now + ANCHOR_HITMARK
        // Dump Avatar_Danica_ElementalArt_InsertClaymore: Will to Cleanse to 0, Will to Protect's
        // cooldown (UNIQUE_Danica_E2_GuardMaid_CD) removed, and the Anchor handler removed and
        // re-added; its removal ends either form (and with it the Burst window) and the Royal Aegis
        // (kqmsim keeps the forms). Since beta 7.2.53 a Storm Anchor already out keeps its time
        // (the skill text: casting it again doesn't refresh its duration)
        ctx.at(ANCHOR_HITMARK, (c) => {
          if (s.maid === 'defense') c.note(E_ENDS_ROYAL_GUARD)
          endMaid(c, s)
          s.excite = 0
          s.entryReady = -1
          if (c.now < s.anchorEnd) {
            set(c, 'anchor', 'on')
            c.note(E_KEEPS_ANCHOR_TIME)
          } else anchor(c, s, ANCHOR_DURATION)
        })
        // (the Burst usable at 33 and the first Anchor N1 hit at 56: game recordings)
        return {
          frames: 44,
          framesInto: { normal: 35, burst: 33, dash: 34, jump: 34 },
          cooldown: { key: 'skill', frames: 1080, delay: 20 },
        }
      case 'burst':
        // Live 7.3 hit logs: Stellar-Conduct lands alongside the first and last hits.
        BURST_HITS.forEach((delay, i) =>
          ctx.at(delay, (c) => {
            holdTimers(c, s, BURST_HOLDS[i])
            radiance(c)
            if ((i === 0 || i === 4) && c.radiance === 'conduct')
              hit(
                c,
                0,
                ['burst', i === 0 ? 'hit1ScDmg' : 'hit5ScDmg'],
                'Burst (Stellar-Conduct)',
                false,
                undefined,
                20
              )
            hit(
              c,
              0,
              [
                'burst',
                i === 0 ? 'hit1Dmg' : i === 4 ? 'hit5Dmg' : 'hit234Dmg',
              ],
              'Burst',
              [0, 2, 4].includes(i),
              'burst',
              i === 0 ? 60 : i === 4 ? 90 : undefined
            )
          })
        )
        // FormalDress_State: added at the cast for 20 s, whatever the form (dump
        // Avatar_Danica_ElementalBurst_Initialize); `syncMaid` lights the form's part in Radiance
        s.burstEnd = ctx.now + 1200
        syncMaid(ctx, s)
        // (one on its way from her E, or C2's first swap-in still to summon one: not noted)
        if (
          !s.anchorId &&
          s.anchorLands < 0 &&
          !s.c2Entry &&
          !s.noAnchorNoted
        ) {
          s.noAnchorNoted = true
          ctx.note(NO_ANCHOR)
        }
        ctx.at(1200 + BURST_HELD, (c) => syncMaid(c, s))
        // (the 18 s cooldown starts 0.4 s into the cast: 18.4 s from press to press, tested in game)
        // (live 7.3: the cutscene ends 99 frames after the press; the hit log has the swap at 101,
        // and it shows on screen 12 later)
        return {
          frames: 99,
          framesInto: {
            normal: anchorNormal(s, ctx.now) ? 104 : 99,
            swap: 101,
          },
          cooldown: { key: 'burst', frames: 1080, delay: 24 },
        }
      case 'normal':
        if (anchorNormal(s, ctx.now))
          return anchorString(
            ctx,
            s,
            action.count ?? 1,
            previous?.kind === 'burst' && ctx.now < s.burstEnd,
            action.from
          )
        return normalString(
          normals,
          action.count ?? 1,
          (i, t) =>
            hit(ctx, t, ['normal', `${i}`], `N${i + 1}`, true, 'normal'),
          ctx
        )
      case 'dash':
        return { frames: 22, framesInto: { jump: 4 } }
      case 'jump':
        return templateJump('lady', 'claymore', previous, ctx)
      default:
        return {
          frames: 0,
          failed:
            action.kind === 'charged' && ctx.constellation('Danica') >= 2
              ? `Danica: her ${action.text} is modelled only as C2's Cleansing Edict, in the 6 s after her first swap-in's Will to Protect while she stays on the field.`
              : `Danica: ${action.text} is not implemented in kqmsim.`,
        }
    }
  },
  cooldownKey: (s: State, action, now) =>
    action.kind === 'skill'
      ? onFieldReady(s, now)
        ? undefined
        : 'skill'
      : action.kind === 'burst'
        ? 'burst'
        : undefined,
  onHit(ctx, s: State, h) {
    if (h.path[0].startsWith('_')) return
    // C2 Toast: each Stellar-Conduct DMG instance a member deals consumes one of their stacks
    // (+80% of Danica's ATK). In Battle Maid Danica's own Stellar-Conduct DMG consumes up to 2 of
    // hers (+350% ATK each).
    if (
      ctx.constellation('Danica') >= 2 &&
      h.tag === 'directStellarConduct' &&
      ctx.now < s.anchorEnd
    ) {
      const stacks = s.toast[h.characterKey] ?? 0
      const self = h.characterKey === 'Danica' && s.maid === 'battle'
      const used = Math.min(self ? TOAST_SELF_MAX : 1, stacks)
      h.states = [
        ...(h.states ?? []),
        {
          owner: 'Danica',
          path: ['Danica', 'c2Toast'],
          value: used && !self ? 'on' : '',
        },
        {
          owner: 'Danica',
          path: ['Danica', 'c2SelfToast'],
          value: used && self ? String(used) : '',
        },
      ]
      if (used) s.toast[h.characterKey] = stacks - used
    }
    if (
      ctx.now >= s.anchorEnd ||
      h.onField === 'Danica' ||
      h.characterKey !== h.onField ||
      !['cryo', 'electro'].includes(h.element)
    )
      return
    // Off-field Excitement (not in Battle Maid, where only anchor attacks count)
    if (ctx.now >= s.exciteReady && s.maid !== 'battle') {
      addExcite(s, 50)
      s.exciteReady = ctx.now + 6
    }
    if (ctx.now >= s.coordReady) {
      s.coordReady = ctx.now + 90
      hit(
        ctx,
        5,
        ['skill', 'coordDmg'],
        'Anchor Coordinated Attack',
        true,
        'skill'
      )
    }
  },
  // C4's Cleaner Royal Aegis and C2's Cleansing Edict end when she leaves the field
  onSwapOut(ctx, s: State) {
    if (s.maid === 'battle') aegisOff(ctx, s)
    s.edictEnd = -1
  },
  // (an Anchor that ran out is noted as she comes in: `onSwapIn`)
  noEntryReason: (s: State, now) =>
    now >= s.anchorEnd
      ? ranOut(s, now)
        ? undefined
        : 'her Anchor was not out (her E summons it for 25 s)'
      : s.maid === 'battle'
        ? 'she was still in Maid: Cleaner'
        : s.excite < 100
          ? "Will to Cleanse was not full (the on-field member's Electro or Cryo hits fill it while her Anchor is out, 50 each)"
          : now < s.entryReady
            ? `Will to Protect was on its 16 s cooldown (${((s.entryReady - now) / 60).toFixed(1)} s left)`
            : undefined,
  onSwapIn(ctx, s: State) {
    if (s.c2Entry) {
      s.c2Entry = false
      s.lastBlock = undefined
      // (E2_Initialize removes UNIQUE_Danica_CombatMaid_Form before adding Royal Guard)
      if (s.maid === 'battle') endMaid(ctx, s)
      s.edictEnd = ctx.now + EDICT_WINDOW
      return willToProtect(ctx, s)
    }
    if (ctx.now >= s.anchorEnd) {
      const before = s.lastBlock ?? ''
      // (a rotation that repeats comes in late every time: said once)
      if (ranOut(s, ctx.now) && !s.expirySaid.includes(before)) {
        s.expirySaid.push(before)
        ctx.note(
          `Danica: her Storm Anchor ran out ${seconds(Math.max(1, ctx.now - s.anchorEnd))} s before her next swap-in, so she had no Entry Skill (Will to Protect) to refresh it${
            before && ` (at the swap-in before, ${before})`
          }. The Anchor lasts 25 s (${(BURST_HELD / 60).toFixed(1)} s longer with her Burst in it): swap her in sooner, or use her E to summon it again.`
        )
      }
      return
    }
    const block =
      s.maid === 'battle'
        ? 'she was in Maid: Cleaner'
        : s.excite < 100
          ? 'Will to Cleanse wasn’t full'
          : ctx.now < s.entryReady
            ? 'Will to Protect was on its 16 s cooldown'
            : undefined
    s.lastBlock = block
    if (block) return
    return willToProtect(ctx, s)
  },
})
