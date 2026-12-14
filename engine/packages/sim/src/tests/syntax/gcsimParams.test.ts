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

  it('"hE[short]": Kirara\'s short hold, one parcel then the kick at 48 frames and an 8.2 s cooldown', () => {
    const sim = play('Kirara hE[short] N1', ['Kirara'], { repeats: 1 })
    const own = sim.hits.filter(
      (h) => h.characterKey === 'Kirara' && h.tag === 'skill'
    )
    expect(own.map((h) => h.label)).toEqual([
      'Urgent Neko Parcel',
      'Flipclaw Strike',
    ])
    expect(own.map((h) => h.t)).toEqual([17, 48])
    expect(sim.actions.find((a) => a.text.startsWith('hE'))!.frames).toBe(72)
    const team = names(['Kirara'])
    expect(gcsimRotation('kirara skill[short_hold=1];', team).rotation).toBe(
      'Kirara hE[short]'
    )
    expect(gcsimRotation('kirara skill[short_hold=1];', team).notes).toEqual([])
  })
})
