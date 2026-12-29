/**
 * Archaic Petra, 4 pieces: the wearer picks up a Crystallize shard itself, which takes a dash (KQM's
 * sims write "dash; pick_up_crystallize"). A shard can be picked up 54 frames after its reaction.
 */
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import type { KitModel, SimContext } from '../../types'
import { hitsOf, type PlayOptions, play } from '../kit'

const members: CharacterKey[] = ['Ningguang', 'Bennett']
const shard = (c: SimContext) =>
  c.hit(0, {
    tag: 'other',
    label: 'mark',
    element: 'hydro',
    path: ['_reaction', 'crystallize'],
  })
// (N1: a Hydro shard; every action takes 20 frames)
const kit = (characterKey: CharacterKey): KitModel => ({
  characterKey,
  element: 'geo',
  source: 'test',
  act(c, _s, action) {
    if (action.kind === 'normal') shard(c)
    return { frames: 20 }
  },
})
const PETRA: PlayOptions['gear'] = { Bennett: { sets: { ArchaicPetra: 4 } } }
const run = (text: string, gear: PlayOptions['gear'] = PETRA) => {
  const sim = play(text, members, {
    gear,
    kits: { Ningguang: kit('Ningguang'), Bennett: kit('Bennett') },
  })
  return {
    sim,
    windows: sim.buffWindows
      .filter((w) => w.path[0] === 'ArchaicPetra' && w.end > w.start)
      .map((w) => w.start),
    actions: sim.actions.map((a) => `${a.characterKey[0]}:${a.text}`),
  }
}
const starts = (r: ReturnType<typeof run>, text: string) =>
  r.sim.actions.filter((a) => a.text === text).map((a) => a.start)

describe('Archaic Petra', () => {
  it('takes a dash before the wearer leaves the field, which makes the rotation longer', () => {
    const text = 'Ningguang N1 W1 -> Bennett E W1 -> Ningguang E'
    const none = run(text, {})
    const worn = run(text)
    expect(none.actions).not.toContain('B:D')
    expect(worn.actions.slice(-3)).toEqual(['B:E', 'B:D', 'N:E'])
    expect(worn.windows).toEqual(starts(worn, 'D'))
    const [dash] = worn.sim.actions.filter((a) => a.text === 'D')
    expect(dash).toMatchObject({ shardDash: true, index: undefined })
    expect(worn.sim.frames - none.sim.frames).toBe(dash.frames)
    expect(worn.sim.notes).toContain(
      'Bennett dashes to a Crystallize shard before leaving the field.'
    )
  })

  it('costs nothing while the next swap is on cooldown anyway', () => {
    const text = 'Ningguang N1 W1 -> Bennett E -> Ningguang E'
    const worn = run(text)
    expect(worn.actions).toContain('B:D')
    expect(worn.sim.frames).toBe(run(text, {}).sim.frames)
  })

  it('takes none as the wearer swaps in, uses something or stands there', () => {
    const { windows, actions } = run('Ningguang N1 W1 -> Bennett E Q W2')
    expect(windows).toEqual([])
    expect(actions).not.toContain('B:D')
  })

  it('takes one on a dash the rotation has, and adds none while its window is fresh', () => {
    const r = run('Ningguang N1 W1 N1 W1 -> Bennett D E -> Ningguang E')
    expect(starts(r, 'D')).toHaveLength(1)
    expect(r.sim.actions.some((a) => a.shardDash)).toBe(false)
    expect(r.windows).toEqual(starts(r, 'D'))
  })

  it('reaches a shard that lands during the dash', () => {
    // (the shard lands at frame 54; the dash starts at 45)
    const r = run('Ningguang N1 W13f -> Bennett D W1')
    const [dash] = starts(r, 'D')
    expect(dash).toBeLessThan(54)
    expect(r.windows).toEqual([dash + 18])
  })

  it('waits for one about to land, but not for long', () => {
    const near = run('Bennett N1 -> Ningguang E')
    expect(near.actions).toEqual(['B:N1', 'B:D', 'N:E'])
    expect(near.sim.waits?.map((w) => w.text)).toEqual(['W16f'])
    expect(near.windows).toEqual([54])
    const far = run('Ningguang E -> Bennett E -> Ningguang N1')
    expect(far.windows).toEqual([])
    expect(far.actions).not.toContain('B:D')
  })

  it('is picked up only where the rotation says with PU in it', () => {
    const r = run('Ningguang N1 W1 -> Bennett E PU D -> Ningguang E')
    expect(starts(r, 'D')).toHaveLength(1)
    expect(r.windows).toEqual(starts(r, 'D'))
    const later = run('Ningguang N1 W1 -> Bennett E -> Ningguang N1 PU')
    expect(later.windows).toEqual([])
    expect(later.actions).not.toContain('B:D')
  })

  it("only tried, opens the wearer's window and leaves the play as it is", () => {
    const text = 'Ningguang N1 W1 -> Bennett E -> Ningguang E'
    const none = run(text, {})
    const tried = run(text, {
      Bennett: { candidates: { sets: ['ArchaicPetra'] } },
    })
    expect(tried.windows).toHaveLength(1)
    expect(tried.actions).toEqual(none.actions)
    expect(tried.sim.frames).toBe(none.sim.frames)
    expect(hitsOf(tried.sim, 'Bennett')).toEqual(hitsOf(none.sim, 'Bennett'))
  })
})
