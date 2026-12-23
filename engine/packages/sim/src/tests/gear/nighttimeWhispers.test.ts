/**
 * Nighttime Whispers in the Echoing Woods, 4 pieces (the game files' values): Geo DMG for 10 s
 * after the wearer's Skill, more while the wearer is on the field under a Crystallize shield or
 * near a Moondrift, and until 1 s after that ends.
 */
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import type { KitModel, SimContext } from '../../types'
import { type PlayOptions, play } from '../kit'

const SET = 'NighttimeWhispersInTheEchoingWoods'
const members: CharacterKey[] = ['Navia', 'Bennett']
const other = { tag: 'other', element: 'physical', label: 'mark' } as const
const shield = (c: SimContext) =>
  c.hit(0, { ...other, path: ['_marker', 'shield', '906', '', 'crystallize'] })
const shard = (c: SimContext) =>
  c.hit(0, {
    ...other,
    element: 'hydro',
    path: ['_reaction', 'crystallize'],
  })
// (Q: a Crystallize shield; N1: a Hydro shard; both and the Skill take 20 frames)
const kit = (characterKey: CharacterKey): KitModel => ({
  characterKey,
  element: 'geo',
  source: 'test',
  act(c, _s, action) {
    if (action.kind === 'burst') shield(c)
    if (action.kind === 'normal') shard(c)
    return { frames: 20 }
  },
})
const windows = (
  text: string,
  cond: string,
  gear: PlayOptions['gear'] = { Navia: { sets: { [SET]: 4 } } }
) =>
  play(text, members, {
    gear,
    kits: { Navia: kit('Navia'), Bennett: kit('Bennett') },
  })
    .buffWindows.filter(
      (w) => w.path[0] === SET && w.path[1] === cond && w.end > w.start
    )
    .map((w) => [w.start, w.end])

describe('Nighttime Whispers in the Echoing Woods', () => {
  it('for 10 s after the Skill, never without one', () => {
    expect(windows('Navia E W15', 'afterSkill')).toEqual([[0, 600]])
    expect(windows('Navia W15', 'afterSkill')).toEqual([])
    expect(windows('Navia E W15', 'crystallize')).toEqual([])
  })

  it('more under a Crystallize shield, and for 1 s after it', () => {
    expect(windows('Navia E Q W20', 'crystallize')).toEqual([[20, 986]])
  })

  it('until 1 s after the wearer leaves the field, again once back under the shield', () => {
    // (12 frames each swap)
    expect(
      windows('Navia E Q -> Bennett W2 -> Navia W20', 'crystallize')
    ).toEqual([
      [20, 112],
      [184, 986],
    ])
  })

  it('picks up a shard on the field when it has no shield, as a build that may get the set does', () => {
    const worn = windows('Navia N1 W20', 'crystallize')
    expect(worn).toEqual([[54, 54 + 906 + 60]])
    expect(
      windows('Navia N1 W20', 'crystallize', {
        Navia: { candidates: { sets: [SET] } },
      })
    ).toEqual(worn)
    // (written "PU": shards are picked up only there)
    expect(windows('Navia N1 W1 PU W20', 'crystallize')).toEqual([
      [80, 80 + 906 + 60],
    ])
  })

  it('near the Moondrifts of a Lunar-Crystallize team', () => {
    const sim = play(
      'Columbina E -> Zibai E 2[N4] W3',
      ['Columbina', 'Zibai', 'Illuga', 'Linnea'],
      { gear: { Zibai: { sets: { [SET]: 4 } } } }
    )
    const drift = sim.hits.find((h) => h.path[1] === 'lunarCrystallize')
    expect(drift).toBeDefined()
    expect(
      sim.buffWindows.some(
        (w) => w.path[0] === SET && w.path[1] === 'crystallize' && w.end > 0
      )
    ).toBe(true)
  })
})
