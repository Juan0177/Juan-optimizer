import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { KitModel } from '@genshin-optimizer/engine/sim'
import { kitModels } from '@genshin-optimizer/engine/sim'
import {
  teamOptMembers,
  writtenKqmReplay,
} from '@genshin-optimizer/engine/team'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { describe, expect, it, vi } from 'vitest'
import { compareTeamKqm, optimizeTeamKqm } from '../kqm'
import team from './fixtures/favonius-settle/team.json'

describe('a Favonius holder settled for a teammate’s weapon', () => {
  it('meets the requirement its own CRIT sets', async () => {
    // (player report: Alyosha holds Favonius Lance. Anastasya on Amos needs more ER from her, and
    // the search that makes it up lowers her CRIT: fewer procs, a higher requirement. Settled
    // once, she fell short and every bow but Favonius Warbow was unmet; settled to her own CRIT,
    // an ER sands meets it and Amos is taken, +22%)
    // Without his C1's Energy, which the report's rotation did not count: with it the requirement is
    // low enough for an ATK sands
    vi.spyOn(
      kitModels.Alyosha as Required<KitModel>,
      'onHit'
    ).mockImplementation(() => {})
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    const teamId = database.teams.import(structuredClone(team) as never)
    expect(teamId).toBeTruthy()
    const { teamOpt: saved, rotationDocuments } = database.teams.get(teamId)!
    const kqm = saved!.kqm!
    const teamOpt = {
      ...saved!,
      attacks: kqm.attacks ?? saved!.attacks,
      rotationTime: kqm.rotationTime ?? saved!.rotationTime,
      onField: kqm.onField ?? saved!.onField,
    }
    const members = teamOptMembers(database, teamId)
    const doc = rotationDocuments!.kqm!
    const replay = writtenKqmReplay({
      database,
      teamId,
      members,
      gender: 'F',
      names: members.map(({ characterKey }) => ({
        characterKey,
        name: characterKey,
      })),
      teamOpt,
      text: doc.Text ?? '',
      opener: doc.Opener ?? '',
      timing: JSON.parse(doc.Timing ?? '{}'),
      frameData: {},
    })
    const request = {
      database,
      teamId,
      gender: 'F' as const,
      teamOpt: { ...teamOpt, kqm },
      replay,
      inline: true,
    }
    const result = await optimizeTeamKqm(request)
    expect(result!.builds.Anastasya!.weapon.key).toBe('AmosBow')
    expect(result!.builds.Alyosha!.mains?.sands).toBe('enerRech_')
    expect(result!.energyRecharge.Alyosha!.value).toBeGreaterThanOrEqual(
      result!.energyRecharge.Alyosha!.minimum
    )

    // a weapon picked from her list: everyone keeps the Energy it was listed with
    const picks = result!.rankings
      .Anastasya!.weapons.filter(
        (o) => !o.unmet && !o.compare && !o.takenFrom && o.team
      )
      .slice(0, 3)
    expect(picks.length).toBeGreaterThan(0)
    for (const { weapon, sets, total } of picks) {
      const picked = await compareTeamKqm({
        ...request,
        result: result!,
        characterKey: 'Anastasya',
        weapon,
        sets,
        skipRankings: true,
      })
      expect(Object.values(picked!.after.unmet).flat()).toEqual([])
      expect(picked!.after.total / total).toBeGreaterThan(0.99)
    }
  }, 180_000)
})
