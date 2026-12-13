/**
 * A member's rotation target on a real export (not committed data): its cost, and its value with
 * the current builds against Team optimize's own evaluation. MT_DB=<db json> MT_TEAM=<team id>
 */
import { readFileSync } from 'node:fs'
import { SandboxStorage } from '@genshin-optimizer/common/database'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { evaluateNodes, evaluateTeamRotation } from '../evaluate'
import { memberRotationTarget, teamOptCurrentSettings } from '../memberTarget'

const file = process.env['MT_DB']
describe.skipIf(!file)('member rotation target on a real export', () => {
  it('matches the team evaluation', () => {
    const db = new ArtCharDatabase(1, new SandboxStorage({}))
    db.importGOOD(JSON.parse(readFileSync(file!, 'utf8')), false, false, false)
    const teamId = process.env['MT_TEAM']!
    const teamOpt = db.teams.get(teamId)!.teamOpt!
    const settings = teamOptCurrentSettings(db, teamId, teamOpt)
    let t = performance.now()
    const evaluation = evaluateTeamRotation(db, teamId, 'F', settings)!
    console.log(
      `evaluation ${(performance.now() - t).toFixed(0)} ms, total ${evaluation.total.toFixed(0)}`
    )
    for (const m of teamOptMembers(db, teamId)) {
      t = performance.now()
      const target = memberRotationTarget(
        db,
        teamId,
        'F',
        m.characterKey,
        teamOpt
      )!
      const ms = performance.now() - t
      const arts = Object.values(m.artifactIds)
        .map((id) => (id ? db.arts.get(id) : undefined))
        .filter((a) => !!a)
      const [team, own, ...constraints] = evaluateNodes(
        [target.team, target.member, ...target.constraints.map((c) => c.value)],
        arts,
        settings.mainStatAssumptionLevel ?? 0
      )
      console.log(
        `${m.characterKey}: ${ms.toFixed(0)} ms; team ${team.toFixed(0)} vs ${evaluation.total.toFixed(0)}; own ${own.toFixed(0)} vs ${(evaluation.members[m.characterKey] ?? 0).toFixed(0)}; constraints ${target.constraints.map((c, i) => `${c.path.join('.')} ${constraints[i].toFixed(3)}≥${c.min}`).join(', ')}`
      )
      expect(team).toBeCloseTo(evaluation.total, -1)
      expect(own).toBeCloseTo(evaluation.members[m.characterKey] ?? 0, -1)
    }
  })
})
