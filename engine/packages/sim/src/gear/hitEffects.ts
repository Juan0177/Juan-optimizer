import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { energyCalcData } from '../energyCalcData'
import { isFrostbreathReaction } from '../frostbreath'
import { noticeBond } from '../rotationCalculation'
import type { SimContext, SimHit } from '../types'
import { healedBy, isHpChange } from '../weaponEffects'
import {
  GOLDEN_MAJESTY,
  HEALED_WEAPONS,
  LEAF_REACTIONS,
  LEAF_WEAPONS,
  REACTION_ELEMENTS,
  SKILL_BURST_HIT_SETS,
  SWIRLED,
} from './constants'
import type { ClamBubble, GearState } from './gearState'
import { fullHeal } from './hpGear'
import { nighttimeShard } from './nighttimeWhispers'

/** Every hit, marker and reaction mark (shield markers aside) */
export function anyHitEffects(g: GearState, ctx: SimContext, hit: SimHit) {
  const k = hit.characterKey
  const t = hit.t
  // Golden Majesty (kqmsim goldenmajesty.go): each damage instance of the wielder's on the
  // field, once per 0.3 s of its clock, a stack for 8 s (its clock), every stack refreshed,
  // up to 5; the hit itself counts the stacks from before it
  if (
    !hit.path[0].startsWith('_') &&
    hit.onField === k &&
    GOLDEN_MAJESTY.some((w) => g.holds(k, w))
  ) {
    const frame = ctx.characterFrame(k)
    if (g.ready(`goldenMajesty.${k}`, frame, 18)) {
      const old = g.majesty.get(k)
      const previous = old && frame < old.end ? old.count : 0
      const next = { count: Math.min(5, previous + 1), end: frame + 480 }
      g.majesty.set(k, next)
      for (const weapon of GOLDEN_MAJESTY)
        if (g.holds(k, weapon)) {
          hit.states = [
            ...(hit.states ?? []),
            {
              owner: k,
              path: [weapon, 'GoldenMajesty'],
              value: previous ? `${previous}` : '',
            },
          ]
          ctx.state(k, [weapon, 'GoldenMajesty'], `${next.count}`)
        }
      ctx.atCharacter(k, 480, (at) => {
        if (g.majesty.get(k) !== next) return
        for (const weapon of GOLDEN_MAJESTY)
          if (g.holds(k, weapon)) at.state(k, [weapon, 'GoldenMajesty'], '')
      })
    }
  }
  // A Thousand Blazing Suns (gcsim): Scorching Brilliance's ATK and CRIT DMG x1.75 while the
  // wielder is in Nightsoul's Blessing, as each of its hits lands
  if (
    g.holds(k, 'AThousandBlazingSuns') &&
    !hit.path[0].startsWith('_') &&
    g.inNightsoul(k, t)
  )
    ctx.buff(k, ['AThousandBlazingSuns', 'nightsoul'], 'on', 0, 1, {
      recipient: k,
    })
  // (a Normal Attack performed: a Starspark)
  // (a Starspark per Normal Attack performed: in onAction, not from its hits)
  if (
    g.opens(k, 'PaleFlame') &&
    hit.tag === 'skill' &&
    !hit.path[0].startsWith('_') &&
    hit.onField === k
  ) {
    const frame = ctx.characterFrame(k)
    const old = g.paleFlame.get(k)
    if (!old || frame >= old.ready) {
      const previous = old && frame < old.end ? old.count : 0
      // Damage occurs before OnEnemyDamage grants the new stack.
      hit.states = [
        ...(hit.states ?? []),
        {
          owner: k,
          path: ['PaleFlame', 'stacks'],
          value: previous ? `${previous}` : '',
        },
      ]
      const next = {
        count: Math.min(2, previous + 1),
        end: frame + 420,
        ready: frame + 18,
      }
      g.paleFlame.set(k, next)
      ctx.state(k, ['PaleFlame', 'stacks'], `${next.count}`)
      ctx.atCharacter(k, 420, (at) => {
        if (g.paleFlame.get(k) === next)
          at.state(k, ['PaleFlame', 'stacks'], '')
      })
    }
  }
  // Heart of the Furnace (gcsim): the wearer's ATK +12% and the party's Stellar Glimmer
  // reaction DMG +50% for 12 s when the wearer deals Stellar Glimmer DMG (off the field too)
  if (
    (hit.tag === 'directStellarConduct' || hit.tag === 'directStellarSwirl') &&
    g.opens(k, 'HeartOfTheFurnace')
  )
    ctx.buff(k, ['HeartOfTheFurnace', '4Stellar'], 'on', 0, 720)
  if (g.dendroResonance && hit.path[0] === '_reaction') {
    if (['burning', 'bloom', 'lunarBloom', 'quicken'].includes(hit.path[1]))
      ctx.buff('team', ['resonance', 'SprawlingCanopy2ele'], 'on', 0, 360)
    else if (
      ['aggravate', 'spread', 'hyperbloom', 'burgeon'].includes(hit.path[1])
    )
      ctx.buff('team', ['resonance', 'SprawlingCanopy3ele'], 'on', 0, 360)
  }
  if (hit.path[0] === '_reaction') {
    if (hit.path[1] === 'crystallize' && hit.element !== 'geo') {
      g.shards.push({
        element: hit.element,
        owner: k,
        pickable: t + 54,
        expiry: t + 23 + 900,
      })
      if (g.nighttime.size && g.autoShards)
        ctx.at(54, (c) => nighttimeShard(g, g.live.active, c.now))
    } else if (
      hit.path[1] === 'lunarCrystallize' &&
      g.petra.includes(g.live.active)
    )
      g.petraProc(ctx, g.live.active, 'hydro')
  }
  // Vermillion Hereafter: the wearer's HP decreasing
  if (isHpChange(hit, 'drain') && g.opens(k, 'VermillionHereafter')) {
    const active = g.vermillion.get(k)
    if (active && t < active.end && g.ready(`vermillion.${k}`, t, 48)) {
      active.count = Math.min(4, active.count + 1)
      ctx.state(k, ['VermillionHereafter', 'stacks'], `${active.count}`)
    }
  }
}

/** A heal (`_heal`) */
export function healEffects(g: GearState, ctx: SimContext, hit: SimHit) {
  const k = hit.characterKey
  const t = hit.t
  // Tidal Shadow, Song of Stillness (kqmsim): 8 s (hitlag-extended) after a heal reaches
  // the wielder, off the field too; the heal's targets as the simulation heals them
  const healed = healedBy(hit, g.members, hit.onField ?? g.live.active)
  for (const target of healed)
    for (const weapon of HEALED_WEAPONS)
      if (g.holds(target, weapon))
        ctx.buff(target, [weapon, 'afterHeal'], 'on', 0, 480, {
          hitlag: 'recipient',
        })
  // (without the team's stats, what Song of Days Past would record)
  if (!ctx.healthTracked) g.gear.note(k, 'SongOfDaysPast#4')
  if (!g.opens(k, 'OceanHuedClam')) return
  const worn = g.gear.strikes(k, 'OceanHuedClam#4')
  if (worn && g.live.bubble && g.live.bubble.owner !== k) return
  let bubble = bubbleOf(g, k)
  if (!bubble) {
    if (t < (g.clamReady.get(k) ?? 0)) return
    const next: ClamBubble = { owner: k, end: t + 180, healing: [] }
    bubble = next
    if (worn) g.live.bubble = next
    else g.triedBubbles.set(k, next)
    g.clamReady.set(k, t + 210)
    ctx.at(180, (c) => {
      if (bubbleOf(g, k) !== next) return
      if (worn) g.live.bubble = undefined
      else g.triedBubbles.delete(k)
      const burst = g.gear.strike(k, 'OceanHuedClam#4', {
        characterKey: k,
        path: ['artifact:OceanHuedClam', 'heal'],
        tag: 'other' as const,
        element: 'physical' as const,
        label: 'Sea-Dyed Foam',
        healing: next.healing,
      })
      if (burst) c.hit(1, burst)
    })
  }
  if (t >= bubble.end) return
  // (a heal without a sheet node, `healPercent`'s or `healAmount`'s: its amounts from the heal
  // markers that follow it, `clamHealed`)
  if (hit.path[1] === '_percent' || hit.path[1] === '_amount') {
    const pending = g.clamPending.get(k)
    g.clamPending.set(k, {
      t,
      left: (pending?.t === t ? pending.left : 0) + healed.length,
    })
    return
  }
  // (each member it heals: kqmsim's heal events, one per recipient)
  addClamHealing(bubble, hit.path.slice(1), healed.length)
}

/** The bubble a member's heals fill, worn or tried */
const bubbleOf = (g: GearState, k: CharacterKey) =>
  g.live.bubble?.owner === k ? g.live.bubble : g.triedBubbles.get(k)

function addClamHealing(bubble: ClamBubble, path: string[], count: number) {
  const prev = bubble.healing.find((h) => h.path.join('.') === path.join('.'))
  if (prev) prev.count += count
  else bubble.healing.push({ path, count })
}

/**
 * A heal received (`_marker.healed`) from an Ocean-Hued Clam wearer's heal without a sheet node:
 * its amount, overflow included, as the bubble's `_amount`
 */
function clamHealed(g: GearState, hit: SimHit) {
  const change = hit.hpChange
  const pending = change && g.clamPending.get(change.source)
  if (!change || !pending || pending.t !== hit.t || pending.left <= 0) return
  pending.left--
  const bubble = bubbleOf(g, change.source)
  if (bubble && hit.t < bubble.end)
    addClamHealing(bubble, ['_amount'], Math.round(fullHeal(change)))
}

/**
 * Viridescent Venerer: the swirled element's RES -40% for 10 s, from the Swirl of the enemy's aura
 * or from after the DMG that one on a gadget spreads to it
 */
export function shredSwirled(
  g: GearState,
  ctx: SimContext,
  hit: SimHit,
  delay: number
) {
  const k = hit.characterKey
  if (!g.opens(k, 'ViridescentVenerer') || hit.onField !== k) return
  const reaction = hit.path[1]
  const e =
    reaction === 'stellarSwirl'
      ? 'cryo'
      : reaction.endsWith('Swirl')
        ? reaction.slice(0, -5)
        : ''
  if (SWIRLED.includes(e))
    ctx.buff(k, ['ViridescentVenerer', `swirl${e}`], e, delay, 600, {
      hitlag: 'enemy',
    })
}

/** A reaction mark (`_reaction`) */
export function reactionEffects(g: GearState, ctx: SimContext, hit: SimHit) {
  const k = hit.characterKey
  const t = hit.t
  const reaction = hit.path[1]
  if (['lunarCharged', 'lunarBloom', 'lunarCrystallize'].includes(reaction))
    for (const wearer of g.members)
      if (wearer === hit.onField && g.opens(wearer, 'NightOfTheSkysUnveiling'))
        ctx.buff(
          wearer,
          ['NightOfTheSkysUnveiling', '4GleamingMoon'],
          'on',
          1,
          240
        )
  g.hakushin(ctx, hit, reaction)
  // Sapwood Blade / Forest Regalia (gcsim): the wielder's own Burning, Quicken, Aggravate,
  // Spread, Bloom, Lunar-Bloom, Hyperbloom or Burgeon (off the field too) makes a Leaf of
  // Consciousness, one per 20 s; picked up at once by whoever is on the field: EM for 12 s
  if (LEAF_REACTIONS.includes(reaction))
    for (const weapon of LEAF_WEAPONS)
      if (
        g.holds(k, weapon) &&
        g.ready(`leaf.${k}.${weapon}`, ctx.characterFrame(k), 1200)
      )
        ctx.buff(k, [weapon, 'passive'], 'on', 0, 720)
  // Frostbreath (gcsim): the wielder's own Cryo- or Hydro-related reaction (off the field
  // too) gives it ATK for 15 s, once per 16 s; both are hitlag statuses (its own clock)
  if (
    g.holds(k, 'Frostbreath') &&
    isFrostbreathReaction(hit) &&
    g.ready(`frostbreath.${k}`, ctx.characterFrame(k), 960)
  )
    ctx.buff(k, ['Frostbreath', 'react'], 'on', 0, 900, {
      recipient: k,
      hitlag: 'recipient',
    })
  if (reaction === 'moondrift' || reaction === 'moondriftHarmony') return
  if (!hit.onGadget) shredSwirled(g, ctx, hit, 0)
  // Heart of the Furnace: also when the wearer triggers a Stellar-Conduct or Stellar Swirl
  if (
    (reaction === 'stellarConduct' || reaction === 'stellarSwirl') &&
    g.opens(k, 'HeartOfTheFurnace')
  )
    ctx.buff(k, ['HeartOfTheFurnace', '4Stellar'], 'on', 0, 720)
  // Scarlet Proof: the wearer's CRIT Rate +16% and Stellar Swirl DMG +40% for 10 s after it
  // triggers a Stellar Swirl
  if (reaction === 'stellarSwirl' && g.opens(k, 'ScarletProof'))
    ctx.buff(k, ['ScarletProof', '4Ss'], 'on', 0, 600)
  // Instructor: the party's EM +120 for 8 s after the wearer triggers a reaction while it is
  // on the field (gcsim: its off-field reactions do not count). (gcsim extends the 8 s by
  // each member's hitlag: a few frames, not modelled.)
  if (g.opens(k, 'Instructor') && hit.onField === k)
    ctx.buff(k, ['Instructor', 'set4'], 'on', 0, 480)
  // Gilded Dreams (gcsim): the wearer's own reactions, off the field too, 8 s, once per 8 s
  if (g.opens(k, 'GildedDreams') && g.ready(`gilded.${k}`, t, 480))
    ctx.buff(k, ['GildedDreams', 'passive'], 'on', 0, 480)
  // Scroll of the Hero of Cinder City: the elements of the reaction (gcsim: Spread is
  // Dendro's only; Crystallize the Geo and the crystallized element)
  if (g.opens(k, 'ScrollOfTheHeroOfCinderCity') && !hit.onGadget)
    g.cinderCity(
      ctx,
      k,
      t,
      reaction === 'crystallize'
        ? ['geo', hit.element]
        : reaction === 'spread'
          ? ['dendro']
          : (REACTION_ELEMENTS[reaction] ?? [])
    )
  // Flower of Paradise Lost: a stack per Bloom, Hyperbloom or Burgeon (1 s ICD), 10 s, up to 4
  if (
    g.opens(k, 'FlowerOfParadiseLost') &&
    ['bloom', 'lunarBloom', 'hyperbloom', 'burgeon'].includes(reaction) &&
    g.ready(`fopl.${k}`, t, 60)
  )
    ctx.buff(k, ['FlowerOfParadiseLost', 'stacks'], '1', 0, 600, 4)
  // Thundering Fury: the wearer's Elemental Skill CD -1 s (0.8 s ICD), on the field
  if (
    hit.onField === k &&
    [
      'overloaded',
      'electroCharged',
      'lunarCharged',
      'superconduct',
      'stellarConduct',
      'quicken',
      'aggravate',
      'hyperbloom',
    ].includes(reaction) &&
    g.ready(`tf.${k}`, t, 48)
  )
    g.cutSkill(k, 60, t)
}

/** Every other marker and damage hit */
export function markerEffects(g: GearState, ctx: SimContext, hit: SimHit) {
  const k = hit.characterKey
  const t = hit.t
  // Clash of Kings (gcsim): the wielder's Charged Attack hit on the field while Laws of the
  // Board is up extends it by 6 s, once per trigger (within its 12 s)
  if (
    hit.tag === 'charged' &&
    !hit.path[0].startsWith('_') &&
    hit.onField === k &&
    g.holds(k, 'ClashOfKings')
  ) {
    const own = ctx.characterFrame(k)
    const laws = g.clash.get(k)
    if (laws && !laws.extended && own < laws.end && own < laws.extendUntil) {
      laws.extended = true
      laws.end += 360
      ctx.buff(k, ['ClashOfKings', 'skill'], 'on', 0, laws.end - own, {
        recipient: k,
        hitlag: 'recipient',
      })
    }
  }
  if (
    hit.tag === 'charged' &&
    !hit.path[0].startsWith('_') &&
    g.opens(k, 'DesertPavilionChronicle')
  ) {
    const path = ['DesertPavilionChronicle', 'set4']
    const frame = ctx.characterFrame(k)
    // Native grants the effect after damage: the triggering instance retains its old state.
    hit.states = [
      ...(hit.states ?? []),
      {
        owner: k,
        path,
        value: frame < (g.desert.get(k)?.end ?? -1) ? 'on' : '',
      },
    ]
    const entry = { end: frame + 900 }
    g.desert.set(k, entry)
    ctx.buff(k, path, 'on', 0, 900, { recipient: k, hitlag: 'recipient' })
    // (its attack speed changes the play: it counts only when worn, `WornGear.quickens`)
    ctx.state(k, ['DesertPavilionChronicle', '_selfAttackSpeed'], '0.1')
    ctx.atCharacter(k, 900, (at) => {
      if (g.desert.get(k) !== entry) return
      at.state(k, ['DesertPavilionChronicle', '_selfAttackSpeed'], '')
    })
  }
  if (hit.path[0] === '_marker' && hit.path[1] === 'healed') clamHealed(g, hit)
  if (hit.path[0] === '_marker' && hit.path[1] === 'bondOfLife')
    noticeBond(g.gear, ctx, k)
  // Fragment of Harmonic Whimsy: +18% DMG per Bond of Life change (6 s, up to 3), as the core
  // marks them (['_marker', 'bondOfLife', …]); a hit that changes the Bond itself lands before the
  // stack it gives (hit by hit in an in-game combat log: Arlecchino's Charged and Normal Attacks)
  if (
    hit.path[0] === '_marker' &&
    hit.path[1] === 'bondOfLife' &&
    g.opens(k, 'FragmentOfHarmonicWhimsy')
  )
    g.stack(k, ['FragmentOfHarmonicWhimsy', 'stacks'], t + 1, 360, 3)
  if (
    isHpChange(hit) &&
    hit.onField === k &&
    g.opens(k, 'MarechausseeHunter')
  ) {
    // Native MH refreshes the whole stack count, rather than expiring each gain separately.
    const count = Math.min(
      3,
      (ctx.hasBuff(k, ['MarechausseeHunter', 'set4'])
        ? (g.marechaussee.get(k) ?? 0)
        : 0) + 1
    )
    g.marechaussee.set(k, count)
    ctx.buff(k, ['MarechausseeHunter', 'set4'], String(count), 0, 300, {
      hitlag: 'recipient',
    })
  }
  // Silken Moon's Serenade: on the wearer's elemental attacks landing, zero-damage ones that
  // apply an element too (Nilou's Tranquility Aura, Xingqiu's Rain Sword orbitals)
  if (
    ctx.moonsign >= 1 &&
    g.opens(k, 'SilkenMoonsSerenade') &&
    hit.element !== 'physical' &&
    (!hit.path[0].startsWith('_') || (hit.path[0] === '_marker' && hit.applies))
  )
    ctx.buff(k, ['SilkenMoonsSerenade', '4GleamingMoon'], 'on', 1, 480)
}

/** A damage hit */
export function damageEffects(g: GearState, ctx: SimContext, hit: SimHit) {
  const k = hit.characterKey
  const t = hit.t
  // Beacon of the Reed Sea (kqmsim beacon.go): ATK for 8 s (hitlag-extended) after each of the
  // wielder's Skill hits, off the field too, from the next hit on
  if (g.holds(k, 'BeaconOfTheReedSea') && hit.tag === 'skill')
    ctx.buff(k, ['BeaconOfTheReedSea', 'afterSkill'], 'on', 1, 480, {
      recipient: k,
      hitlag: 'recipient',
    })
  // Rainbow Serpent's Rainbow (kqmsim): ATK for 8 s (hitlag-extended) after the wielder's
  // attack hits while it is off the field, from the next hit on
  if (g.holds(k, 'RainbowSerpentsRainBow') && hit.onField !== k)
    ctx.buff(k, ['RainbowSerpentsRainBow', 'passive'], 'on', 1, 480, {
      hitlag: 'recipient',
    })
  // (delayed Skill damage can use Composed even when all charges have recovered)
  if (
    hit.tag === 'skill' &&
    hit.onField === k &&
    !hit.noSacrificial &&
    hit.talentMultiplier !== 0
  )
    g.resets?.onHit(k, t, ctx.characterFrame(k))
  // Deepwood Memories: Dendro RES -30% for 8 s after the wearer's Skill or Burst hits (any
  // element: gcsim deepwood.go)
  if (
    g.opens(k, 'DeepwoodMemories') &&
    (hit.tag === 'skill' || hit.tag === 'burst')
  )
    ctx.buff(k, ['DeepwoodMemories', 'set4'], 'on', 0, 480)
  if (hit.tag === 'skill' || hit.tag === 'burst')
    for (const [set, [conditional, frames]] of Object.entries(
      SKILL_BURST_HIT_SETS
    ))
      if (g.opens(k, set)) ctx.buff(k, [set, conditional], 'on', 0, frames)
  // A Day Carved From Rising Winds (gcsim): 6 s after the wearer's own Normal, Charged, Skill
  // or Burst hit (off the field too); granted after the hit's damage
  if (
    g.opens(k, 'ADayCarvedFromRisingWinds') &&
    ['normal', 'charged', 'skill', 'burst'].includes(hit.tag)
  )
    ctx.buff(k, ['ADayCarvedFromRisingWinds', 'set4'], 'on', 1, 360)
  // Nymph's Dream (gcsim): the wearer's own hits on the field, a status per attack kind (8 s)
  if (
    g.opens(k, 'NymphsDream') &&
    hit.onField === k &&
    ['normal', 'charged', 'plunge', 'skill', 'burst'].includes(hit.tag)
  )
    g.nymphHit(k, hit.tag, t)
  // Long Night's Oath (gcsim): the wearer's own Plunging (1), Charged (2) and Skill (2) hits on
  // the field, each kind once per second, 6 s stacks, up to 5
  if (
    g.opens(k, 'LongNightsOath') &&
    hit.onField === k &&
    (hit.tag === 'plunge' || hit.tag === 'charged' || hit.tag === 'skill') &&
    g.ready(`oath.${k}.${hit.tag}`, ctx.characterFrame(k), 60)
  )
    g.oathAdd(k, hit.tag === 'plunge' ? 1 : 2, t)
  // Disenchantment in Deep Shadow (gcsim): the wearer's attacks on an enemy under
  // Superconduct or in the Polestar field (Stellar-Conduct) get its CRIT Rate
  if (g.opens(k, 'DisenchantmentInDeepShadow'))
    hit.states = [
      ...(hit.states ?? []),
      {
        owner: k,
        path: ['DisenchantmentInDeepShadow', 'state'],
        value:
          ctx.hasBuff('team', ['reaction', 'superconduct']) ||
          ctx.hasBuff('team', ['reaction', 'oppInsidePole'])
            ? 'on'
            : '',
      },
    ]
  // Finale of the Deep Galleries (gcsim): only at 0 Energy (the characters without Energy:
  // Skirk, Mavuika); Normal Attack DMG +60% unless the wearer dealt Burst DMG in the last 6 s,
  // Burst DMG +60% unless it dealt Normal Attack DMG in the last 6 s
  if (
    g.opens(k, 'FinaleOfTheDeepGalleries') &&
    (hit.tag === 'normal' || hit.tag === 'burst')
  ) {
    const zero = energyCalcData[k]?.burstCost === 0
    const frame = ctx.characterFrame(k)
    const last = g.finaleLast.get(k) ?? {
      normal: Number.NEGATIVE_INFINITY,
      burst: Number.NEGATIVE_INFINITY,
    }
    hit.states = [
      ...(hit.states ?? []),
      {
        owner: k,
        path: ['FinaleOfTheDeepGalleries', '0EnergyNoBurst'],
        value: zero && frame >= last.burst + 360 ? 'on' : '',
      },
      {
        owner: k,
        path: ['FinaleOfTheDeepGalleries', '0EnergyNoNormal'],
        value: zero && frame >= last.normal + 360 ? 'on' : '',
      },
    ]
    g.finaleLast.set(k, { ...last, [hit.tag]: frame })
  }
  // Tenacity of the Millelith: the party's ATK +20% for 3 s after a skill hit (0.5 s ICD)
  if (
    g.opens(k, 'TenacityOfTheMillelith') &&
    hit.tag === 'skill' &&
    g.ready(`totm.${k}`, t, 30)
  )
    ctx.buff(k, ['TenacityOfTheMillelith', 'skill'], 'cast', 0, 180)
}
