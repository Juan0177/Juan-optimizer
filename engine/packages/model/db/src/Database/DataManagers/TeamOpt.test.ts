import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { IGOOD } from '@genshin-optimizer/gi/good'
import { ArtCharDatabase } from '../ArtCharDatabase'
import type { IGO } from '../exim'
import van from '../Van_2025-07-16_19-59-13.json'
import type { TeamOpt } from './TeamOpt'
import { initTeamOpt } from './TeamOpt'
import { unpackTeamAttacks } from './teamExportPack'
import { validateTeamOpt, validateTeamOptFrom } from './teamOptSchema'

/** A team's fields (`id` is the cache's), as before Team Optimize */
const teamKeys = [
  'conditional',
  'description',
  'enemyOverride',
  'id',
  'lastEdit',
  'loadoutData',
  'name',
]
const good = () => structuredClone(van) as unknown as IGOOD & IGO

describe('team.teamOpt (Team Optimize settings)', () => {
  it('keeps the characters left out of "Other characters’ artifacts", valid ones only', () => {
    const result = validateTeamOpt({
      ...initTeamOpt(),
      useOtherChars: true,
      excludedLocations: ['Bennett', 'NotACharacter', 'Bennett', 7, 'Traveler'],
    })!
    expect(result.excludedLocations).toEqual(['Bennett', 'Traveler'])
    // (absent when none are left out: an earlier result is not "found with other settings")
    expect(
      'excludedLocations' in
        validateTeamOpt({ ...initTeamOpt(), excludedLocations: [] })!
    ).toBe(false)
    expect('excludedLocations' in validateTeamOpt(initTeamOpt())!).toBe(false)
  })

  it('keeps the Extra buffs switch off, on each tab, and drops anything but true or false', () => {
    const result = validateTeamOpt({
      ...initTeamOpt(),
      extraBuffsOff: true,
      kqm: { ...initTeamOpt().kqm, extraBuffsOff: true },
    })!
    expect(result.extraBuffsOff).toBe(true)
    expect(result.kqm?.extraBuffsOff).toBe(true)
    expect(
      'extraBuffsOff' in
        validateTeamOpt({ ...initTeamOpt(), extraBuffsOff: 'yes' as never })!
    ).toBe(false)
  })

  it('is not added to teams without it (GOOD import)', () => {
    const database = new ArtCharDatabase(1, new SandboxStorage())
    database.importGOOD(good(), false, false, false)
    expect(database.teams.values.length).toBe(van.teams.length)
    for (const team of database.teams.values)
      expect(Object.keys(team).sort()).toEqual(teamKeys)
    // nor to what is stored
    for (const key of database.teams.keys)
      expect(JSON.stringify(database.storage.get(key))).not.toContain('teamOpt')
  })

  it('drops values that are not settings, without adding the field', () => {
    const database = new ArtCharDatabase(1, new SandboxStorage())
    for (const teamOpt of ['x', 3, true, null, [], undefined]) {
      const id = database.teams.new({ teamOpt } as never)
      expect(Object.keys(database.teams.get(id)!).sort()).toEqual(teamKeys)
    }
  })

  it('cleans up settings', () => {
    expect(
      validateTeamOpt({
        attacks: {
          KamisatoAyaka: [
            { path: ['skill', 'press'], hits: 'x', onField: 'Nobody' },
            {
              path: ['burst', 'cutting'],
              hits: 19,
              hitMode: 'nope',
              reaction: 'melt',
              limits: [
                { owner: 'Shenhe', path: ['Shenhe', 'quill'], hits: 7 },
                { owner: 'Nobody', path: ['x'], hits: 1 },
                { owner: 'team', path: [], hits: 1 },
              ],
              states: [
                { owner: 'Shenhe', path: ['Shenhe', 'asc1'], value: 'field' },
                { owner: 'Nobody', path: ['x'], value: 'on' },
                { owner: 'team', path: ['reaction', 'x'], value: '' },
              ],
              onField: 'Shenhe',
            },
            { hits: 2 },
          ],
          NotAChar: [{ path: ['a'], hits: 1 }],
        },
        keep: ['Shenhe', 'NotAChar'],
        onField: 'NotAChar',
        rotationTime: 21.5,
        bonusStats: {
          team: { atk_: 20, critRate_: 'x', nope: 3 },
          KamisatoAyaka: { normal_dmg_: 15 },
          NotAChar: { atk: 100 },
          Shenhe: {},
        },
        levelLow: 99,
        levelHigh: -5,
        // per weapon, per member (an older single number per weapon is dropped)
        weaponEnergy: {
          weapon_1: { Shenhe: 20, NotAChar: 5, KamisatoAyaka: -3 },
          weapon_2: 30,
          weapon_3: { Shenhe: 900, KamisatoAyaka: 'x' },
          weapon_4: {},
        },
        junk: true,
      })
    ).toEqual({
      ...initTeamOpt(),
      attacks: {
        KamisatoAyaka: [
          { path: ['skill', 'press'], hits: 1, hitMode: 'avgHit' },
          {
            path: ['burst', 'cutting'],
            hits: 19,
            hitMode: 'avgHit',
            reaction: 'melt',
            limits: [{ owner: 'Shenhe', path: ['Shenhe', 'quill'], hits: 7 }],
            // (an empty state is the conditional pinned off for these hits: kept)
            states: [
              { owner: 'Shenhe', path: ['Shenhe', 'asc1'], value: 'field' },
              { owner: 'team', path: ['reaction', 'x'], value: '' },
            ],
            onField: 'Shenhe',
          },
        ],
      },
      keep: ['Shenhe'],
      levelLow: 0,
      levelHigh: 20,
      weaponEnergy: { weapon_1: { Shenhe: 20 }, weapon_3: { Shenhe: 500 } },
      bonusStats: { team: { atk_: 20 }, KamisatoAyaka: { normal_dmg_: 15 } },
      rotationTime: 21.5,
    })
  })

  it("preserves an attack's states, snapshot and reaction contributor context, including explicitly inactive buffs", () => {
    const settings = initTeamOpt()
    settings.attacks = {
      KamisatoAyaka: [
        {
          path: ['reaction', 'stellarswirl'],
          hits: 1,
          hitMode: 'avgHit',
          reactionContributors: ['KamisatoAyaka', 'Shenhe'],
          talentMultiplier: 1.237,
          // (an attack's own state pinned off, as Xilonen's kit pins Nightsoul off)
          states: [
            { owner: 'Shenhe', path: ['Shenhe', 'quill'], value: '' },
            {
              owner: 'KamisatoAyaka',
              path: ['KamisatoAyaka', 'c1'],
              value: 'on',
            },
          ],
          reactionContributorStates: {
            Shenhe: [{ owner: 'Shenhe', path: ['Shenhe', 'quill'], value: '' }],
          },
          statSnapshots: [
            {
              stat: 'atk_',
              characterKey: 'Shenhe',
              recipient: 'KamisatoAyaka',
              path: ['premod', 'atk_'],
              onField: 'KamisatoAyaka',
              states: [
                {
                  owner: 'Shenhe',
                  path: ['NoblesseOblige', 'set4'],
                  value: '',
                },
              ],
            },
          ],
        },
      ],
    }
    const database = new ArtCharDatabase(1, new SandboxStorage())
    const id = database.teams.new({ teamOpt: settings })
    expect(database.teams.get(id)!.teamOpt!.attacks).toEqual(settings.attacks)
    const restored = new ArtCharDatabase(1, new SandboxStorage())
    restored.importGOOD(database.exportGOOD(), false, false, false)
    expect(restored.teams.values[0].teamOpt!.attacks).toEqual(settings.attacks)
  })

  it('keeps the owners’ snapshots of a shared reaction’s four contributors under several buffs, total-level ones included', () => {
    const contributors = [
      'KaedeharaKazuha',
      'Sucrose',
      'Mitya',
      'Anastasya',
    ] as const
    const statSnapshots = contributors.flatMap((recipient) =>
      (['pyro', 'hydro', 'electro', 'cryo', 'anemo'] as const).flatMap(
        (element) => [
          {
            characterKey: 'KaedeharaKazuha' as const,
            recipient,
            stat: `${element}_dmg_` as const,
            path: ['display', 'passive2', `${element}_dmg_`],
            level: 'total' as const,
            onField: 'KaedeharaKazuha' as const,
            states: [],
          },
          {
            characterKey: 'Sucrose' as const,
            recipient,
            stat: 'eleMas' as const,
            path: ['display', 'passive2', 'asc4OptNode'],
            level: 'total' as const,
            onField: 'Sucrose' as const,
            states: [],
          },
        ]
      )
    )
    const attacks = {
      KaedeharaKazuha: [
        {
          path: ['reaction', 'stellarswirl'],
          hits: 1,
          hitMode: 'avgHit' as const,
          reactionContributors: [...contributors],
          statSnapshots,
        },
      ],
    }
    expect(statSnapshots).toHaveLength(40)
    expect(validateTeamOpt({ attacks })!.attacks).toEqual(attacks)
  })

  it('keeps KQM constellations of 0 to 6 for known characters only', () => {
    const kqm = validateTeamOpt({
      kqm: {
        refinement5: 1,
        refinement4: 5,
        constellations: { Ayaka: 9, KamisatoAyaka: 2, Fischl: 0, Nope: 1 },
      },
    })?.kqm
    expect(kqm?.constellations).toEqual({ KamisatoAyaka: 2, Fischl: 0 })
    expect(
      validateTeamOpt({
        kqm: { refinement5: 1, refinement4: 5, constellations: { Fischl: 7 } },
      })?.kqm?.constellations
    ).toBeUndefined()
  })
  it('keeps KQM levels of 95 and 100 for known characters only (90 is every build’s)', () => {
    const levels = (value: unknown) =>
      validateTeamOpt({ kqm: { levels: value } })?.kqm?.levels
    expect(
      levels({ KamisatoAyaka: 100, Fischl: 95, Nope: 95, Furina: 90 })
    ).toEqual({ KamisatoAyaka: 100, Fischl: 95 })
    for (const none of [{ Fischl: 90 }, { Fischl: '95' }, {}, 95, null])
      expect(levels(none)).toBeUndefined()
  })
  it('keeps a Battle Pass weapon refinement of R1 to R5 only', () => {
    const kqm = (refinementBp: unknown) =>
      validateTeamOpt({ kqm: { refinement5: 1, refinement4: 5, refinementBp } })
        ?.kqm
    expect(kqm(3)?.refinementBp).toBe(3)
    for (const bad of [0, 6, 2.5, 'R3', undefined])
      expect(kqm(bad)?.refinementBp).toBeUndefined()
    expect(kqm(9)?.refinement4).toBe(5)
  })
  it('keeps the refinements ticked per weapon group (two or more, R1 to R5), and the 4★ standard wish one', () => {
    const kqm = (extra: Record<string, unknown>) =>
      validateTeamOpt({ kqm: { refinement5: 1, refinement4: 5, ...extra } })
        ?.kqm
    expect(
      kqm({ compareRefinements: { wish4: [5, 1, 1], bp: [1, 5] } })
        ?.compareRefinements
    ).toEqual({ wish4: [1, 5], bp: [1, 5] })
    // (one alone is no comparison; unknown groups and refinements out of range are dropped)
    expect(
      kqm({ compareRefinements: { wish4: [5], nope: [1, 5] } })
        ?.compareRefinements
    ).toBeUndefined()
    expect(
      kqm({ compareRefinements: { wish4: [0, 6] } })?.compareRefinements
    ).toBeUndefined()
    expect(
      kqm({ compareRefinements: 'R1' })?.compareRefinements
    ).toBeUndefined()
    expect(kqm({ refinementStandard4: 1 })?.refinementStandard4).toBe(1)
    expect(kqm({ refinementStandard4: 7 })?.refinementStandard4).toBeUndefined()
  })
  it('keeps each member’s locked weapons, dropping unknown members and weapons', () => {
    const kqm = (lockedWeapons: unknown) =>
      validateTeamOpt({
        kqm: { refinement5: 1, refinement4: 5, lockedWeapons },
      })?.kqm
    // (an older version's one weapon per member: a list of it)
    expect(
      kqm({ Xingqiu: 'SacrificialSword', Nobody: 'SacrificialSword' })
        ?.lockedWeapons
    ).toEqual({ Xingqiu: [{ key: 'SacrificialSword' }] })
    expect(
      kqm({
        Xingqiu: [
          { key: 'SacrificialSword', refinement: 3 },
          'FavoniusSword',
          { key: 'FavoniusSword', refinement: 1 },
          { key: 'NoSuchSword' },
          { key: 'TheFlute', refinement: 9 },
        ],
      })?.lockedWeapons
    ).toEqual({
      Xingqiu: [
        { key: 'SacrificialSword', refinement: 3 },
        { key: 'FavoniusSword' },
        { key: 'TheFlute' },
      ],
    })
    for (const bad of [
      { Xingqiu: 'NoSuchSword' },
      { Xingqiu: [] },
      {},
      'Xingqiu',
      undefined,
    ])
      expect(kqm(bad)?.lockedWeapons).toBeUndefined()
  })
  it('keeps each member’s locked artifact sets, dropping unknown members and sets', () => {
    const kqm = (lockedSets: unknown) =>
      validateTeamOpt({
        kqm: { refinement5: 1, refinement4: 5, lockedSets },
      })?.kqm
    expect(
      kqm({
        Xingqiu: ['EmblemOfSeveredFate', 'NoSuchSet', 'EmblemOfSeveredFate'],
        Nobody: ['EmblemOfSeveredFate'],
      })?.lockedSets
    ).toEqual({ Xingqiu: ['EmblemOfSeveredFate'] })
    for (const bad of [{ Xingqiu: [] }, { Xingqiu: 'Emblem' }, 'x', undefined])
      expect(kqm(bad)?.lockedSets).toBeUndefined()
  })
  it('keeps each member’s locked main stats, dropping those its slot cannot have', () => {
    const kqm = (lockedMains: unknown) =>
      validateTeamOpt({
        kqm: { refinement5: 1, refinement4: 5, lockedMains },
      })?.kqm
    expect(
      kqm({
        Xingqiu: { sands: 'enerRech_', goblet: 'critRate_', flower: 'hp' },
        Nobody: { sands: 'atk_' },
        Bennett: { circlet: 'heal_', goblet: 'pyro_dmg_' },
      })?.lockedMains
    ).toEqual({
      Xingqiu: { sands: 'enerRech_' },
      Bennett: { circlet: 'heal_', goblet: 'pyro_dmg_' },
    })
    for (const bad of [{ Xingqiu: {} }, { Xingqiu: null }, 'x', undefined])
      expect(kqm(bad)?.lockedMains).toBeUndefined()
  })
  it('keeps each member’s artifact standard, dropping unknown members and standards', () => {
    const kqm = (memberStandards: unknown) =>
      validateTeamOpt({
        kqm: { refinement5: 1, refinement4: 5, memberStandards },
      })?.kqm
    expect(
      kqm({
        Xingqiu: 'top',
        Bennett: 'kqms',
        Nobody: 'good',
        Xiangling: 32,
        Sucrose: 46,
        Chongyun: 12.5,
      })?.memberStandards
    ).toEqual({ Xingqiu: 'top', Bennett: 'kqms', Xiangling: 32 })
    for (const bad of [
      { Xingqiu: 'best' },
      { Xingqiu: 9 },
      {},
      'top',
      undefined,
    ])
      expect(kqm(bad)?.memberStandards).toBeUndefined()
    const team = (standard: unknown) =>
      validateTeamOpt({ kqm: { refinement5: 1, refinement4: 5, standard } })
        ?.kqm?.standard
    expect(team(32)).toBe(32)
    expect(team('perfect')).toBe('perfect')
    expect(team(50)).toBeUndefined()
  })
  it('keeps a Custom standard in full, its rolls alone when nothing else is set', () => {
    const team = (standard: unknown) =>
      validateTeamOpt({ kqm: { refinement5: 1, refinement4: 5, standard } })
        ?.kqm?.standard
    const full = {
      rolls: 38,
      liners: 3,
      highest: true,
      limits: {
        critRate_: { min: 10, max: 10 },
        enerRech_: { min: 4, max: 8 },
        atk: { max: 0 },
        eleMas: { min: 2 },
      },
    }
    expect(team(full)).toEqual(full)
    // (a limit that cannot hold, an unknown stat, a least of 0 and a 4-liner are dropped)
    expect(
      team({
        rolls: 30,
        liners: 4,
        highest: false,
        limits: {
          critRate_: { min: 9, max: 3 },
          speed: { min: 1 },
          hp: { min: 0 },
          critDMG_: { min: 0, max: 12 },
        },
      })
    ).toEqual({ rolls: 30, limits: { critDMG_: { max: 12 } } })
    expect(team({ rolls: 33, limits: {} })).toBe(33)
    // (3-liners hold 40 rolls)
    expect(team({ rolls: 42, liners: 3 })).toBeUndefined()
    expect(team({ rolls: 42 })).toBe(42)
  })
  it('keeps Custom rolls set per substat, whole and within the set', () => {
    const team = (standard: unknown) =>
      validateTeamOpt({ kqm: { refinement5: 1, refinement4: 5, standard } })
        ?.kqm?.standard
    const own = {
      subs: { critRate_: 10, critDMG_: 20, atk_: 5 },
      highest: true,
    }
    expect(team(own)).toEqual(own)
    // (a substat at 0 and an unknown one are dropped)
    expect(
      team({ subs: { critRate_: 8, eleMas: 0, speed: 3 }, highest: false })
    ).toEqual({ subs: { critRate_: 8 } })
    expect(team({ subs: {} })).toEqual({ subs: {} })
    // (more than 30 of one substat, more than 45 in all, or a fraction: none)
    expect(team({ subs: { critRate_: 31 } })).toBeUndefined()
    expect(team({ subs: { critRate_: 30, critDMG_: 16 } })).toBeUndefined()
    expect(team({ subs: { critRate_: 2.5 } })).toBeUndefined()
    expect(
      validateTeamOpt({
        kqm: {
          refinement5: 1,
          refinement4: 5,
          memberStandards: { Furina: own, Xingqiu: 'top' },
        },
      })?.kqm?.memberStandards
    ).toEqual({ Furina: own, Xingqiu: 'top' })
  })
  it('reads a standard saved as placed rolls: a preset as its tier, any other number as Custom', () => {
    const kqm = (rolls: unknown, memberRolls?: unknown) =>
      validateTeamOpt({
        kqm: { refinement5: 1, refinement4: 5, rolls, memberRolls },
      })?.kqm
    expect(kqm(20)?.standard).toBeUndefined()
    expect(kqm(25)?.standard).toBe('good')
    expect(kqm(30)?.standard).toBe('great')
    expect(kqm(40)?.standard).toBe('top')
    expect(kqm(50)?.standard).toBe(45)
    expect(kqm(23)?.standard).toBe(23)
    expect(kqm(5)?.standard).toBe(10)
    const mixed = kqm(30, { Xingqiu: 40, Bennett: 20, Nobody: 25, Sucrose: 35 })
    expect(mixed?.memberStandards).toEqual({
      Xingqiu: 'top',
      Bennett: 'kqms',
      Sucrose: 35,
    })
    expect(mixed).not.toHaveProperty('rolls')
    expect(mixed).not.toHaveProperty('memberRolls')
  })
  it('drops rotation times that are not durations', () => {
    for (const rotationTime of [-3, 0, 'x', Number.NaN, 9999])
      expect(validateTeamOpt({ rotationTime })?.rotationTime).toBeUndefined()
    expect(validateTeamOpt({ rotationTime: 20 })?.rotationTime).toBe(20)
  })

  it('round-trips through a GOOD export and import', () => {
    const first = new ArtCharDatabase(1, new SandboxStorage())
    first.importGOOD(good(), false, false, false)
    const [teamId] = first.teams.keys
    first.teams.set(teamId, (team) => {
      team.teamOpt = {
        ...initTeamOpt(),
        attacks: {
          KamisatoAyaka: [
            {
              path: ['burst', 'cutting'],
              hits: 19,
              hitMode: 'avgHit',
              limits: [{ owner: 'Shenhe', path: ['Shenhe', 'quill'], hits: 7 }],
            },
          ],
        },
        keep: ['Shenhe'],
      }
    })
    const exported = first.exportGOOD()
    const second = new ArtCharDatabase(1, new SandboxStorage())
    second.importGOOD(
      structuredClone(exported) as IGOOD & IGO,
      false,
      false,
      false
    )
    const again = second.exportGOOD()
    expect(again['teams']).toEqual(exported['teams'])
    expect(
      (again['teams'] as { teamOpt?: unknown }[]).filter((t) => t.teamOpt)
        .length
    ).toBe(1)
  })

  it('preserves calculator assumptions and ER targets through export and import', () => {
    const first = new ArtCharDatabase(1, new SandboxStorage())
    first.importGOOD(good(), false, false, false)
    const [id] = first.teams.keys
    const member = {
      fieldTime: 50,
      burstEvery: 2,
      skillMode: 0,
      skillUses: 1.5,
      secondaryMode: 0,
      secondaryUses: 0,
      funnelShare: 100,
      favoniusProcs: 1,
      weaponEnergyTriggers: 2,
      flatEnergy: -15,
    }
    const teamOpt: TeamOpt = {
      ...initTeamOpt(),
      kqm: {
        refinement5: 1,
        refinement4: 5,
        energyRecharge: { KamisatoAyaka: 180, Shenhe: 160 },
        energySource: 'calculator',
        energyCalculator: {
          method: 'timed',
          timeline: {
            rotation: {
              members: ['KamisatoAyaka', 'Shenhe'],
              frames: 2400,
              repeat: true,
              active: [{ frame: 0, character: 'Shenhe' }],
              events: [
                {
                  kind: 'burst',
                  frame: 400,
                  character: 'KamisatoAyaka',
                  amount: 80,
                  drainDelay: 42,
                },
              ],
              cadence: { KamisatoAyaka: 2 },
              particleTravel: { KamisatoAyaka: 77 },
            },
          },
          rotationTime: 20,
          clearTime: 90,
          enemyParticles: 9,
          rng: 'safe',
          electroInterval: 5.5,
          members: {
            KamisatoAyaka: { ...member, catchBy: 'Shenhe' },
            Shenhe: { ...member },
          },
        },
      },
    }
    first.teams.set(id, { teamOpt })
    expect(first.teams.get(id)!.teamOpt).toEqual(teamOpt)
    const second = new ArtCharDatabase(1, new SandboxStorage())
    second.importGOOD(first.exportGOOD() as IGOOD & IGO, false, false, false)
    expect(second.teams.get(id)!.teamOpt).toEqual(teamOpt)
  })

  it('keeps the rotation the ER targets were worked out for (kqm.energyRotation)', () => {
    // (the KQM tab applies the calculator's targets when the rotation changes: dropping this would
    // make it see a new rotation on every pass)
    const first = new ArtCharDatabase(1, new SandboxStorage())
    first.importGOOD(good(), false, false, false)
    const [id] = first.teams.keys
    const teamOpt: TeamOpt = {
      ...initTeamOpt(),
      kqm: {
        refinement5: 1,
        refinement4: 5,
        energySource: 'manual',
        energyRecharge: { KamisatoAyaka: 140 },
        energyRotation: 'Ayaka E Q -> Shenhe E Q -> Ayaka N2 CA',
      },
    }
    first.teams.set(id, { teamOpt })
    expect(first.teams.get(id)!.teamOpt).toEqual(teamOpt)
    const second = new ArtCharDatabase(1, new SandboxStorage())
    second.importGOOD(first.exportGOOD() as IGOOD & IGO, false, false, false)
    const [secondId] = second.teams.keys
    expect(second.teams.get(secondId)!.teamOpt).toEqual(teamOpt)
  })

  it('keeps a calculator member whose skill options go past the third (Flins: Manifest Flame hit)', () => {
    // (dropping it made the KQM tab's prefill write it again and again: React error 185)
    const first = new ArtCharDatabase(1, new SandboxStorage())
    first.importGOOD(good(), false, false, false)
    const [id] = first.teams.keys
    const member = {
      fieldTime: 60,
      burstEvery: 0,
      skillMode: 3,
      skillUses: 4,
      secondaryMode: 2,
      secondaryUses: 2,
      catchBy: 'KamisatoAyaka' as const,
      funnelShare: 19,
      favoniusProcs: 0,
      weaponEnergyTriggers: 0,
      flatEnergy: 0,
    }
    const teamOpt: TeamOpt = {
      ...initTeamOpt(),
      kqm: {
        refinement5: 1,
        refinement4: 5,
        energySource: 'calculator',
        energyCalculator: {
          rotationTime: 17.3,
          clearTime: 90,
          enemyParticles: 9,
          rng: 'safe',
          electroInterval: 5.3,
          members: {
            KamisatoAyaka: member,
            Shenhe: { ...member, skillMode: 0 },
          },
        },
      },
    }
    first.teams.set(id, { teamOpt })
    expect(first.teams.get(id)!.teamOpt).toEqual(teamOpt)
    const second = new ArtCharDatabase(1, new SandboxStorage())
    second.importGOOD(first.exportGOOD() as IGOOD & IGO, false, false, false)
    expect(second.teams.get(id)!.teamOpt).toEqual(teamOpt)
  })

  it('keeps the energy weapon triggers the rotation fills in, by weapon (Frostbreath)', () => {
    const first = new ArtCharDatabase(1, new SandboxStorage())
    first.importGOOD(good(), false, false, false)
    const [id] = first.teams.keys
    const member = {
      fieldTime: 50,
      burstEvery: 1,
      skillMode: 0,
      skillUses: 1,
      secondaryMode: 0,
      secondaryUses: 0,
      funnelShare: 100,
      favoniusProcs: 0,
      weaponEnergyTriggers: 0,
      weaponTriggers: { Frostbreath: 1.5 },
      flatEnergy: 0,
    }
    const teamOpt: TeamOpt = {
      ...initTeamOpt(),
      kqm: {
        refinement5: 1,
        refinement4: 5,
        energySource: 'calculator',
        energyCalculator: {
          rotationTime: 20,
          clearTime: 90,
          enemyParticles: 9,
          rng: 'safe',
          electroInterval: 0,
          members: { KamisatoAyaka: member, Shenhe: member },
        },
      },
    }
    first.teams.set(id, { teamOpt })
    expect(first.teams.get(id)!.teamOpt).toEqual(teamOpt)
    const second = new ArtCharDatabase(1, new SandboxStorage())
    second.importGOOD(first.exportGOOD() as IGOOD & IGO, false, false, false)
    expect(second.teams.get(id)!.teamOpt).toEqual(teamOpt)
    // (a bad value drops the counts only, not the member)
    first.teams.set(id, {
      teamOpt: {
        ...teamOpt,
        kqm: {
          ...teamOpt.kqm!,
          energyCalculator: {
            ...teamOpt.kqm!.energyCalculator!,
            members: {
              KamisatoAyaka: {
                ...member,
                weaponTriggers: { Frostbreath: -1 } as never,
              },
              Shenhe: member,
            },
          },
        },
      },
    })
    const kept =
      first.teams.get(id)!.teamOpt!.kqm!.energyCalculator!.members
        .KamisatoAyaka!
    expect(kept.weaponTriggers).toBeUndefined()
    expect(kept.skillUses).toBe(1)
  })

  it('keeps who catches each member’s particles as the rotation plays them, dropping only a bad map', () => {
    const first = new ArtCharDatabase(1, new SandboxStorage())
    first.importGOOD(good(), false, false, false)
    const [id] = first.teams.keys
    const member = {
      fieldTime: 50,
      burstEvery: 1,
      skillMode: 0,
      skillUses: 1,
      secondaryMode: 0,
      secondaryUses: 0,
      funnelShare: 100,
      favoniusProcs: 0,
      weaponEnergyTriggers: 0,
      flatEnergy: 0,
      catchShares: { KamisatoAyaka: 40, Shenhe: 60 },
      turretCatchShares: { Shenhe: 100 },
      favoniusCatchShares: { KamisatoAyaka: 75, Shenhe: 25 },
    }
    const teamOpt: TeamOpt = {
      ...initTeamOpt(),
      kqm: {
        refinement5: 1,
        refinement4: 5,
        energySource: 'calculator',
        energyCalculator: {
          rotationTime: 20,
          clearTime: 90,
          enemyParticles: 9,
          rng: 'safe',
          electroInterval: 0,
          members: { KamisatoAyaka: member, Shenhe: member },
        },
      },
    }
    first.teams.set(id, { teamOpt })
    expect(first.teams.get(id)!.teamOpt).toEqual(teamOpt)
    const second = new ArtCharDatabase(1, new SandboxStorage())
    second.importGOOD(first.exportGOOD() as IGOOD & IGO, false, false, false)
    expect(second.teams.get(id)!.teamOpt).toEqual(teamOpt)
    first.teams.set(id, {
      teamOpt: {
        ...teamOpt,
        kqm: {
          ...teamOpt.kqm!,
          energyCalculator: {
            ...teamOpt.kqm!.energyCalculator!,
            members: {
              KamisatoAyaka: {
                ...member,
                catchShares: { KamisatoAyaka: -5 } as never,
                turretCatchShares: { NotACharacter: 100 } as never,
              },
              Shenhe: member,
            },
          },
        },
      },
    })
    const kept =
      first.teams.get(id)!.teamOpt!.kqm!.energyCalculator!.members
        .KamisatoAyaka!
    expect(kept.catchShares).toBeUndefined()
    expect(kept.turretCatchShares).toBeUndefined()
    expect(kept.favoniusCatchShares).toEqual({ KamisatoAyaka: 75, Shenhe: 25 })
    expect(kept.skillUses).toBe(1)
  })
  it('round-trips every setting through a GOOD export and import', () => {
    const teamOpt: TeamOpt = {
      ...initTeamOpt(),
      attacks: {
        // (a member of the first team: a team keeps only its members' attacks)
        Arlecchino: [
          {
            path: ['burst', 'cutting'],
            hits: 19,
            hitMode: 'avgHit',
            reaction: 'melt',
            limits: [{ owner: 'Shenhe', path: ['Shenhe', 'quill'], hits: 7 }],
            states: [
              { owner: 'Shenhe', path: ['Shenhe', 'asc1'], value: 'field' },
            ],
            onField: 'Shenhe',
            bonusStats: { burst_dmg_: 30, atk: 100 },
          },
          { path: ['skill', 'press'], hits: 2.5, hitMode: 'critHit' },
        ],
      },
      keep: ['Shenhe'],
      useOtherChars: true,
      excludedLocations: ['Bennett', 'Traveler'],
      useExcludedArts: true,
      levelLow: 16,
      levelHigh: 20,
      assumeMaxMain: true,
      optimizeWeapons: true,
      shareWeapons: true,
      excludedArtsOff: true,
      excludedWeapons: ['weapon_9'],
      weaponEnergy: { weapon_1: { Shenhe: 20, KamisatoAyaka: 12.5 } },
      onField: 'Shenhe',
      bonusStats: { team: { atk_: 20 }, Shenhe: { eleMas: 100 } },
      rotationTime: 21.5,
      topN: 3,
      kqm: {
        refinement5: 1,
        refinement4: 5,
        energyRecharge: { KamisatoAyaka: 180, Shenhe: 160 },
      },
    }
    const first = new ArtCharDatabase(1, new SandboxStorage())
    first.importGOOD(good(), false, false, false)
    const [teamId] = first.teams.keys
    first.teams.set(teamId, { teamOpt })
    // nothing is dropped on the way in
    expect(first.teams.get(teamId)!.teamOpt).toEqual(teamOpt)
    const exported = first.exportGOOD()
    const second = new ArtCharDatabase(1, new SandboxStorage())
    second.importGOOD(
      structuredClone(exported) as IGOOD & IGO,
      false,
      false,
      false
    )
    const again = second.exportGOOD()
    expect(again['teams']).toEqual(exported['teams'])
    expect(second.teams.get(teamId)!.teamOpt).toEqual(teamOpt)
    // (the export holds the attack lists packed beside the settings: the same once unpacked)
    const team = (exported['teams'] as { id: string }[]).find(
      (t) => t.id === teamId
    )
    expect(unpackTeamAttacks(team) as { teamOpt?: TeamOpt }).toMatchObject({
      teamOpt,
    })
  })

  it('keeps a team build count of 2 to 5 only (absent: 1, never stored)', () => {
    for (const [topN, kept] of [
      [3, 3],
      [5, 5],
      [1, undefined],
      [6, undefined],
      [2.5, undefined],
      ['3', undefined],
    ] as const)
      expect(validateTeamOpt({ ...initTeamOpt(), topN })?.topN).toBe(kept)
    expect('topN' in validateTeamOpt(initTeamOpt())!).toBe(false)
  })

  it('drops the quick or full search older data picks: there is one now', () => {
    expect(validateTeamOpt({ ...initTeamOpt(), fullSearch: true })).toEqual(
      validateTeamOpt(initTeamOpt())
    )
    const kqm = { refinement5: 1, refinement4: 5 }
    expect(validateTeamOpt({ kqm: { ...kqm, fullSearch: true } })).toEqual(
      validateTeamOpt({ kqm })
    )
  })

  it('loads a save from before the newer settings', () => {
    const old = good()
    // a team saved before per-member energy, on-field, buff states, extra buffs and DPS
    ;(old['teams'] as unknown as Record<string, unknown>[])[0]['teamOpt'] = {
      attacks: {
        Arlecchino: [
          { path: ['burst', 'cutting'], hits: 19, hitMode: 'avgHit' },
        ],
      },
      keep: [],
      useOtherChars: false,
      useExcludedArts: false,
      levelLow: 20,
      levelHigh: 20,
      assumeMaxMain: false,
      optimizeWeapons: true,
      excludedWeapons: [],
      weaponEnergy: { weapon_1: 30 },
    }
    const database = new ArtCharDatabase(1, new SandboxStorage())
    database.importGOOD(old, false, false, false)
    const loaded = database.teams.values.find((t) => t.teamOpt)!.teamOpt!
    expect(loaded).toEqual({
      ...initTeamOpt(),
      attacks: {
        Arlecchino: [
          { path: ['burst', 'cutting'], hits: 19, hitMode: 'avgHit' },
        ],
      },
      optimizeWeapons: true,
    })
    // and none of the newer settings is made up
    for (const key of ['onField', 'bonusStats', 'rotationTime'] as const)
      expect(key in loaded).toBe(false)
  })
})

describe('team.enemyPreset (the enemy preset last applied)', () => {
  it('is kept as a string, and left out otherwise', () => {
    const database = new ArtCharDatabase(1, new SandboxStorage())
    const id = database.teams.new({ enemyPreset: 'stygian:1013061:regular' })
    expect(database.teams.get(id)!.enemyPreset).toBe('stygian:1013061:regular')
    for (const enemyPreset of [3, '', 'x'.repeat(65), null, {}]) {
      const other = database.teams.new({ enemyPreset } as never)
      expect(Object.keys(database.teams.get(other)!).sort()).toEqual(teamKeys)
    }
  })
})

describe('team.enemyHp (a custom enemy’s HP)', () => {
  it('is kept as a whole number from 1 to a trillion, and left out otherwise', () => {
    const database = new ArtCharDatabase(1, new SandboxStorage())
    const id = database.teams.new({ enemyHp: 20_000_000.4 })
    expect(database.teams.get(id)!.enemyHp).toBe(20_000_000)
    for (const enemyHp of [
      0,
      -5,
      0.5,
      2e12,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      '20M',
      null,
    ]) {
      const other = database.teams.new({ enemyHp } as never)
      expect(Object.keys(database.teams.get(other)!).sort()).toEqual(teamKeys)
    }
  })
})

describe('team.fightSettings (how the team plays the Moongecko)', () => {
  it('keeps its ward and heal seconds in range, to 0.1 s, and drops the rest', () => {
    const database = new ArtCharDatabase(1, new SandboxStorage())
    const id = database.teams.new({
      fightSettings: { wardSeconds: 12.34, healSeconds: 2.06 },
    })
    expect(database.teams.get(id)!.fightSettings).toEqual({
      wardSeconds: 12.3,
      healSeconds: 2.1,
    })
    // (never healed: -1)
    const never = database.teams.new({ fightSettings: { healSeconds: -1 } })
    expect(database.teams.get(never)!.fightSettings).toEqual({
      healSeconds: -1,
    })
    // (full energy at the start: only when set)
    const full = database.teams.new({ fightSettings: { fullEnergy: true } })
    expect(database.teams.get(full)!.fightSettings).toEqual({
      fullEnergy: true,
    })
    // a ward past the 35 s it has is kept (not broken in time), to 60 s
    const late = database.teams.new({ fightSettings: { wardSeconds: 60 } })
    expect(database.teams.get(late)!.fightSettings).toEqual({ wardSeconds: 60 })
    for (const fightSettings of [
      { wardSeconds: 0.5 },
      { wardSeconds: 61 },
      { healSeconds: -0.5 },
      { healSeconds: 41 },
      { wardSeconds: Number.NaN, healSeconds: '3' },
      {},
      'fast',
      null,
    ]) {
      const other = database.teams.new({ fightSettings } as never)
      expect(Object.keys(database.teams.get(other)!).sort()).toEqual(teamKeys)
    }
  })
})

describe('excludedWeaponMembers (per-member weapon restrictions)', () => {
  it('validates, deduplicates and drops empty entries on TeamOpt and TeamOptKqm', () => {
    const cleaned = validateTeamOpt({
      excludedWeaponMembers: {
        weapon_1: ['KamisatoAyaka', 'NotAChar', 'KamisatoAyaka'],
        weapon_2: ['NotAChar'],
        weapon_3: 'invalid',
      },
      kqm: {
        excludedWeaponMembers: {
          FavoniusSword: ['Skirk', 'BadChar', 'Skirk'],
          NotAWeapon: ['Furina'],
          Azurelight: [],
        },
      },
    })
    expect(cleaned?.excludedWeaponMembers).toEqual({
      weapon_1: ['KamisatoAyaka'],
    })
    expect(cleaned?.kqm?.excludedWeaponMembers).toEqual({
      FavoniusSword: ['Skirk'],
    })
    const empty = validateTeamOpt({
      excludedWeaponMembers: { weapon_1: [] },
      kqm: { excludedWeaponMembers: {} },
    })
    expect(empty?.excludedWeaponMembers).toBeUndefined()
    expect(empty?.kqm?.excludedWeaponMembers).toBeUndefined()
  })
})

describe('includedWeapons (explicitly ticked default-hidden weapons)', () => {
  it('validates, deduplicates and drops empty arrays', () => {
    const cleaned = validateTeamOpt({
      includedWeapons: ['weapon_1', 42, 'weapon_1', 'weapon_2'],
    })
    expect(cleaned?.includedWeapons).toEqual(['weapon_1', 'weapon_2'])
    expect(validateTeamOpt({ includedWeapons: [] })?.includedWeapons).toBe(
      undefined
    )
    expect(validateTeamOpt({ includedWeapons: [123] })?.includedWeapons).toBe(
      undefined
    )
  })
})

describe('validateTeamOptFrom (a team write over its saved settings)', () => {
  const saved = validateTeamOpt({
    ...initTeamOpt(),
    attacks: {
      Bennett: [
        { path: ['skill', 'press'], hits: 2, hitMode: 'avgHit' },
        { path: ['burst', 'dmg'], hits: 1, hitMode: 'critHit' },
      ],
    },
    excludedArts: ['artifact_1', 'artifact_1', 3],
    levelLow: 20,
    levelHigh: 4,
    rotationTime: 18,
  })!
  it('is the full parse, field by field, keeping what did not change', () => {
    for (const raw of [
      { ...structuredClone(saved), rotationTime: 21 },
      { ...structuredClone(saved), excludedArts: ['artifact_2', 'artifact_2'] },
      { ...structuredClone(saved), levelLow: 16, unknownField: 1 },
      { ...structuredClone(saved), attacks: { Bennett: [{ hits: 'x' }] } },
      { ...saved, rotationTime: undefined },
    ]) {
      const next = validateTeamOptFrom(raw, saved)
      expect(next).toEqual(validateTeamOpt(raw))
      if (
        raw.attacks === saved.attacks ||
        JSON.stringify(raw.attacks) === JSON.stringify(saved.attacks)
      )
        expect(next!.attacks).toBe(saved.attacks)
    }
  })
  it('is the saved settings themselves when nothing changed', () => {
    expect(validateTeamOptFrom(structuredClone(saved), saved)).toBe(saved)
    expect(validateTeamOptFrom(saved, saved)).toBe(saved)
    expect(validateTeamOptFrom(undefined, saved)).toBeUndefined()
  })

  it('preserves statSnapshots key order and rejects undefined reactionContributorStates values', () => {
    const parsed = validateTeamOpt({
      attacks: {
        Bennett: [
          {
            path: ['burst', 'dmg'],
            hits: 1,
            hitMode: 'avgHit',
            statSnapshots: [
              {
                stat: 'atk',
                characterKey: 'Bennett',
                recipient: 'KamisatoAyaka',
                path: ['burst', 'atk'],
                level: 'total',
                buff: { owner: 'Bennett', path: ['burst'] },
                onField: 'Bennett',
                states: [{ owner: 'Bennett', path: ['burst'], value: 'on' }],
              },
            ],
            reactionContributorStates: {
              Bennett: undefined,
            },
          },
        ],
      },
    })
    const attack = parsed?.attacks?.Bennett?.[0]
    expect(attack).toBeDefined()
    expect(Object.keys(attack!.statSnapshots![0])).toEqual([
      'stat',
      'characterKey',
      'recipient',
      'path',
      'level',
      'buff',
      'onField',
      'states',
    ])
    expect(attack!.reactionContributorStates).toBeUndefined()
  })

  it('TeamDataManager.validate does not mutate a frozen enemyOverride input', () => {
    const database = new ArtCharDatabase(1, new SandboxStorage())
    const frozenEnemy = Object.freeze({ enemyLevel: 95 })
    const id = database.teams.new({
      name: 'Frozen Enemy',
      enemyOverride: frozenEnemy,
    })
    expect(database.teams.get(id)?.enemyOverride.enemyLevel).toBe(95)
    expect(frozenEnemy).toEqual({ enemyLevel: 95 })
  })
})
