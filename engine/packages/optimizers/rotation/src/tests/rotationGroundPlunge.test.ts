import { parseRotation, simulateRotation } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import type { RotationScore } from '../rotationCandidate'
import { searchWith } from './searchWith'

/** What the search plays, worth the main DPS' plunges and Bursts a second, less for other actions */
const plunger =
  (members: { characterKey: CharacterKey; name: string }[]) =>
  ({ text }: { text: string }): RotationScore => {
    const keys = members.map((m) => m.characterKey)
    const sim = simulateRotation({
      rotation: parseRotation(text, members),
      members: keys,
      elements: Object.fromEntries(keys.map((k) => [k, getCharEle(k)])),
      constellations: { [keys[0]]: 6 },
      repeats: 1,
      keep: 'all',
    })
    const own = sim.hits.filter(
      (h) => h.characterKey === keys[0] && h.path[0] !== '_marker'
    )
    const hits = own.filter((h) => h.tag === 'plunge' || h.tag === 'burst')
    const time = sim.frames / 60
    return {
      dps: (100 * hits.length - 20 * own.length) / Math.max(1, time),
      time,
      er: {},
      warnings: sim.warnings,
    }
  }

/** A plunge written with nothing before it that takes its member into the air */
const grounded = (
  { text }: { text: string },
  members: { characterKey: CharacterKey; name: string }[]
) => {
  const [{ characterKey }] = members
  return parseRotation(text, members)
    .steps.filter((s) => s.characterKey === characterKey)
    .some(({ actions }) =>
      actions.some((action, i) => {
        if (action.kind !== 'plunge') return false
        const [last, before] = [actions[i - 1], actions[i - 2]]
        switch (characterKey) {
          case 'Varesa':
            // (a Normal Attack after a Rush is a Charged one: her Follow-Up Strike)
            return !(
              last?.kind === 'charged' ||
              (last?.kind === 'normal' &&
                last.count === 1 &&
                before?.kind === 'skill')
            )
          case 'Xiao':
            return last?.kind !== 'jump'
          default:
            return last?.kind !== 'skill'
        }
      })
    )
}

describe('a search with a member that plunges', () => {
  it.each<[string, CharacterKey[], string]>([
    [
      'Varesa, from her Charged Attacks',
      ['Varesa', 'Iansan'],
      'Iansan E Q -> Varesa E 5[CA P Q] -> Iansan',
    ],
    [
      'Gaming, from his Skill',
      ['Gaming', 'Bennett'],
      'Bennett E Q -> Gaming Q 3[E P N2] -> Bennett',
    ],
    [
      'Xiao, from his jumps',
      ['Xiao', 'Faruzan'],
      'Faruzan E Q -> Xiao E E Q J HP J HP J HP J HP -> Faruzan',
    ],
  ])('offers no plunge from the ground: %s', async (_, keys, start) => {
    const members = keys.map((characterKey) => ({
      characterKey,
      name: characterKey,
    }))
    const score = plunger(members)
    const { best, plays } = await searchWith(score, {
      job: { members, main: keys[0], starts: [start] },
    })
    expect(best.length).toBeGreaterThan(0)
    expect(best.filter((c) => grounded(c, members)).map((c) => c.text)).toEqual(
      []
    )
    // (next to none are even played: that would take time from the others)
    const tried = plays.filter((p) => grounded(p, members))
    expect(tried.length).toBeLessThan(plays.length / 50)
  })
})
