import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { parseRotation } from '../../parse'
import { lastRotation } from '../../rotationAttacks'
import { simulateRotation } from '../../simulate'

describe('a wait typed halfway (a player report: the tab froze while adding a wait)', () => {
  const members: CharacterKey[] = ['Mavuika', 'Citlali', 'Xilonen']
  const play = (text: string) => {
    const rotation = parseRotation(
      text,
      members.map((characterKey) => ({ characterKey, name: characterKey }))
    )
    const sim = simulateRotation({
      rotation,
      members,
      elements: Object.fromEntries(members.map((k) => [k, getCharEle(k)])),
      constellations: {},
      repeats: 4,
      keep: 'last2',
    })
    return { rotation, sim }
  }

  it('skips a wait without a length ("W.", "W..", "W.f") with a warning, and the play ends', () => {
    for (const w of ['W.', 'w.', 'W..', 'W.f', 'w.0.']) {
      const { rotation, sim } = play(
        `Xilonen E N2 -> Citlali E Q ${w} -> Mavuika Q`
      )
      expect(
        rotation.steps.flatMap((s) => s.actions).some((a) => a.kind === 'wait')
      ).toBe(false)
      expect(rotation.warnings.join(' ')).toContain('is not a wait')
      expect(Number.isFinite(sim.frames)).toBe(true)
    }
  })
  it('still reads real waits: W1.5, W.5, W0., W90f', () => {
    const counts = parseRotation('Citlali W1.5 W.5 W0. W90f', [
      { characterKey: 'Citlali', name: 'Citlali' },
    ]).steps[0].actions.map((a) => a.count)
    expect(counts).toEqual([1.5, 0.5, 0, 1.5])
  })
})

/**
 * Waits as a player reads them (user reports): a rotation that starts by waiting for a cooldown
 * left from the one before is shown from its first action, the wait at its end ("Odette EE" alone
 * put her E 13 s in); and Mitya's second tap E, pushed past his 6 s window to switch the Detection
 * Core, says why it waits for the 18 s cooldown.
 */
describe('a wait as the player shows it', () => {
  const play = (
    team: CharacterKey[],
    text: string,
    constellations: Partial<Record<CharacterKey, number>> = {},
    keep: 'last2' | 'all' = 'last2'
  ) =>
    simulateRotation({
      rotation: parseRotation(
        text,
        team.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members: team,
      elements: Object.fromEntries(
        team.map((m) => [m, getCharEle(m)])
      ) as never,
      constellations,
      repeats: 4,
      keep,
    })

  describe('a rotation that starts by waiting', () => {
    const team: CharacterKey[] = ['Mitya', 'Valeriy', 'Odette', 'Anastasya']
    const sim = play(team, 'Odette EE')
    const shown = lastRotation(sim)
    it('is shown from its first action, as long as a counted rotation', () => {
      const first = Math.min(...shown.actions.map((a) => a.start))
      expect(first).toBe(shown.start)
      expect(shown.frames).toBe(sim.frames / 2)
      // (her Skill's cooldown: most of the rotation is the wait, at its end)
      const last = Math.max(...shown.actions.map((a) => a.start + a.frames))
      expect(shown.start + shown.frames - last).toBeGreaterThan(10 * 60)
    })
    it('keeps the same hits as a counted rotation', () => {
      const counted = sim.hits.filter((h) => h.characterKey === 'Odette').length
      expect(
        shown.hits.filter((h) => h.characterKey === 'Odette').length * 2
      ).toBe(counted)
    })
  })

  describe('a rotation that does not wait at its start', () => {
    it('is shown as played', () => {
      const team: CharacterKey[] = [
        'Bennett',
        'Xiangling',
        'Xingqiu',
        'Sucrose',
      ]
      const sim = play(
        team,
        'Bennett E Q -> Xingqiu E Q -> Sucrose E -> Xiangling N3 N3 N3 N3 N3 N3 N3 N3'
      )
      expect(lastRotation(sim).start).toBe(sim.rotationStarts!.at(-1))
    })
  })

  describe("Mitya's second tap E past his switch window", () => {
    const team: CharacterKey[] = ['Mitya', 'Odette', 'Sucrose', 'Valeriy']
    it('notes that it is a new Skill when it has to wait', () => {
      const sim = play(
        team,
        'Mitya tE -> Odette EE -> Valeriy Q -> Sucrose N1ED -> Mitya tE CA Q CA -> Sucrose E D Q -> Valeriy CA E -> Mitya CA',
        { Valeriy: 6 }
      )
      expect(
        sim.notes.some((n) => n.includes('switching the Detection Core'))
      ).toBe(true)
    })
    it('says nothing when the rotation has one tap E', () => {
      const sim = play(team, 'Mitya tE CA CA -> Odette EE -> Mitya CA')
      expect(
        sim.notes.some((n) => n.includes('switching the Detection Core'))
      ).toBe(false)
    })
  })

  describe("Sucrose's C1 second Skill charge (player report)", () => {
    const team: CharacterKey[] = ['Sandrone', 'Odette', 'Vodyanitsa', 'Sucrose']
    const text =
      'Sucrose N1 E D -> Odette E E -> Vodyanitsa E -> Sandrone CA E Q -> Sucrose N1 E D Q -> Sandrone 2[CA E]'
    const skills = (sim: ReturnType<typeof play>) =>
      sim.actions
        .filter((a) => a.characterKey === 'Sucrose' && a.text === 'E')
        .map((a) => a.start)
    it('casts E twice back to back at C1, not at C0', () => {
      const [c0First, c0Second] = skills(
        play(team, 'Sucrose E E', { Sucrose: 0 }, 'all')
      )
      const [c1First, c1Second] = skills(
        play(team, 'Sucrose E E', { Sucrose: 1 }, 'all')
      )
      expect(c0Second - c0First).toBeGreaterThan(14 * 60)
      expect(c1Second - c1First).toBeLessThan(60)
    })
    it('says why the Steady DPS rotations wait once both charges are spent', () => {
      const sim = play(team, text, { Sucrose: 6 })
      expect(sim.notes.some((n) => n.includes('come back one at a time'))).toBe(
        true
      )
    })
    it('says nothing at C0, where the E waits for its plain cooldown', () => {
      const sim = play(team, text, { Sucrose: 0 })
      expect(sim.notes.some((n) => n.includes('come back one at a time'))).toBe(
        false
      )
    })
  })
})
