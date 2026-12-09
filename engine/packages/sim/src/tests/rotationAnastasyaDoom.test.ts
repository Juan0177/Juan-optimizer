import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { parseRotation } from '../parse'
import { simulateRotation } from '../simulate'

const members: CharacterKey[] = ['Anastasya', 'Mitya']
const run = (text: string, constellation = 0) =>
  simulateRotation({
    rotation: parseRotation(
      text,
      members.map((characterKey) => ({ characterKey, name: characterKey }))
    ),
    members,
    elements: Object.fromEntries(
      members.map((m) => [m, getCharEle(m)])
    ) as never,
    constellations: { Anastasya: constellation, Mitya: 0 },
    repeats: 1,
    keep: 'all',
    reactions: { onHit() {} },
  })
const skills = (sim: ReturnType<typeof run>) =>
  sim.actions
    .filter((a) => a.characterKey === 'Anastasya' && a.text === 'E')
    .map((a) => ({ start: a.start, label: a.variant?.label }))
const filledAt = (sim: ReturnType<typeof run>) =>
  (sim.resources ?? []).find(
    (w) =>
      w.owner === 'Anastasya' && w.name === 'Honor Sealing' && w.value === 120
  )?.start

describe("Anastasya's Palestar Edict: Doom needs the others' Sealing full", () => {
  it('an E from 90 waits for the Sealing to fill, then is Doom', () => {
    const sim = run('Anastasya hE Q N5 E E E')
    // (the N5's last 30 lands 0.65 s into it, after the string ends)
    expect(skills(sim)).toEqual([
      { start: filledAt(sim), label: 'Palestar Edict: Doom 1-Hit' },
      { start: expect.any(Number), label: 'Palestar Edict: Doom 2-Hit' },
      { start: expect.any(Number), label: 'Palestar Edict: Doom 3-Hit' },
    ])
    expect([...(sim.notes ?? [])].join(' ')).toContain(
      'waited for the others’ Sealing to fill'
    )
  })

  it('an E below 90 is a plain tap: the Blessing of Honor ends without Doom, and says so', () => {
    const sim = run('Anastasya hE Q E')
    expect(skills(sim)).toEqual([{ start: 915, label: undefined }])
    expect(filledAt(sim)).toBeUndefined()
    expect(
      sim.hits.some((h) => h.label.startsWith('Palestar Edict: Doom'))
    ).toBe(false)
    expect([...(sim.notes ?? [])].join(' ')).toContain('is a plain tap')
  })

  it('a Sealing that runs out in 14 s, held from 90, gives no Doom: the E waits for it, then taps', () => {
    const sim = run('Anastasya hE Q N3 E')
    const [e] = skills(sim)
    // (Sealed 100 frames into the Burst at 55; the Descender_Handler's 14 s end at 995)
    expect(e).toEqual({ start: 995, label: undefined })
    expect([...(sim.notes ?? [])].join(' ')).toContain(
      'ran out after 14 s at 119 of 120'
    )
  })

  it('C6: the Honor strike can be used before the Sealing fills', () => {
    const sim = run('Anastasya hE Q E N5', 6)
    expect(skills(sim)).toEqual([
      { start: 163, label: 'Palestar Edict: Doom 3-Hit (C6)' },
    ])
  })
})
