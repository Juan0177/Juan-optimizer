import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type {
  LoadoutDatum,
  TeamOptAttack,
  TeamOptBuffState,
} from '@genshin-optimizer/gi/db'
import {
  ArtCharDatabase,
  defLoadoutExportSetting,
  initTeamOpt,
} from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { memberPage, setBuffsByHand, setMemberPageState } from '../memberPage'
import type { BuffRef } from '../members'
import { sheetStatesByHand, withStatesByHand } from '../statesByHand'

const FIELD: BuffRef = { owner: 'Bennett', path: ['Bennett', 'activeInArea'] }
const EMBLEM: BuffRef = {
  owner: 'KamisatoAyaka',
  path: ['MistsplitterReforged', 'MistsplittersEmblem'],
}
const at = ({ owner, path }: BuffRef, value: string): TeamOptBuffState => ({
  owner,
  path: [...path],
  value,
})
const skill: TeamOptAttack = {
  path: ['skill', 'press'],
  hits: 2,
  hitMode: 'avgHit',
}

/** Bennett's field is up for all of Ayaka's hits */
function setup(
  keys: CharacterKey[] = ['KamisatoAyaka', 'Bennett', 'Venti'],
  states = [at(FIELD, 'activeInArea')]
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
  for (const key of keys) database.teamChars.new(key)
  const teamId = database.teams.new({
    loadoutData: database.teamChars.keys.map((teamCharId) => ({
      teamCharId,
    })) as LoadoutDatum[],
    teamOpt: {
      ...initTeamOpt(),
      attacks: { [keys[0]]: [{ ...skill, states }] },
      rotationBuffs: states.map(({ owner, path }) => ({ owner, path })),
    },
  })
  const page = (key: CharacterKey = keys[0], from = database) =>
    memberPage(from, teamId, key)!
  const set = (ref: BuffRef, value: string | undefined, key = keys[0]) =>
    setBuffsByHand(database, teamId, key, [{ ref, value }])
  const saved = () => database.teams.get(teamId)!.buffsByHand
  return { storage, database, teamId, page, set, saved }
}

describe('a buff set by hand for a member’s own pages', () => {
  it('goes over what the rotation says there, and nowhere else', () => {
    const { storage, database, teamId, page, set } = setup()
    const switches = JSON.stringify(database.teamChars.entries)
    set(FIELD, '')
    for (const shown of [
      page(),
      page('KamisatoAyaka', new ArtCharDatabase(1, storage)),
    ]) {
      expect(shown.stateOf(FIELD)).toEqual({
        value: '',
        automatic: { value: 'activeInArea', from: 'rotation', share: 1 },
        byHand: true,
        onPage: true,
        timed: false,
      })
      expect(shown.conditionals.Bennett?.Bennett ?? {}).toEqual({})
    }
    for (const played of [
      page('Bennett'),
      memberPage(database, teamId, 'KamisatoAyaka', [])!,
    ]) {
      expect(played.stateOf(FIELD)).toMatchObject({
        value: 'activeInArea',
        timed: true,
      })
      expect(played.conditionals.Bennett?.Bennett).toMatchObject({
        activeInArea: 'activeInArea',
      })
    }
    expect(JSON.stringify(database.teamChars.entries)).toBe(switches)
  })

  it('is set for several members in one change, each back to its own', () => {
    const { database, teamId, page, saved } = setup()
    const both = ['KamisatoAyaka', 'Bennett'] as const
    const was = both.map((key) => page(key).stateOf(FIELD).value)
    const changes: unknown[] = []
    database.teams.follow(teamId, () => changes.push(saved()))
    setBuffsByHand(database, teamId, both, [{ ref: FIELD, value: '' }])
    expect(changes).toHaveLength(1)
    for (const key of both) expect(page(key).stateOf(FIELD).value).toBe('')
    setBuffsByHand(database, teamId, both, [{ ref: FIELD, value: undefined }])
    expect(saved()).toBeUndefined()
    expect(both.map((key) => page(key).stateOf(FIELD).value)).toEqual(was)
  })

  it('goes over a rule and the member’s own switch, and back to them', () => {
    const { database, teamId, page, set, saved } = setup()
    expect(page().stateOf(EMBLEM)).toMatchObject({ value: '1' })
    set(EMBLEM, '')
    expect(page().conditionals.KamisatoAyaka?.MistsplitterReforged).toEqual({})
    set(EMBLEM, '3')
    expect(page().stateOf(EMBLEM)).toMatchObject({
      value: '3',
      automatic: { value: '1', from: 'rule' },
      byHand: true,
    })
    setMemberPageState(database, teamId, 'KamisatoAyaka', EMBLEM, '2')
    expect(page().stateOf(EMBLEM)).toMatchObject({
      value: '3',
      automatic: { value: '2' },
    })
    set(EMBLEM, undefined)
    expect(page().stateOf(EMBLEM)).toMatchObject({ value: '2', byHand: true })
    expect(page().stateOf(EMBLEM).onPage).toBeUndefined()
    expect(saved()).toBeUndefined()
  })

  it('is not kept when it is as the rotation has it already', () => {
    const { page, set, saved } = setup()
    set(FIELD, 'activeInArea')
    expect(saved()).toBeUndefined()
    set(FIELD, '')
    expect(saved()).toEqual({ KamisatoAyaka: [at(FIELD, '')] })
    set(FIELD, 'activeInArea')
    expect(saved()).toBeUndefined()
    expect(page().stateOf(FIELD)).toMatchObject({ byHand: false, timed: true })
  })

  it('takes what the play tells beside a switch along', () => {
    const venti = (cond: string) => ({
      owner: 'Venti' as const,
      path: ['Venti', cond],
    })
    const swirl = venti('lockBurstSwirl')
    const { page, set } = setup(undefined, [
      at(venti('burstHexBuff'), 'on'),
      at(swirl, 'on'),
    ])
    expect(page().conditionals.Venti?.Venti).toMatchObject({
      burstHexBuff: 'on',
      lockBurstSwirl: 'on',
    })
    set(swirl, '')
    const { Venti } = page().conditionals.Venti as Record<string, object>
    expect(Venti).not.toHaveProperty('burstHexBuff')
    expect(Venti).not.toHaveProperty('lockBurstSwirl')
  })

  it('is one state for every member’s copy of a party switch', () => {
    const PARTY: CharacterKey[] = ['Xiao', 'Xianyun', 'Pingmo']
    const accord = (owner: CharacterKey) => ({
      owner,
      path: [owner, 'grandAccord'],
    })
    const { page, set, saved } = setup(PARTY, [at(accord('Pingmo'), 'on')])
    set(accord('Xiao'), '')
    for (const owner of PARTY) {
      expect(page().stateOf(accord(owner))).toMatchObject({
        value: '',
        byHand: true,
      })
      expect(page().conditionals[owner]?.[owner]?.['grandAccord']).toBe(
        undefined
      )
    }
    set(accord('Xianyun'), 'on')
    expect(saved()).toBeUndefined()
  })
})

describe('the Polestar Field set by hand', () => {
  const TEAM: CharacterKey[] = [
    'Wriothesley',
    'Odette',
    'Danica',
    'KamisatoAyaka',
  ]
  const field = (cond: string): BuffRef => ({
    owner: 'team',
    path: ['reaction', cond],
  })
  const OPPONENT = field('oppInsidePole')
  const RELEASED = field('polestarStacks')
  const inside = (owner: CharacterKey, cond: string): BuffRef => ({
    owner,
    path: [owner, cond],
  })
  const WRIOTHESLEY = inside('Wriothesley', 'lockStellarRadianceSc')
  const ODETTE = inside('Odette', 'a0StellarRadiance')
  const DANICA = inside('Danica', 'a0StellarRadianceSc')
  const valueIn = (
    page: ReturnType<typeof memberPage> & object,
    ref: BuffRef
  ) =>
    (
      (ref.owner === 'team'
        ? page.teamConditional
        : page.conditionals[ref.owner]) as
        | Record<string, Record<string, string>>
        | undefined
    )?.[ref.path[0]]?.[ref.path[1]]
  /** What the page says of a buff and what its figures count, which are the same */
  const shown = (
    page: ReturnType<typeof memberPage> & object,
    ref: BuffRef
  ) => {
    const state = page.stateOf(ref)
    expect(valueIn(page, ref) ?? '').toBe(state.value)
    return state
  }

  const FIELD_PARTS = [
    [OPPONENT, 'on'],
    [RELEASED, '0'],
    [WRIOTHESLEY, 'on'],
    [ODETTE, 'sc'],
    [DANICA, 'on'],
  ] as const
  const follows = (value: string) => ({
    value,
    automatic: { value, from: 'field' },
    byHand: false,
    timed: false,
  })
  const valuesOf = (page: ReturnType<typeof memberPage> & object) =>
    FIELD_PARTS.map(([ref]) => shown(page, ref).value)
  const IN = FIELD_PARTS.map(([, value]) => value)
  const OUT = FIELD_PARTS.map(() => '')

  it.each(
    FIELD_PARTS
  )('is whole once a part of it is on: %o as %s', (part, value) => {
    const { page, set, saved } = setup(TEAM, [at(WRIOTHESLEY, '')])
    expect(shown(page(), WRIOTHESLEY)).toMatchObject({ value: '', timed: true })
    expect(valuesOf(page())).toEqual(OUT)
    set(part, value)
    expect(valuesOf(page())).toEqual(IN)
    for (const [ref, value] of FIELD_PARTS)
      if (ref !== part) expect(shown(page(), ref)).toEqual(follows(value))
    // (what is set by hand is that part alone, and another member’s pages don’t have it)
    expect(shown(page(), part)).toMatchObject({ byHand: true, onPage: true })
    expect(saved()).toEqual({ Wriothesley: [at(part, value)] })
    expect(valuesOf(page('Danica'))).toEqual(OUT)
    set(part, undefined)
    expect(saved()).toBeUndefined()
    expect(valuesOf(page())).toEqual(OUT)
  })

  it('has what it released in the rotation, where the rotation has it up', () => {
    const { database, teamId, page, set } = setup(TEAM, [])
    const attack = (hits: number, released?: string) => ({
      ...skill,
      hits,
      states: released
        ? [at(OPPONENT, 'on'), at(RELEASED, released), at(WRIOTHESLEY, 'on')]
        : [],
    })
    const play = (
      attacks: Partial<Record<CharacterKey, ReturnType<typeof attack>[]>>
    ) =>
      database.teams.set(teamId, {
        teamOpt: {
          ...initTeamOpt(),
          attacks,
          rotationBuffs: [OPPONENT, RELEASED, WRIOTHESLEY].map(
            ({ owner, path }) => ({ owner, path: [...path] })
          ),
        },
      })
    // (up for 8 of its 18 hits: off on its pages)
    play({ Wriothesley: [attack(10), attack(5, '4'), attack(3, '7')] })
    expect(valuesOf(page())).toEqual(OUT)
    set(OPPONENT, 'on')
    expect(shown(page(), RELEASED)).toEqual(follows('4'))
    // (none of its hits in one: as for the others’)
    play({ Wriothesley: [attack(10)], Danica: [attack(2, '7'), attack(1)] })
    expect(shown(page(), RELEASED)).toEqual(follows('7'))
    // (one that is up most of the time stays as it is, and what every hit has says so)
    play({ Wriothesley: [attack(9, '3'), attack(4, '12')] })
    set(OPPONENT, undefined)
    set(DANICA, 'on')
    expect(shown(page(), RELEASED)).toMatchObject({ value: '3', timed: true })
    expect(shown(page(), WRIOTHESLEY)).toEqual({
      value: 'on',
      automatic: { value: 'on', from: 'rotation', share: 1 },
      byHand: false,
      timed: true,
    })
    play({ Wriothesley: [attack(9, '3'), attack(4)] })
    expect(shown(page(), WRIOTHESLEY)).toEqual(follows('on'))
  })

  it('has every character out of it, and its bonus gone, once one is set to be', () => {
    const { page, set, saved } = setup(TEAM, [
      at(OPPONENT, 'on'),
      at(RELEASED, '6'),
      at(WRIOTHESLEY, 'on'),
      at(DANICA, 'on'),
      at(ODETTE, 'ss'),
    ])
    set(DANICA, '')
    // (the opponent can be in it alone, and Stellar Swirl’s Radiance is no field’s)
    expect(valuesOf(page())).toEqual(['on', '', '', 'ss', ''])
    expect(shown(page(), DANICA)).toMatchObject({ value: '', byHand: true })
    for (const ref of [WRIOTHESLEY, RELEASED])
      expect(shown(page(), ref)).toEqual(follows(''))
    expect(saved()).toEqual({ Wriothesley: [at(DANICA, '')] })
    // (another one in it again is all of them in it: as in the rotation)
    set(WRIOTHESLEY, 'on')
    expect(saved()).toBeUndefined()
    expect(shown(page(), DANICA)).toMatchObject({ value: 'on', timed: true })
  })

  it('goes by the last part that is set', () => {
    const { page, set, saved } = setup(TEAM, [at(WRIOTHESLEY, '')])
    set(OPPONENT, 'on')
    set(RELEASED, '5')
    set(ODETTE, '')
    expect(shown(page(), ODETTE)).toEqual({
      value: '',
      automatic: { value: 'sc', from: 'field' },
      byHand: true,
      onPage: true,
      timed: false,
    })
    expect(valuesOf(page())).toEqual(['on', '', '', '', ''])
    expect(saved()).toEqual({
      Wriothesley: [at(OPPONENT, 'on'), at(ODETTE, '')],
    })
    set(RELEASED, '2')
    expect(valuesOf(page())).toEqual(['on', '2', 'on', 'sc', 'on'])
    // (one without its bonus, or that the opponent isn’t in)
    set(RELEASED, '')
    expect(valuesOf(page())).toEqual(['on', '', 'on', 'sc', 'on'])
    set(OPPONENT, '')
    expect(valuesOf(page())).toEqual(OUT)
    set(DANICA, 'on')
    expect(valuesOf(page())).toEqual(['on', '', 'on', 'sc', 'on'])
    set(OPPONENT, '')
    expect(valuesOf(page())).toEqual(['', '', 'on', 'sc', 'on'])
  })

  it('is set together with a character out of it, in any order', () => {
    const field = { ref: OPPONENT, value: 'on' }
    const out = { ref: WRIOTHESLEY, value: '' }
    for (const changes of [
      [field, out],
      [out, field],
    ]) {
      const { database, teamId, page } = setup(TEAM, [at(WRIOTHESLEY, '')])
      setBuffsByHand(database, teamId, 'Wriothesley', changes)
      expect(shown(page(), OPPONENT).value).toBe('on')
      expect(shown(page(), WRIOTHESLEY)).toMatchObject({
        value: '',
        byHand: true,
      })
    }
  })

  it('has the characters out once all of it is off, but not out of another Radiance', () => {
    const { page, set } = setup(TEAM, [
      at(OPPONENT, 'on'),
      at(RELEASED, '2'),
      at(WRIOTHESLEY, 'on'),
      at(ODETTE, 'ss'),
      at(DANICA, 'on'),
    ])
    // (the opponent can be out of a field that the members are in)
    set(OPPONENT, '')
    expect(shown(page(), WRIOTHESLEY)).toMatchObject({
      value: 'on',
      timed: true,
    })
    set(RELEASED, '')
    expect(shown(page(), WRIOTHESLEY)).toEqual(follows(''))
    expect(shown(page(), DANICA).value).toBe('')
    expect(shown(page(), ODETTE)).toMatchObject({ value: 'ss', timed: true })
  })

  it('reads states saved for several characters as they are', () => {
    const { database, teamId, page } = setup(TEAM, [at(WRIOTHESLEY, '')])
    database.teams.set(teamId, {
      buffsByHand: { Wriothesley: [at(ODETTE, 'sc'), at(DANICA, '')] },
    })
    expect(valuesOf(page())).toEqual(['on', '0', 'on', 'sc', ''])
    database.teams.set(teamId, {
      buffsByHand: { Wriothesley: [at(ODETTE, 'ss')] },
    })
    expect(valuesOf(page())).toEqual(['', '', '', 'ss', ''])
  })

  it('is kept for all of several members when one of them has it otherwise', () => {
    const { database, teamId, page, saved } = setup(TEAM, [at(OPPONENT, 'on')])
    const others = ['Odette', 'Danica'] as const
    // (only Wriothesley hits, in the field: the others are taken to have hit out of it)
    expect(page().stateOf(OPPONENT).value).toBe('on')
    const all = ['Wriothesley', ...others] as const
    const lacks = others.some((key) => !page(key).stateOf(OPPONENT).value)
    setBuffsByHand(database, teamId, all, [{ ref: OPPONENT, value: 'on' }])
    expect(Object.keys(saved() ?? {}).sort()).toEqual(
      lacks ? [...all].sort() : []
    )
    for (const key of all) expect(page(key).stateOf(OPPONENT).value).toBe('on')
    expect(page().stateOf(OPPONENT).byHand).toBe(false)
  })

  it('is on a rotation’s hits with the members in it', () => {
    const members = TEAM.map((characterKey) => ({ characterKey }))
    const off = ({ owner, path }: BuffRef) => ({
      owner,
      path: [...path],
      hits: 0,
    })
    const out = { ...skill, limits: [off(WRIOTHESLEY), off(EMBLEM)] }
    const within = {
      ...skill,
      states: [at(WRIOTHESLEY, 'on'), at(ODETTE, 'ss')],
      statSnapshots: [
        { path: ['total', 'atk'], states: [at(DANICA, 'on')] },
      ] as never,
    }
    const hits = (...byHand: TeamOptBuffState[]) =>
      withStatesByHand({ Wriothesley: [out, within] }, byHand, members)
        .Wriothesley!
    const statesOf = (states: TeamOptBuffState[] = []) =>
      Object.fromEntries(
        states.map(({ path, value }) => [path.join('.'), value])
      )
    const whole = {
      'reaction.oppInsidePole': 'on',
      'reaction.polestarStacks': '0',
      'Wriothesley.lockStellarRadianceSc': 'on',
      'Odette.a0StellarRadiance': 'sc',
      'Danica.a0StellarRadianceSc': 'on',
    }
    for (const part of [at(OPPONENT, 'on'), at(ODETTE, 'sc')])
      for (const hit of hits(part)) {
        expect(statesOf(hit.states)).toEqual(whole)
        expect(hit.limits ?? []).toEqual(hit.limits ? [off(EMBLEM)] : [])
      }
    // (a hit in the rotation’s field has what that one released, for all of its hits)
    const inField = {
      ...skill,
      states: [at(RELEASED, '6')],
      limits: [{ ...off(RELEASED), hits: 1 }],
    }
    const both = withStatesByHand(
      { Wriothesley: [out, inField], Danica: [out] },
      [at(OPPONENT, 'on')],
      members
    )
    for (const hit of [...both.Wriothesley!, ...both.Danica!]) {
      expect(statesOf(hit.states)['reaction.polestarStacks']).toBe('6')
      expect(hit.limits?.map(({ path }) => path) ?? []).not.toContainEqual(
        RELEASED.path
      )
    }
    const [outOf, taken] = hits(at(OPPONENT, ''), at(RELEASED, ''))
    const none = { 'reaction.oppInsidePole': '', 'reaction.polestarStacks': '' }
    expect(statesOf(outOf.states)).toEqual(none)
    expect(outOf.limits).toEqual(out.limits)
    expect(statesOf(taken.states)).toEqual({
      ...none,
      'Wriothesley.lockStellarRadianceSc': '',
      'Odette.a0StellarRadiance': 'ss',
    })
    expect(statesOf(taken.statSnapshots![0].states)).toEqual({
      ...none,
      'Danica.a0StellarRadianceSc': '',
    })
    for (const { states } of [outOf, taken])
      for (const state of states!)
        expect(Object.keys(state).sort()).toEqual(['owner', 'path', 'value'])
  })
})

describe('the buffs set by hand, as saved with the team', () => {
  it('leave with a member: those of its pages, and its own on the others’', () => {
    const { database, teamId, set, saved } = setup()
    set(FIELD, '')
    set(EMBLEM, '3')
    set(EMBLEM, '3', 'Bennett')
    const [ayaka, , venti] = database.teams.get(teamId)!.loadoutData
    database.teams.set(teamId, { loadoutData: [ayaka, venti] as never })
    expect(saved()).toEqual({ KamisatoAyaka: [at(EMBLEM, '3')] })
  })

  it('go with a copy of the team and through an export', () => {
    const { database, teamId, set, saved } = setup()
    set(FIELD, '')
    const copy = database.teams.duplicate(teamId)
    expect(database.teams.get(copy)!.buffsByHand).toEqual(saved())
    const imported = database.teams.import(
      JSON.parse(
        JSON.stringify(
          database.teams.export(
            teamId,
            database.teams
              .get(teamId)!
              .loadoutData.map(() => defLoadoutExportSetting())
          )
        )
      )
    )
    expect(database.teams.get(imported)!.buffsByHand).toEqual(saved())
  })

  it('are left out where they cannot be read', () => {
    const { database, teamId, saved } = setup()
    database.teams.set(teamId, {
      buffsByHand: {
        KamisatoAyaka: [at(FIELD, '')],
        Bennett: [{ owner: 'Nobody', path: ['Bennett'], value: 'on' }],
        Venti: 'on',
        Somebody: [at(FIELD, '')],
      } as never,
    })
    expect(saved()).toEqual({ KamisatoAyaka: [at(FIELD, '')] })
  })
})

describe('a rotation’s attacks with buffs set by hand', () => {
  const members = [
    { characterKey: 'KamisatoAyaka' as const },
    { characterKey: 'Bennett' as const },
    { characterKey: 'Illuga' as const },
  ]
  const bennett = (cond: string): BuffRef => ({
    owner: 'Bennett',
    path: ['Bennett', cond],
  })
  const recipient = bennett('fieldRecipient')
  const timeline = at(bennett('timeline'), 'on')
  const statesOf = (attack?: { states?: TeamOptBuffState[] }) =>
    Object.fromEntries(
      (attack?.states ?? []).map(({ path, value }) => [path[1], value])
    )

  it('have them for every hit, whatever the play has', () => {
    const attacks = {
      KamisatoAyaka: [
        { ...skill, states: [timeline, at(recipient, 'on')] },
        {
          ...skill,
          limits: [
            { owner: recipient.owner, path: [...recipient.path], hits: 1 },
            { owner: EMBLEM.owner, path: [...EMBLEM.path], hits: 1 },
          ],
          states: [timeline, at(recipient, 'on')],
          statSnapshots: [
            {
              path: ['total', 'atk'],
              states: [timeline, at(recipient, 'on')],
            },
          ],
        },
      ],
    } as never
    const on = withStatesByHand(attacks, [at(FIELD, 'activeInArea')], members)
    const off = withStatesByHand(attacks, [at(FIELD, '')], members)
    for (const [played, value] of [
      [on, 'on'],
      [off, ''],
    ] as const)
      for (const attack of played.KamisatoAyaka!) {
        expect(statesOf(attack)).toMatchObject({
          timeline: 'on',
          fieldRecipient: value,
        })
        for (const snapshot of attack.statSnapshots ?? [])
          expect(statesOf(snapshot)).toMatchObject({ fieldRecipient: value })
      }
    // (a limit on another buff stays)
    expect(on.KamisatoAyaka![1].limits).toEqual([
      { owner: EMBLEM.owner, path: [...EMBLEM.path], hits: 1 },
    ])
  })

  it('go by the sheet’s own switch where the play only adds to it', () => {
    const illuga = (cond: string): BuffRef => ({
      owner: 'Illuga',
      path: ['Illuga', cond],
    })
    const attacks = {
      KamisatoAyaka: [
        { ...skill, states: [at(illuga('c4Recipient'), 'on')] },
        skill,
      ],
    }
    const { KamisatoAyaka } = withStatesByHand(
      attacks,
      [at(illuga('c4BurstActive'), 'on')],
      members
    )
    for (const attack of KamisatoAyaka!)
      expect(statesOf(attack)).toEqual({
        c4Recipient: '',
        c4BurstActive: 'on',
      })
  })

  it('are the same attacks with nothing set', () => {
    const attacks = { KamisatoAyaka: [skill] }
    expect(withStatesByHand(attacks, undefined, members)).toBe(attacks)
    expect(withStatesByHand(attacks, [], members)).toBe(attacks)
    expect(sheetStatesByHand([], members)).toEqual([])
  })
})
