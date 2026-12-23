import { SandboxStorage } from '@genshin-optimizer/common/database'
import { objPathValue } from '@genshin-optimizer/common/util'
import { characterData } from '@genshin-optimizer/engine/formulas'
import type { KitModel, SimulationResult } from '@genshin-optimizer/engine/sim'
import {
  kitModels,
  momentSnapshots,
  parseRotation,
  rotationAttacks,
  simulateRotation,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import { charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum, TeamOptAttack } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { uiDataForTeam } from '@genshin-optimizer/gi/uidata'
import type { NumNode } from '@genshin-optimizer/gi/wr'
import { input } from '@genshin-optimizer/gi/wr'
import { describe, expect, it } from 'vitest'
import { getTeamDataWith } from '../../data'
import { attackHitData, momentTargets } from '../../teamRotationHits'

/** A hit the stand-in schedules from its action: its frame, whose it is, and its node */
interface ProbeHit {
  at: number
  characterKey?: CharacterKey
  path?: string[]
  /** Its stats taken at the action (gcsim's snapshotDelay 0) */
  cast?: true
}

/** Xiangling's stand-in: Guoba's Pyro hits (or reaction markers) at frames from each action */
const probe = (hits: ProbeHit[]): KitModel => ({
  characterKey: 'Xiangling',
  element: 'pyro',
  source: 'test',
  act(c) {
    for (const { at, characterKey, path = ['skill', 'press'], cast } of hits)
      c.hit(at, {
        ...(characterKey && { characterKey }),
        path,
        tag: path[0] === '_reaction' ? 'other' : 'skill',
        element: 'pyro',
        label: `Probe ${at}`,
        ...(cast && { snapshotDelay: 0 }),
      })
    return { frames: 1 }
  },
})

function simulate(
  text: string,
  members: CharacterKey[],
  hits: ProbeHit[],
  constellations: Partial<Record<CharacterKey, number>> = {}
) {
  return simulateRotation({
    rotation: parseRotation(
      text,
      members.map((characterKey) => ({ characterKey, name: characterKey }))
    ),
    members,
    elements: Object.fromEntries(members.map((m) => [m, getCharEle(m)])),
    constellations,
    kits: {
      ...Object.fromEntries(members.map((m) => [m, kitModels[m]])),
      Xiangling: probe(hits),
    },
    repeats: 1,
    keep: 'all',
    reactions: { onHit() {} },
  })
}

function teamDb(
  weapons: Partial<Record<CharacterKey, WeaponKey>>,
  constellations: Partial<Record<CharacterKey, number>> = {}
) {
  const db = new ArtCharDatabase(1, new SandboxStorage({}))
  const loadoutData = (Object.keys(weapons) as CharacterKey[]).map((key) => {
    db.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      constellation: constellations[key] ?? 0,
      talent: { auto: 9, skill: 9, burst: 9 },
    })
    db.weapons.new({
      key: weapons[key]!,
      level: 90,
      ascension: 6,
      refinement: 1,
      location: charKeyToLocCharKey(key),
      lock: false,
    })
    return { teamCharId: db.teamChars.new(key) }
  })
  return {
    db,
    teamId: db.teams.new({ loadoutData: loadoutData as LoadoutDatum[] }),
  }
}

function team(
  weapons: Partial<Record<CharacterKey, WeaponKey>>,
  constellations: Partial<Record<CharacterKey, number>> = {}
) {
  const { db, teamId } = teamDb(weapons, constellations)
  return (attack: TeamOptAttack, characterKey: CharacterKey = 'Xiangling') =>
    attackHitData(db, teamId, 'F', { characterKey, attack })!.hit!.value
}

/** Danica's Burst in Royal Guard, with Stellar Conduct from the team's own reactions */
const royalGuard = () => {
  const members: CharacterKey[] = ['Danica', 'Kaeya', 'Lisa']
  return simulateRotation({
    rotation: parseRotation(
      'Danica E -> Kaeya E -> Lisa E -> Danica Q -> Kaeya N3 W3',
      members.map((characterKey) => ({ characterKey, name: characterKey }))
    ),
    members,
    elements: Object.fromEntries(members.map((m) => [m, getCharEle(m)])),
    constellations: {},
    repeats: 1,
    keep: 'all',
  })
}

/** A probe's attack, as Team Optimize takes it */
const probeAttack = (sim: SimulationResult, at: number) =>
  rotationAttacks(sim).Xiangling!.find((a) => a.description === `Probe ${at}`)!

/** The attack without the owners' snapshots, with `bonusStats` instead */
const plain = (
  { statSnapshots: _, ...attack }: TeamOptAttack,
  bonusStats?: TeamOptAttack['bonusStats']
): TeamOptAttack => ({ ...attack, ...(bonusStats && { bonusStats }) })

describe('buffs that take their owner’s stats when applied (game: a modifier property computed on attach)', () => {
  it('Sucrose’s A4: the EM she had at her Skill hit inside Kazuha’s C2 field, after it ends', () => {
    const members: CharacterKey[] = ['KaedeharaKazuha', 'Sucrose', 'Xiangling']
    const constellations = { KaedeharaKazuha: 2 }
    const sim = simulate(
      'KaedeharaKazuha Q -> Sucrose W7 E -> Xiangling E W12',
      members,
      [{ at: 300 }],
      constellations
    )
    const attack = probeAttack(sim, 300)
    expect(attack.states?.map((s) => s.path[1])).toEqual([
      'skillHit',
      'lockAfterSkill',
    ])
    const damage = team(
      {
        KaedeharaKazuha: 'FreedomSworn',
        Sucrose: 'SacrificialFragments',
        Xiangling: 'TheCatch',
      },
      constellations
    )
    const vaporized = (a: TeamOptAttack) =>
      damage({ ...a, reaction: 'vaporize' })
    // (20% of the +200 she had as the active member then)
    expect(vaporized(attack)).toBeGreaterThan(vaporized(plain(attack)))
    expect(vaporized(attack)).toBeCloseTo(
      vaporized(plain(attack, { eleMas: 40 })),
      6
    )
  })

  it('Kazuha’s A4: the EM he had at the Swirl inside his C2 field, after it ends', () => {
    const members: CharacterKey[] = ['KaedeharaKazuha', 'Xiangling']
    const constellations = { KaedeharaKazuha: 2 }
    const sim = simulate(
      'KaedeharaKazuha Q -> Xiangling E W10',
      members,
      [
        {
          at: 200,
          characterKey: 'KaedeharaKazuha',
          path: ['_reaction', 'pyroSwirl'],
        },
        { at: 580 },
      ],
      constellations
    )
    const swap = sim.actions[1].start
    expect(sim.buffWindows.find((w) => w.path[1] === 'c2')!.end).toBeLessThan(
      swap + 580
    )
    const attack = probeAttack(sim, 580)
    const damage = team(
      { KaedeharaKazuha: 'FreedomSworn', Xiangling: 'TheCatch' },
      constellations
    )
    // (0.04% per EM of the field's +200)
    expect(damage(attack)).toBeCloseTo(
      damage(plain(attack, { pyro_dmg_: 8 })),
      6
    )
  })

  it('Rosaria’s A4: the CRIT Rate she had at her Burst, her A1’s included, after A1 ends', () => {
    const sim = simulate(
      'Rosaria E Q -> Xiangling E W12',
      ['Rosaria', 'Xiangling'],
      [{ at: 400 }]
    )
    const attack = probeAttack(sim, 400)
    expect(attack.states?.map((s) => s.path[1])).toEqual(['RosariaA4'])
    const damage = team({ Rosaria: 'Deathmatch', Xiangling: 'TheCatch' })
    // (15% of A1's 12%)
    expect(damage(attack)).toBeCloseTo(
      damage(plain(attack, { critRate_: 1.8 })),
      6
    )
  })

  it('Nahida’s A1: the party’s EM when the Shrine goes up, for the member on the field only', () => {
    const sim = simulate(
      'Nahida Q -> Xiangling E W8',
      ['Nahida', 'Xiangling'],
      [
        { at: 200 },
        { at: 200, characterKey: 'Nahida', path: ['skill', 'karmaDmg'] },
      ]
    )
    const fieldUp = sim.actions[0].start + 66
    const a1 = sim.buffWindows.filter(
      (w) => w.path[1] === 'condA1ActiveInBurst'
    )
    expect(a1.length).toBeGreaterThan(1)
    expect(a1.every((w) => w.snapshotT === fieldUp)).toBe(true)
    const nahida = (a: TeamOptAttack) =>
      a.statSnapshots?.filter((s) => s.characterKey === 'Nahida') ?? []
    expect(nahida(probeAttack(sim, 200))).toEqual([
      expect.objectContaining({
        recipient: 'Xiangling',
        stat: 'eleMas',
        level: 'total',
      }),
    ])
    const offField = rotationAttacks(sim).Nahida!.find(
      (a) => a.description === 'Probe 200'
    )!
    expect(nahida(offField)).toEqual([])
  })

  it('Chevreuse’s A4: for the Pyro and Electro members only', () => {
    const sim = simulate(
      'Xiangling E -> Chevreuse hE -> Sucrose E -> Xiangling E W2',
      ['Chevreuse', 'Sucrose', 'Xiangling'],
      [{ at: 0, path: ['_reaction', 'overloaded'] }, { at: 30 }]
    )
    const chevreuse = (a: TeamOptAttack) =>
      a.statSnapshots?.filter((s) => s.characterKey === 'Chevreuse') ?? []
    const attacks = rotationAttacks(sim)
    const a4On = (a: TeamOptAttack) =>
      !!a.states?.some((s) => s.path[1] === 'a4AfterBall')
    expect(attacks.Xiangling!.some((a) => chevreuse(a).length)).toBe(true)
    expect(attacks.Sucrose!.some(a4On)).toBe(true)
    expect(attacks.Sucrose!.every((a) => !chevreuse(a).length)).toBe(true)
  })

  it('Danica’s Royal Guard: the party’s ATK from hers as its Guard_State begins (dump: its onAdded)', () => {
    const sim = royalGuard()
    const guard = sim.buffWindows.filter(
      (w) => w.path[1] === '_royalGuard' && w.value === 'on'
    )
    expect(guard.length).toBeGreaterThan(0)
    expect(guard.every((w) => w.snapshotT === w.start)).toBe(true)
    const danica = (a: TeamOptAttack) =>
      a.statSnapshots?.filter((s) => s.characterKey === 'Danica') ?? []
    expect(
      rotationAttacks(sim).Kaeya!.some((a) =>
        danica(a).some((s) => s.stat === 'atk' && s.level === 'total')
      )
    ).toBe(true)
  })

  it('Hu Tao’s Paramita ATK: her Max HP as she entered it, on her hits in the stance only', () => {
    const members: CharacterKey[] = ['HuTao', 'Xiangling']
    const sim = simulateRotation({
      rotation: parseRotation(
        'HuTao E N1 W2 -> Xiangling E W8 -> HuTao N1',
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: Object.fromEntries(members.map((m) => [m, getCharEle(m)])),
      constellations: {},
      repeats: 1,
      keep: 'all',
      reactions: { onHit() {} },
    })
    const skill = sim.actions.find((a) => a.characterKey === 'HuTao')!.start
    const paramita = (h: (typeof sim.hits)[number]) =>
      h.statSnapshots?.find((s) => s.path.join('.') === 'display.skill.atk')
    const [inStance, afterSwap] = sim.hits.filter((h) => h.label === 'N1')
    expect(paramita(inStance)).toMatchObject({ t: skill, level: 'total' })
    expect(
      paramita(inStance)!.states?.find(
        (s) => s.path[1] === 'GuideToAfterlifeVoyage'
      )?.value
    ).toBe('on')
    expect(paramita(afterSwap)).toBeUndefined()
    const attack = rotationAttacks(sim).HuTao!.find(
      (a) =>
        a.description === 'N1' &&
        a.statSnapshots?.some((s) => s.path.join('.') === 'display.skill.atk')
    )!
    const damage = team({ HuTao: 'StaffOfHoma', Xiangling: 'TheCatch' })
    // (her Max HP the same then as at the hit: the stance's ATK as it is)
    expect(damage(attack, 'HuTao')).toBeCloseTo(
      damage(plain(attack), 'HuTao'),
      6
    )
  })

  it('Yelan’s A4 is for the active member only: an attack loses it as its user leaves, stats kept or not', () => {
    const sim = simulate(
      'Yelan Q -> Xiangling E W3 -> Yelan W8',
      ['Yelan', 'Xiangling'],
      [
        { at: 100, cast: true },
        { at: 101 },
        { at: 400, cast: true },
        { at: 401 },
      ]
    )
    const damage = team({ Yelan: 'TheStringless', Xiangling: 'TheCatch' })
    /** How much of an attack's damage her A4 is */
    const a4 = (at: number) => {
      const attack = probeAttack(sim, at)
      const without = {
        ...plain(attack),
        states: attack.states?.filter((s) => s.path[1] !== 'a4Stacks'),
      }
      return damage(attack) / damage(without) - 1
    }
    expect(a4(100)).toBeGreaterThan(0.01)
    expect(a4(100)).toBeCloseTo(a4(101), 6)
    expect(a4(400)).toBeCloseTo(0, 6)
    expect(a4(401)).toBeCloseTo(0, 6)
  })

  it('a hit that took its stats before the buff was applied takes none of it', () => {
    const sim = simulate(
      'Xiangling E -> Sucrose E -> KaedeharaKazuha W8',
      ['KaedeharaKazuha', 'Sucrose', 'Xiangling'],
      [{ at: 400, cast: true }]
    )
    const sucroseHit = sim.buffWindows.find(
      (w) => w.path[1] === 'skillHit' && w.snapshot
    )!
    const hit = sim.hits.find((h) => h.label === 'Probe 400')!
    expect(hit.snapshotT).toBeLessThan(sucroseHit.start)
    expect(hit.t).toBeGreaterThan(sucroseHit.start)
    expect(
      probeAttack(sim, 400).statSnapshots?.some(
        (s) => s.characterKey === 'Sucrose'
      )
    ).toBe(false)
  })

  it('takes every amount from a node of its owner’s sheet', () => {
    const windows = [
      simulate('Noelle Q -> Xiangling E W2', ['Noelle', 'Xiangling'], []),
      simulate('Nahida Q -> Xiangling E W2', ['Nahida', 'Xiangling'], []),
      simulate('Rosaria Q -> Xiangling E W2', ['Rosaria', 'Xiangling'], []),
      simulate('Sucrose E -> Xiangling E W2', ['Sucrose', 'Xiangling'], []),
      simulate(
        'Xiangling E -> KaedeharaKazuha E W2',
        ['KaedeharaKazuha', 'Xiangling'],
        [
          {
            at: 0,
            characterKey: 'KaedeharaKazuha',
            path: ['_reaction', 'hydroSwirl'],
          },
        ]
      ),
      simulate(
        'Xiangling E -> Chevreuse hE W2',
        ['Chevreuse', 'Xiangling'],
        [{ at: 0, path: ['_reaction', 'overloaded'] }]
      ),
      royalGuard(),
      simulate('Yaoyao E -> Xiangling E W2', ['Yaoyao', 'Xiangling'], [], {
        Yaoyao: 4,
      }),
    ].flatMap((sim) => sim.buffWindows.filter((w) => w.snapshot))
    expect(new Set(windows.map((w) => w.owner))).toEqual(
      new Set([
        'Noelle',
        'Nahida',
        'Rosaria',
        'Sucrose',
        'KaedeharaKazuha',
        'Chevreuse',
        'Danica',
        'Yaoyao',
      ])
    )
    const nodes: [CharacterKey, string[]][] = [
      ...windows.flatMap((w) =>
        w.snapshot!.map(({ path }): [CharacterKey, string[]] => [
          w.owner as CharacterKey,
          path,
        ])
      ),
      ['HuTao', ['display', 'skill', 'atk']],
    ]
    for (const [owner, path] of nodes) {
      const node = objPathValue(characterData(owner, 'F'), path) as
        | NumNode
        | undefined
      expect(node?.operation, `${owner} ${path.join('.')}`).toBeDefined()
    }
  })
})

describe('what the app shows of a hit is what its damage takes', () => {
  const members: CharacterKey[] = ['KaedeharaKazuha', 'Sucrose', 'Xiangling']
  const constellations = { KaedeharaKazuha: 2 }
  /** Sucrose's Skill inside Kazuha's C2 field; Xiangling's hit after it, her A4 snapshotted (+40 EM) */
  const scene = () => {
    const sim = simulate(
      'KaedeharaKazuha Q -> Sucrose W7 E -> Xiangling E W12',
      members,
      [{ at: 300 }],
      constellations
    )
    const { db, teamId } = teamDb(
      {
        KaedeharaKazuha: 'FreedomSworn',
        Sucrose: 'SacrificialFragments',
        Xiangling: 'TheCatch',
      },
      constellations
    )
    const data = (attack: TeamOptAttack) =>
      attackHitData(db, teamId, 'F', { characterKey: 'Xiangling', attack })!
    const em = (attack: TeamOptAttack) =>
      data(attack).target.get(input.total.eleMas).value as number
    return { sim, db, teamId, attack: probeAttack(sim, 300), data, em }
  }
  /** The attack with Sucrose's A4 off for all its hits (the attack window's "without it") */
  const withoutA4 = (attack: TeamOptAttack): TeamOptAttack => ({
    ...attack,
    limits: [
      ...(attack.limits ?? []),
      { owner: 'Sucrose', path: ['Sucrose', 'skillHit'], hits: 0 },
    ],
  })

  it('the attack window’s stats: the snapshotted EM and the attack’s own bonus stats in the hit’s', () => {
    const { attack, em } = scene()
    expect(em(attack) - em(plain(attack))).toBeCloseTo(40, 6)
    expect(em(plain(attack, { eleMas: 100 })) - em(plain(attack))).toBeCloseTo(
      100,
      6
    )
  })

  it('a buff’s gain is what it gives as snapshotted; off, it takes its snapshot with it', () => {
    const { attack, data, em } = scene()
    const live = em(plain(attack)) - em(withoutA4(plain(attack)))
    expect(em(attack) - em(withoutA4(attack))).toBeCloseTo(live + 40, 6)
    expect(em(withoutA4(attack))).toBeCloseTo(em(withoutA4(plain(attack))), 6)
    expect(data(withoutA4(attack)).hit!.value).toBeCloseTo(
      data(withoutA4(plain(attack))).hit!.value as number,
      6
    )
  })

  it('a moment’s stats: the owners’ snapshots a hit then takes', () => {
    const { sim, db, teamId, attack } = scene()
    const hit = sim.hits.find((h) => h.label === 'Probe 300')!
    const snapshots = momentSnapshots(sim, hit.t, hit.onField!, members)
    expect(
      snapshots.Xiangling?.some(
        (s) => s.characterKey === 'Sucrose' && s.stat === 'eleMas'
      )
    ).toBe(true)
    // (her own A4 does not reach her)
    expect(snapshots.Sucrose ?? []).toEqual([])
    const states = attack.states ?? []
    const excluded = (attack.limits ?? []).map(({ owner, path }) => ({
      owner,
      path,
    }))
    const team = getTeamDataWith(db, teamId, { states, excluded })!
    const ui = uiDataForTeam(
      { Xiangling: team.Xiangling, ...team },
      'F',
      'Xiangling'
    )
    const targets = momentTargets(
      db,
      teamId,
      'F',
      ui,
      { onField: 'Xiangling', states, excluded },
      snapshots
    )
    const live = ui.Xiangling!.target.get(input.total.eleMas).value as number
    expect(
      (targets.Xiangling!.get(input.total.eleMas).value as number) - live
    ).toBeCloseTo(40, 6)
  })
})
