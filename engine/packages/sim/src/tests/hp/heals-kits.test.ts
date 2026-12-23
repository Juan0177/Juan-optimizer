import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { kitModels } from '../../kits'
import { parseRotation } from '../../parse'
import { simulateRotation } from '../../simulate'
import type {
  HitElement,
  KitModel,
  RotationCalculation,
  SimHit,
} from '../../types'

const ELEMENTS: Partial<Record<CharacterKey, HitElement>> = {
  Jean: 'anemo',
  Baizhu: 'dendro',
  Escoffier: 'cryo',
  Kaeya: 'cryo',
  Fischl: 'electro',
  TravelerHydro: 'hydro',
  Qiqi: 'cryo',
  Xingqiu: 'hydro',
  Diona: 'cryo',
  SangonomiyaKokomi: 'hydro',
  Skirk: 'cryo',
  Noelle: 'geo',
  Bennett: 'pyro',
}

/** Max HP 20000, every sheet node 3000 (a heal restores 15% of Max HP), other totals as given */
const stats =
  (totals: Record<string, number> = {}): RotationCalculation =>
  (_character, path) => {
    const key = path.join('.')
    if (key === 'total.hp') return 20000
    if (path[0] === 'total') return totals[path[1]] ?? 0
    return 3000
  }

function play(
  members: CharacterKey[],
  text: string,
  options: {
    constellations?: Partial<Record<CharacterKey, number>>
    startHp?: Partial<Record<CharacterKey, number>>
    kits?: Partial<Record<CharacterKey, KitModel>>
    calculate?: RotationCalculation
  } = {}
) {
  return simulateRotation({
    rotation: parseRotation(
      text,
      members.map((characterKey) => ({ characterKey, name: characterKey }))
    ),
    members,
    constellations: options.constellations ?? {},
    elements: Object.fromEntries(members.map((m) => [m, ELEMENTS[m]])),
    repeats: 1,
    keep: 'all',
    calculate: options.calculate ?? stats(),
    kits: options.kits && { ...kitModels, ...options.kits },
    startHp: options.startHp,
  })
}

type Sim = ReturnType<typeof play>
const at = (path: string) => (h: SimHit) => h.path.join('.') === path
/** The heals each member received: time, healer and HP restored with the overflow */
const healed = (sim: Sim, member?: CharacterKey) =>
  sim.hits
    .filter(at('_marker.healed'))
    .filter((h) => !member || h.characterKey === member)
    .map((h) => ({
      t: h.t,
      to: h.characterKey,
      by: h.hpChange!.source,
      heal: h.hpChange!.amount + h.hpChange!.overheal,
    }))
/** When the action written as `text` started */
const startOf = (sim: Sim, text: string) =>
  sim.actions.find((a) => a.text === text)!.start
const windows = (sim: Sim, owner: CharacterKey, path: string[]) =>
  sim.buffWindows
    .filter((w) => w.owner === owner && w.path.join('.') === path.join('.'))
    .map((w) => ({ start: w.start, end: w.end, value: w.value }))

describe('Jean A1 (Wind Companion)', () => {
  it('heals the party for every second Normal Attack hit: the 50% chance as expected heals', () => {
    const sim = play(['Jean', 'Kaeya'], 'Jean N5', {
      startHp: { Jean: 0.5, Kaeya: 0.5 },
    })
    const heals = sim.hits.filter(at('_heal.passive1.a1Regen'))
    const normals = sim.hits.filter(
      (h) => h.characterKey === 'Jean' && h.path[0] === 'normal'
    )
    expect(normals).toHaveLength(5)
    expect(heals.map((h) => h.t)).toEqual([normals[1].t, normals[3].t])
    for (const member of ['Jean', 'Kaeya'] as const)
      expect(healed(sim, member)).toEqual(
        heals.map((h) => ({ t: h.t, to: member, by: 'Jean', heal: 3000 }))
      )
  })
})

describe('Baizhu', () => {
  it('C2: the Splice heals the active member 51 frames after the hit that sends it', () => {
    const sim = play(['Baizhu', 'Kaeya'], 'Baizhu N1 -> Kaeya N1 W2', {
      constellations: { Baizhu: 2 },
      startHp: { Baizhu: 0.5, Kaeya: 0.5 },
    })
    const splice = sim.hits.find(
      (h) => h.label === 'Gossamer Sprite: Splice (C2)'
    )
    const heal = sim.hits.filter(at('_heal.constellation2.heal'))
    expect(splice).toBeDefined()
    expect(heal.map((h) => h.t)).toEqual([splice!.t - 13 + 51])
    expect(healed(sim).filter((h) => h.t === heal[0].t)).toEqual([
      { t: heal[0].t, to: heal[0].onField, by: 'Baizhu', heal: 3000 },
    ])
    // (below C2: none)
    expect(
      play(['Baizhu', 'Kaeya'], 'Baizhu N1 -> Kaeya N1 W2').hits.filter(
        at('_heal.constellation2.heal')
      )
    ).toEqual([])
  })

  it('C2: only the active member’s damage sends a Splice, not their shields, heals or markers', () => {
    // (Holistic Revivification's first Seamless Shield at 81 is a marker; its first damage is
    // the refresh's Spiritvein, 81 + 142 + 29)
    const sim = play(['Baizhu', 'Kaeya'], 'Baizhu Q W5', {
      constellations: { Baizhu: 2 },
    })
    const splices = sim.hits.filter(
      (h) => h.label === 'Gossamer Sprite: Splice (C2)'
    )
    const vein = sim.hits.find((h) => h.label === 'Spiritvein')
    expect(vein?.t).toBe(81 + 142 + 29)
    expect(splices[0].t).toBe(vein!.t + 13)
  })

  it('A1: follows the active member’s HP, checked at the start, on each swap and each HP change', () => {
    const skirk: KitModel = {
      characterKey: 'Skirk',
      element: 'cryo',
      source: 'test',
      onStart(c) {
        c.at(30, (a) => a.healAmount('Skirk', 'Skirk', 4000))
        c.at(60, (a) => a.drainHp('Skirk', 0.3))
      },
      act: () => ({ frames: 1 }),
    }
    const sim = play(['Skirk', 'Baizhu'], 'Skirk W2 -> Baizhu W1 -> Skirk W1', {
      startHp: { Skirk: 0.4 },
      kits: { Skirk: skirk },
    })
    const waitOf = (member: CharacterKey, after = 0) =>
      sim.waits!.find((w) => w.characterKey === member && w.start > after)!
        .start
    expect(
      windows(sim, 'Baizhu', ['Baizhu', 'a1HpStatus']).map((w) => [
        w.start,
        w.value,
      ])
    ).toEqual([
      [0, 'below'],
      [30, 'above'],
      [60, 'below'],
      [waitOf('Baizhu'), 'above'],
      [waitOf('Skirk', 120), 'below'],
    ])
  })
})

describe('Escoffier C4', () => {
  it('heals once more at her CRIT Rate’s chance, up to 7 extra heals a Burst (the expected ones)', () => {
    const run = (critRate_: number, c: number) =>
      play(['Escoffier', 'Kaeya'], 'Escoffier Q W16', {
        constellations: { Escoffier: c },
        calculate: stats({ critRate_ }),
      }).hits.filter((h) => h.path.join('.') === '_heal.passive1.heal')
    const half = run(0.5, 4)
    const base = half.filter((h) => h.label === 'Rehab Diet')
    const extra = half.filter((h) => h.label === 'Rehab Diet (C4)')
    expect(base).toHaveLength(15)
    // (0.5 a heal: every second one, until 7)
    expect(extra.map((h) => h.t)).toEqual(
      [1, 3, 5, 7, 9, 11, 13].map((i) => base[i].t)
    )
    expect(run(1, 4).filter((h) => h.label === 'Rehab Diet (C4)')).toHaveLength(
      7
    )
    expect(run(1, 3).filter((h) => h.label === 'Rehab Diet (C4)')).toHaveLength(
      0
    )
  })
})

describe('Kaeya A1 (Cold-Blooded Strike)', () => {
  it('heals Kaeya at each Frostgnaw hit', () => {
    const sim = play(['Kaeya', 'Jean'], 'Kaeya E -> Jean N1', {
      startHp: { Kaeya: 0.5, Jean: 0.5 },
    })
    const frostgnaw = sim.hits.find((h) => h.label === 'Frostgnaw')!
    expect(healed(sim)).toEqual([
      { t: frostgnaw.t, to: 'Kaeya', by: 'Kaeya', heal: 3000 },
    ])
  })
})

describe('Fischl C4', () => {
  const heals = (sim: Sim) => healed(sim, 'Fischl')
  it('heals her a frame after her Burst’s Oz comes: its form ending, or her swap cutting it', () => {
    const full = play(['Fischl', 'Kaeya'], 'Fischl Q W3', {
      constellations: { Fischl: 4 },
      startHp: { Fischl: 0.5 },
    })
    expect(heals(full)).toEqual([
      { t: 114, to: 'Fischl', by: 'Fischl', heal: 3000 },
    ])
    const cut = play(['Fischl', 'Kaeya'], 'Fischl Q -> Kaeya N1', {
      constellations: { Fischl: 4 },
      startHp: { Fischl: 0.5 },
    })
    // (her swap starts at 24: the Oz 1 frame after it is done, kqmsim's burstShortOz)
    expect(heals(cut).map((h) => h.t)).toEqual([startOf(cut, 'N1') + 2])
    expect(
      heals(
        play(['Fischl', 'Kaeya'], 'Fischl Q W3', {
          constellations: { Fischl: 3 },
          startHp: { Fischl: 0.5 },
        })
      )
    ).toEqual([])
  })
})

describe('Hydro Traveler: Sourcewater Droplets', () => {
  it('reads D[pickup=2] and gcsim’s D[pickup_droplets=2] for Hydro Traveler only, 0 to 4', () => {
    const names = ['TravelerHydro', 'Xingqiu'].map((characterKey) => ({
      characterKey: characterKey as CharacterKey,
      name: characterKey,
    }))
    const dash = (text: string) => {
      const parsed = parseRotation(text, names)
      return { action: parsed.steps[0]?.actions[0], warnings: parsed.warnings }
    }
    expect(dash('TravelerHydro D[pickup=2]').action).toMatchObject({
      kind: 'dash',
      pickup: 2,
    })
    expect(dash('TravelerHydro D[pickup_droplets=3]').action).toMatchObject({
      pickup: 3,
    })
    for (const [text, warning] of [
      ['TravelerHydro D[pickup=5]', /0 to 4 Droplets/],
      ['Xingqiu D[pickup=2]', /only Hydro Traveler's dash/],
      ['TravelerHydro E[pickup=2]', /not one of its settings/],
    ] as const) {
      const { action, warnings } = dash(text)
      expect(action).not.toHaveProperty('pickup')
      expect(warnings.join(' ')).toMatch(warning)
    }
  })

  it('A1: a held Skill leaves 4 Droplets, 1 a second; a dash picks up those written: 7% Max HP each', () => {
    const sim = play(
      ['TravelerHydro', 'Kaeya'],
      'TravelerHydro hE D[pickup=4]',
      {
        startHp: { TravelerHydro: 0.4 },
      }
    )
    const dash = startOf(sim, 'D[pickup=4]')
    const heals = sim.hits.filter(at('_heal.passive1.heal'))
    expect(heals.map((h) => h.t)).toEqual([dash, dash, dash, dash])
    expect(healed(sim).map((h) => h.to)).toEqual(Array(4).fill('TravelerHydro'))
    // (2 now, the other 2 on the next dash; kqmsim's pickup_droplets is the same setting)
    const twice = play(
      ['TravelerHydro', 'Kaeya'],
      'TravelerHydro hE D[pickup=2] D[pickup_droplets=4]'
    )
    expect(
      twice.hits.filter(at('_heal.passive1.heal')).map((h) => h.t)
    ).toEqual([
      ...Array(2).fill(startOf(twice, 'D[pickup=2]')),
      ...Array(2).fill(startOf(twice, 'D[pickup_droplets=4]')),
    ])
    // (a plain dash picks up none, as kqmsim's; a dash after they are gone, 878 frames, none either)
    for (const text of [
      'TravelerHydro hE',
      'TravelerHydro hE D',
      'TravelerHydro hE W15 D[pickup=4]',
    ])
      expect(
        play(['TravelerHydro', 'Kaeya'], text).hits.filter(
          at('_heal.passive1.heal')
        )
      ).toEqual([])
  })

  it('C6: each pickup also heals the member with the lowest HP share 6% of their Max HP', () => {
    const sim = play(
      ['TravelerHydro', 'Kaeya'],
      'TravelerHydro hE D[pickup=4]',
      {
        constellations: { TravelerHydro: 6 },
        startHp: { Kaeya: 0.3 },
      }
    )
    const dash = startOf(sim, 'D[pickup=4]')
    const c6 = healed(sim).filter((h) => h.to === 'Kaeya')
    expect(c6).toEqual(
      Array(4).fill({ t: dash, to: 'Kaeya', by: 'TravelerHydro', heal: 1200 })
    )
    // (all full: the Traveler on ties)
    const full = play(
      ['TravelerHydro', 'Kaeya'],
      'TravelerHydro hE D[pickup=4]',
      {
        constellations: { TravelerHydro: 6 },
      }
    )
    expect(
      full.hits.filter(at('_heal._percent')).map((h) => h.healTargets)
    ).toEqual(Array(4).fill(['TravelerHydro']))
  })
})

describe('Qiqi A1', () => {
  it('gives the active member who triggers a reaction under Herald of Frost +20% Incoming Healing for 8 s', () => {
    const sim = play(['Qiqi', 'Xingqiu'], 'Qiqi E -> Xingqiu E')
    const reaction = sim.hits.find(
      (h) => h.path[0] === '_reaction' && h.characterKey === 'Xingqiu'
    )!
    expect(reaction).toBeDefined()
    const a1 = sim.buffWindows.filter(
      (w) => w.path.join('.') === 'Qiqi.a1Recipient'
    )
    expect(a1[0]).toMatchObject({
      start: reaction.t,
      end: reaction.t + 480,
      value: 'on',
      recipient: 'Xingqiu',
      hitlag: 'recipient',
    })
    // (the sheet's switch, for the active member, is off: the play gives it)
    expect(windows(sim, 'Qiqi', ['Qiqi', 'QiqiA1'])).toEqual([
      { start: 0, end: Number.MAX_SAFE_INTEGER, value: '' },
    ])
    // (without Herald of Frost: none)
    expect(
      play(['Qiqi', 'Xingqiu'], 'Qiqi N1 -> Xingqiu E').buffWindows.filter(
        (w) => w.path.join('.') === 'Qiqi.a1Recipient'
      )
    ).toEqual([])
  })
})

describe('Diona C6', () => {
  it('gives the active member EM above 50% HP, Incoming Healing at 50% or less, by their HP at each tick', () => {
    const sim = play(['Diona', 'Kaeya'], 'Diona Q W13', {
      constellations: { Diona: 6 },
      startHp: { Diona: 0.3 },
    })
    const c6 = windows(sim, 'Diona', ['Diona', 'Constellation6'])
    expect(c6).toHaveLength(25)
    expect(c6.map((w) => w.start)).toEqual(
      Array.from({ length: 25 }, (_, i) => 88 + 30 * i)
    )
    // (her field's heals, 15% each from frame 178, take her from 30% above half by the second)
    const above = healed(sim, 'Diona')[1].t
    for (const w of c6)
      expect(w.value).toBe(
        w.start < above ? 'lower' : w.start > above ? 'higher' : w.value
      )
    expect(c6.some((w) => w.value === 'lower')).toBe(true)
    expect(c6.at(-1)!.value).toBe('higher')
  })
})

describe('Kokomi', () => {
  const garment = (sim: Sim) =>
    sim.hits
      .filter((h) => h.path[0] === '_heal' && h.label.startsWith('Ceremonial'))
      .map((h) => [h.path.slice(1).join('.'), h.healTargets])

  it('C2: her heals add the bonus only for the members at 50% HP or less as they come', () => {
    const sim = play(
      ['SangonomiyaKokomi', 'Kaeya'],
      'SangonomiyaKokomi E Q N1 W1',
      { constellations: { SangonomiyaKokomi: 2 }, startHp: { Kaeya: 0.4 } }
    )
    expect(garment(sim)).toEqual([
      ['burst.heal', ['SangonomiyaKokomi']],
      ['constellation2.burstHeal', ['Kaeya']],
    ])
    // (Bake-Kurage heals the active member, Kokomi, at full HP: no bonus)
    expect(
      sim.hits
        .filter((h) => h.label.startsWith('Bake-Kurage (Heal'))
        .every((h) => h.path.join('.') === '_heal.skill.heal')
    ).toBe(true)
    expect(
      windows(sim, 'SangonomiyaKokomi', ['SangonomiyaKokomi', 'c2'])
    ).toEqual([{ start: 0, end: Number.MAX_SAFE_INTEGER, value: '' }])
    // (C1: the heal as it was)
    expect(
      garment(
        play(['SangonomiyaKokomi', 'Kaeya'], 'SangonomiyaKokomi E Q N1 W1', {
          constellations: { SangonomiyaKokomi: 1 },
          startHp: { Kaeya: 0.4 },
        })
      )
    ).toEqual([['burst.heal', ['SangonomiyaKokomi', 'Kaeya']]])
  })

  it('C2: Bake-Kurage’s heal of a low active member is the one with the bonus', () => {
    const sim = play(
      ['SangonomiyaKokomi', 'Kaeya'],
      'SangonomiyaKokomi E W12',
      {
        constellations: { SangonomiyaKokomi: 2 },
        startHp: { SangonomiyaKokomi: 0.2 },
      }
    )
    // (15% a heal: 0.2, 0.35, 0.5 get it, then 0.65 does not)
    expect(
      sim.hits
        .filter((h) => h.label.startsWith('Bake-Kurage (Heal'))
        .slice(0, 4)
        .map((h) => h.path.slice(1).join('.'))
    ).toEqual([
      'constellation2.skillHeal',
      'constellation2.skillHeal',
      'constellation2.skillHeal',
      'skill.heal',
    ])
  })

  it('C6: a member at 80% HP or more before her heal comes gives it (the game’s per-member pick)', () => {
    const sim = play(
      ['SangonomiyaKokomi', 'Kaeya'],
      'SangonomiyaKokomi Q N2 W1',
      {
        constellations: { SangonomiyaKokomi: 6 },
        startHp: { SangonomiyaKokomi: 0.75, Kaeya: 0.75 },
      }
    )
    const heals = sim.hits.filter(
      (h) => h.label === 'Ceremonial Garment (Heal)'
    )
    expect(heals).toHaveLength(2)
    // (the first heal finds both at 75%: none; the second at 90%)
    expect(
      windows(sim, 'SangonomiyaKokomi', ['SangonomiyaKokomi', 'c6']).map(
        (w) => w.start
      )
    ).toEqual([heals[1].t + 1])
  })
})

describe('Noelle’s Breastplate', () => {
  it('heals the party from her Skill’s and Burst’s own hits too (C1: every hit in Sweeping Time)', () => {
    const sim = play(['Noelle', 'Bennett'], 'Noelle E Q W3', {
      constellations: { Noelle: 1 },
      startHp: { Noelle: 0.3, Bennett: 0.3 },
    })
    const strikes = sim.hits
      .filter((h) => h.characterKey === 'Noelle' && h.path[0] === 'burst')
      .map((h) => h.t)
    expect(strikes).toHaveLength(2)
    for (const member of ['Noelle', 'Bennett'] as const)
      expect(healed(sim, member).map((h) => h.t)).toEqual(strikes)
  })
})
