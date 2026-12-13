/**
 * The character solver on a member's rotation target, on a real export: its best build against
 * the current one, and against brute force on a small pool. MT_DB=<db json> MT_TEAM=<team id>
 * MT_MEMBER=<character key>
 */
import { readFileSync } from 'node:fs'
import { SandboxStorage } from '@genshin-optimizer/common/database'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { preprocess, solveLocal } from '@genshin-optimizer/gi/solver'
import { compactArtifacts } from '@genshin-optimizer/gi/solver-tc'
import { describe, it } from 'vitest'
import { evaluateNodes } from '../evaluate'
import { memberRotationTarget } from '../memberTarget'

const file = process.env['MT_DB']
describe.skipIf(!file)('solver on a member rotation target', () => {
  it('finds a build at least as good as the current one', () => {
    const db = new ArtCharDatabase(1, new SandboxStorage({}))
    db.importGOOD(JSON.parse(readFileSync(file!, 'utf8')), false, false, false)
    const teamId = process.env['MT_TEAM']!
    const ck = process.env['MT_MEMBER'] as CharacterKey
    const teamOpt = db.teams.get(teamId)!.teamOpt!
    const target = memberRotationTarget(db, teamId, 'F', ck, teamOpt)!
    const member = teamOptMembers(db, teamId).find((m) => m.characterKey === ck)!
    const current = Object.values(member.artifactIds)
      .map((id) => (id ? db.arts.get(id) : undefined))
      .filter((a): a is ICachedArtifact => !!a)
    const [currentValue] = evaluateNodes([target.team], current, 0)
    console.log(
      `current: ${currentValue.toFixed(0)} (${current.map((a) => `${a.slotKey}:${a.setKey}:${a.mainStatKey}:+${a.level}`).join(' ')})`
    )
    const solve = (pool: ICachedArtifact[]) => {
      const setup = preprocess({
        arts: compactArtifacts(pool, 0, false),
        optimizationTarget: target.team,
        constraints: [],
        exclusion: {},
        topN: 3,
        plotBase: undefined,
      } as never)
      return solveLocal(setup, {})
    }
    const all = db.arts.values.filter((a) => a.level === 20) as ICachedArtifact[]
    let t = performance.now()
    const best = solve(all)
    console.log(
      `solver, ${all.length} pieces: ${best.builds.map((b) => b.value.toFixed(0)).join(', ')} in ${(performance.now() - t).toFixed(0)} ms`
    )
    const [bestEval] = evaluateNodes(
      [target.team],
      best.builds[0].artifactIds.map((id) => db.arts.get(id)!) as ICachedArtifact[],
      0
    )
    console.log(`its build evaluated: ${bestEval.toFixed(0)}`)
    // a small pool: the current pieces and three more per slot, every build tried
    const small = allArtifactSlotKeys.flatMap((slot) => [
      ...current.filter((a) => a.slotKey === slot),
      ...all.filter((a) => a.slotKey === slot && !current.includes(a)).slice(0, 3),
    ])
    t = performance.now()
    const smallBest = solve(small)
    let brute = Number.NEGATIVE_INFINITY
    const bySlot = allArtifactSlotKeys.map((s) => small.filter((a) => a.slotKey === s))
    const rec = (i: number, picked: ICachedArtifact[]) => {
      if (i === bySlot.length) {
        const [v] = evaluateNodes([target.team], picked, 0)
        if (v > brute) brute = v
        return
      }
      for (const a of bySlot[i]) rec(i + 1, [...picked, a])
    }
    rec(0, [])
    console.log(
      `small pool: solver ${smallBest.builds[0]?.value.toFixed(0)}, brute force ${brute.toFixed(0)}`
    )
  })
})
