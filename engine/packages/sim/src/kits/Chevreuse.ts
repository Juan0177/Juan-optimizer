import { getCharEle } from '@genshin-optimizer/gi/stats'
import type { ActionResult, SimContext } from '../types'
import { defineKit } from '../types'
import {
  enemyHitlag,
  flatEnergy,
  GCSIM,
  type NormalHit,
  normalString,
  particleMarker,
  SHORTEST_HOLD,
  templateJump,
} from './common'

/* Adapted from gcsim (https://github.com/genshinsim/gcsim, AGPLv3), internal/characters/chevreuse, main as of 2026-11-10. */

const chevreuseNormals: NormalHit[] = [
  {
    hitmarks: [11],
    hitlag: [8],
    toNormal: 23,
    toCharged: 27,
    toAbil: 11,
    frames: 33,
  },
  {
    hitmarks: [12],
    hitlag: [8],
    toNormal: 26,
    toCharged: 28,
    toAbil: 12,
    frames: 33,
  },
  {
    hitmarks: [15, 25],
    hitlag: [0, 8],
    toNormal: 33,
    toCharged: 36,
    toAbil: 25,
    frames: 46,
  },
  {
    hitmarks: [33],
    hitlag: [10],
    toNormal: 64,
    toCharged: 67,
    toAbil: 33,
    frames: 67,
  },
]

/** The sheet's node for each hit of each normal attack (N3 has two hits) */
const normalNodes = [['0'], ['1'], ['2', '3'], ['4']]

interface ChevreuseState {
  /** Surging Blade's internal cooldown ends (frame) */
  bladeIcdEnd: number
  /** Her particles' internal cooldown ends (frame) */
  particleIcdEnd: number
  /** C2's internal cooldown ends (frame) */
  c2IcdEnd: number
  /** C1's Energy cooldown ends (Chevreuse's clock) */
  c1Ready: number
  /** C4: a Hold E has no cooldown until this frame, for `c4Shots` more casts */
  c4Until: number
  c4Shots: number
  healChain: boolean
  healEnd: number
  healId: number
  teamHealQueued: boolean
  ball: boolean
}

const c6Stack = (ctx: SimContext) =>
  ctx.buff('Chevreuse', ['Chevreuse', 'c6AfterHealStacks'], '1', 0, 8 * 60, {
    recipient: ctx.onField,
    hitlag: 'recipient',
  })

function startHealing(ctx: SimContext, s: ChevreuseState, c6: boolean) {
  const running = s.healChain && ctx.now <= s.healEnd
  s.healEnd = ctx.now + 12 * 60 + 1
  if (c6 && !s.teamHealQueued) {
    s.teamHealQueued = true
    ctx.at(12 * 60, (c) => {
      s.teamHealQueued = false
      for (const recipient of c.members)
        c.buff('Chevreuse', ['Chevreuse', 'c6AfterHealStacks'], '1', 0, 480, {
          recipient,
          hitlag: 'recipient',
        })
      c.hit(0, {
        path: ['_heal', 'constellation6', 'heal'],
        tag: 'other',
        element: 'pyro',
        healTargets: [...c.members],
        label: 'In Pursuit of Ending Evil (C6, Heal)',
      })
    })
  }
  if (running) return
  s.healChain = true
  const id = ++s.healId
  const tick = (c: SimContext) => {
    if (id !== s.healId) return
    if (c.now > s.healEnd) {
      s.healChain = false
      return
    }
    c.hit(0, {
      path: ['_heal', 'skill', 'heal'],
      tag: 'other',
      element: 'pyro',
      healTargets: [c.onField],
      label: 'Short-Range Rapid Interdiction Fire (Heal)',
    })
    if (c6) c6Stack(c)
    c.at(2 * 60, tick)
  }
  ctx.at(2 * 60, tick)
}

export const kit = defineKit({
  characterKey: 'Chevreuse',
  element: 'pyro',
  source: `${GCSIM}/chevreuse`,
  skillLetGo: () => SHORTEST_HOLD,
  init: (): ChevreuseState => ({
    bladeIcdEnd: -1,
    particleIcdEnd: -1,
    c2IcdEnd: -1,
    c1Ready: -1,
    c4Until: -1,
    c4Shots: 0,
    healChain: false,
    healEnd: -1,
    healId: 0,
    teamHealQueued: false,
    ball: false,
  }),
  // (not c6AfterHealStacks: a lasting '' state overlaps its heal windows, so they never count up)
  onStart(ctx) {
    for (const condition of ['a1AfterOverload', 'a4AfterBall'])
      ctx.state('Chevreuse', ['Chevreuse', condition], '')
  },
  simOnlyBuffs: () => [
    ['Chevreuse', 'a1AfterOverload'],
    ['Chevreuse', 'a4AfterBall'],
    ['Chevreuse', 'c6AfterHealStacks'],
  ],
  act(ctx, s: ChevreuseState, action, previous) {
    const c = ctx.constellation('Chevreuse')
    switch (action.kind) {
      case 'normal':
        return normalString(
          chevreuseNormals,
          action.count ?? 1,
          (i, d, j) =>
            ctx.hit(d, {
              path: ['normal', normalNodes[i][j]],
              tag: 'normal',
              element: 'physical',
              applies: true,
              icd: 'normal',
              label: `N${i + 1}${j ? ` (hit ${j + 1})` : ''}`,
            }),
          ctx
        )
      case 'charged':
        ctx.hit(27, {
          path: ['charged', 'dmg'],
          tag: 'charged',
          element: 'physical',
          applies: true,
          icd: 'ExtraAttack',
          icdGroup: 'PoleExtraAttack',
          label: 'Charged Attack',
        })
        enemyHitlag(ctx, 27)
        return {
          frames: 65,
          framesInto: {
            normal: 58,
            charged: 65,
            skill: 58,
            burst: 58,
            dash: 27,
            jump: 27,
            swap: 57,
          },
        }
      case 'skill': {
        const hold = !!action.hold
        const overcharged = hold && s.ball
        if (overcharged) s.ball = false
        // Hold at its shortest (gcsim hold=1): hitmark 19f, cooldown from 13f
        const hitmark = hold ? 19 : 25
        const cdDelay = hold ? 13 : 18
        ctx.hit(hitmark, {
          path: [
            'skill',
            overcharged ? 'ballDmg' : hold ? 'holdDmg' : 'pressDmg',
          ],
          ...(overcharged && { blunt: true, poiseDamage: 125 }),
          tag: 'skill',
          element: 'pyro',
          applies: true,
          icd: 'none',
          label: hold
            ? 'Short-Range Rapid Interdiction Fire (hold)'
            : 'Short-Range Rapid Interdiction Fire',
        })
        // (its ATK% is her Max HP when she fires: the game computes it then, as gcsim's a4 does)
        if (overcharged)
          ctx.buff(
            'Chevreuse',
            ['Chevreuse', 'a4AfterBall'],
            'on',
            cdDelay,
            1800,
            {
              hitlag: 'recipient',
              snapshot: [
                {
                  stat: 'atk_',
                  path: ['display', 'passive2', 'a4AfterBall_atk_'],
                  recipients: ctx.members.filter((m) =>
                    ['pyro', 'electro'].includes(getCharEle(m))
                  ),
                },
              ],
            }
          )
        // her particles (4) on a hit, once per 10 s on world time: a C4 free Hold's too (kqmsim)
        if (ctx.now + hitmark >= s.particleIcdEnd) {
          s.particleIcdEnd = ctx.now + hitmark + 10 * 60
          particleMarker(ctx, hitmark, 'Chevreuse particles')
        }
        // Surging Blade (Durability 0, 34f / 36f after the hit): on the first E hit of every 10 s
        if (ctx.now + hitmark >= s.bladeIcdEnd) {
          s.bladeIcdEnd = ctx.now + hitmark + 10 * 60
          ctx.hit(hitmark + (hold ? 36 : 34), {
            path: ['skill', 'bladeDmg'],
            tag: 'skill',
            element: 'pyro',
            applies: false,
            icd: 'none',
            label: 'Surging Blade',
          })
        }
        // C2: a Hold E hit sets off two chain explosions 0.6-1 s later (0.8 s used), every 10 s
        if (hold && c >= 2 && ctx.now + hitmark >= s.c2IcdEnd) {
          s.c2IcdEnd = ctx.now + hitmark + 10 * 60
          for (let b = 0; b < 2; b++)
            ctx.hit(hitmark + 48, {
              path: ['constellation2', 'dmg'],
              blunt: true,
              poiseDamage: 25,
              tag: 'skill',
              element: 'pyro',
              applies: true,
              icd: 'ElementalArt',
              label: 'Sniper Induced Explosion (C2)',
            })
        }
        // the healing starts at the cooldown's start (C6: it stacks Pyro/Electro DMG)
        ctx.at(cdDelay, (c2) => startHealing(c2, s, c >= 6))
        // C4: after a Ring of Bursting Grenades, the Hold E has no cooldown (2 casts, 6 s)
        const noCooldown = hold && s.c4Until > ctx.now
        if (noCooldown) {
          s.c4Shots--
          if (s.c4Shots <= 0) s.c4Until = -1
        }
        const result: ActionResult = hold
          ? {
              frames: 26,
              framesInto: {
                normal: 25,
                charged: 26,
                skill: 26,
                burst: 26,
                dash: 21,
                jump: 23,
                swap: 23,
                walk: 24,
              },
            }
          : {
              frames: 31,
              framesInto: {
                normal: 31,
                charged: 31,
                skill: 31,
                burst: 31,
                dash: 23,
                jump: 25,
                swap: 24,
                walk: 24,
              },
            }
        if (!noCooldown)
          result.cooldown = { key: 'skill', frames: 15 * 60, delay: cdDelay }
        return result
      }
      case 'burst': {
        ctx.hit(59, {
          path: ['burst', 'grenadeDmg'],
          blunt: true,
          poiseDamage: 100,
          tag: 'burst',
          element: 'pyro',
          applies: true,
          durability: 50,
          icd: 'none',
          label: 'Explosive Grenade',
          snapshotDelay: 43,
        })
        // 8 shells in 5 groups, exploding 24-60 frames after the grenade's hit
        const groups: [delay: number, count: number][] = [
          [24, 1],
          [33, 2],
          [42, 2],
          [51, 2],
          [60, 1],
        ]
        for (const [delay, count] of groups)
          for (let j = 0; j < count; j++)
            ctx.hit(59 + delay, {
              path: ['burst', 'shellDmg'],
              blunt: true,
              poiseDamage: 25,
              tag: 'burst',
              element: 'pyro',
              applies: true,
              icd: 'ChevreuseBurstMines',
              label: 'Secondary Explosive Shell',
              snapshotDelay: 43,
            })
        if (c >= 4) {
          s.c4Until = ctx.now + 6 * 60
          s.c4Shots = 2
        }
        return {
          cooldown: { key: 'burst', frames: 15 * 60 },
          frames: 61,
          framesInto: {
            normal: 57,
            charged: 61,
            skill: 59,
            burst: 61,
            dash: 57,
            jump: 57,
            swap: 56,
          },
        }
      }
      case 'dash':
        // Girl body: 20f, and 4f into a jump
        return { frames: 20, framesInto: { jump: 4 } }
      case 'jump':
        // Girl body: 34f after a dash, 31f otherwise
        return templateJump('girl', 'polearm', previous, ctx)
      case 'plunge':
        // gcsim has no plunging attack for Chevreuse
        ctx.note(
          'Chevreuse: plunging attacks are not modelled (gcsim has none).'
        )
        return { frames: 30 }
      default:
        return { frames: 30 }
    }
  },
  onHit(ctx, s: ChevreuseState, hit) {
    if (hit.path.join('.') !== '_reaction.overloaded') return
    // C1 (Coordinated Tactics: a Pyro and Electro only party): 6 Energy to the active member when
    // it triggers it, not Chevreuse, once per 10 s
    if (
      ctx.constellation('Chevreuse') >= 1 &&
      ctx.partyCount('pyro') > 0 &&
      ctx.partyCount('electro') > 0 &&
      ctx.partyCount('pyro') + ctx.partyCount('electro') ===
        ctx.members.length &&
      hit.characterKey !== 'Chevreuse' &&
      hit.characterKey === hit.onField &&
      ctx.characterFrame('Chevreuse') >= s.c1Ready
    ) {
      s.c1Ready = ctx.characterFrame('Chevreuse') + 601
      flatEnergy(ctx, 0, 6, 'Chevreuse C1', {
        owner: 'Chevreuse',
        to: hit.characterKey,
      })
    }
    s.ball = true
    ctx.buff('Chevreuse', ['Chevreuse', 'a1AfterOverload'], 'on', 1, 360, {
      hitlag: 'enemy',
    })
  },
})
