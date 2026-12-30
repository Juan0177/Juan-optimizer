import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  evaluateTeamRotation,
  recalculateTeamOpt,
} from '@genshin-optimizer/engine/optimizers/team'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type { TeamLinkJson } from '@genshin-optimizer/gi/team-link'
import { readTeamLink } from '@genshin-optimizer/gi/team-link'
import { describe, expect, it } from 'vitest'
import { teamRunRotationForRun } from './TeamOptimize/rotationReplay'
import { kqmRotationId, writtenRotationOf } from './TeamOptimize/rotationStore'
import { importTeamFromLink } from './teamLinkApply'

const i18n = { t: (k: string) => k.split(':').pop() } as never

const link: TeamLinkJson = {
  format: 'stellar-team',
  version: 1,
  source: { name: 'Example calcs' },
  teams: [
    {
      name: 'Raiden National',
      reference: {
        dps: 41234,
        rotationSeconds: 21.3,
        damage: 878284,
        note: 'First loop excluded',
      },
      members: [
        {
          character: 'RaidenShogun',
          constellation: 2,
          weapon: { key: 'TheCatch', refinement: 5 },
          artifacts: {
            sets: { EmblemOfSeveredFate: 4 },
            mainStats: {
              sands: 'enerRech_',
              goblet: 'electro_dmg_',
              circlet: 'critRate_',
            },
            substats: { critRate_: 26.5, critDMG_: 52.9, atk_: 9.9 },
          },
        },
        {
          character: 'Bennett',
          constellation: 6,
          weapon: { key: 'SapwoodBlade', refinement: 5 },
          artifacts: { sets: { NoblesseOblige: 4 } },
        },
        {
          character: 'Xingqiu',
          constellation: 6,
          weapon: { key: 'SacrificialSword', refinement: 5 },
          artifacts: {
            sets: { EmblemOfSeveredFate: 4 },
            mainStats: { goblet: 'hydro_dmg_', circlet: 'critRate_' },
            substats: { critRate_: 26.5, critDMG_: 52.9 },
          },
        },
        {
          character: 'Xiangling',
          constellation: 6,
          weapon: { key: 'TheCatch', refinement: 5 },
          artifacts: {
            sets: { EmblemOfSeveredFate: 4 },
            mainStats: { goblet: 'pyro_dmg_', circlet: 'critRate_' },
            substats: { critRate_: 26.5, critDMG_: 52.9 },
          },
        },
      ],
      rotation: {
        text: 'Xingqiu E D Q N1 -> Bennett Q N1 E -> Xiangling N1 Q N1 E D -> Bennett N1 E -> Raiden N1 Q N4 E N4 D N4 D N4 -> Bennett N2 E -> Xingqiu',
        opener:
          'Raiden E -> Xingqiu E D Q N1 -> Bennett Q N1 E -> Xiangling N1 Q N1 E D -> Bennett N1 E -> Raiden N1 Q N4 E N4 D N4 D N4',
        ping: 60,
      },
    },
  ],
}

describe('a team link imported', () => {
  it('plays its rotation on both tabs, with its builds and constellations', async () => {
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    const [{ team }] = readTeamLink(link).teams
    const teamId = await importTeamFromLink(database, team!, {
      i18n,
      gender: 'F',
      buildName: 'From Example calcs',
      source: { name: 'Example calcs' },
    })
    const saved = database.teams.get(teamId)!
    expect(saved.importedFrom).toMatchObject({
      name: 'Example calcs',
      referenceDps: 41234,
      referenceRotationSeconds: 21.3,
      referenceDamage: 878284,
      referenceNote: 'First loop excluded',
    })
    // the rotation, written and played: every member attacks, on Team optimize and on KQM
    expect(writtenRotationOf(database, teamId).text).toBe(
      link.teams[0].rotation!.text
    )
    expect(writtenRotationOf(database, kqmRotationId(teamId)).opener).toBe(
      link.teams[0].rotation!.opener
    )
    expect(
      JSON.parse(writtenRotationOf(database, teamId).timing)
    ).toMatchObject({
      pingMs: 60,
      swapFrames: 7,
    })
    for (const attacks of [
      saved.teamOpt!.attacks,
      saved.teamOpt!.kqm!.attacks!,
    ])
      expect(Object.keys(attacks).sort()).toEqual(
        ['Bennett', 'RaidenShogun', 'Xiangling', 'Xingqiu'].sort()
      )
    expect(saved.teamOpt!.rotationTime).toBeGreaterThan(15)
    // its damage, read with the links' builds (theorycraft) at their constellations
    const members = teamOptMembers(database, teamId)
    expect(members.every((m) => m.isTc)).toBe(true)
    const total = evaluateTeamRotation(database, teamId, 'F', {
      arts: {},
      attacks: saved.teamOpt!.attacks,
      onField: saved.teamOpt!.onField,
    })!.total
    expect(total).toBeGreaterThan(100_000)
    expect(
      saved.teamOpt!.attacks.RaidenShogun?.some((attack) =>
        attack.states?.some(
          ({ path, value }) =>
            path.join('.') === 'NoblesseOblige.set4' && value === 'on'
        )
      )
    ).toBe(true)
    expect(
      saved.teamOpt!.attacks.Xingqiu?.some((attack) =>
        attack.limits?.some(
          ({ path, hits }) =>
            path.join('.') === 'NoblesseOblige.set4' && hits === 0
        )
      )
    ).toBe(true)
    const replay = recalculateTeamOpt(
      database,
      {
        teamId,
        gender: 'F',
        teamOpt: saved.teamOpt!,
        rotation: teamRunRotationForRun(database, 'F', i18n, teamId),
        maxWorkers: 1,
        lowImpact: true,
      },
      { builds: {}, weapons: {}, optimized: [] }
    )
    expect(replay.rotationTime).toBe(saved.teamOpt!.rotationTime)
    expect(replay.after.total).toBeCloseTo(total)
    // the player's own characters were not touched (the builds carry their own levels)
    expect(database.chars.get('RaidenShogun')?.constellation ?? 0).toBe(0)
  })
  it.each([
    false,
    true,
  ])('plays both tabs with explicit freeze immunity %s and exact swap frames', async (freezeImmune) => {
    const db = new ArtCharDatabase(1, new SandboxStorage({}))
    const data: TeamLinkJson = {
      format: 'stellar-team',
      version: 1,
      teams: [
        {
          members: [
            { character: 'Kaeya', weapon: { key: 'DullBlade' } },
            { character: 'Barbara', weapon: { key: 'ApprenticesNotes' } },
            { character: 'Noelle', weapon: { key: 'WasterGreatsword' } },
          ],
          rotation: {
            text: 'Kaeya E -> Barbara N1 -> Noelle N1 W2 -> Kaeya',
            ping: 100,
            swapFrames: 7,
            rotations: 1,
          },
          enemy: { freezeImmune },
        },
      ],
    }
    const read = readTeamLink(data).teams[0]
    expect(read.problems).toEqual([])
    const id = await importTeamFromLink(db, read.team!, {
      i18n,
      gender: 'F',
      buildName: 'Import',
    })
    const saved = db.teams.get(id)!
    expect(saved.freezeImmune).toBe(freezeImmune)
    expect(saved.teamOpt?.kqm?.enemy?.freezeImmune).toBe(freezeImmune)
    for (const tab of [id, kqmRotationId(id)])
      expect(JSON.parse(writtenRotationOf(db, tab).timing)).toEqual({
        edits: {},
        rotations: 1,
        swapFrames: 7,
      })
    for (const opt of [saved.teamOpt, saved.teamOpt?.kqm]) {
      expect(
        opt?.attacks?.Noelle?.some(
          ({ path }) => path.join('.') === 'reaction.shattered'
        )
      ).toBe(!freezeImmune)
    }
  })
  it('plays both tabs at the link’s player skill, and warns of one it doesn’t know', async () => {
    const db = new ArtCharDatabase(1, new SandboxStorage({}))
    const link = (playerSkill: unknown): TeamLinkJson => ({
      format: 'stellar-team',
      version: 1,
      teams: [
        {
          members: [
            { character: 'Xiangling', weapon: { key: 'BeginnersProtector' } },
          ],
          rotation: {
            text: 'Xiangling E Q N3',
            playerSkill: playerSkill as 'normal',
          },
        },
      ],
    })
    const read = readTeamLink(link('normal')).teams[0]
    expect(read.problems).toEqual([])
    const id = await importTeamFromLink(db, read.team!, {
      i18n,
      gender: 'F',
      buildName: 'Import',
    })
    for (const tab of [id, kqmRotationId(id)])
      expect(JSON.parse(writtenRotationOf(db, tab).timing)).toEqual({
        edits: {},
        playerSkill: 'normal',
      })
    const unknown = readTeamLink(link('godlike')).teams[0]
    expect(unknown.team?.rotation?.playerSkill).toBeUndefined()
    expect(unknown.problems).toEqual([
      expect.objectContaining({
        code: 'choice',
        at: 'teams[0].rotation.playerSkill',
        value: 'godlike',
      }),
    ])
  })
  it.each([
    undefined,
    'hydro',
  ] as const)('plays both tabs on an enemy with innate aura %s', async (innateAura) => {
    const db = new ArtCharDatabase(1, new SandboxStorage({}))
    const data: TeamLinkJson = {
      format: 'stellar-team',
      version: 1,
      teams: [
        {
          members: [
            { character: 'Xiangling', weapon: { key: 'BeginnersProtector' } },
          ],
          rotation: { text: 'Xiangling E Q N3', rotations: 1 },
          enemy: innateAura ? { innateAura } : {},
        },
      ],
    }
    const read = readTeamLink(data).teams[0]
    expect(read.problems).toEqual([])
    const id = await importTeamFromLink(db, read.team!, {
      i18n,
      gender: 'F',
      buildName: 'Import',
    })
    const saved = db.teams.get(id)!
    expect(saved.innateAura).toBe(innateAura)
    expect(saved.teamOpt?.kqm?.enemy?.innateAura).toBe(innateAura)
    // (a lone Pyro member: only the enemy's own Hydro to Vaporize)
    for (const opt of [saved.teamOpt, saved.teamOpt?.kqm])
      expect(
        opt?.attacks?.Xiangling?.some((a) => a.reaction === 'vaporize')
      ).toBe(!!innateAura)
  })
})
