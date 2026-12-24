import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { convert, type Entry, keptOfTeam, type Raw } from './rotationEntry'

const NAMES = ['kamisatoayaka', 'bennett', 'xiangling', 'xilonen']
const script = (
  body: string,
  { names = NAMES, start = 'bennett' } = {}
) => `${names.map((n) => `${n} char lvl=90/90 cons=0 talent=9,9,9;`).join('\n')}
options iteration=1000;
target lvl=100 resist=0.1;
active ${start};
${body}`
const raw = (config: string, extra: Partial<Raw> = {}): Raw => ({
  _id: 'abcdef123456',
  config,
  submitter: 'someone',
  summary: {
    char_names: NAMES,
    target_count: 1,
    mean_dps_per_target: 50000,
  },
  ...extra,
})
const loop = (body: string) => `for let i = 0; i < 4; i = i + 1 {\n${body}\n}`
const PLAIN = loop(`  bennett skill;
  xiangling skill;
  xilonen skill;
  kamisatoayaka skill, attack:30;`)
const entryOf = (config: string, extra?: Partial<Raw>) => {
  const result = convert(raw(config, extra), new Map())
  expect(result).toBeTypeOf('object')
  return result as Entry
}
const dropOf = (config: string) => convert(raw(config), new Map())

describe('rotation library: one database entry', () => {
  it('keeps a clean one with its link, author and constellations', () => {
    const entry = entryOf(script(PLAIN))
    expect(entry.members).toEqual([
      'KamisatoAyaka',
      'Bennett',
      'Xiangling',
      'Xilonen',
    ])
    expect(entry.source).toEqual({
      name: 'KQM database',
      url: 'https://db.kqm.gg/db/abcdef123456',
      author: 'someone',
    })
    expect(entry.constellations.Bennett).toBe(0)
    expect(entry.seconds).toBeGreaterThanOrEqual(5)
  })

  it('stores no author that is only an account id', () => {
    expect(
      entryOf(script(PLAIN), { submitter: '1131633733393453077' }).source.author
    ).toBe('')
  })

  it('makes main the member longest on the field: an N15 is not one action’s worth', () => {
    // (Bennett has five actions, Ayaka one long one)
    const entry = entryOf(
      script(
        loop(`  bennett skill, attack, jump, attack, jump;
  xiangling skill;
  xilonen skill;
  kamisatoayaka attack:30;`)
      )
    )
    expect(entry.main).toBe('KamisatoAyaka')
  })

  it('makes main the member longest on the field: a while body is played again and again', () => {
    const entry = entryOf(
      script(
        loop(`  bennett skill, attack, jump, attack, jump;
  xiangling skill, attack:3;
  xilonen skill, attack:3;
  kamisatoayaka skill;
  while .kamisatoayaka.skill.cd > 60 {
    kamisatoayaka attack;
  }`)
      )
    )
    expect(entry.main).toBe('KamisatoAyaka')
  })

  it('drops one pass of a priority loop, a switch or an else-if chain', () => {
    const cases = `while 1 {
  switch {
    case .bennett.skill.ready:
      bennett skill;
    case .xiangling.skill.ready:
      xiangling skill;
    default:
      kamisatoayaka attack;
  }
}`
    expect(dropOf(script(cases))).toBe('priority loop')
    const chain = `while 1 {
  if .bennett.skill.ready {
    bennett skill;
  } else if .xiangling.skill.ready {
    xiangling skill;
  } else {
    kamisatoayaka attack;
  }
}`
    expect(dropOf(script(chain))).toBe('priority loop')
  })

  it('drops a rotation under 5 seconds', () => {
    expect(
      dropOf(
        script(
          'bennett attack;\nxiangling attack;\nxilonen attack;\nkamisatoayaka attack;'
        )
      )
    ).toBe('under 5 s')
  })

  it('drops a team with a member who never acts', () => {
    expect(
      dropOf(
        script(
          loop(
            '  bennett skill;\n  xiangling skill;\n  kamisatoayaka skill, attack:30;'
          )
        )
      )
    ).toBe('a member never acts')
  })

  it('drops one without every member’s constellations', () => {
    expect(dropOf(script(PLAIN).replace(' cons=0', ''))).toBe(
      'no constellations'
    )
  })
})

describe('rotation library: what one team keeps', () => {
  const team: CharacterKey[] = ['KamisatoAyaka', 'Bennett']
  const of = (cons: number, dps: number): Entry => ({
    members: team,
    main: 'KamisatoAyaka',
    text: '',
    seconds: 20,
    constellations: { KamisatoAyaka: cons, Bennett: 0 },
    dps,
    source: { name: 'KQM database', url: `${cons}-${dps}`, author: '' },
  })

  it('one per constellation set, highest dps first, three at most', () => {
    const kept = keptOfTeam([of(0, 10), of(0, 20), of(1, 30), of(2, 40)])
    expect(kept.map((e) => e.dps)).toEqual([40, 30, 20])
  })

  it('never crowds out the set with the fewest constellations', () => {
    const kept = keptOfTeam([of(0, 10), of(1, 30), of(2, 40), of(6, 90)])
    expect(kept.map((e) => e.dps)).toEqual([90, 40, 10])
  })
})
