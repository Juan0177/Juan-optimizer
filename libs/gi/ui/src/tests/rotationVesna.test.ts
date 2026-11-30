import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { kitModels } from '../util/teamOpt/rotation/kits'
import { normalString, withHitlag } from '../util/teamOpt/rotation/kits/common'
import { parseRotation } from '../util/teamOpt/rotation/parse'
import { simulateRotation } from '../util/teamOpt/rotation/simulate'
import type { KitModel } from '../util/teamOpt/rotation/types'
import { searchRotations } from '../util/teamOpt/rotationSearch'

const run = (
  text: string,
  extra: Partial<Parameters<typeof simulateRotation>[0]> = {}
) => {
  const members: CharacterKey[] = extra.members ?? ['Vesna']
  return simulateRotation({
    rotation: parseRotation(
      text,
      members.map((characterKey) => ({ characterKey, name: characterKey }))
    ),
    members,
    elements: { Vesna: 'anemo', Mona: 'hydro' },
    constellations: {},
    repeats: 1,
    keep: 'all',
    ...extra,
  })
}

it('advances Windborne levels using Sword Essence and ends Armed after three maximum-level uses', () => {
  const sim = run('Vesna E E E Q E N6 E N6 E N1 W1')
  expect(sim.warnings).toEqual([])
  expect(
    sim.hits.filter((h) => h.label === 'Windborne Blade Lv. 1')
  ).toHaveLength(1)
  expect(
    sim.hits.filter((h) => h.label === 'Windborne Blade Lv. 2')
  ).toHaveLength(1)
  expect(
    sim.hits.filter((h) => h.label === 'Windborne Blade Lv. 2 Spirit Blade')
  ).toHaveLength(1)
  expect(
    sim.hits.filter((h) => h.label === 'Windborne Blade Lv. 3 Spirit Blade')
  ).toHaveLength(12)
  expect(
    sim.hits.filter(
      (h) => h.label === 'Windborne Blade Lv. 3 Spirit Blade Final'
    )
  ).toHaveLength(3)
  expect(sim.hits.filter((h) => h.tag === 'normal').at(-1)?.element).toBe(
    'physical'
  )
  expect(
    sim.hits
      .find((h) => h.label === 'Burst')
      ?.states?.find((s) => s.path[1] === 'a1Stacks')?.value
  ).toBe('4')
})

it('summons Wind Pinions only in Armed for Action', () => {
  const pinions = (text: string) =>
    run(text).hits.filter((h) => h.label === 'Wind Pinion').length
  expect(pinions('Vesna N1 CA W1')).toBe(0)
  expect(pinions('Vesna E N1 CA W1')).toBe(2)
})

it.each([
  ['Vesna E N1 E C W1', 1, 0],
  ['Vesna E N6 C W1', 6, 0],
  ['Vesna E N1 C E W1', 2, 1],
  ['Vesna E N1 W1 C E W1', 2, 1],
])('checks the Charged Attack input in %s', (text, pinions, charges) => {
  const sim = run(text)
  expect(sim.hits.filter(({ label }) => label === 'Wind Pinion')).toHaveLength(
    pinions
  )
  expect(sim.hits.filter(({ tag }) => tag === 'charged')).toHaveLength(charges)
  if (charges) expect(sim.warnings).toEqual([])
  else
    expect(sim.warnings).toEqual([
      expect.stringContaining('requires a Normal Attack'),
    ])
})

it('does not recommend putting a Skill between N1 and Charged Attack', async () => {
  const invalid = 'Vesna E N1 E C'
  const tried = new Set<string>()
  const result = await searchRotations({
    seed: 'Vesna E N1 C E',
    members: [{ characterKey: 'Vesna', name: 'Vesna' }],
    deadline: Date.now() + 60_000,
    maxRounds: 1,
    score: async (texts) =>
      texts.map((text) => {
        tried.add(text)
        return {
          dps: text === invalid ? 100 : 1,
          time: 1,
          er: {},
          warnings: run(text).warnings,
        }
      }),
  })
  expect(tried.has(invalid)).toBe(true)
  expect(result.best.every(({ warnings }) => !warnings.length)).toBe(true)
})

it('keeps a Burst’s Sword Essence for her next Skill, and caps Sword Essence at 3', () => {
  const lv3 = (text: string) =>
    run(text).hits.filter(
      (h) => h.label === 'Windborne Blade Lv. 3 Spirit Blade Final'
    ).length
  // Q (+1) then E (+2): Lv. 1, 2 and 3 with no normal attacks in between
  const opener = run('Vesna Q E E E E W1')
  expect(opener.notes.some((n) => n.includes('Waited'))).toBe(false)
  expect(lv3('Vesna Q E E E E W1')).toBe(1)
  // E (2) + two N6 (1.5 each) is 3 at most: Lv. 1, 2 and one Lv. 3
  expect(lv3('Vesna E N6 N6 E E E E W1')).toBe(1)
})

it('keeps normal hits on world time while hitlag pauses animation and character tasks', () => {
  const sim = run('Vesna E N3 W1')
  const third = sim.hits.filter((h) => h.label === 'Normal 3')
  expect(third.map((h) => h.t - third[0].t)).toEqual([0, 11])
  expect(sim.hits.filter((h) => h.label === 'Wind Pinion')).toHaveLength(3)
  expect(
    sim.hits
      .filter((h) => h.tag === 'normal')
      .every((h) => h.element === 'anemo')
  ).toBe(true)
})

it('uses Swirl radiance independently when Conduct radiance is also present', () => {
  const sim = run('Vesna E E E Q E W2', {
    reactions: {
      onHit() {},
      radianceAt: () => 'conduct',
      stellarSwirlAt: () => true,
    },
  })
  const spirits = sim.hits.filter((h) => /Spirit Blade|^Burst/.test(h.label))
  expect(spirits.length).toBeGreaterThan(5)
  expect(
    spirits.every((h) => h.tag === 'directStellarSwirl' && !h.applies)
  ).toBe(true)
  expect(spirits.every((h) => h.path[1].includes('Stellarswirl'))).toBe(true)
})

it('chooses the Spirit Blade variant when the delayed character task executes', () => {
  const sim = run('Vesna E E E W2', {
    reactions: { onHit() {}, stellarSwirlAt: (t) => t >= 80 },
  })
  expect(sim.hits.find((h) => h.label === 'Windborne Blade Lv. 2')?.t).toBe(69)
  expect(
    sim.hits.find(
      (h) => h.label === 'Windborne Blade Lv. 2 Spirit Blade (Stellar Swirl)'
    )?.t
  ).toBe(99)
})

it('clears A1 on swap and expires stacks on the character clock', () => {
  const mona: KitModel = {
    characterKey: 'Mona',
    element: 'hydro',
    source: 'test',
    act: () => ({ frames: 1 }),
  }
  const swapped = run('Vesna E E -> Mona E -> Vesna Q W3', {
    members: ['Vesna', 'Mona'],
    kits: { Vesna: kitModels.Vesna, Mona: mona },
  })
  expect(
    swapped.hits
      .find((h) => h.label === 'Burst')
      ?.states?.find((s) => s.path[1] === 'a1Stacks')?.value
  ).toBe('1')
  const expired = run('Vesna E E N1 W22')
  const windows = expired.buffWindows.filter(
    (w) => w.owner === 'Vesna' && w.path[1] === 'a1Stacks' && w.value === '1'
  )
  expect(windows.at(-1)?.end).toBe(27 + 1201 + 7)
})

it('counts overlapping world-time hitlag once while allowing a wait on the initial hitmark', () => {
  const spec = { hitmarks: [10, 13], hitlag: [6, 6], worldTimeHits: true }
  expect(
    withHitlag({ frames: 30, framesInto: { normal: 10, wait: 10 } }, spec)
  ).toEqual({ frames: 39, framesInto: { normal: 19, wait: 10 } })
  const marks: number[] = []
  normalString(
    [{ ...spec, toNormal: 20, toCharged: 20, toAbil: 13, frames: 30 }],
    1,
    (_i, t) => marks.push(t)
  )
  expect(marks).toEqual([10, 13])
  const probe: KitModel = {
    characterKey: 'Vesna',
    element: 'anemo',
    source: 'test',
    act(c) {
      c.atCharacter('Vesna', 20, (at) => at.note(`character task ${at.now}`))
      for (const t of [10, 13])
        c.hit(t, {
          path: ['_marker', 'hitlag'],
          tag: 'other',
          element: 'physical',
          animationPause: 6,
          label: 'Pause',
        })
      return { frames: 1 }
    },
  }
  const sim = run('Vesna E W1', { kits: { Vesna: probe } })
  expect(sim.notes).toContain('character task 29')
  expect(
    sim.hits.filter((h) => h.path[1] === 'hitlag').map((h) => h.animationPause)
  ).toEqual([6, 3])
})

it('plays the worksheet shorthand and uses the fourth max-level sword at C2 when written', () => {
  const members: CharacterKey[] = ['Vesna', 'Faruzan', 'Odette', 'Vodyanitsa']
  const setup = 'Odette EE -> Faruzan EQ -> Vodyanitsa E -> Vesna '
  const sheet = setup + 'E 2 (N1CE) (Q/N3C)E 2(N1CE)'
  const expanded = setup + 'E 2[N1C E] Q/N3C E 2[N1C E]'
  const options: Partial<Parameters<typeof simulateRotation>[0]> = {
    members,
    elements: {
      Vesna: 'anemo',
      Faruzan: 'anemo',
      Odette: 'cryo',
      Vodyanitsa: 'hydro',
    },
    constellations: { Vesna: 2, Faruzan: 6, Odette: 2 },
    gear: {
      Vesna: { weapon: 'BeyondTheChrysalis', refinement: 1 },
      Faruzan: { weapon: 'BreezeborneRefrain', refinement: 5 },
      Odette: { weapon: 'PrimordialJadeCutter', refinement: 1 },
      Vodyanitsa: { weapon: 'ThrillingTalesOfDragonSlayers', refinement: 5 },
    },
    repeats: 4,
    keep: 'last2',
    swapFrames: 5,
  }
  const played = run(sheet, options)
  const fourSwords = run(sheet + ' E', options)
  expect(played.warnings).toEqual([])
  expect(fourSwords.warnings).toEqual([])
  expect(played).toEqual(run(expanded, options))
  const finals = (sim: typeof played) =>
    sim.hits.filter((hit) => hit.path[1]?.startsWith('sword3SpiritFinal'))
  expect(finals(played)).toHaveLength(6)
  expect(finals(fourSwords)).toHaveLength(8)
  expect(fourSwords.frames).toBe(played.frames)
  expect(played.stalls?.['Faruzan Q'] ?? 0).toBeGreaterThan(
    fourSwords.stalls?.['Faruzan Q'] ?? 0
  )
})
