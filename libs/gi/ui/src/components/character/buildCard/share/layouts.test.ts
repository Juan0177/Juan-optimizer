import { type ShareLayout, shareKit } from './kit'
import { TEAM_LAYOUTS, VERSIONS_LAYOUTS } from './layouts'
import {
  pct,
  type TeamPictureMember,
  type TeamPictureModel,
  type VersionsPictureModel,
} from './model'
import { joinNotes } from './notes'
import { sharePalette } from './palettes'
import type { ShareRotation } from './parts'

type Drawn = {
  value: string
  left: number
  right: number
  y: number
  size: number
}

/** A canvas that writes down the text drawn on it, each letter about as wide as Inter's */
function paper() {
  const drawn: Drawn[] = []
  const filled: { w: number; h: number; color: string }[] = []
  let size = 10
  let hidden = false
  let empty = false
  const saved: boolean[] = []
  const widthOf = (value: string) =>
    [...value].reduce(
      (w, c) =>
        w +
        size *
          (c === ' ' || "'.,·:".includes(c)
            ? 0.29
            : /[0-9A-Z%]/.test(c)
              ? 0.66
              : /[\u3000-\uffff]/.test(c)
                ? 1
                : 0.57),
      0
    )
  const ctx = {
    set font(value: string) {
      size = Number(/([\d.]+)px/.exec(value)?.[1])
    },
    measureText: (value: string) => ({ width: widthOf(value) }),
    fillText: (value: string, left: number, y: number) => {
      if (!hidden && value.trim())
        drawn.push({ value, left, right: left + widthOf(value), y, size })
    },
    save: () => saved.push(hidden),
    restore: () => {
      hidden = saved.pop() ?? false
    },
    rect: (_x: number, _y: number, w: number) => {
      empty = !w
    },
    clip: () => {
      hidden ||= empty
      empty = false
    },
    createLinearGradient: () => ({ addColorStop: () => {} }),
    beginPath: () => {},
    roundRect: () => {},
    fill: () => {},
    stroke: () => {},
    fillStyle: '',
    fillRect: (_x: number, _y: number, w: number, h: number) => {
      filled.push({ w, h, color: ctx.fillStyle })
    },
    drawImage: () => {},
  }
  return { drawn, filled, ctx: ctx as unknown as CanvasRenderingContext2D }
}

/** What a layout writes, and the picture's size */
function pictured<M>(layout: ShareLayout<M>, model: M) {
  const W = layout.width(model)
  const p = sharePalette('paper', '#4cc2f1')
  const measured = Math.ceil(layout.draw(shareKit(paper().ctx, p), model))
  const { drawn, filled, ctx } = paper()
  const H = Math.ceil(layout.draw(shareKit(ctx, p), model, measured))
  // (without spaces: a figure's digits are drawn one by one, a long name on several lines)
  const words = drawn.map((t) => t.value.replace(/ /g, '')).join('')
  const has = (value: string) => words.includes(value.replace(/ /g, ''))
  return { W, H, measured, drawn, filled, has }
}

const image = { naturalWidth: 256, naturalHeight: 256 } as HTMLImageElement
const LONG: [name: string, weapon: string, sets: string[]][] = [
  [
    'Yumemizuki Mizuki',
    "Rainbow Serpent's Rain Bow",
    ['Scroll of the Hero of Cinder City'],
  ],
  [
    'Sangonomiya Kokomi',
    'Splendor of Tranquil Waters',
    ['Golden Troupe', "Wanderer's Troupe"],
  ],
  [
    'Kaedehara Kazuha',
    'Tome of the Eternal Flow',
    ["Shimenawa's Reminiscence", 'Emblem of Severed Fate'],
  ],
  [
    'Traveler (Electro)',
    'A Thousand Blazing Suns',
    [
      'Nighttime Whispers in the Echoing Woods',
      'Scroll of the Hero of Cinder City',
    ],
  ],
]
const GERMAN: typeof LONG = [
  [
    'Yumemizuki Mizuki',
    'Regenakkorde der Regenbogenschlange',
    ['Bedrückende Desillusionierung im Schatten'],
  ],
  [
    'Sangonomiya Kokomi',
    '„Megamagisches Schwert des ultimativen Oberherrn“',
    [
      'Nächtliches Geflüster in den widerhallenden Wäldern',
      'Schriftrolle des Recken der aschenen Stadt',
    ],
  ],
  [
    'Kaedehara Kazuha',
    'Karmesinrotes Federkleid des Astralgeiers',
    ['Wappen des getrennten Schicksals', 'Blumen des verlorenen Paradieses'],
  ],
  [
    'Lumine (Elektro)',
    'Von den Heldentaten der Drachenbezwinger',
    ['Feuer durchwandernder Heiliger', 'Ins Herz geschlossenes Mädchen'],
  ],
]
const CJK: typeof LONG = [
  ['夢見月瑞希', '静水流涌之辉', ['烬城勇者绘卷']],
  ['珊瑚宮心海', '不灭月华', ['黄金剧团', '流浪大地的乐团']],
  ['楓原万葉', '若水', ['追忆之注连', '绝缘之旗印']],
  ['旅行者', '焚曜千阳', ['千岩牢固']],
]
const member = (
  [name, weapon, sets]: (typeof LONG)[number],
  i: number
): TeamPictureMember => ({
  name,
  constellation: [2, 6, 0, 6][i],
  hue: '#4cc2f1',
  face: image,
  splash: image,
  weapon: { name: weapon, refinement: 5, icon: image },
  sets: sets.map((set) => ({ name: set, icon: image })),
  damage: '1,893,204',
  share: [0.609, 0.291, 0.069, 0.031][i],
  field: '12.4s',
  er: '178%',
})
const rotations = (n: number): ShareRotation[] => [
  {
    label: 'First rotation',
    turns: [{ text: 'Kokomi E Q', member: 0, actions: 'E Q' }],
  },
  {
    label: 'Rotation',
    turns: Array.from({ length: 11 }, (_, i) => ({
      text: `Member E N2CJ N2CJ N2CJ N2CJ Q${i}`,
      member: i % n,
      actions: `E N2CJ N2CJ N2CJ N2CJ Q${i}`,
    })),
  },
]
const labels = {
  team: 'Team',
  member: 'Member',
  weapon: 'Weapon',
  sets: 'Artifacts',
  damage: 'Damage',
  share: 'Share',
  field: 'Field',
  er: 'ER req',
  total: 'Total',
  dpr: 'DPR',
  dps: 'DPS',
  enemy: 'Enemy',
  notes: 'Notes',
}
const enemy =
  'Battle-Hardened Chimeric Shellspinner Lv. 120 · RES 10% · Pyro 60% · DEF −30%'
const standard =
  'KQM Standard with 5★ sets, 2 rolls more · Talents 9/13/13 · Kazuha off field'
const mode = 'Stygian Onslaught'
/** As long as notes can be: their own lines, a word longer than any line, one without spaces */
const TYPED = [
  'Two targets for the first ten seconds, then the boss alone: Kokomi heals on the second one',
  'https://example.com/a-guide-that-is-on-a-page/with-an-address-of-no-end/and-no-place-to-break-it-at-all-until-here',
  `Mizuki${'z'.repeat(240)}`,
  '夢見月瑞希の元素スキルは二回目の爆発の直前に使う。珊瑚宮心海は最初の二十秒だけ回復に回る',
]

const teamOf = (n: number, names = LONG): TeamPictureModel => ({
  name: 'A team whose rotation is long, and its name is longer still than that',
  members: names.slice(0, n).map(member),
  figure: '1,150,817',
  unit: 'DPS',
  line: '23,106,837 DPR  ·  20.6s rotation',
  total: '23,106,837',
  dps: '1,150,817',
  seconds: '20.6s rotation',
  rotations: rotations(n),
  enemy,
  notes: standard,
  foot: joinNotes([`Enemy ${enemy}`, standard]),
  stamp: 'Stellar Optimizer v1.119.1 · 27 Dec 2026',
  mark: image,
  labels: { ...labels, er: 'ER' },
})
const versionsOf = (n: number, names = LONG): VersionsPictureModel => ({
  title: 'A team whose rotation is long',
  teams: Array.from({ length: n }, (_, i) => {
    const size = 4 - (i % 4)
    return {
      members: names.slice(0, size).map((m, j) => ({
        ...member(m, j),
        signature: 1,
        share: '61%',
      })),
      dps: '1,150,817',
      ratio: 1 - i / 20,
      seconds: '20.6 s',
      rotations: rotations(size),
    }
  }),
  ranked: true,
  foot: joinNotes([standard, 'Steady DPS (rot 3–4)', enemy]),
  stamp: 'Stellar Optimizer v1.119.1 · 27 Dec 2026',
  mark: image,
  labels,
})

/** Two texts over each other, by their capitals (a figure's digits stand a little closer) */
const overlaps = (a: Drawn, b: Drawn) => {
  const size = Math.max(a.size, b.size)
  return (
    Math.min(a.right, b.right) - Math.max(a.left, b.left) > size * 0.1 &&
    Math.min(a.y, b.y) - Math.max(a.y - a.size * 0.72, b.y - b.size * 0.72) > 1
  )
}

function expectWhole({ W, H, measured, drawn }: ReturnType<typeof pictured>) {
  expect(H).toBe(measured)
  // (sorted, each is looked at against those that start before it ends)
  const across = [...drawn].sort((a, b) => a.left - b.left)
  across.forEach((a, i) => {
    for (let j = i + 1; j < across.length && across[j].left < a.right; j++)
      if (overlaps(a, across[j]))
        expect.fail(`"${a.value}" and "${across[j].value}" overlap`)
  })
  for (const { value, left, right, y } of drawn) {
    expect(value).not.toMatch(/…/)
    expect(left, value).toBeGreaterThanOrEqual(0)
    expect(right, value).toBeLessThanOrEqual(W)
    expect(y, value).toBeGreaterThan(0)
    expect(y, value).toBeLessThan(H)
  }
}

describe.each(Object.entries(TEAM_LAYOUTS))('the %s layout', (id, layout) => {
  it.each([1, 2, 3, 4])('has a team of %i whole', (n) => {
    for (const names of [LONG, GERMAN, CJK]) {
      const model = teamOf(n, names)
      const picture = pictured(layout, model)
      expectWhole(picture)
      expect(picture.has(model.figure)).toBe(true)
      for (const m of model.members) {
        const shown = [`C${m.constellation}`, pct(m.share)]
        // (the compact one has faces and icons in place of names)
        if (id !== 'compact')
          shown.push(m.name, m.weapon.name, ...m.sets.map((set) => set.name))
        for (const value of shown) expect(picture.has(value), value).toBe(true)
      }
      for (const { turns } of model.rotations)
        for (const { actions = '' } of turns)
          expect(picture.has(actions), actions).toBe(true)
    }
  })

  it('draws a team without a rotation, a time or an enemy', () => {
    const model = teamOf(4)
    const { dps: _, seconds: __, enemy: ___, ...rest } = model
    const picture = pictured(layout, {
      ...rest,
      members: model.members.map(({ field: _, ...m }) => m),
      figure: model.total,
      unit: 'DPR',
      line: '',
      rotations: [],
      foot: standard,
    })
    expectWhole(picture)
    expect(picture.H).toBeLessThan(pictured(layout, model).H)
  })

  it.each([1, 2, 3, 4])('goes without the name of a team of %i', (n) => {
    const model = teamOf(n)
    const named = pictured(layout, model)
    const picture = pictured(layout, { ...model, name: '' })
    expectWhole(picture)
    expect(named.has('A team whose rotation')).toBe(true)
    expect(picture.has('A team whose rotation')).toBe(false)
    expect(picture.has(model.figure)).toBe(true)
    expect(picture.H).toBeLessThanOrEqual(named.H)
  })

  it.each([
    1, 2, 3, 4,
  ])('says the game mode of a team of %i, with a name or not', (n) => {
    const model = teamOf(n)
    expect(pictured(layout, model).has(mode)).toBe(false)
    for (const over of [{}, { name: '' }, { seconds: undefined, line: '' }]) {
      const picture = pictured(layout, { ...model, mode, ...over })
      expectWhole(picture)
      expect(picture.drawn.filter((t) => t.value.includes(mode))).toHaveLength(
        1
      )
    }
  })

  it('has long notes whole, on lines of their own', () => {
    const notes = TYPED.join('\n')
    const model = teamOf(4)
    const picture = pictured(layout, {
      ...model,
      notes,
      foot: joinNotes([`Enemy ${enemy}`, notes]),
    })
    expectWhole(picture)
    for (const line of TYPED) expect(picture.has(line), line).toBe(true)
    for (const { value } of picture.drawn)
      expect(
        TYPED.filter((line) => value.includes(line.slice(0, 6))).length
      ).toBeLessThan(2)
  })

  it('has no place for notes when there are none', () => {
    const model = teamOf(4)
    const picture = pictured(layout, {
      ...model,
      enemy: undefined,
      notes: '',
      foot: '',
    })
    expectWhole(picture)
    expect(picture.has(labels.notes)).toBe(false)
    expect(picture.has(model.stamp)).toBe(true)
    expect(picture.H).toBeLessThanOrEqual(pictured(layout, model).H)
  })
})

describe('the board layout', () => {
  it('tells members of one element apart in the split', () => {
    const { filled } = pictured(TEAM_LAYOUTS.board, teamOf(4))
    const split = filled.filter((r) => r.h === 16 && r.w > 2)
    expect(split).toHaveLength(4)
    expect(new Set(split.map((r) => r.color)).size).toBe(4)
  })

  it('leaves a dash between two names at the end of its line', () => {
    const { drawn, has } = pictured(TEAM_LAYOUTS.board, {
      ...teamOf(4),
      name: 'Mizuki - Odette - Anastasya | Lumine',
    })
    expect(has('Mizuki - Odette - Anastasya | Lumine')).toBe(true)
    for (const { value } of drawn) expect(value).not.toMatch(/^[-|]/)
  })
})

describe.each(
  Object.entries(VERSIONS_LAYOUTS)
)('the %s layout of versions', (_id, layout) => {
  it.each([1, 2, 3, 4, 5, 8, 12, 20, 70])('has %i teams whole', (n) => {
    for (const names of [LONG, GERMAN, CJK]) {
      const model = versionsOf(n, names)
      const picture = pictured(layout, model)
      expectWhole(picture)
      const count = picture.drawn.filter((t) => t.value === '1,150,817')
      expect(count).toHaveLength(n)
    }
  })

  it.each([12, 16, 30, 70])('makes no strip of %i teams', (n) => {
    const { W, H } = pictured(layout, versionsOf(n))
    expect(W / H).toBeGreaterThan(0.45)
    expect(W / H).toBeLessThan(2.4)
  })

  it('goes without the name, and says the game mode with it or without', () => {
    const model = versionsOf(4)
    const plain = pictured(layout, model)
    const unnamed = pictured(layout, { ...model, title: '' })
    expect(plain.has(model.title)).toBe(true)
    expect(plain.has(mode)).toBe(false)
    expect(unnamed.has(model.title)).toBe(false)
    expect(unnamed.H).toBeLessThan(plain.H)
    for (const picture of [
      unnamed,
      pictured(layout, { ...model, mode }),
      pictured(layout, { ...model, title: '', mode }),
    ])
      expectWhole(picture)
    expect(pictured(layout, { ...model, mode }).has(mode)).toBe(true)
    expect(pictured(layout, { ...model, title: '', mode }).has(mode)).toBe(true)
  })

  it('has long notes whole, and no place for them when there are none', () => {
    const model = versionsOf(4)
    const long = pictured(layout, { ...model, foot: TYPED.join('\n') })
    expectWhole(long)
    for (const line of TYPED) expect(long.has(line), line).toBe(true)
    const none = pictured(layout, { ...model, foot: '' })
    expectWhole(none)
    expect(none.H).toBeLessThanOrEqual(pictured(layout, model).H)
  })

  it('numbers the teams only when they are ranked', () => {
    const places = (ranked: boolean) =>
      pictured(layout, { ...versionsOf(4), ranked }).drawn.filter((t) =>
        /^#?4$/.test(t.value)
      ).length
    expect(places(true)).toBe(1)
    expect(places(false)).toBe(0)
  })
})

describe('the simple layout of versions', () => {
  it('is only the tables without a name, the rotations as text', () => {
    const model = { ...versionsOf(2), title: '' }
    const { drawn, has } = pictured(VERSIONS_LAYOUTS.simple, model)
    expect(drawn[0].value).toBe(model.teams[0].dps)
    for (const { text } of model.teams.flatMap(({ rotations }) =>
      rotations.flatMap(({ turns }) => turns)
    ))
      expect(has(text), text).toBe(true)
    expect(has('100%')).toBe(false)
  })
})

// juanlab: la vista Dettagliata in ogni impaginazione, e il danno per rotazione delle varianti
const DETAILS = {
  mainsTitle: 'Statistiche principali',
  statsTitle: 'Statistiche (fuori combattimento)',
  mains: [
    { slot: 'Sabbie', stat: 'Ricarica di energia' },
    { slot: 'Calice', stat: 'Bonus danni Hydro' },
    { slot: 'Corona', stat: 'Danni CRIT' },
  ],
  stats: [
    { label: 'PS', value: '41.582' },
    { label: 'ATT', value: '1.204' },
    { label: 'DIF', value: '812' },
    { label: 'Maestria elementale', value: '187' },
    { label: 'Tasso CRIT', value: '71,4%' },
    { label: 'Danni CRIT', value: '185,2%' },
    { label: 'Ricarica di energia', value: '151,2%' },
    { label: 'Bonus danni Hydro', value: '61,6%' },
  ],
}
const NOTE =
  "Statistiche fuori combattimento: senza effetti condizionali né compagni. L'ER nella tabella è quello della rotazione."

describe.each(
  Object.entries(TEAM_LAYOUTS)
)('the %s layout, detailed (juanlab)', (_id, layout) => {
  it.each([1, 2, 3, 4])('has the stats of a team of %i whole', (n) => {
    for (const names of [LONG, GERMAN, CJK]) {
      const model = teamOf(n, names)
      const detailed = {
        ...model,
        members: model.members.map((m) => ({ ...m, details: DETAILS })),
        detailsNote: NOTE,
      }
      const picture = pictured(layout, detailed)
      expectWhole(picture)
      for (const value of [
        DETAILS.mainsTitle,
        'Bonus danni Hydro',
        '41.582',
        NOTE,
      ])
        expect(picture.has(value), value).toBe(true)
      expect(picture.H).toBeGreaterThan(pictured(layout, model).H)
      // (il timbro resta in fondo, sotto le statistiche)
      const stamp = picture.drawn.find((t) => t.value === model.stamp)!
      const last = picture.drawn.filter((t) => t.value === 'Bonus danni Hydro')
      expect(last).toHaveLength(2 * n)
      for (const t of last) expect(stamp.y).toBeGreaterThan(t.y)
    }
  })
})

describe.each(
  Object.entries(VERSIONS_LAYOUTS)
)('the %s layout of versions, detailed (juanlab)', (_id, layout) => {
  it.each([1, 2, 4, 8])('has the stats of %i teams whole', (n) => {
    for (const names of [LONG, GERMAN]) {
      const model = versionsOf(n, names)
      const detailed: VersionsPictureModel = {
        ...model,
        labels: { ...model.labels, dpr: 'DPR' },
        detailsNote: NOTE,
        teams: model.teams.map((team) => ({
          ...team,
          dpr: '23,106,837',
          members: team.members.map((m) => ({ ...m, details: DETAILS })),
        })),
      }
      const picture = pictured(layout, detailed)
      expectWhole(picture)
      for (const value of [DETAILS.statsTitle, '41.582', NOTE, '23,106,837'])
        expect(picture.has(value), value).toBe(true)
      expect(picture.H).toBeGreaterThan(pictured(layout, model).H)
    }
  })

  it('draws as Stellar does without details', () => {
    const model = versionsOf(4)
    const { detailsNote: _, ...plain } = { ...model, detailsNote: NOTE }
    expect(pictured(layout, plain).H).toBe(pictured(layout, model).H)
  })
})
