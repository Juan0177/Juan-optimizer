import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { parseRotation } from '../../parse'
import { simulateRotation } from '../../simulate'

const members: CharacterKey[] = ['Bennett', 'Xiangling']
const play = (
  energyWaits?: Partial<Record<CharacterKey, number[]>>,
  energySkills?: Partial<Record<CharacterKey, number[]>>
) =>
  simulateRotation({
    rotation: parseRotation(
      'Bennett E Q Xiangling Q E',
      members.map((characterKey) => ({ characterKey, name: characterKey }))
    ),
    members,
    constellations: {},
    elements: Object.fromEntries(
      members.map((m) => [m, getCharEle(m)])
    ) as never,
    repeats: 2,
    keep: 'all',
    energyWaits,
    energySkills,
  })

describe('Bursts waiting for their Energy', () => {
  it('waits before the Burst named by its place, and the rest of the rotation after it', () => {
    const plain = play()
    const waited = play({ Xiangling: [undefined as never, 90] })
    const bursts = (sim: ReturnType<typeof play>) =>
      sim.actions
        .filter((a) => a.characterKey === 'Xiangling' && a.text === 'Q')
        .map((a) => a.start)
    expect(bursts(waited)[0]).toBe(bursts(plain)[0])
    expect(bursts(waited)[1] - bursts(plain)[1]).toBe(90)
    expect(waited.frames - plain.frames).toBe(90)
    const span = waited.stallSpans?.find((w) => w.energy)
    expect(span).toMatchObject({
      label: 'Xiangling Q',
      frames: 90,
      energy: true,
    })
  })

  it('plays as before without any', () => {
    expect(play({}).actions).toEqual(play().actions)
    expect(play(undefined, {}).actions).toEqual(play().actions)
  })

  it('has the member use its Skill again first, once it is ready, when none is on its way', () => {
    // (a player report: Alyosha's first Q from 0 Energy stood idle 30 s; a player uses E again)
    const plain = play()
    const again = play(
      { Xiangling: [undefined as never, 30] },
      {
        Xiangling: [undefined as never, 1],
      }
    )
    const of = (sim: ReturnType<typeof play>, text: string) =>
      sim.actions.filter(
        (a) => a.characterKey === 'Xiangling' && a.text === text
      )
    const [, burst] = of(again, 'Q')
    const extra = of(again, 'E').filter((a) => a.index === undefined)
    expect(extra).toHaveLength(1)
    // (marked, so the timeline names it a Skill used again, not an automatic entry)
    expect(extra[0].energySkill).toBe(true)
    expect(of(again, 'E').filter((a) => a.energySkill)).toHaveLength(1)
    expect(of(again, 'E')).toHaveLength(of(plain, 'E').length + 1)
    // (after the Skill's 12 s cooldown from the 1st rotation's E, then the Burst, then its wait)
    const [firstE] = of(again, 'E')
    expect(extra[0].start - firstE.start).toBeGreaterThanOrEqual(12 * 60)
    expect(burst.start).toBeGreaterThan(extra[0].start)
    expect(burst.start - extra[0].start).toBeLessThan(extra[0].frames + 30 + 2)
    expect(again.notes).toContain(
      'Xiangling used E again while Q waited for Energy.'
    )
  })

  it('uses the Skill again as written: a held one held again (a player report)', () => {
    // (Anastasya's tapped E ends her Blessing of Honor: her Q then wasn't The Evernight Yields to
    // Dawn, and her E's after it weren't Doom, each waiting on the Skill's cooldown)
    const team: CharacterKey[] = ['Anastasya', 'Bennett']
    const sim = simulateRotation({
      rotation: parseRotation(
        'Anastasya hE N3 Q N5 E N3 E N3 E -> Bennett E Q',
        team.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members: team,
      constellations: {},
      elements: Object.fromEntries(
        team.map((m) => [m, getCharEle(m)])
      ) as never,
      repeats: 2,
      keep: 'all',
      energySkills: { Anastasya: [undefined as never, 1] },
    })
    const ana = sim.actions.filter((a) => a.characterKey === 'Anastasya')
    const extra = ana.filter((a) => a.energySkill)
    expect(extra.map((a) => a.text)).toEqual(['hE'])
    const after = ana.slice(ana.indexOf(extra[0]) + 1)
    expect(after[0].variant?.key).toBe('honor')
    expect(after.slice(1).filter((a) => a.text === 'E').length).toBe(3)
    expect(
      after.filter((a) => a.text === 'E').every((a) => a.variant?.key)
    ).toBe(true)
  })
})
