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
