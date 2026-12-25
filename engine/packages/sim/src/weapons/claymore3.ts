import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { SimContext, SimHit } from '../types'
import type { WeaponModule } from '../weaponEffects'
import { stoicSymbols } from './sword3'

/** A reaction its character triggers, as kqmsim's reaction events (it has none for Moondrift) */
const ownReaction = (hit: SimHit) => {
  const [kind, reaction = ''] = hit.path
  return (
    kind === '_reaction' &&
    reaction !== 'moondrift' &&
    reaction !== 'moondriftHarmony'
  )
}
const stellarReaction = (hit: SimHit) =>
  hit.path[0] === '_reaction' &&
  (hit.path[1] === 'stellarConduct' || hit.path[1] === 'stellarSwirl')

/** The claymore3 weapons' effects, as kqmsim and the game's text give them */
export const claymore3: WeaponModule[] = [
  stoicSymbols('PortablePowerSaw'),
  {
    // A Thousand Blazing Suns (kqmsim athousandblazingsuns.go, and the game files): Scorching
    // Brilliance for 6 s from the wielder's Skill or Burst, once per 10 s; its elemental Normal and
    // Charged hits add 2 s each, once per second and three times at most. Off the field it doesn't
    // run down in Nightsoul's Blessing: a tick every 0.3 s gives the time back. (All on the
    // wielder's clock but that tick. Its Nightsoul boost: gear/hitEffects.)
    weapon: 'AThousandBlazingSuns',
    custom: ({ members, holds, window, ready, onFieldAt }) => {
      const path = ['AThousandBlazingSuns', 'passive']
      type Brilliance = { until: number; added: number }
      const live = new Map<CharacterKey, Brilliance>()
      /** (one check per buff, again at its later end when it got longer) */
      const expire = (ctx: SimContext, k: CharacterKey, b: Brilliance) =>
        ctx.atCharacter(k, b.until - ctx.characterFrame(k), (c) => {
          if (live.get(k) !== b) return
          if (c.characterFrame(k) < b.until) return expire(c, k, b)
          live.delete(k)
          c.state(k, path, '')
        })
      const holdOffField = (ctx: SimContext, k: CharacterKey) => {
        const b = live.get(k)
        if (!b || onFieldAt(ctx.now) === k) return
        if (ctx.inNightsoul(k)) b.until += 18
        ctx.at(18, (c) => {
          if (live.get(k) === b) holdOffField(c, k)
        })
      }
      return {
        declare() {
          for (const k of members) if (holds(k)) window(k, path, 'on', 0, 0)
        },
        onAction(ctx, actor, action) {
          if (action.kind !== 'skill' && action.kind !== 'burst') return
          if (!holds(actor)) return
          const now = ctx.characterFrame(actor)
          if (!ready(`AThousandBlazingSuns.${actor}`, now, 600)) return
          const b = { until: now + 360, added: 0 }
          live.set(actor, b)
          ctx.state(actor, path, 'on')
          expire(ctx, actor, b)
        },
        onHit(ctx, hit) {
          const k = hit.characterKey
          const b = live.get(k)
          if (
            !b ||
            b.added >= 3 ||
            hit.onField !== k ||
            hit.path[0].startsWith('_') ||
            (hit.tag !== 'normal' && hit.tag !== 'charged') ||
            hit.element === 'physical' ||
            !ready(`AThousandBlazingSuns.more.${k}`, ctx.characterFrame(k), 60)
          )
            return
          b.added++
          b.until += 120
        },
        onSwap(_t, from, _to, ctx) {
          if (ctx && live.has(from)) holdOffField(ctx, from)
        },
      }
    },
  },
  {
    // Blade of Atonement (kqmsim bladeofatonement.go): EM for 12 s after any reaction the wielder
    // triggers, ATK for 12 s after its Stellar-Conduct or Stellar Swirl (off the field too, both
    // refreshed, hitlag-extended); after the triggering hit
    weapon: 'BladeOfAtonement',
    custom: ({ members, holds, window }) => {
      const react = ['BladeOfAtonement', 'react']
      const stellar = ['BladeOfAtonement', 'stellar']
      return {
        declare: () => {
          for (const k of members)
            if (holds(k)) {
              window(k, react, 'on', 0, 0)
              window(k, stellar, 'on', 0, 0)
            }
        },
        onHit: (ctx, hit) => {
          const k = hit.characterKey
          if (!holds(k) || !ownReaction(hit)) return
          const options = { recipient: k, hitlag: 'recipient' } as const
          ctx.buff(k, react, 'on', 1, 720, options)
          if (stellarReaction(hit)) ctx.buff(k, stellar, 'on', 1, 720, options)
        },
      }
    },
  },
  {
    // Forged by the Golden Melody (kqmsim forgedbythegoldenmelody.go): from the start of the fight,
    // off the field too, a Harmonic Movement every 10 s in turn (ATK, EM, Stellar Glimmer DMG; its
    // `buff_type` 0); the wielder's Stellar-Conduct or Stellar Swirl adds a 12 s Contrapuntal copy
    // of the one playing, once per 12 s (its clock). (The 10 s turns are not hitlag-extended.)
    weapon: 'ForgedByTheGoldenMelody',
    custom: ({ members, holds, window, ready }) => {
      const movement = ['ForgedByTheGoldenMelody', 'movement']
      const contra = ['ForgedByTheGoldenMelody', 'contra']
      const holders = (): CharacterKey[] => members.filter(holds)
      /** The sheet's state of the Harmonic Movement playing at `t` */
      const playing = (t: number) => `${(Math.floor(t / 600) % 3) + 1}`
      return {
        declare: () => {
          for (const k of holders()) {
            window(k, movement, '1', 0, 0)
            window(k, contra, '1', 0, 0)
          }
        },
        onHit: (ctx, hit) => {
          const k = hit.characterKey
          if (!holds(k) || !stellarReaction(hit)) return
          if (
            !ready(`ForgedByTheGoldenMelody.${k}`, ctx.characterFrame(k), 720)
          )
            return
          ctx.buff(k, contra, playing(hit.t), 1, 720, {
            recipient: k,
            hitlag: 'recipient',
          })
        },
        end: (t) => {
          for (const k of holders())
            for (let start = 0; start < t; start += 600)
              window(
                k,
                movement,
                playing(start),
                start,
                Math.min(t, start + 600)
              )
        },
      }
    },
  },
  {
    // Prototype Archaic (kqmsim prototype.go): the wielder's Normal or Charged hit on the field has
    // a 50% chance (gathered as credit) to deal 240–480% ATK Physical DMG 1 frame later; a proc
    // starts its 15 s cooldown
    weapon: 'PrototypeArchaic',
    procs: [
      {
        node: 'dmg',
        label: 'Prototype Archaic',
        on: [{ kind: 'hit', tags: ['normal', 'charged'], field: 'on' }],
        chance: 0.5,
        icd: 900,
        delay: 1,
      },
    ],
  },
]
