/**
 * gcsim action params the writer plays as gcsim does: Alhaitham's low_plunge[short=1] (his plunge
 * after the held Skill, 20 frames short)
 */
import { describe, expect, it } from 'vitest'
import { gcsimRotation } from '../../gcsimRotation'
import { parseRotation } from '../../parse'
import { names, play } from '../kit'

describe('gcsim params', () => {
  it('"LP[short]": Alhaitham\'s plunge after his held Skill, its hit and cancels 20 frames earlier', () => {
    const plunge = (text: string) => {
      const sim = play(text, ['Alhaitham'], { repeats: 1 })
      const p = sim.actions.find((a) => a.text.startsWith('LP'))!
      const hit = sim.hits.find((h) => h.tag === 'plunge')!
      return { hit: hit.t - p.start, frames: p.frames }
    }
    const long = plunge('Alhaitham hE LP N1')
    const short = plunge('Alhaitham hE LP[short] N1')
    expect(long.hit - short.hit).toBe(20)
    expect(long.frames - short.frames).toBe(20)
    // (the import writes it; another member's plunge has no short form)
    const team = names(['Alhaitham', 'Xiao'])
    expect(
      gcsimRotation('alhaitham skill[hold=1], low_plunge[short=1];', team)
        .rotation
    ).toBe('Alhaitham hE LP[short]')
    expect(parseRotation('Xiao LP[short]', team).warnings[0]).toMatch(
      /only Alhaitham's low plunge/
    )
  })

  it('"hE[short]": Kirara\'s short hold, one parcel then the kick at 48 frames (its pause 10) and an 8.2 s cooldown', () => {
    const sim = play('Kirara hE[short] N1', ['Kirara'], { repeats: 1 })
    const own = sim.hits.filter(
      (h) => h.characterKey === 'Kirara' && h.tag === 'skill'
    )
    expect(own.map((h) => h.label)).toEqual([
      'Urgent Neko Parcel',
      'Flipclaw Strike',
    ])
    expect(own.map((h) => h.t)).toEqual([17, 48])
    expect(sim.actions.find((a) => a.text.startsWith('hE'))!.frames).toBe(
      72 + 10
    )
    const team = names(['Kirara'])
    expect(gcsimRotation('kirara skill[short_hold=1];', team).rotation).toBe(
      'Kirara hE[short]'
    )
    expect(gcsimRotation('kirara skill[short_hold=1];', team).notes).toEqual([])
  })

  describe('Crystallize shards: "PU" (gcsim\'s pick_up_crystallize)', () => {
    const shields = (sim: ReturnType<typeof play>) =>
      sim.hits.filter((h) => h.label === 'Crystallize shield').length
    const team: Parameters<typeof play>[1] = ['Xiangling', 'Zhongli']

    it('reads "PU" and "PU[pyro]" as a pickup by the member on the field, taking no time', () => {
      const members = names(team)
      const [step] = parseRotation('Zhongli E PU PU[pyro]', members).steps
      expect(step.actions.map((a) => [a.kind, a.shard, a.count])).toEqual([
        ['skill', undefined, undefined],
        ['wait', 'any', 0],
        ['wait', 'pyro', 0],
      ])
      expect(parseRotation('Zhongli PU[geo]', members).warnings[0]).toMatch(
        /"geo" is not an action/
      )
    })

    it('without "PU": picked up as a player would (a dash); with one: only where it says', () => {
      // (Zhongli's Skill on Xiangling's Pyro: a shard, pickable 54 frames after the reaction)
      const auto = play('Xiangling E W2 -> Zhongli E W1 D', team, {
        repeats: 1,
      })
      expect(shields(auto)).toBe(1)
      const noPickup = play('Xiangling E W2 -> Zhongli E W1 D PU[cryo]', team, {
        repeats: 1,
      })
      expect(shields(noPickup)).toBe(0)
      const picked = play('Xiangling E W2 -> Zhongli E W1 PU D', team, {
        repeats: 1,
      })
      expect(shields(picked)).toBe(1)
      // (too early: not pickable yet, and nothing picks it up afterwards)
      const early = play('Xiangling E W2 -> Zhongli E PU D W1', team, {
        repeats: 1,
      })
      expect(shields(early)).toBe(0)
    })

    it('the import writes it', () => {
      const members = names(team)
      const r = gcsimRotation(
        'zhongli skill; pick_up_crystallize("any"); xiangling skill; pick_up_crystallize("pyro");',
        members
      )
      expect(r.rotation).toMatch(/^Zhongli E PU -> Xiangling E PU\[pyro\]/)
      expect(r.notes).toEqual([])
    })
  })
})
