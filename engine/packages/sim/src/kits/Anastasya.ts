import type { ActionResult, SimContext, SimHit } from '../types'
import { defineKit } from '../types'
import {
  joined,
  KQMSIM,
  type NormalHit,
  normalString,
  pressesWithin,
  templateJump,
  warnHeldPress,
} from './common'

/* Adapted from KQM-git/kqmsim (AGPLv3), commit 7bdf45f, internal/characters/anastasya (Tsaritsa).
 * The pinned source has only the Blessing of Love; the Blessing of Honor (hold Skill, Blessed
 * Spear, The Evernight Yields to Dawn, Palestar Edict: Doom), the Palestar Crown freeze, C2's
 * own timers and the C6 triggers are implemented from the game text and the ability dump
 * (YuanShenResources 7.2.51 ConfigAbility_Avatar_Anastasya); the Blessing of Honor's frames are
 * kqmsim's later count (47a6bc7), corrected where the live 7.3 game (60 fps recordings) differs:
 * Blessed Spear N3 and N4, the Honor dash, the hold Skill's hit, both Bursts, Doom and Triumph. */
// Hitmarks include the 10-frame arrow travel. gcsim's InitNormalCancelSlice lets aim (and every
// ability) cancel at the last release frame, so toCharged equals toAbil.
const normals: NormalHit[] = [
  { hitmarks: [27], toNormal: 35, toCharged: 17, toAbil: 17, frames: 35 },
  { hitmarks: [35], toNormal: 26, toCharged: 25, toAbil: 25, frames: 26 },
  { hitmarks: [21, 36], toNormal: 39, toCharged: 26, toAbil: 26, frames: 39 },
  {
    hitmarks: [25, 34, 45],
    toNormal: 44,
    toCharged: 35,
    toAbil: 35,
    frames: 44,
  },
  { hitmarks: [27], toNormal: 52, toCharged: 17, toAbil: 17, frames: 52 },
]
/**
 * The Blessing of Honor's frames are kqmsim's counted ones (47a6bc7: attack.go attackHonorFrames,
 * skill.go skillHold, burst.go burstHonor and skillDoom, dash.go).
 *
 * The Blessed Spear string (1 / 2 / 1 / 3 / 3 instances): 0.02 s / 0.03 s hitlag on each hit
 * (no defense halt; the fifth attack is deployable, none). Live 7.3 hit logs: N4's hits land at
 * 96 / 111 / 119 from the string's start (kqmsim 88 / 98 / 110): N3 into N4 at 34; N5's three at
 * 163 / 172 / 181 (kqmsim all at 154), a dash before the last losing its Stellar-Conduct hit.
 */
const spear: NormalHit[] = [
  {
    hitmarks: [8],
    hitlag: [2],
    toNormal: 14,
    toCharged: 14,
    toAbil: 8,
    frames: 14,
  },
  {
    hitmarks: [6, 20],
    hitlag: [2, 2],
    toNormal: 28,
    toCharged: 28,
    toAbil: 20,
    frames: 28,
  },
  {
    hitmarks: [15],
    hitlag: [2],
    toNormal: 34,
    toCharged: 26,
    toAbil: 15,
    frames: 26,
  },
  {
    hitmarks: [12, 25, 30],
    hitlag: [2, 2, 2],
    toNormal: 40,
    toCharged: 40,
    toAbil: 30,
    frames: 40,
  },
  {
    hitmarks: [33, 42, 51],
    toNormal: 72,
    toCharged: 72,
    toAbil: 51,
    frames: 72,
  },
]
const HOLD_HITMARK = 45
const HOLD_FRAMES = 55
/** The hold Skill's Blessing and cooldown start 15 frames in */
const HOLD_START = 15
/** The Evernight Yields to Dawn: its freeze and Sealing at 100, its hit at 109, 113 frames */
const EVERNIGHT_SEAL = 100
const BURST_HITMARK = 109
const BURST_FRAMES = 113
/** A dash with the Blessing of Honor (16 standing still in game; kqmsim's skillDashLength 14) */
const HONOR_DASH = 16
/** Blessing of Honor 15 s; The Evernight Yields to Dawn (and its Sealing) 14 s; Love burst 20 s. */
const HONOR_DURATION = 900
const EVERNIGHT_DURATION = 840
const LOVE_DURATION = 1200
/**
 * The others' (Honor) Sealing, as the dump's ElementalBurst_Descender: it ends when
 * `_ABILITY_Anastasya_Descender_Value` reaches `_ABILITY_Anastasya_Descender_ValueMax` (120).
 * Descender_TimeGrow adds 0.5 every 0.1 s (1 point every 12 frames) and each Blessed Spear attack
 * adds `Descender_NormalAttack_0X_Add` (10/20/20/30/30) at 10% of its state (N5's through
 * NormalAttack_05_AddValue_Delay, 0.65 s later): one N5 string ends it. Time alone gets 70 in the
 * 14 s Descender_Handler, which then runs out: the others unseal without Doom.
 */
const HONOR_SEAL_POINTS = 120
/**
 * Frozen_SkillHandler's Descender_ForbidExitSkill: from 89.5 until the value is full her Skill can't
 * be used (at full, Frozen_SwitchSkill_Prepare makes it Doom)
 */
const FORBID_EXIT_AT = 90
const SPEAR_SEAL_ADD = [10, 20, 20, 30, 30]
/** Frames into each Blessed Spear attack its value lands */
const SPEAR_SEAL_AT = [3, 3, 4, 3, 44]

interface State {
  skillEnd: number
  skillId: number
  burstEnd: number
  a1End: number
  sealArmed: boolean
  sealed: boolean
  sealPoints: number
  sealId: number
  shareUntil: number
  triumphUntil: number
  /** Blessing of Honor */
  honorEnd: number
  /** Evernight freezes the Blessing until this frame; `honorLeft` is what remains after it */
  freezeEnd: number
  honorLeft: number
  /** The other members are Sealed by The Evernight Yields to Dawn */
  othersSealed: boolean
  othersSealPoints: number
  othersSealId: number
  othersShareUntil: number
  /** Palestar Edict: Doom: the next stage (1-3) and until when it can be used */
  doomStage: number
  doomUntil: number
  c2LoveEnd: number
  c2HonorEnd: number
  c6Ready: number
  c6LoveEnd: number
  c6LoveArmed: boolean
  c6HonorEnd: number
  c6HonorArmed: boolean
}
const set = (c: SimContext, name: string, value: string) =>
  c.state('Anastasya', ['Anastasya', name], value)
const honorActive = (c: SimContext, s: State) => c.now < s.honorEnd
function sync(c: SimContext, s: State) {
  // She always holds the Blessing of Love unless she holds the Blessing of Honor.
  set(c, 'blessing', honorActive(c, s) ? 'honor' : 'love')
  set(c, 'burstActive', c.now < s.burstEnd ? 'on' : '')
  set(
    c,
    'accolades',
    c.now < s.a1End
      ? s.othersSealed || c.now < s.othersShareUntil
        ? 'honorSeal'
        : s.sealed || c.now < s.shareUntil
          ? 'loveSeal'
          : 'on'
      : ''
  )
  set(
    c,
    'a0StellarRadianceSc',
    c.radiance === 'conduct' ? 'on' : c.radiance === 'swirl' ? 'ss' : ''
  )
  if (c.constellation('Anastasya') >= 2) {
    set(c, 'c2LoveWindow', c.now < s.c2LoveEnd ? 'on' : 'off')
    set(c, 'c2HonorWindow', c.now < s.c2HonorEnd ? 'on' : 'off')
  }
  if (c.constellation('Anastasya') >= 6) {
    set(c, 'c6LoveWindow', c.now < s.c6LoveEnd ? 'on' : 'off')
    set(c, 'c6HonorWindow', c.now < s.c6HonorEnd ? 'on' : 'off')
  }
}
/** Re-evaluate the conditions when a timer ends */
const syncAt = (c: SimContext, s: State, frame: number) =>
  c.at(Math.max(0, frame - c.now), (c2) => sync(c2, s))
function hit(
  c: SimContext,
  delay: number,
  path: string[],
  label: string,
  tag: SimHit['tag'] = 'other',
  applies = false
) {
  c.hit(delay, { path, label, tag, element: 'cryo', applies, icd: 'none' })
}
function stellar(
  c: SimContext,
  section: string,
  name: string,
  label: string,
  states?: SimHit['states']
) {
  const swirl = c.radiance === 'swirl'
  c.hit(0, {
    path: [section, `${name}${swirl ? 'Ss' : 'Sc'}`],
    label: `${label} (${swirl ? 'Stellar Swirl' : 'Stellar-Conduct'})`,
    tag: swirl ? 'directStellarSwirl' : 'directStellarConduct',
    element: 'cryo',
    applies: false,
    icd: 'none',
    states,
  })
}
function sealPoints(c: SimContext, s: State, points: number) {
  if (!s.sealed) return
  s.sealPoints = Math.max(0, s.sealPoints - points)
  if (!s.sealPoints) {
    s.sealed = false
    s.shareUntil = c.now + 480
    s.triumphUntil = c.now + 1200
    sync(c, s)
    c.at(480, (c2) => sync(c2, s))
  }
}
function sealTick(c: SimContext, s: State, id: number) {
  if (id !== s.sealId || !s.sealed) return
  sealPoints(c, s, 1)
  c.at(12, (c2) => sealTick(c2, s, id))
}
/**
 * The other members' (Honor) Sealing ends: Doom becomes available for as long as the
 * Descender_Handler lasts (the freeze). Frozen_SwitchSkill_Prepare also removes
 * Constellation_6_Descender_Ready: an unused C6 Honor strike is lost.
 */
function othersSealPoints(c: SimContext, s: State, points: number) {
  if (!s.othersSealed) return
  s.othersSealPoints = Math.max(0, s.othersSealPoints - points)
  if (s.othersSealPoints) return
  s.othersSealed = false
  s.othersShareUntil = c.now + 480
  s.doomStage = 1
  s.doomUntil = s.freezeEnd
  c6HonorLost(c, s)
  sync(c, s)
  syncAt(c, s, s.othersShareUntil)
}
/**
 * The Descender_Handler is removed before the Sealing ends (it ran out, or the Blessing ended): the
 * others unseal without Doom, and the C6 Honor strike goes with it.
 */
function othersUnseal(c: SimContext, s: State) {
  if (s.othersSealed) {
    s.othersSealed = false
    s.othersShareUntil = c.now + 480
    syncAt(c, s, s.othersShareUntil)
  }
  s.doomStage = 0
  c6HonorLost(c, s)
  sync(c, s)
}
/** The C6 Honor strike, unused, goes with the others' Sealing */
function c6HonorLost(c: SimContext, s: State) {
  if (s.c6HonorArmed && c.now < s.c6HonorEnd)
    c.note(
      'Anastasya C6: her Honor strike went unused: the others’ Sealing ended before her Skill was tapped. Tap E before her Normal Attacks end the Sealing (e.g. hE Q E N5).'
    )
  s.c6HonorArmed = false
}
function othersSealTick(c: SimContext, s: State, id: number) {
  if (id !== s.othersSealId || !s.othersSealed) return
  othersSealPoints(c, s, 1)
  c.at(12, (c2) => othersSealTick(c2, s, id))
}
/**
 * Palestar Crown (dump ElementalArt_Click_CasterHandler, 2 s think): stage 1 0.4 s into each think
 * (CrownAttack), stage 2 0.1 s after it (_Second), the Burst's 0.2 s after stage 2 (_Thrid);
 * kqmsim has 122 / 118 / 4 / 4 frames
 */
const CROWN_FIRST = 120 + 24
const CROWN_PERIOD = 120
const CROWN_SECOND = 6
const CROWN_BURST = 12
function crown(c: SimContext, s: State, id: number) {
  if (s.skillId !== id || c.now >= s.skillEnd) return
  sync(c, s)
  c.hit(0, {
    path: ['skill', 'crownDmg'],
    label: 'Palestar Crown (Cryo)',
    tag: 'skill',
    element: 'cryo',
    applies: true,
    icd: 'skill',
    icdGroup: 'AnastasyaSkill',
  })
  c.at(CROWN_SECOND, (c2) => {
    sync(c2, s)
    if (c2.radiance) stellar(c2, 'skill', 'crown', 'Palestar Crown')
    else
      c2.hit(0, {
        path: ['skill', 'crownDmg'],
        label: 'Palestar Crown (Cryo)',
        tag: 'skill',
        element: 'cryo',
        applies: true,
        icd: 'skill',
        icdGroup: 'AnastasyaSkill',
      })
    if (c2.now < s.burstEnd)
      c2.at(CROWN_BURST, (c3) => {
        sync(c3, s)
        stellar(c3, 'burst', 'crown', 'Burst Crown')
      })
  })
  c.at(CROWN_PERIOD, (c2) => crown(c2, s, id))
}
function triumph(c: SimContext, s: State): ActionResult {
  s.triumphUntil = -1
  c.at(0, (c2) => {
    sync(c2, s)
    stellar(c2, 'burst', 'triumph', 'Triumph')
  })
  return { frames: 15 }
}
/**
 * C6 arms on a Skill use (30 s; once every 15 s) according to the Blessing it grants. Out of its
 * TriggerCD the dump's Constellation_6 first removes both Mercy_Ready and Descender_Ready.
 */
function c6OnSkill(c: SimContext, s: State, blessing: 'love' | 'honor') {
  if (c.constellation('Anastasya') < 6 || c.now < s.c6Ready) return
  s.c6Ready = c.now + 900
  s.c6LoveArmed = blessing === 'love'
  s.c6HonorArmed = blessing === 'honor'
  if (blessing === 'love') s.c6LoveEnd = c.now + 1800
  else s.c6HonorEnd = c.now + 1800
  syncAt(c, s, c.now + 1800)
}
/**
 * Palestar Edict: Doom, stage by stage (selecting a just-unsealed member or pressing the Skill;
 * only the Skill press is modelled). Live 7.3 hit log (kqmsim burst.go skillDoomFrames/Hitmarks
 * for the rest): stage 1's slashes from the press to 29 and its Stellar finisher at 34, the next
 * action at 40 (kqmsim 5–30, 35, 34); stage 2's leap slash at 24 (kqmsim 19; 45 frames); stage 3's
 * thrown spear lands at 77 (kqmsim 74; 100 frames). Stage 3 ends the Evernight freeze.
 */
const DOOM_FRAMES = [40, 45, 100]
const DOOM_STELLAR_AT = [34, 24, 77]
function doom(c: SimContext, s: State): ActionResult {
  const stage = s.doomStage
  s.doomStage = stage < 3 ? stage + 1 : 0
  if (stage === 1) {
    for (const d of [0, 11, 16, 23, 29])
      c.hit(d, {
        path: ['burst', 'doom1Dmg'],
        label: 'Palestar Edict: Doom 1-Hit (Cryo)',
        tag: 'skill',
        element: 'cryo',
        applies: true,
        icd: 'skill',
      })
    c.at(DOOM_STELLAR_AT[0], (c2) => {
      sync(c2, s)
      stellar(c2, 'burst', 'doom0', 'Palestar Edict: Doom 1-Hit')
    })
    return { frames: DOOM_FRAMES[0] }
  }
  if (stage === 2) {
    c.at(DOOM_STELLAR_AT[1], (c2) => {
      sync(c2, s)
      stellar(c2, 'burst', 'doom1', 'Palestar Edict: Doom 2-Hit')
    })
    return { frames: DOOM_FRAMES[1] }
  }
  // (after the Sealing, Frozen_SwitchSkill_Prepare has removed C6 Honor: always its own DMG)
  c.at(DOOM_STELLAR_AT[2], (c2) => {
    sync(c2, s)
    stellar(c2, 'burst', 'doom2', 'Palestar Edict: Doom 3-Hit')
  })
  if (c.now < s.freezeEnd) {
    s.freezeEnd = c.now
    s.honorEnd = c.now + s.honorLeft
    syncAt(c, s, s.honorEnd)
  }
  return { frames: DOOM_FRAMES[2] }
}
const doomReady = (c: SimContext, s: State) =>
  s.doomStage > 0 && c.now < s.doomUntil
/**
 * C6 Honor: from the hold Skill until the others' Sealing ends (or the Blessing does),
 * Constellation_6_Descender_Ready makes the Skill button Doom's third attack (11498, no cooldown).
 */
const c6StrikeAt = (s: State, now: number) =>
  s.c6HonorArmed &&
  now < s.c6HonorEnd &&
  now < s.honorEnd &&
  !(s.doomStage > 0 && now < s.doomUntil)
/**
 * The C6 Honor strike, an extra attack: Doom's third stage animation with FreeCount 3, so
 * Breaking_Descender03_C6_Damage at 250% (C6_Descender_DamageRatio, times C2's ratio) with every
 * member's Accolades (C6_VirtualSealed_Bonus, or the real share while they are Sealed). Its
 * Breaking_Descender03_AS keeps the Descender_Handler (FreeCount 3): no freeze end, and Doom's own
 * stages are untouched.
 */
function c6Strike(c: SimContext, s: State): ActionResult {
  s.c6HonorArmed = false
  c.at(DOOM_STELLAR_AT[2], (c2) => {
    sync(c2, s)
    stellar(c2, 'constellation6', 'doom3', 'Palestar Edict: Doom 3-Hit (C6)', [
      {
        owner: 'Anastasya',
        path: ['Anastasya', 'blessing'],
        value: 'honor',
      },
      {
        owner: 'Anastasya',
        path: ['Anastasya', 'accolades'],
        value: 'honorSeal',
      },
    ])
  })
  return { frames: DOOM_FRAMES[2] }
}

export const kit = defineKit({
  characterKey: 'Anastasya',
  element: 'cryo',
  source: `${KQMSIM}/anastasya`,
  init: (): State => ({
    skillEnd: -1,
    skillId: 0,
    burstEnd: -1,
    a1End: -1,
    sealArmed: false,
    sealed: false,
    sealPoints: 0,
    sealId: 0,
    shareUntil: -1,
    triumphUntil: -1,
    honorEnd: -1,
    freezeEnd: -1,
    honorLeft: 0,
    othersSealed: false,
    othersSealPoints: 0,
    othersSealId: 0,
    othersShareUntil: -1,
    doomStage: 0,
    doomUntil: -1,
    c2LoveEnd: -1,
    c2HonorEnd: -1,
    c6Ready: -1,
    c6LoveEnd: -1,
    c6LoveArmed: false,
    c6HonorEnd: -1,
    c6HonorArmed: false,
  }),
  onStart(c, s: State) {
    sync(c, s)
    if (c.constellation('Anastasya') >= 6)
      c.note(
        'Anastasya C6: the Love Triumph on the next switch and the Honor strike (her Skill before the others’ Sealing ends) follow the game’s logic (the reference never triggers them).'
      )
  },
  // Her E is Triumph after the Love Sealing, Palestar Edict: Doom's next attack after the Honor
  // Sealing, or C6 Honor's strike before it ends; with the Blessing of Honor her normal attacks are
  // the Blessed Spear and her Q is The Evernight Yields to Dawn (each with frames of its own,
  // estimates)
  timingVariant(ctx, s: State, action) {
    if (action.kind === 'dash' && honorActive(ctx, s))
      return { key: 'honor', label: 'Dash', mode: 'Blessing of Honor' }
    return undefined
  },
  variant(ctx, s: State, action) {
    if (action.kind === 'skill') {
      if (ctx.now < s.triumphUntil) return { key: 'triumph', label: 'Triumph' }
      if (doomReady(ctx, s))
        return {
          key: `doom${s.doomStage}`,
          label: `Palestar Edict: Doom ${s.doomStage}-Hit`,
        }
      if (c6StrikeAt(s, ctx.now))
        return { key: 'c6doom', label: 'Palestar Edict: Doom 3-Hit (C6)' }
      return undefined
    }
    if (!honorActive(ctx, s)) return undefined
    const mode = 'Blessing of Honor'
    if (action.kind === 'normal')
      return { key: 'honor', label: 'Blessed Spear', mode }
    if (action.kind === 'burst')
      return { key: 'honor', label: 'The Evernight Yields to Dawn', mode }
    return undefined
  },
  staminaCost: (ctx, s: State, action) =>
    action.kind === 'dash' && honorActive(ctx, s) ? 20 : undefined,
  act(ctx, s: State, action, previous) {
    sync(ctx, s)
    switch (action.kind) {
      case 'normal': {
        const count = action.count ?? 1
        const plain = (c: SimContext, n: number) =>
          normalString(
            normals,
            n,
            (i, t) =>
              c.hit(t, {
                path: ['normal', `${i}`],
                tag: 'normal',
                element: 'physical',
                applies: true,
                icd: 'none',
                label: `N${i + 1}`,
              }),
            c
          )
        if (honorActive(ctx, s)) {
          const left = s.honorEnd - 1 - ctx.now
          const thrusts = pressesWithin(ctx, spear, count, left, true)
          // Radiance: the final instance of each Blessed Spear attack is Stellar Glimmer DMG.
          const string = normalString(
            spear,
            thrusts,
            (i, t, j) => {
              // Descender_NormalAttack_0X_AddValue: each attack brings the Sealing's end closer
              if (j === 0)
                ctx.at(t - spear[i].hitmarks[0] + SPEAR_SEAL_AT[i], (c2) =>
                  othersSealPoints(c2, s, SPEAR_SEAL_ADD[i])
                )
              ctx.at(t, (c2) => {
                const label = `Blessed Spear N${i + 1}`
                if (j === spear[i].hitmarks.length - 1 && c2.radiance)
                  stellar(c2, 'skill', `honor${i}`, label, [
                    {
                      owner: 'Anastasya',
                      path: ['Anastasya', 'a0StellarRadianceSc'],
                      value: c2.radiance === 'swirl' ? 'ss' : 'on',
                    },
                  ])
                else
                  c2.hit(0, {
                    path: ['skill', `honor${i}`],
                    tag: 'normal',
                    element: 'cryo',
                    applies: true,
                    icd: 'normal',
                    // (dump Anastasya_Descender_NormalAttack: every other hit, 2.5 s reset)
                    icdGroup: 'AnastasyaHonorNormal',
                    label,
                  })
              })
            },
            ctx
          )
          return joined(ctx, string, count - thrusts, plain)
        }
        return plain(ctx, count)
      }
      case 'charged':
        if (honorActive(ctx, s))
          return {
            frames: 0,
            failed:
              'Anastasya: she cannot use Charged Attacks with the Blessing of Honor.',
          }
        ctx.hit(96, {
          path: ['charged', 'fullyCharged'],
          tag: 'charged',
          element: 'cryo',
          applies: true,
          icd: 'charged',
          label: 'Fully-Charged Aimed Shot',
        })
        return { frames: 96, framesInto: { dash: 86, jump: 86 } }
      case 'skill': {
        if (ctx.now < s.triumphUntil) {
          warnHeldPress(ctx, 'Anastasya', action, 'Triumph')
          return triumph(ctx, s)
        }
        if (doomReady(ctx, s)) {
          warnHeldPress(ctx, 'Anastasya', action, 'Palestar Edict: Doom')
          return doom(ctx, s)
        }
        if (c6StrikeAt(s, ctx.now)) {
          warnHeldPress(ctx, 'Anastasya', action, 'Doom’s C6 strike')
          return c6Strike(ctx, s)
        }
        const cons = ctx.constellation('Anastasya')
        s.a1End = ctx.now + 1200
        syncAt(ctx, s, s.a1End)
        if (action.hold) {
          // Blessing of Honor for 15 s; C2 Honor 130% for 15 s (125% before beta 7.2.54).
          hit(
            ctx,
            HOLD_HITMARK,
            ['skill', 'holdDmg'],
            'Skill (Hold)',
            'skill',
            true
          )
          s.honorEnd = ctx.now + HONOR_DURATION
          s.freezeEnd = -1
          syncAt(ctx, s, s.honorEnd)
          // ElementalArt_Hold removes the Palestar Crown (Click_Handler) and To the New World
          // (Mercy_Handler, Mercy_StarReact_DamageUp); Constellation_2 removes C2 Love's handler
          s.skillEnd = -1
          s.burstEnd = Math.min(s.burstEnd, ctx.now)
          s.sealArmed = false
          s.c2LoveEnd = Math.min(s.c2LoveEnd, ctx.now)
          if (cons >= 2) {
            s.c2HonorEnd = ctx.now + 900
            syncAt(ctx, s, s.c2HonorEnd)
          }
          c6OnSkill(ctx, s, 'honor')
          sync(ctx, s)
          return {
            frames: HOLD_FRAMES,
            cooldown: { key: 'skill', frames: 900, delay: HOLD_START },
          }
        }
        hit(ctx, 17, ['skill', 'tapDmg'], 'Skill (Tap)', 'skill', true)
        if (s.othersSealed)
          ctx.note(
            `Anastasya: her E before the others’ Sealing filled (${HONOR_SEAL_POINTS - s.othersSealPoints} of ${HONOR_SEAL_POINTS}) is a plain tap: it ends the Blessing of Honor without Palestar Edict: Doom. Fill it first with Blessed Spear attacks (an N5 string after the Burst).`
          )
        // ElementalArt_Click removes the Hold_Handler and Descender_Handler (the Blessing of
        // Honor, its Sealing and Doom); Constellation_2 removes C2 Honor's handler
        if (s.othersSealed || s.doomStage) othersUnseal(ctx, s)
        s.honorEnd = -1
        s.freezeEnd = -1
        s.c2HonorEnd = Math.min(s.c2HonorEnd, ctx.now)
        // The Love burst freezes the Palestar Crown while it lasts.
        s.skillEnd = ctx.now + 1200 + Math.max(0, s.burstEnd - ctx.now)
        if (cons >= 2) {
          s.c2LoveEnd = ctx.now + 1800
          syncAt(ctx, s, s.c2LoveEnd)
        }
        c6OnSkill(ctx, s, 'love')
        const id = ++s.skillId
        sync(ctx, s)
        // (the handler starts with the tap's hit, 17 frames in)
        ctx.at(17 + CROWN_FIRST, (c) => crown(c, s, id))
        return {
          frames: 35,
          cooldown: { key: 'skill', frames: 900, delay: 14 },
        }
      }
      case 'burst':
        if (honorActive(ctx, s)) {
          // The Evernight Yields to Dawn: freezes the Blessing for 14 s and Seals the other members
          // until their Sealing runs out, then its Stellar-Conduct (Swirl) DMG.
          ctx.at(BURST_HITMARK, (c) => {
            sync(c, s)
            stellar(c, 'burst', 'evernight', 'The Evernight Yields to Dawn')
          })
          ctx.at(EVERNIGHT_SEAL, (c) => {
            s.honorLeft = Math.max(0, s.honorEnd - c.now)
            s.freezeEnd = c.now + EVERNIGHT_DURATION
            s.honorEnd = s.freezeEnd + s.honorLeft
            syncAt(c, s, s.honorEnd)
            s.othersSealed = true
            s.othersSealPoints = HONOR_SEAL_POINTS
            s.doomStage = 0
            const id = ++s.othersSealId
            sync(c, s)
            c.at(12, (c2) => othersSealTick(c2, s, id))
            // the 14 s Descender_Handler runs out before the Sealing ends: no Doom
            c.at(EVERNIGHT_DURATION, (c2) => {
              if (id !== s.othersSealId || !s.othersSealed) return
              c2.note(
                `Anastasya: the others’ Sealing ran out after 14 s at ${HONOR_SEAL_POINTS - s.othersSealPoints} of ${HONOR_SEAL_POINTS}: no Palestar Edict: Doom. Blessed Spear attacks fill it in time (an N5 string after the Burst).`
              )
              othersUnseal(c2, s)
            })
          })
          return {
            frames: BURST_FRAMES,
            framesInto: { swap: 111 },
            cooldown: { key: 'burst', frames: 1080 },
          }
        }
        ctx.at(98, (c) => {
          hit(c, 0, ['burst', 'loveDmg'], 'To the New World', 'burst', true)
          s.burstEnd = c.now + LOVE_DURATION
          // It freezes the Palestar Crown's duration while it lasts.
          if (c.now < s.skillEnd) {
            s.skillEnd += LOVE_DURATION
            c.note(
              "Anastasya: To the New World freezes the Palestar Crown's duration (game text; the reference lets the crown expire after 20 s)."
            )
          }
          s.sealArmed = true
          sync(c, s)
          c.at(LOVE_DURATION, (c2) => sync(c2, s))
        })
        return { frames: 110, cooldown: { key: 'burst', frames: 1080 } }
      case 'dash':
        return {
          frames: honorActive(ctx, s) ? HONOR_DASH : 21,
          framesInto: { jump: 2 },
        }
      case 'jump':
        return templateJump('lady', 'bow', previous, ctx)
      default:
        return {
          frames: 0,
          failed: `Anastasya: ${action.text} is not implemented in kqmsim.`,
        }
    }
  },
  onSwapOut(ctx, s: State) {
    // Avatar_Anastasya_AvatarOut_Handler: leaving the field removes the Hold_Handler (the Blessing
    // of Honor, its freeze, C6 Honor) and the Descender_Handler (the others' Sealing and Doom)
    if (honorActive(ctx, s)) {
      if (s.othersSealed)
        ctx.warn(
          'Anastasya: the other members are Sealed by The Evernight Yields to Dawn and could not be switched in yet.'
        )
      s.honorEnd = ctx.now
      s.freezeEnd = -1
      othersUnseal(ctx, s)
    }
    if (!s.sealArmed) return
    s.sealArmed = false
    s.sealed = true
    s.sealPoints = 100
    sync(ctx, s)
    const id = ++s.sealId
    ctx.at(12, (c) => sealTick(c, s, id))
  },
  onPartySwap(ctx, s: State, _from, to) {
    if (to === 'Anastasya') return
    // C6 Love: the next switch to another member triggers Triumph at 200%.
    if (s.c6LoveArmed && ctx.now < s.c6LoveEnd) {
      s.c6LoveArmed = false
      ctx.at(28, (c2) => {
        sync(c2, s)
        stellar(c2, 'constellation6', 'triumph', 'Triumph (C6)', [
          {
            owner: 'Anastasya',
            path: ['Anastasya', 'blessing'],
            value: 'love',
          },
        ])
      })
    }
  },
  swapReadyAt: (s: State, now) => (s.sealed ? now + s.sealPoints * 12 : now),
  // (filled by time alone at the latest; attacks fill it sooner, and the 14 s running out frees it)
  actionReadyAt: (ctx, s: State, action) =>
    action.kind === 'skill' &&
    s.othersSealed &&
    HONOR_SEAL_POINTS - s.othersSealPoints >= FORBID_EXIT_AT &&
    !c6StrikeAt(s, ctx.now)
      ? ctx.now + s.othersSealPoints * 12
      : ctx.now,
  waitNote: (s: State, action) =>
    action.kind === 'skill' && s.doomStage === 1
      ? 'Anastasya: her E waited for the others’ Sealing to fill: from 90 her Skill can’t be used, and at 120 it is Palestar Edict: Doom.'
      : undefined,
  // (the game's Mercy_Value and Descender_Value fill up to their max; the state counts what is left)
  meters: (ctx, s: State) => [
    {
      name: 'Love Sealing',
      value: s.sealed ? 100 - s.sealPoints : 0,
      max: 100,
      about:
        'After To the New World, leaving the field Seals her: it fills by 5 a second and by 2 per Stellar-Conduct or Stellar Swirl hit. At 100 she can be switched in again, and for 20 s her switch-in or Skill is Triumph.',
    },
    // (the Descender_Handler shows it: full while Doom is ready, until Doom's third hit)
    {
      name: 'Honor Sealing',
      value: s.othersSealed
        ? HONOR_SEAL_POINTS - s.othersSealPoints
        : doomReady(ctx, s)
          ? HONOR_SEAL_POINTS
          : 0,
      max: HONOR_SEAL_POINTS,
      about:
        'The Evernight Yields to Dawn Seals the other members: it fills by 5 a second and by each Blessed Spear attack (10, 20, 20, 30, 30). At 120 they are unsealed and her Skill becomes Palestar Edict: Doom; it stays full until Doom’s 3rd hit. It ends early when its 14 s run out or she leaves the field.',
    },
  ],
  onSwapIn(ctx, s: State) {
    if (ctx.now < s.triumphUntil) return triumph(ctx, s)
    return undefined
  },
  cooldownKey: (s: State, action, now) =>
    action.kind === 'skill' &&
    (now < s.triumphUntil ||
      (s.doomStage > 0 && now < s.doomUntil) ||
      c6StrikeAt(s, now))
      ? undefined
      : action.kind === 'skill' || action.kind === 'burst'
        ? action.kind
        : undefined,
  onHit(ctx, s: State, h) {
    if (h.path[0] === '_reaction' || h.characterKey === 'Anastasya')
      sync(ctx, s)
    if (
      !h.path[0].startsWith('_') &&
      (/Stellar-Conduct|Stellar Swirl/.test(h.label) ||
        (h.path[0] === 'reaction' && h.path[1].startsWith('stellar')))
    )
      sealPoints(ctx, s, 2)
  },
})
