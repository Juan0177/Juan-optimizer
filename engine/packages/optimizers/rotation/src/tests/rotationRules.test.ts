import { rotationWords, wordsRotationText } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import type { RotationScore } from '../rotationCandidate'
import { allRotationEdits, fieldHits, memberWords } from '../rotationEdits'
import type { RotationProfile } from '../rotationProfile'
import type { RotationSearchJob, WrittenRotation } from '../rotationRules'
import { searchRules } from '../rotationRules'
import {
  rotationParts,
  startRotations,
  withFewerBursts,
} from '../rotationStarts'
import { rotationWorth } from '../rotationWorth'
import { searchWith } from './searchWith'

const names = (keys: readonly CharacterKey[]) =>
  keys.map((characterKey) => ({ characterKey, name: characterKey }))
const played = (
  dps: number,
  more: Partial<RotationScore> = {}
): RotationScore => ({ dps, time: 20, er: {}, warnings: [], ...more })

describe('what a search may write', () => {
  const members = names(['HuTao', 'Bennett', 'Xingqiu'])
  const text = 'Bennett E Q -> Xingqiu E Q -> HuTao E 4[N2 CA D] Q -> Bennett'
  const steps = (own: string) => rotationWords(own, members)
  const rules = (job: Partial<RotationSearchJob> = {}) =>
    searchRules({
      members,
      main: 'HuTao',
      starts: [text],
      base: played(100),
      ...job,
    }).rules
  const written = (own = text, score = played(100)): WrittenRotation => ({
    text: own,
    score,
  })

  it('everyone plays, and the main DPS attacks', () => {
    const { allowed } = rules()
    expect(allowed(steps(text))).toBe(true)
    expect(allowed(steps('Bennett E Q -> HuTao E 4[N2 CA D] Q'))).toBe(false)
    expect(allowed(steps('Bennett E Q -> Xingqiu E Q -> HuTao E Q'))).toBe(
      false
    )
  })

  it('a member a rotation was written without needn’t play', () => {
    const own = 'Bennett E Q -> HuTao E 4[N2 CA D] Q'
    const { allowed } = rules({ starts: [own], written: written(own) })
    expect(allowed(steps('HuTao E 5[N2 CA D] Q -> Bennett E Q'))).toBe(true)
  })

  it('supports are on the field briefly, or as long as the rotation written has them', () => {
    const long = 'Bennett E Q 4[N5] -> Xingqiu E Q -> HuTao E 4[N2 CA D] Q'
    expect(fieldHits(memberWords(steps(long), 'Bennett'))).toBe(20)
    expect(rules().allowed(steps(long))).toBe(false)
    expect(rules().allowed(steps(text.replace('E Q ->', 'E Q N3 ->')))).toBe(
      true
    )
    expect(
      rules({ starts: [long], written: written(long) }).allowed(steps(long))
    ).toBe(true)
  })

  it('no member’s Burst twice where one is “when ready”: it would cost no Energy', () => {
    const twice = (first: string, second: string) =>
      `Bennett E ${first} -> Xingqiu E Q -> HuTao E 2[N2 CA D] -> Bennett E ${second} -> HuTao N2 CA`
    const may = (own: string, job?: Partial<RotationSearchJob>) =>
      rules(job).allowed(steps(own))
    expect(may(twice('Q', 'Q'))).toBe(true)
    expect(may(twice('Q?', ''))).toBe(true)
    expect(may(twice('Q?', 'Q?'))).toBe(false)
    expect(may(twice('Q', 'Q?'))).toBe(false)
    expect(may(twice('Q', 'Q?/N1'))).toBe(false)
    // (one word plays one of its Bursts)
    expect(may(twice('[Q]?/[E Q]', ''))).toBe(true)
    // (one written so may stay so)
    const own = twice('Q?', 'Q?')
    expect(may(own, { starts: [own], written: written(own) })).toBe(true)
  })

  const profile = (field: Partial<Record<CharacterKey, number>>) =>
    ({
      field,
      damage: {},
      bursts: {},
      buffs: {},
      catches: {},
    }) as RotationProfile
  it('the main DPS is the one on the field', () => {
    const { value } = rules()
    const own = (field: Partial<Record<CharacterKey, number>>) =>
      value(played(100, { profile: profile(field) }), steps(text), false)
    expect(own({ HuTao: 12, Bennett: 3, Xingqiu: 3 })).toBeGreaterThan(0)
    // (under two fifths of the time, then with someone else on it for longer)
    expect(own({ HuTao: 7, Bennett: 6, Xingqiu: 7 })).toBeUndefined()
    expect(own({ HuTao: 9, Bennett: 10, Xingqiu: 1 })).toBeUndefined()
    // (another swap time of one kept: its role was looked at)
    expect(
      value(
        played(100, { profile: profile({ HuTao: 7, Bennett: 13 }) }),
        steps(text),
        true
      )
    ).toBeGreaterThan(0)
  })

  it('a rotation written with a main DPS seldom on the field may keep it so', () => {
    const field = { HuTao: 5, Bennett: 9, Xingqiu: 6 }
    const { value } = rules({
      written: written(text, played(100, { profile: profile(field) })),
    })
    expect(
      value(played(100, { profile: profile(field) }), steps(text), false)
    ).toBeGreaterThan(0)
    expect(
      value(
        played(100, { profile: profile({ ...field, HuTao: 3 }) }),
        steps(text),
        false
      )
    ).toBeUndefined()
  })

  it('no warnings but those the rotation written has', () => {
    const warned = played(100, { warnings: ['a'] })
    expect(rules().value(warned, steps(text), false)).toBeUndefined()
    const { value } = rules({ written: { ...written(), warnings: ['a'] } })
    expect(value(warned, steps(text), false)).toBeGreaterThan(0)
    expect(
      value(played(100, { warnings: ['a', 'b'] }), steps(text), false)
    ).toBeUndefined()
  })

  it('none longer than the search allows, as its length is shown', () => {
    const value = (
      more: Partial<RotationScore>,
      job: Partial<RotationSearchJob> = { longest: 25 },
      check = false
    ) => rules(job).value(played(100, more), steps(text), check)
    expect(value({ time: 25.04 })).toBeGreaterThan(0)
    expect(value({ time: 25.06 })).toBeUndefined()
    expect(value({ time: 25.06 }, {})).toBeGreaterThan(0)
    // (counted from the fight's start: by the rotations after the first)
    const paced = (first: number, loop: number) =>
      value({ time: 24, pace: { first, loop } })
    expect(paced(30, 20)).toBeGreaterThan(0)
    expect(paced(20, 30)).toBeUndefined()
    // (another swap time of one kept)
    expect(value({ time: 25.3 }, { longest: 25 }, true)).toBeGreaterThan(0)
    // (one written and only changed keeps about its length)
    expect(
      value(
        { time: 40 },
        { longest: 25, written: written(), only: allRotationEdits }
      )
    ).toBeGreaterThan(0)
  })

  it('one is not written twice in a row where that is longer than allowed', () => {
    const shapes = (seconds?: number, longest?: number) =>
      rules({ longest })
        .shapes!.others(
          steps(text),
          seconds === undefined ? undefined : played(100, { time: seconds })
        )
        .map((own) => own.filter((s) => s.characterKey === 'HuTao').length)
    expect(shapes(18, 25)).toEqual([])
    expect(shapes(12, 25)).toEqual([2])
    expect(shapes(18)).toEqual([2])
    expect(shapes(undefined, 25)).toEqual([2])
  })

  it('a search finds none written twice, though that deals more', async () => {
    const rounds = (own: string) =>
      steps(own).filter((s) => s.characterKey === 'HuTao' && s.words.length)
        .length
    const search = async (longest?: number) => {
      const { best } = await searchWith(
        ({ text: own }) =>
          played(100 + 5 * rounds(own) + Math.min(own.length, 200) / 200, {
            time: 18 * rounds(own),
          }),
        { job: { members, main: 'HuTao', starts: [text], longest } }
      )
      return best.map((r) => r.time)
    }
    expect(Math.max(...(await search()))).toBeGreaterThan(25)
    const short = await search(25)
    expect(short.length).toBeGreaterThan(1)
    expect(Math.max(...short)).toBe(18)
  })

  it('begins as the rotation written does: the supports’ turns aren’t put after the main DPS’s', async () => {
    const mainFirst = (own: string) => own.startsWith('HuTao')
    const search = (own: string, isWritten: boolean) =>
      searchWith(
        // (the same loop plays a little better or worse from another visit)
        (play) =>
          played(
            (mainFirst(play.text) ? 104 : 100) +
              Math.min(play.text.length, 200) / 200
          ),
        {
          job: {
            members,
            main: 'HuTao',
            starts: [own, 'HuTao E 4[N2 CA D] Q -> Xingqiu E Q -> Bennett E Q'],
            ...(isWritten && { written: written(own) }),
          },
        }
      )
    const { best, plays } = await search(text, true)
    expect(best.length).toBeGreaterThan(1)
    expect(plays.filter((p) => mainFirst(p.text))).toEqual([])
    // the supports may still change places
    expect(plays.some((p) => p.text.startsWith('Xingqiu'))).toBe(true)
    // one written from the main DPS’s turn may begin with it
    const turned = 'HuTao E 4[N2 CA D] Q -> Bennett E Q -> Xingqiu E Q -> HuTao'
    expect(
      (await search(turned, true)).best.some((c) => mainFirst(c.text))
    ).toBe(true)
  })

  it('the field is not handed to a support, however much that would deal', async () => {
    const handed = (own: string) => /Bennett[^>]*N\d/.test(own)
    const { best, plays } = await searchWith(
      (play) =>
        played(handed(play.text) ? 200 : 100 + play.text.length / 100, {
          profile: profile(
            handed(play.text)
              ? { HuTao: 4, Bennett: 14, Xingqiu: 2 }
              : { HuTao: 14, Bennett: 4, Xingqiu: 2 }
          ),
        }),
      { job: { members, main: 'HuTao', starts: [text] } }
    )
    expect(plays.some((p) => handed(p.text))).toBe(true)
    expect(best.length).toBeGreaterThan(1)
    expect(best.some((c) => handed(c.text))).toBe(false)
  })
})

describe('a search that may change only some things of the rotation written', () => {
  const members = names(['HuTao', 'Bennett', 'Xingqiu'])
  const text = 'Bennett E Q -> Xingqiu E Q -> HuTao E 4[N2 CA D] Q -> Bennett'
  const none = {
    order: false,
    visits: false,
    cadence: false,
    attacks: false,
    actions: false,
  }
  const search = (only: Partial<typeof none>, starts: string[] = []) =>
    searchWith(() => played(100), {
      job: {
        members,
        main: 'HuTao',
        starts: [text, ...starts],
        written: { text, score: played(100) },
        only: { ...none, ...only },
      },
    })
  const order = (own: string) =>
    rotationWords(own, members).map((s) => s.characterKey)
  const words = (own: string) =>
    members.map(({ characterKey }) =>
      memberWords(rotationWords(own, members), characterKey).join(' ')
    )

  it('its order: everyone plays the same as before', async () => {
    const { plays } = await search({ order: true })
    expect(new Set(plays.map((p) => p.text)).size).toBeGreaterThan(1)
    for (const play of plays) expect(words(play.text)).toEqual(words(text))
  })

  it('its attacks: everyone plays in the same order', async () => {
    const reordered = 'Xingqiu E Q -> Bennett E Q -> HuTao E 4[N2 CA D] Q'
    const { plays } = await search({ attacks: true }, [reordered])
    expect(new Set(plays.map((p) => p.text)).size).toBeGreaterThan(5)
    for (const play of plays) expect(order(play.text)).toEqual(order(text))
  })

  it('its visits: a member may come back, with what it has', async () => {
    const { plays } = await search({ visits: true })
    const texts = new Set(plays.map((p) => p.text))
    expect(texts).toContain(
      'Bennett E Q -> Xingqiu E Q -> Bennett E -> HuTao E 4[N2 CA D] Q -> Bennett'
    )
    for (const own of texts)
      expect(own.match(/\d*\[.*?\]|N\d|CA/g)).toEqual(['4[N2 CA D]'])
  })

  it('its Burst cadences: only how a Burst is used', async () => {
    const { plays } = await search({ cadence: true })
    const texts = new Set(plays.map((p) => p.text))
    expect(texts.size).toBeGreaterThan(1)
    // ("Q?", or none at all)
    const without = (own: string) => own.replace(/ Q\??/g, '')
    for (const own of texts) expect(without(own)).toBe(without(text))
  })

  it('nothing: only the rotation itself is played', async () => {
    const { plays } = await search({})
    expect([...new Set(plays.map((p) => p.text))]).toEqual([text])
  })
})

describe('what a rotation is worth', () => {
  const members = names(['HuTao', 'Bennett'])
  const steps = (own: string) => rotationWords(own, members)
  const short = steps('Bennett E Q -> HuTao E 4[N2 CA D] Q')

  it('its DPS, a little less for each visit and word', () => {
    const worth = rotationWorth(played(100), {})
    expect(worth.dps(played(100))).toBe(100)
    const own = worth.of(played(100), short)
    const longer = worth.of(
      played(100),
      steps('Bennett E -> HuTao E 4[N2 CA D] -> Bennett Q -> HuTao Q')
    )
    expect(own).toBeLessThan(100)
    expect(own).toBeGreaterThan(99.5)
    expect(longer).toBeLessThan(own)
    // (never enough to hide a better rotation)
    expect(worth.of(played(101), short)).toBeGreaterThan(100)
  })

  it('less for an Energy need no build reaches, the further off the less', () => {
    const worth = rotationWorth(played(100), { funded: { Bennett: 200 } })
    const needs = (Bennett: number) => played(100, { er: { Bennett } })
    expect(worth.short(needs(200))).toEqual({})
    const [near, far] = [worth.short(needs(230)), worth.short(needs(300))]
    expect(near.Bennett).toBeGreaterThan(0)
    expect(far.Bennett).toBeGreaterThan(near.Bennett!)
    expect(worth.dps(needs(300))).toBeLessThan(worth.dps(needs(230)))
    // (one the rotation written has too is no reason against another)
    const alike = rotationWorth(played(100), {
      funded: { Bennett: 200 },
      needs: { Bennett: 300 },
    })
    expect(alike.short(needs(300))).toEqual({})
  })

  it('what a play must deal at least is below what it must be worth', () => {
    const worth = rotationWorth(played(100), {})
    expect(worth.of(played(worth.least(90) - 1), short)).toBeLessThan(90)
  })
})

describe('the rotations a team’s kits give', () => {
  const members = names(['HuTao', 'Bennett', 'Xingqiu', 'Zhongli'])
  const parts = rotationParts(members, 'HuTao')
  const starts = startRotations(parts).flat()

  it('each has everyone, loops, and has the main DPS on the field the most', () => {
    expect(starts.length).toBeGreaterThan(20)
    expect(new Set(starts.map(wordsRotationText)).size).toBe(starts.length)
    for (const steps of starts) {
      for (const { characterKey } of members)
        expect(memberWords(steps, characterKey).length).toBeGreaterThan(0)
      expect(steps.at(-1)!.words).toEqual([])
      expect(steps.at(-1)!.characterKey).toBe(steps[0].characterKey)
      const hits = members.map((m) =>
        fieldHits(memberWords(steps, m.characterKey))
      )
      expect(Math.max(...hits)).toBe(hits[0])
    }
  })

  it('are the same whichever way the team is listed, whoever its main DPS', () => {
    for (const main of ['Bennett', 'Xingqiu', 'Zhongli'] as const)
      for (const [steps] of startRotations(rotationParts(members, main)))
        expect(fieldHits(memberWords(steps, main))).toBeGreaterThan(0)
  })

  it('have the supports play as before the main DPS’s turn in the rotation written', () => {
    const text =
      'Zhongli hE -> HuTao E 8[N1 CA] Q -> Xingqiu E Q -> Bennett E -> Zhongli'
    const base = { dps: 100, time: 20, er: {}, warnings: [] }
    const job = {
      members,
      main: 'HuTao' as const,
      starts: [text],
      fromKits: true,
      base,
    }
    const setups = (more: object) =>
      new Set(
        searchRules({ ...job, ...more })
          .starts.slice(1)
          .flatMap(([steps]) => {
            const setup = steps
              .filter((s) => s.characterKey !== 'HuTao' && s.words.length)
              .map((s) => `${s.name} ${s.words.join(' ')}`)
            return setup.join(' -> ')
          })
      )
    const own = 'Xingqiu E Q -> Bennett E -> Zhongli hE'
    expect(setups({})).not.toContain(own)
    expect(setups({ written: { text, score: base } })).toContain(own)
  })

  it('with fewer Bursts for members short of Energy: when ready, then none', () => {
    const fewer = (text: string, short: readonly CharacterKey[]) => {
      const steps = withFewerBursts(rotationWords(text, members), short)
      return steps && wordsRotationText(steps)
    }
    const text =
      'Bennett Q -> Xingqiu E Q -> Zhongli hE -> HuTao E Q/N1 8[N1 CA] -> Bennett'
    const ready =
      'Bennett Q? -> Xingqiu E Q? -> Zhongli hE -> HuTao E Q/N1 8[N1 CA] -> Bennett'
    const without =
      'Bennett E -> Xingqiu E -> Zhongli hE -> HuTao E Q/N1 8[N1 CA] -> Bennett'
    expect(fewer(text, ['Bennett', 'Xingqiu'])).toBe(ready)
    expect(fewer(ready, ['Bennett', 'Xingqiu'])).toBe(without)
    expect(fewer(without, ['Bennett', 'Xingqiu', 'Zhongli'])).toBeUndefined()
    // (one with a fallback of its own plays that)
    expect(fewer(without, ['HuTao'])).toBe(
      without.replace('Q/N1 8[N1 CA]', 'N1 8[N1 CA]')
    )
    // (a visit that was only a Burst goes where the member has another; its neighbours are joined)
    expect(
      fewer('Bennett E -> HuTao E N1 -> Bennett Q? -> HuTao 3[N1 CA]', [
        'Bennett',
      ])
    ).toBe('Bennett E -> HuTao E N1 3[N1 CA]')
  })
})

describe('a main DPS that attacks by itself while it waits in its Skill', () => {
  const members = names([
    'YumemizukiMizuki',
    'Odette',
    'Anastasya',
    'TravelerCryo',
  ])
  const main = 'YumemizukiMizuki'
  const starts = startRotations(rotationParts(members, main)).flat()
  const turns = starts.map((steps) => memberWords(steps, main).join(' '))
  const text = `Anastasya E Q -> TravelerCryo Q E -> Odette E E -> ${main} E W6 -> Anastasya`
  const steps = rotationWords(text, members)
  const rules = (job: Partial<RotationSearchJob> = {}) =>
    searchRules({ members, main, starts: [text], base: played(100), ...job })
      .rules
  const waits = (label: string, seconds: number) =>
    played(100, { waits: [{ label, seconds }] })

  it('starts from turns that stay in it, for its whole time or part of it', () => {
    const stays = turns.filter((turn) => /E( Q)? W\d/.test(turn))
    expect(stays.length).toBeGreaterThan(5)
    // (without its Skill there is nothing to stay in)
    expect(turns.filter((turn) => /W\d/.test(turn) && !/E/.test(turn))).toEqual(
      []
    )
  })

  it('may be nothing but its Skill and the wait, and only a turn of a support’s', () => {
    expect(rules().allowed(steps)).toBe(true)
    expect(
      searchRules({
        members,
        main: 'Odette',
        starts: ['Anastasya E Q -> YumemizukiMizuki E Q -> Odette E N4'],
        base: played(100),
      }).rules.allowed(
        rotationWords(
          'Anastasya E Q -> TravelerCryo Q E -> YumemizukiMizuki E W9 -> Odette E N4',
          members
        )
      )
    ).toBe(false)
  })

  it('writes the wait: no attack or jump that only starts once its Skill is over', () => {
    const { value } = rules()
    expect(value(waits(`${main} N1`, 9), steps, false)).toBeUndefined()
    expect(value(waits(`${main} N1`, 0.4), steps, false)).toBeGreaterThan(0)
    expect(value(waits(`${main} N1`, 0.9), steps, false)).toBeUndefined()
    expect(value(waits(`${main} J`, 3.7), steps, false)).toBeUndefined()
    expect(value(waits(`${main} E`, 9), steps, false)).toBeGreaterThan(0)
    expect(value(waits('Anastasya N1', 9), steps, false)).toBeGreaterThan(0)
    const own = rules({
      written: { text, score: waits(`${main} N1`, 9) },
    }).value
    expect(own(waits(`${main} N1`, 9), steps, false)).toBeGreaterThan(0)
  })

  it('finds how long to stay', async () => {
    const { best } = await searchWith(
      (play) => {
        const seconds = Number(
          /YumemizukiMizuki.*W([\d.]+)/.exec(play.text)?.[1]
        )
        return played(
          100 + (seconds ? 50 - Math.abs(seconds - 9.2) * 5 : 0),
          {}
        )
      },
      { job: { members, main, starts: [], fromKits: true, base: played(100) } }
    )
    expect(best[0].text).toMatch(/YumemizukiMizuki [^>]*W9\.[123]/)
  })
})
