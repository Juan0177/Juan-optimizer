import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum, TeamOptAttack } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import {
  assumeRotation,
  followAssumedRotation,
  pagesRotation,
} from '../assumedRotation'
import { WOLFS_GRAVESTONE } from '../lowHpUptime'
import { memberPage, setMemberPageState } from '../memberPage'
import type { BuffRef } from '../members'
import { countedSwitches } from '../rotationBuffs'

const EMBLEM: BuffRef = {
  owner: 'KamisatoAyaka',
  path: ['MistsplitterReforged', 'MistsplittersEmblem'],
}
const FIELD: BuffRef = { owner: 'Bennett', path: ['Bennett', 'activeInArea'] }
const SUPERCONDUCT: BuffRef = {
  owner: 'team',
  path: ['reaction', 'superconduct'],
}
const skill: TeamOptAttack = {
  path: ['skill', 'press'],
  hits: 2,
  hitMode: 'avgHit',
}

function setup(
  attacks?: Partial<Record<CharacterKey, TeamOptAttack[]>>,
  rotationBuffs?: BuffRef[],
  keys: CharacterKey[] = ['KamisatoAyaka', 'Bennett', 'Venti']
) {
  const storage = new SandboxStorage()
  const database = new ArtCharDatabase(1, storage)
  for (const key of keys)
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: 0,
    })
  database.weapons.new({
    key: 'MistsplitterReforged',
    level: 90,
    ascension: 6,
    refinement: 1,
    location: 'KamisatoAyaka',
    lock: false,
  })
  database.weapons.ensureEquipments()
  const [ayaka, bennett] = keys.map((key) => database.teamChars.new(key))
  const teamId = database.teams.new({
    loadoutData: database.teamChars.keys.map((teamCharId) => ({
      teamCharId,
    })) as LoadoutDatum[],
    ...(attacks && {
      teamOpt: {
        ...initTeamOpt(),
        attacks,
        ...(rotationBuffs && {
          rotationBuffs: rotationBuffs.map(({ owner, path }) => ({
            owner,
            path: [...path],
          })),
        }),
      },
    }),
  })
  const page = (key: CharacterKey = keys[0], from = database) =>
    memberPage(from, teamId, key)!
  const set = (ref: BuffRef, value: string | undefined) =>
    setMemberPageState(database, teamId, keys[0], ref, value)
  const switches = (id: string) => database.teamChars.get(id)!.conditional
  return { storage, database, teamId, page, set, switches, ayaka, bennett }
}

describe('the buffs on a member’s own pages, where no rotation times them', () => {
  it('have gear effects on by rule, from the attacks its character uses', () => {
    const { page } = setup()
    expect(page().stateOf(EMBLEM)).toEqual({
      value: '3',
      automatic: { value: '3', from: 'rule' },
      byHand: false,
      timed: false,
    })
    expect(page().conditionals.KamisatoAyaka).toMatchObject({
      MistsplitterReforged: { MistsplittersEmblem: '3' },
    })
    // (attacks entered by hand say what it uses)
    const skillOnly = setup({ KamisatoAyaka: [skill] })
    expect(skillOnly.page().stateOf(EMBLEM).value).toBe('1')
  })

  it('take a state set by hand over the rule, and go back to it', () => {
    const { page, set, switches, ayaka } = setup()
    set(EMBLEM, '2')
    expect(page().stateOf(EMBLEM)).toMatchObject({
      value: '2',
      automatic: { value: '3' },
      byHand: true,
    })
    expect(switches(ayaka)).toEqual({
      MistsplitterReforged: { MistsplittersEmblem: '2' },
    })
    // (picked by hand, the automatic state is automatic again)
    set(EMBLEM, '3')
    expect(page().stateOf(EMBLEM)).toMatchObject({ value: '3', byHand: false })
    expect(switches(ayaka)).toEqual({})
  })

  it('stay off when set off by hand, after a reload too', () => {
    const { storage, page, set } = setup()
    set(EMBLEM, '')
    set(SUPERCONDUCT, '')
    for (const shown of [
      page(),
      page('KamisatoAyaka', new ArtCharDatabase(1, storage)),
    ]) {
      expect(shown.stateOf(EMBLEM)).toMatchObject({ value: '', byHand: true })
      expect(
        shown.conditionals.KamisatoAyaka?.MistsplitterReforged ?? {}
      ).toEqual({})
      expect(shown.stateOf(SUPERCONDUCT).value).toBe('')
      expect(shown.teamConditional.reaction).toEqual({})
    }
  })

  it('are off until set for a kit’s and the team’s, the same on every member’s pages', () => {
    const { page, set, switches, bennett } = setup()
    expect(page().stateOf(FIELD)).toMatchObject({ value: '', timed: false })
    set(FIELD, 'activeInArea')
    set(SUPERCONDUCT, 'on')
    expect(switches(bennett)).toEqual({
      Bennett: { activeInArea: 'activeInArea' },
    })
    for (const key of ['KamisatoAyaka', 'Bennett'] as const) {
      expect(page(key).stateOf(FIELD).value).toBe('activeInArea')
      expect(page(key).teamConditional.reaction).toEqual({ superconduct: 'on' })
    }
  })

  it('say what would turn them on: the enemy’s HP, or a rotation', () => {
    const wolf: BuffRef = {
      owner: 'KamisatoAyaka',
      path: [...WOLFS_GRAVESTONE.path],
    }
    const decides = (page: ReturnType<ReturnType<typeof setup>['page']>) =>
      [wolf, FIELD].map((ref) => page.stateOf(ref).automatic)
    expect(decides(setup().page())).toEqual([
      { value: '', from: 'enemyHp' },
      { value: '' },
    ])
    const written = setup({ KamisatoAyaka: [skill] }, [])
    expect(decides(written.page())).toEqual([
      { value: '', from: 'enemyHp' },
      { value: '', from: 'rotation' },
    ])
  })

  it('count the Hexerei as on, and each member as on the field on its own pages', () => {
    const { page } = setup()
    expect(page().conditionals.Venti?.Venti).toMatchObject({
      lockHomework: 'on',
    })
    expect(page().onField).toBe('KamisatoAyaka')
    expect(page('Bennett').onField).toBe('Bennett')
  })

  it('count a member’s attacks entered by hand with the one on the field for them, as the team’s DPS does', () => {
    const { database, teamId, page } = setup({
      Bennett: [skill],
      Venti: [skill],
    })
    expect(page('Bennett').onField).toBe('KamisatoAyaka')
    database.teams.set(teamId, (team) => {
      team.teamOpt = {
        ...team.teamOpt!,
        onField: 'Venti',
        attacks: {
          Bennett: [skill],
          Venti: [{ ...skill, onField: 'Bennett' }],
        },
      }
    })
    expect(page('Bennett').onField).toBe('Venti')
    expect(page('Venti').onField).toBe('Bennett')
    // (none of its own: its page)
    expect(page().onField).toBe('KamisatoAyaka')
  })
})

describe('the buffs a written rotation times, on a member’s own pages', () => {
  it('are as most of its hits have them, and nothing sets them', () => {
    const venti = (cond: string) => ({
      owner: 'Venti' as const,
      path: ['Venti', cond],
    })
    // (the first is a timing no sheet shows)
    const [hidden, swirl, c4] = ['burstHexBuff', 'lockBurstSwirl', 'c4'].map(
      venti
    )
    const states = [
      { ...hidden, value: 'off' },
      { ...swirl, value: 'on' },
      { ...c4, value: 'pickup' },
    ]
    const { database, page, set } = setup(
      { KamisatoAyaka: [{ ...skill, states }] },
      [hidden, swirl, c4]
    )
    const played = {
      burstHexBuff: 'off',
      lockBurstSwirl: 'on',
      c4: 'pickup',
    }
    const before = JSON.stringify(database.teamChars.entries)
    expect(page().conditionals.Venti?.Venti).toMatchObject(played)
    set(c4, '')
    set(swirl, '')
    expect(page().conditionals.Venti?.Venti).toMatchObject(played)
    expect(page().stateOf(c4)).toEqual({
      value: 'pickup',
      automatic: { value: 'pickup', from: 'rotation', share: 1 },
      byHand: false,
      timed: true,
    })
    expect(JSON.stringify(database.teamChars.entries)).toBe(before)
  })
})

describe('a Polestar Field in the rotation, on its members’ own pages', () => {
  const POLE: BuffRef = { owner: 'team', path: ['reaction', 'oppInsidePole'] }
  const STACKS: BuffRef = {
    owner: 'team',
    path: ['reaction', 'polestarStacks'],
  }
  const own = (owner: CharacterKey, cond: string): BuffRef => ({
    owner,
    path: [owner, cond],
  })
  const FIELDS = [
    ['Sandrone', own('Sandrone', 'a0StellarRadianceSc'), 'on'],
    ['Odette', own('Odette', 'a0StellarRadiance'), 'sc'],
  ] as const
  const hits = (
    count: number,
    states: readonly (readonly [BuffRef, string])[] = [],
    off: BuffRef[] = []
  ): TeamOptAttack => ({
    ...skill,
    hits: count,
    ...(states.length && {
      states: states.map(([{ owner, path }, value]) => ({
        owner,
        path: [...path],
        value,
      })),
    }),
    ...(off.length && {
      limits: off.map(({ owner, path }) => ({
        owner,
        path: [...path],
        hits: 0,
      })),
    }),
  })
  const pageOf = (
    key: CharacterKey,
    attacks: TeamOptAttack[],
    refs: BuffRef[]
  ) => setup({ [key]: attacks }, refs, [key, 'Mitya', 'Venti']).page()

  it.each(
    FIELDS
  )('has %s inside it for the hits that land in it, said by them or not', (key, inside, value) => {
    const refs = [inside, POLE, STACKS]
    // (saved before every hit said it: only the Stellar ones do)
    const page = pageOf(
      key,
      [
        hits(3, [
          [inside, value],
          [POLE, 'on'],
          [STACKS, '9'],
        ]),
        hits(4, [
          [POLE, 'on'],
          [STACKS, '9'],
        ]),
        // (its own switch is on: they turned it off)
        hits(1, [[POLE, 'on']], [inside]),
        hits(2, [[STACKS, '6']]),
        hits(1),
      ],
      refs
    )
    expect(page.stateOf(inside)).toEqual({
      value,
      automatic: { value, from: 'rotation', share: 10 / 11 },
      byHand: false,
      timed: true,
    })
    expect(page.conditionals[key]?.[key]).toMatchObject({
      [inside.path[1]]: value,
    })
  })

  it.each(
    FIELDS
  )('has %s outside where most hits land outside', (key, inside, value) => {
    const page = pageOf(
      key,
      [
        hits(3, [
          [inside, value],
          [POLE, 'on'],
        ]),
        hits(4),
      ],
      [inside, POLE]
    )
    expect(page.stateOf(inside)).toMatchObject({
      value: '',
      automatic: { share: 4 / 7 },
    })
  })

  it('keeps Stellar Swirl where the hits say it', () => {
    const [, inside] = FIELDS[0]
    const page = pageOf(
      'Sandrone',
      [
        hits(4, [
          [inside, 'ss'],
          [POLE, 'on'],
        ]),
        hits(3, [[POLE, 'on']]),
      ],
      [inside, POLE]
    )
    expect(page.stateOf(inside).value).toBe('ss')
  })

  it('leaves the other states as most hits have them', () => {
    const decoding = own('Sandrone', 'a1Decoding')
    const page = pageOf(
      'Sandrone',
      [
        hits(2, [
          [decoding, 'on'],
          [POLE, 'on'],
        ]),
        hits(5, [[POLE, 'on']]),
      ],
      [decoding, POLE]
    )
    expect(page.stateOf(decoding).value).toBe('')
  })
})

describe('a switch any member’s copy of which counts for the party', () => {
  const PARTY: CharacterKey[] = ['Xiao', 'Xianyun', 'Pingmo']
  const accord = (owner: CharacterKey) => ({
    owner,
    path: [owner, 'grandAccord'],
  })
  const copiesOn = ({ conditionals }: ReturnType<typeof memberPage> & object) =>
    PARTY.filter((key) => conditionals[key]?.[key]?.['grandAccord'])

  it('is one state for all of them, on by one and off for all', () => {
    const { page, set } = setup(undefined, undefined, PARTY)
    set(accord('Xianyun'), 'on')
    for (const owner of PARTY)
      expect(page().stateOf(accord(owner))).toMatchObject({
        value: 'on',
        timed: false,
      })
    expect(copiesOn(page())).toEqual(['Xianyun'])
    set(accord('Pingmo'), 'on')
    set(accord('Xiao'), '')
    expect(page().stateOf(accord('Pingmo')).value).toBe('')
    expect(copiesOn(page())).toEqual([])
  })

  it('is on where the rotation has any copy on, whoever caused it', () => {
    const hits = (count: number, by?: CharacterKey): TeamOptAttack => ({
      ...skill,
      hits: count,
      ...(by && { states: [{ ...accord(by), value: 'on' }] }),
    })
    const { database, page, set, ayaka } = setup(
      { Xiao: [hits(3, 'Pingmo'), hits(3, 'Xianyun'), hits(4)] },
      [accord('Pingmo'), accord('Xianyun')],
      PARTY
    )
    for (const owner of PARTY)
      expect(page().stateOf(accord(owner))).toEqual({
        value: 'on',
        automatic: { value: 'on', from: 'rotation', share: 0.6 },
        byHand: false,
        timed: true,
      })
    expect(copiesOn(page())).toHaveLength(1)
    // (Xiao’s own, on from before: the rotation decides)
    database.teamChars.set(ayaka, {
      conditional: { Xiao: { grandAccord: 'on' } },
    })
    expect(copiesOn(page())).toEqual(['Pingmo'])
    set(accord('Xiao'), '')
    expect(copiesOn(page())).toEqual(['Pingmo'])
  })

  it('is the rotation’s for every member once it times one copy', () => {
    const own = { Xiao: { grandAccord: 'on', a1HitStack: '3' } }
    expect(
      countedSwitches({ rotationBuffs: [accord('Pingmo')] }, 'Xiao', own)
    ).toEqual({ Xiao: { a1HitStack: '3' } })
    expect(countedSwitches({ rotationBuffs: [] }, 'Xiao', own)).toBe(own)
  })
})

describe('a rotation assumed for a team without one', () => {
  const inField: TeamOptAttack = {
    ...skill,
    states: [
      { owner: FIELD.owner, path: [...FIELD.path], value: 'activeInArea' },
    ],
  }
  const rotation = {
    attacks: { KamisatoAyaka: [inField] },
    rotationBuffs: [{ owner: FIELD.owner, path: [...FIELD.path] }],
  }

  it('times the buffs on its members’ pages, and changes nothing that is saved', () => {
    const { storage, database, teamId, page } = setup()
    const { lastEdit } = database.dbMeta.get()
    const saved = JSON.stringify(storage.entries)
    expect(page().stateOf(FIELD).value).toBe('')
    assumeRotation(database, teamId, rotation)
    expect(page().stateOf(FIELD)).toMatchObject({
      value: 'activeInArea',
      automatic: { from: 'rotation' },
      timed: true,
    })
    assumeRotation(database, teamId, undefined)
    expect(page().stateOf(FIELD).value).toBe('')
    expect(JSON.stringify(storage.entries)).toBe(saved)
    expect(database.dbMeta.get().lastEdit).toBe(lastEdit)
  })

  it('gives way to the attacks the team has', () => {
    const { database, teamId, page } = setup({ KamisatoAyaka: [skill] })
    assumeRotation(database, teamId, rotation)
    expect(page().stateOf(FIELD)).toMatchObject({ value: '', timed: false })
  })

  it('is told to who follows that team only, until they stop', () => {
    const { database, teamId } = setup()
    let told = 0
    const stop = followAssumedRotation(database, teamId, () => told++)
    assumeRotation(database, teamId, rotation)
    assumeRotation(database, 'team_other', rotation)
    expect(told).toBe(1)
    stop()
    assumeRotation(database, teamId, undefined)
    expect(told).toBe(1)
  })

  it('is kept for the last few teams opened', () => {
    const { database } = setup()
    const teams = Array.from({ length: 12 }, (_, i) => `team_${i}`)
    for (const id of teams) assumeRotation(database, id, rotation)
    const kept = teams.filter((id) => pagesRotation(database, id))
    expect(kept.length).toBeGreaterThan(3)
    expect(kept).toEqual(teams.slice(-kept.length))
  })
})
