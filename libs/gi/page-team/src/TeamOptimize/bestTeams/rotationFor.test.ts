// juanlab: find the best teams, tests of a team's rotation
import { supportPart, templateProblems } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it, vi } from 'vitest'
import { kqmRotationId } from '../rotationStore'
import type { RotationArgs } from './rotationFor'
import { companionPart, rotationFor } from './rotationFor'
import {
  entry,
  libraryOf,
  libraryTeam,
  stored,
  TEXT,
  testDatabase,
  testNames,
} from './testTeams'

const { database, team } = testDatabase()
const openMembers: CharacterKey[] = ['HuTao', 'Bennett', 'Diona', 'Sucrose']
const openText =
  'Bennett E Q -> Diona hE -> Sucrose E -> HuTao E 8[N2 CA J] 3[N5]'
const openTeamId = team(openMembers, openText)
const emptyTeamId = team(['Dori', 'Yelan', 'Xingqiu', 'Layla'])
const layla: CharacterKey[] = ['HuTao', 'Yelan', 'Xingqiu', 'Layla']

const base: Omit<RotationArgs, 'members'> = {
  database,
  openTeamId,
  main: 'HuTao',
  constellations: {},
  library: libraryOf(entry(libraryTeam, TEXT)),
  names: testNames(),
}

describe('rotationFor', () => {
  it('prefers the written rotation, then a ready one, then adapts and says so', () => {
    const before = stored(database)
    expect(rotationFor({ ...base, members: openMembers })).toEqual({
      kind: 'written',
      text: openText,
      opener: '',
    })
    expect(rotationFor({ ...base, members: libraryTeam })).toMatchObject({
      kind: 'library',
      text: TEXT,
      seconds: 20,
      source: { name: 'KQM database' },
    })
    const adapted = rotationFor({ ...base, members: layla })!
    expect(adapted.kind).toBe('adapted')
    expect(adapted.adaptedFrom).toEqual(libraryTeam)
    expect(adapted.text).toContain('Layla')
    expect(adapted.text).not.toContain('Zhongli')
    expect(adapted.source).toEqual({
      name: 'HuTao | Yelan | Xingqiu | Zhongli',
    })
    expect(adapted.seconds).toBeGreaterThan(5)
    expect(stored(database)).toBe(before)
  })

  it('a main with nothing to adapt from has no rotation', () => {
    expect(
      rotationFor({
        ...base,
        main: 'Dori',
        members: ['Dori', 'Yelan', 'Xingqiu', 'Layla'],
        openTeamId: emptyTeamId,
      })
    ).toBeUndefined()
  })

  it('a built-in template comes before the library', () => {
    const members: CharacterKey[] = ['HuTao', 'Ineffa', 'Yelan', 'Columbina']
    const library = libraryOf(entry(members, 'HuTao E 8[N2 CA J] 3[N5]'))
    expect(rotationFor({ ...base, library, members })).toMatchObject({
      kind: 'template',
      source: { url: expect.any(String) },
    })
  })

  it('attacks entered by hand: the text saved before them is not the written rotation', () => {
    const byHand = team(openMembers, openText)
    database.teams.setRotationField(kqmRotationId(byHand), 'UseAttacks', '1')
    expect(
      rotationFor({ ...base, openTeamId: byHand, members: openMembers })?.kind
    ).not.toBe('written')
  })

  it("adapts the open team's rotation, written with the page's names, only for its main", () => {
    const names = testNames({ HuTao: 'Hu Tao', Sucrose: 'Saccarosio' })
    const openTeamId = team(
      openMembers,
      'Bennett E Q -> Diona hE -> Saccarosio E -> Hu Tao E 8[N2 CA J] 3[N5] -> Bennett'
    )
    const args = { ...base, names, openTeamId, library: {} }
    const members: CharacterKey[] = ['HuTao', 'Bennett', 'Diona', 'Layla']
    const adapted = rotationFor({ ...args, members })!
    expect(adapted.adaptedFrom).toEqual(openMembers)
    expect(adapted.text).toMatch(
      /^Bennett E Q -> Diona hE -> Layla .+ -> Hu Tao E 8\[N2 CA J\] 3\[N5\] -> Bennett$/
    )
    expect(adapted.source!.name).toBe('Hu Tao | Bennett | Diona | Saccarosio')
    const others: CharacterKey[] = ['Sucrose', 'Bennett', 'Diona', 'Layla']
    const other = rotationFor({ ...args, main: 'Sucrose', members: others })
    expect(other?.adaptedFrom).not.toEqual(openMembers)
  })
})

describe('rotations written at higher constellations', () => {
  const at = (constellations: object, dps: number, text = TEXT) =>
    entry(libraryTeam, text, { constellations, dps })

  it('one that plays clean at the members’ is used, with where it was written and its own time', () => {
    const library = libraryOf(at({ HuTao: 6, Xingqiu: 6, Yelan: 1 }, 90000))
    const chosen = rotationFor({
      ...base,
      library,
      members: libraryTeam,
      constellations: { Xingqiu: 6, Yelan: 0 },
    })!
    expect(chosen).toMatchObject({ kind: 'library', text: TEXT })
    expect(chosen.writtenAt).toEqual({ HuTao: 6, Yelan: 1 })
    const { seconds } = templateProblems({ members: libraryTeam, text: TEXT })
    expect(chosen.seconds).toBe(seconds)
    expect(seconds).not.toBe(20)
  })

  it('one that needs them is refused and the team gets an adapted rotation', () => {
    // (Yelan's second Skill use is her C1)
    const needsC1 = at(
      { Yelan: 1 },
      90000,
      TEXT.replace('Yelan E', 'Yelan E E')
    )
    const donor: CharacterKey[] = ['HuTao', 'Yelan', 'Xingqiu', 'Albedo']
    const library = libraryOf(
      needsC1,
      entry(
        donor,
        TEXT.replaceAll('Zhongli hE', 'Albedo E').replaceAll(
          'Zhongli',
          'Albedo'
        )
      )
    )
    const args = { ...base, library, members: libraryTeam }
    expect(rotationFor({ ...args, constellations: { Yelan: 1 } })!.kind).toBe(
      'library'
    )
    const chosen = rotationFor(args)!
    expect(chosen.kind).toBe('adapted')
    expect(chosen.adaptedFrom).toEqual(donor)
    expect(chosen.writtenAt).toBeUndefined()
  })

  it('one written below the members’ is played too: refused when unclean, else with its own time', () => {
    const check = vi.fn(templateProblems)
    const args = {
      ...base,
      openTeamId: emptyTeamId,
      library: libraryOf(at({ Xingqiu: 6 }, 90000)),
      members: libraryTeam,
      check,
    }
    // (exactly where it was written: trusted)
    const same = rotationFor({ ...args, constellations: { Xingqiu: 6 } })!
    expect(same.seconds).toBe(20)
    expect(check).not.toHaveBeenCalled()

    const higher = { ...args, constellations: { Xingqiu: 6, Yelan: 2 } }
    const played = rotationFor(higher)!
    expect(check).toHaveBeenCalledTimes(1)
    expect(played.kind).toBe('library')
    expect(played.writtenAt).toBeUndefined()
    expect(played.seconds).not.toBe(20)

    const refused = rotationFor({
      ...higher,
      check: (t) => ({ ...templateProblems(t), problems: ['long wait'] }),
    })
    expect(refused).toBeUndefined()
  })

  it('a built-in template below the members’ is not played again', () => {
    const members: CharacterKey[] = ['HuTao', 'Yelan', 'Columbina', 'Ineffa']
    const check = vi.fn(templateProblems)
    const constellations = { Yelan: 6 }
    expect(rotationFor({ ...base, members, constellations, check })!.kind).toBe(
      'template'
    )
    expect(check).not.toHaveBeenCalled()
  })

  it('takes one that asks for none above first, then the least above, then the DPS', () => {
    const none = at({ Xingqiu: 6 }, 50000, `${TEXT} `)
    const one = at({ HuTao: 1 }, 60000, TEXT.replace('8[', '7['))
    const oneToo = at({ HuTao: 1 }, 65000, TEXT.replace('8[', '6['))
    const six = at({ HuTao: 6 }, 500000)
    const text = (constellations: object, ...list: (typeof six)[]) =>
      rotationFor({
        ...base,
        members: libraryTeam,
        constellations,
        library: libraryOf(...list),
      })!.text
    expect(text({ Xingqiu: 6 }, six, one, oneToo, none)).toBe(none.text)
    expect(text({}, six, one, oneToo, none)).toBe(oneToo.text)
    expect(text({ HuTao: 6 }, six, one, oneToo, none)).toBe(six.text)
  })
})

describe('what a companion plays in an adapted rotation', () => {
  const withXianyun = (part: string): [CharacterKey[], string] => [
    ['Xiao', 'Xianyun', 'Faruzan', 'Bennett'],
    `Bennett E Q -> Xianyun ${part} -> Faruzan E Q -> Xiao E E Q 8[J HP]`,
  ]
  const usual = libraryOf(
    ...['E LP Q', 'E LP Q', 'E LP Q', 'E Q'].map((p) =>
      entry(...withXianyun(p))
    )
  )

  it('is its usual part in the library, where no template has it as a support', () => {
    expect(companionPart(usual, 'Xianyun')).toBe('E LP Q')
    // (a template has him: its part stays)
    expect(companionPart(usual, 'Bennett')).toBe(supportPart('Bennett'))
  })

  it('is the basic one with too few rotations, or those with conditions of their own', () => {
    const few = libraryOf(entry(...withXianyun('E LP Q')))
    expect(companionPart(few, 'Xianyun')).toBe('E Q')
    const own = libraryOf(
      ...[1, 2, 3].map(() => entry(...withXianyun('E [Q? : N1]')))
    )
    expect(companionPart(own, 'Xianyun')).toBe('E Q')
  })

  it('gives Xianyun the plunge her particles come from', () => {
    const library = libraryOf(
      entry(libraryTeam, TEXT),
      ...[1, 2, 3].map(() => entry(...withXianyun('E LP Q')))
    )
    const members: CharacterKey[] = ['HuTao', 'Yelan', 'Xingqiu', 'Xianyun']
    expect(rotationFor({ ...base, library, members })?.text).toContain(
      'Xianyun E LP Q'
    )
  })
})

describe('adapted rotations are played before they are given', () => {
  it('an unclean one is refused, and the next nearest team tried, five at most', () => {
    const companions: CharacterKey[] = ['Albedo', 'Diona', 'Thoma', 'Kaeya']
    const library = libraryOf(
      ...companions.flatMap((k, i) => [
        entry(
          ['HuTao', 'Yelan', 'Xingqiu', k],
          TEXT.replaceAll('Zhongli hE', `${k} E`).replaceAll('Zhongli', k),
          { dps: 9000 - i }
        ),
        entry(
          ['HuTao', 'Yelan', 'Xingqiu', k],
          TEXT.replaceAll('Zhongli hE', `${k} E`).replaceAll('Zhongli', k),
          { dps: 8000 - i }
        ),
      ])
    )
    const unclean = vi.fn(() => ({
      problems: ['long wait: HuTao E'],
      seconds: 20,
      fieldFrames: {},
    }))
    const args = { ...base, library, members: layla }
    expect(rotationFor({ ...args, check: unclean })).toBeUndefined()
    expect(unclean).toHaveBeenCalledTimes(5)
    let calls = 0
    const second = rotationFor({
      ...args,
      check: (t) => (calls++ ? templateProblems(t) : unclean()),
    })
    expect(second!.adaptedFrom).toEqual(['HuTao', 'Yelan', 'Xingqiu', 'Diona'])
  })

  it('is played at the members’ constellations', () => {
    // (the donor's Yelan uses her Skill twice: clean at C1 only)
    const library = libraryOf(
      entry(libraryTeam, TEXT.replace('Yelan E', 'Yelan E E'), {
        constellations: { Yelan: 1 },
      })
    )
    const args = {
      ...base,
      library,
      openTeamId: emptyTeamId,
      members: layla,
    }
    const at1 = rotationFor({ ...args, constellations: { Yelan: 1 } })!
    expect(at1.adaptedFrom).toEqual(libraryTeam)
    expect(rotationFor(args)?.adaptedFrom).not.toEqual(libraryTeam)
  })

  it('is refused when a member never comes on the field', () => {
    const idle = rotationFor({
      ...base,
      members: layla,
      check: (t) => {
        const played = templateProblems(t)
        return { ...played, fieldFrames: { ...played.fieldFrames, Layla: 0 } }
      },
    })
    expect(idle).toBeUndefined()
  })

  // (each reads something only Xianyun, or only the team's Cryo or Hydro, gives)
  it.each([
    ['.airborne', 'Xianyun'],
    ['.hutao.status.xianyun-airborne-buff', 'Xianyun'],
    ['.xianyun.burst.ready', 'Xianyun'],
    ['.element.t0.cryo', 'Charlotte'],
    ['.element.t0.frozen', 'Charlotte'],
  ] as const)('is refused when "%s" needs the member swapped out', (field, out) => {
    const donor: CharacterKey[] = ['HuTao', 'Yelan', 'Xingqiu', out]
    const text = `${out} E -> Xingqiu E Q N1 -> {if ${field}: Yelan N1} -> Yelan E Q N2 -> HuTao E 8[N2 CA J] 3[N5] -> ${out}`
    const check = vi.fn(templateProblems)
    const args = { ...base, openTeamId: emptyTeamId, check }
    const from = (text: string) =>
      rotationFor({
        ...args,
        library: libraryOf(entry(donor, text)),
        members: ['HuTao', 'Yelan', 'Xingqiu', 'Albedo'],
      })?.adaptedFrom
    expect(from(text)).not.toEqual(donor)
    expect(check.mock.calls.some(([t]) => t.text.includes(field))).toBe(false)
    // (the same without the condition is adapted)
    expect(from(text.replace(/\{.*?\} -> /, ''))).toEqual(donor)
  })

  it('is refused when it plunges from a jump and Xianyun is swapped out', () => {
    const donor: CharacterKey[] = ['HuTao', 'Yelan', 'Xingqiu', 'Xianyun']
    const from = (end: string) =>
      rotationFor({
        ...base,
        openTeamId: emptyTeamId,
        library: libraryOf(
          entry(
            donor,
            `${TEXT.replaceAll('Zhongli hE', 'Xianyun E').replace(' -> Zhongli', '')}${end}`
          )
        ),
        members: ['HuTao', 'Yelan', 'Xingqiu', 'Albedo'],
      })?.adaptedFrom
    expect(from('')).toEqual(donor)
    expect(from(' J HP[collision] N1')).not.toEqual(donor)
  })

  it('keeps a condition the team can still meet', () => {
    const donor: CharacterKey[] = ['HuTao', 'Yelan', 'Xingqiu', 'Charlotte']
    const text =
      'Charlotte E -> Xingqiu E Q N1 -> {if .element.t0.hydro: Yelan N1} -> Yelan E Q N2 -> HuTao E 8[N2 CA J] 3[N5] -> Charlotte'
    const adapted = rotationFor({
      ...base,
      openTeamId: emptyTeamId,
      library: libraryOf(entry(donor, text)),
      members: ['HuTao', 'Yelan', 'Xingqiu', 'Albedo'],
    })!
    expect(adapted.adaptedFrom).toEqual(donor)
    expect(adapted.text).toContain('{if .element.t0.hydro: Yelan N1}')
  })

  describe('the donors at equal distance', () => {
    const clean = (t: { members: readonly CharacterKey[] }) => ({
      problems: [],
      seconds: 20,
      fieldFrames: Object.fromEntries(t.members.map((k) => [k, 60])),
    })
    const diona: CharacterKey[] = ['HuTao', 'Yelan', 'Xingqiu', 'Diona']
    const dionaText = TEXT.replaceAll('Zhongli', 'Diona')
    const donorOf = (...list: ReturnType<typeof entry>[]) =>
      rotationFor({
        ...base,
        members: layla,
        openTeamId: emptyTeamId,
        check: clean as never,
        library: libraryOf(...list),
      })!.adaptedFrom

    it('one longer than 1.4 x the shortest comes last', () => {
      const short = entry(libraryTeam, TEXT, { dps: 10000, seconds: 20 })
      const at = (seconds: number) =>
        entry(diona, dionaText, { dps: 90000, seconds })
      expect(donorOf(at(28.1), short)).toEqual(libraryTeam)
      expect(donorOf(at(28), short)).toEqual(diona)
    })

    it('within that the length does not decide: constellations above, then the DPS', () => {
      const short = { dps: 10000, seconds: 20 }
      expect(
        donorOf(
          entry(libraryTeam, TEXT, short),
          entry(diona, dionaText, { dps: 90000, seconds: 20.1 })
        )
      ).toEqual(diona)
      expect(
        donorOf(
          entry(libraryTeam, TEXT, short),
          entry(diona, dionaText, {
            dps: 90000,
            seconds: 19.9,
            constellations: { Yelan: 6 },
          })
        )
      ).toEqual(libraryTeam)
    })

    it('a built-in template comes before a shorter library one', () => {
      const members: CharacterKey[] = ['HuTao', 'Yelan', 'Columbina', 'Ineffa']
      const template = rotationFor({ ...base, members })!
      expect(template.kind).toBe('template')
      const donor: CharacterKey[] = ['HuTao', 'Yelan', 'Columbina', 'Zhongli']
      const chosen = rotationFor({
        ...base,
        openTeamId: emptyTeamId,
        members: ['HuTao', 'Yelan', 'Columbina', 'Layla'],
        check: clean as never,
        library: libraryOf(
          entry(
            donor,
            'Zhongli hE -> Columbina E Q -> Yelan E Q N2 -> HuTao E 8[N2 CA J]',
            { dps: 900000, seconds: template.seconds! - 1 }
          )
        ),
      })!
      expect([...chosen.adaptedFrom!].sort()).toEqual([...members].sort())
    })
  })

  it('is refused when a condition reads the member swapped out', () => {
    const library = libraryOf(
      entry(
        libraryTeam,
        TEXT.replace(
          'Yelan E Q N2',
          '{if .zhongli.burst.ready: Yelan E Q | Yelan E Q N2}'
        )
      )
    )
    const args = { ...base, library, openTeamId: emptyTeamId }
    expect(rotationFor({ ...args, members: libraryTeam })!.kind).toBe('library')
    expect(rotationFor({ ...args, members: layla })?.adaptedFrom).not.toEqual(
      libraryTeam
    )
  })
})
