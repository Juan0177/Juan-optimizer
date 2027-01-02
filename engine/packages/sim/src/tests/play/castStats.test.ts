import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { rotationAttacks } from '../../rotationAttacks'
import type { KitModel, SimHit } from '../../types'
import { hitsOf, play } from '../kit'

/** Every hit at `path`: how old the stats it uses are, and how long after the cast it lands */
const statAges = (
  text: string,
  key: CharacterKey,
  path: string,
  cons = 0
): [taken: number, lands: number][] => {
  const sim = play(`${key} ${text}`, [key], { cons })
  const cast = sim.actions[0].start
  return hitsOf(sim, key, path).map((h) => [
    Math.round((h.snapshotT ?? h.t) - cast),
    Math.round(h.t - cast),
  ])
}

describe('attacks that keep the stats of their cast', () => {
  // (frames from the cast to the snapshot: kqmsim's log, agreeing with KQM library's snapshot rows)
  it.each<[CharacterKey, string, string, number, number, number?]>([
    ['Albedo', 'E N3 N3', 'skill.dmg', 0, 1],
    ['Albedo', 'E N3 N3', 'skill.blossom', 0, 2],
    ['Albedo', 'E Q W200f', 'burst.blossom', 0, 7],
    ['Alhaitham', 'Q W220f', 'burst.instanceDmg', 67, 4],
    ['Baizhu', 'E W120f', 'skill.dmg', 0, 3],
    ['Barbara', 'E W90f', 'skill.dmg', 5, 2],
    ['Charlotte', 'Q W260f', 'burst.skillDmg', 0, 1],
    ['Charlotte', 'Q W260f', 'burst.kameraDmg', 0, 8],
    ['Chevreuse', 'Q W130f', 'burst.grenadeDmg', 43, 1],
    ['Chevreuse', 'Q W130f', 'burst.shellDmg', 43, 8],
    ['Collei', 'Q W600f', 'burst.leapDmg', 25, 11],
    ['Diluc', 'Q W210f', 'burst.dotDmg', 100, 3],
    ['Diona', 'E W60f', 'skill.skillDmg', 0, 2],
    ['Diona', 'Q W800f', 'burst.fieldDmg', 0, 6],
    ['Ganyu', 'E W400f', 'skill.dmg', 0, 2],
    ['Ganyu', 'CA W60f', 'charged.frostflakeBloom', 103, 1],
    ['Kaeya', 'Q W600f', 'burst.dmg', 0, 13],
    ['KamisatoAyato', 'Q W1200f', 'burst.dmg', 101, 1],
    ['Mona', 'E W400f', 'skill.dot', 0, 4],
    ['Mona', 'E W400f', 'skill.dmg', 0, 1],
    ['Shenhe', 'Q W800f', 'burst.dot', 46, 12],
    ['Sigewinne', 'E W600f', 'skill.dmg', 0, 5],
    ['Tighnari', 'Q W200f', 'burst.primaryDmg', 77, 6],
    ['Yaoyao', 'E W700f', 'skill.dmg', 63, 10],
  ])('%s %s: %s', (key, text, path, taken, least, cons) => {
    const hits = statAges(text, key, path, cons)
    expect(hits.length).toBeGreaterThanOrEqual(least)
    expect(hits.map(([t]) => t)).toEqual(hits.map(() => taken))
    for (const [, lands] of hits) expect(lands).toBeGreaterThan(taken)
  })

  it("gives a hat's strike the stats Lyney had as it appeared", () => {
    const sim = play('Lyney CA W30f E W60f', ['Lyney'])
    const [strike] = hitsOf(sim, 'Lyney', 'charged.pyrotechnic')
    const skill = sim.actions.find((a) => a.text === 'E')!
    expect(strike.snapshotT).toBeLessThan(skill.start)
  })
})

describe('an attack that keeps its stats and lands with the same buffs on', () => {
  const kept = (text: string) => {
    const still: KitModel = {
      characterKey: 'Bennett',
      element: 'pyro',
      source: 'test',
      act: () => ({ frames: 1 }),
    }
    const sim = play(text, ['Fischl', 'Bennett'], {
      kits: {
        Bennett: still,
        Fischl: {
          ...still,
          characterKey: 'Fischl',
          element: 'electro',
          act(ctx, _state, action) {
            if (action.kind === 'skill')
              ctx.hit(60, {
                path: ['skill', 'dmg'],
                tag: 'skill',
                element: 'electro',
                label: 'Probe',
                snapshotDelay: 0,
              })
            return { frames: 1 }
          },
        },
      },
    })
    return rotationAttacks(sim).Fischl?.[0].statSnapshots?.map(
      ({ stat, onField }) => `${stat} ${onField}`
    )
  }

  it('has those of its user on the field, gone by then or not: some buffs are for the active member alone', () => {
    expect(kept('Fischl E W2')).toBeUndefined()
    expect(kept('Fischl E -> Bennett W2')).toContain('atk Fischl')
  })
})

describe('Elemental Mastery of a reaction on an attack that keeps its stats', () => {
  /** The stats frozen at the cast (frame 0), for a hit at 60 with an EM buff from 30 on */
  const frozen = (reaction: SimHit['reaction']) => {
    const sim = play('Fischl E W2', ['Fischl'], {
      kits: {
        Fischl: {
          characterKey: 'Fischl',
          element: 'electro',
          source: 'test',
          act(ctx, _state, action) {
            if (action.kind === 'skill') {
              ctx.hit(60, {
                path: ['skill', 'dmg'],
                tag: 'skill',
                element: 'electro',
                label: 'Probe',
                snapshotDelay: 0,
              })
              ctx.buff('team', ['Nahida', 'a1ActiveInBurst'], 'on', 30, 300)
            }
            return { frames: 1 }
          },
        },
      },
      reactions: {
        onHit(_ctx, hit) {
          hit.reaction = reaction
        },
      },
    })
    return (
      rotationAttacks(sim).Fischl?.[0].statSnapshots?.map((s) => s.stat) ?? []
    )
  }

  it('Aggravate and Spread use what it is as the attack lands', () => {
    expect(frozen('aggravate')).toContain('atk')
    expect(frozen('aggravate')).not.toContain('eleMas')
    expect(frozen('spread')).not.toContain('eleMas')
  })
  it('Vaporize and Melt what it was at the cast', () => {
    expect(frozen('vaporize')).toContain('eleMas')
    expect(frozen('melt')).toContain('eleMas')
  })
})
