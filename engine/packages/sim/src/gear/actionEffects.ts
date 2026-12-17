import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { energyCalcData } from '../energyCalcData'
import { flatEnergy } from '../kits/common'
import type { RotationAction } from '../parse'
import type { NormalStateStart, SimContext } from '../types'
import { GLEAM_STATE } from './constants'
import type { GearState } from './gearState'

/** Before a member acts */
export function beforeActionEffects(
  g: GearState,
  ctx: SimContext,
  actor: CharacterKey,
  action: RotationAction
) {
  g.weapons.onAction(ctx, actor, action)
  if (g.autoShards && action.kind === 'dash' && actor === g.live.active)
    g.takeOne(ctx, actor)
}

/** A member acts */
export function actionEffects(
  g: GearState,
  ctx: SimContext,
  actor: CharacterKey,
  action: RotationAction,
  normalStarts?: readonly NormalStateStart[]
) {
  if (g.autoShards && actor === g.live.active) g.pickUp(ctx)
  // Clash of Kings (gcsim): the wielder's Skill on the field grants Laws of the Board (ATK, EM)
  // for 6 s (hitlag-extended), once per 12 s on its own clock
  if (
    action.kind === 'skill' &&
    actor === g.live.active &&
    g.holds(actor, 'ClashOfKings')
  ) {
    const own = ctx.characterFrame(actor)
    // (gcsim's 12 s ICD status is still active on its expiry frame)
    if (g.ready(`clash.${actor}`, own, 721)) {
      g.clash.set(actor, {
        end: own + 360,
        extendUntil: own + 720,
        extended: false,
      })
      ctx.buff(actor, ['ClashOfKings', 'skill'], 'on', 0, 360, {
        recipient: actor,
        hitlag: 'recipient',
      })
    }
  }
  // Heretic's Molten Blade: Gleam of First Light after the wielder's Skill while it is on the
  // field, for 14 s, once per 14 s, removed when it leaves the field (gcsim). Its ATK bonus
  // follows the distance travelled each second, which is not modelled: counted at its most.
  if (
    action.kind === 'skill' &&
    actor === g.live.active &&
    g.holds(actor, 'HereticsMoltenBlade') &&
    g.ready(`gleam.${actor}`, ctx.now, 840)
  ) {
    const started = ctx.now
    g.gleam.set(actor, started)
    ctx.state(actor, ['HereticsMoltenBlade', 'passive'], GLEAM_STATE)
    ctx.at(840, (c) => {
      if (g.gleam.get(actor) !== started) return
      g.gleam.delete(actor)
      c.state(actor, ['HereticsMoltenBlade', 'passive'], '')
    })
  }
  // a Starspark per Skill, Burst and Normal Attack performed (each Normal of a string)
  if (action.kind === 'normal' && normalStarts?.length)
    for (const start of normalStarts)
      if (start.offset > 0)
        ctx.at(start.offset, (c) => g.gainSpark(actor, c.now))
      else g.gainSpark(actor, ctx.now)
  else if (
    action.kind === 'skill' ||
    action.kind === 'burst' ||
    action.kind === 'normal'
  )
    g.gainSpark(actor, ctx.now)
  if (action.kind === 'burst' && g.gear[actor]?.weapon === 'PrototypeAmber') {
    const refinement = Math.max(1, Math.min(5, g.gear[actor]?.refinement ?? 1))
    const fraction = (3.5 + 0.5 * refinement) / 100
    for (const recipient of g.members)
      for (const delay of [120, 240, 360])
        ctx.atCharacter(recipient, delay, (at) =>
          at.healPercent(actor, fraction, [recipient])
        )
  }
  // Traveling Doctor: using a Burst heals the wearer 20% of its Max HP
  if (action.kind === 'burst' && g.wears(actor, 'TravelingDoctor'))
    ctx.healPercent(actor, 0.2, [actor])
  if (!g.live.initialized) {
    g.live.initialized = true
    for (const member of g.members) {
      if (!g.opens(member, 'UnfinishedReverie')) continue
      let count = 5
      let lastBurning = -1
      let readyAt = -1
      ctx.state(member, ['UnfinishedReverie', 'stacks'], '5')
      const check = (c: SimContext) => {
        if (c.isBurning) lastBurning = c.now
        const old = count
        // The reference checks every 30f, with a strict >60f stack-change ICD.
        if (c.now > readyAt) {
          if (c.now - lastBurning > 360 && count > 0) count--
          else if (c.now === lastBurning && count < 5) count++
        }
        if (old !== count) {
          readyAt = c.now + 60
          c.state(
            member,
            ['UnfinishedReverie', 'stacks'],
            count ? String(count) : ''
          )
        }
        c.at(30, check)
      }
      ctx.at(30, check)
    }
  }

  if (action.kind === 'burst' && g.opens(actor, 'VermillionHereafter')) {
    const entry = { start: ctx.now, end: ctx.now + 960, count: 0 }
    g.vermillion.set(actor, entry)
    ctx.state(actor, ['VermillionHereafter', 'afterBurst'], 'on')
    ctx.state(actor, ['VermillionHereafter', 'stacks'], '')
    ctx.at(960, (c) => {
      if (g.vermillion.get(actor) !== entry) return
      c.state(actor, ['VermillionHereafter', 'afterBurst'], '')
      c.state(actor, ['VermillionHereafter', 'stacks'], '')
    })
  }
  // Noblesse Oblige: the party's ATK +20% for 12 s after the burst
  if (action.kind === 'burst' && g.opens(actor, 'NoblesseOblige'))
    ctx.buff(actor, ['NoblesseOblige', 'set4'], 'on', 0, 720)
  // Celestial Gift: after the wearer's skill on the field, 20 s (the sheet applies the
  // Hexerei Secret Rite part and the elements)
  if (
    action.kind === 'skill' &&
    g.opens(actor, 'CelestialGift') &&
    ctx.onField === actor
  )
    ctx.buff(actor, ['CelestialGift', 'set4'], 'on', 0, 1200)
  // Crimson Witch of Flames (gcsim): a stack per skill, up to 3, all of them 10 s from the
  // last skill
  if (action.kind === 'skill' && g.opens(actor, 'CrimsonWitchOfFlames'))
    g.stack(actor, ['CrimsonWitchOfFlames', 'stack'], ctx.now, 600, 3)
  // Shimenawa's Reminiscence (kqmsim reminiscence.go): the wearer's Skill on the field (with 15
  // Energy to spend: assumed, as the sim keeps no Energy) gives Normal, Charged and Plunging DMG
  // +50% for 10 s, not again while it lasts, and drains the 15 Energy 10 frames later. A
  // candidate's drain is the ER calculator's, from the sets each build wears
  if (
    action.kind === 'skill' &&
    g.opens(actor, 'ShimenawasReminiscence') &&
    ctx.onField === actor &&
    // (15 Energy to spend: none for a member whose Burst costs none, Skirk's, Mavuika's)
    energyCalcData[actor]?.burstCost !== 0 &&
    g.ready(`shimenawa.${actor}`, ctx.now, 600)
  ) {
    ctx.buff(actor, ['ShimenawasReminiscence', 'usedEnergy'], 'used', 0, 600)
    if (g.wears(actor, 'ShimenawasReminiscence'))
      flatEnergy(ctx, 10, -15, "Shimenawa's Reminiscence", { owner: actor })
    else
      ctx.hit(10, {
        characterKey: actor,
        path: ['_marker', 'candidateDrain', 'ShimenawasReminiscence'],
        tag: 'other',
        element: 'physical',
        label: "Shimenawa's Reminiscence (a candidate's 15 Energy)",
      })
  }
  // Martial Artist (gcsim): Normal and Charged Attack DMG +25% for 8 s after the Skill
  if (action.kind === 'skill' && g.opens(actor, 'MartialArtist'))
    ctx.buff(actor, ['MartialArtist', 'state'], 'on', 0, 480)
  // Maiden Beloved: the party's healing received +20% for 10 s after the Skill or Burst
  if (
    (action.kind === 'skill' || action.kind === 'burst') &&
    g.opens(actor, 'MaidenBeloved')
  )
    ctx.buff(actor, ['MaidenBeloved', 'state'], 'on', 0, 600)
  // Nighttime Whispers in the Echoing Woods: Geo DMG +20% for 10 s after the skill
  if (
    action.kind === 'skill' &&
    g.opens(actor, 'NighttimeWhispersInTheEchoingWoods')
  )
    ctx.buff(
      actor,
      ['NighttimeWhispersInTheEchoingWoods', 'afterSkill'],
      'on',
      0,
      600
    )
}
