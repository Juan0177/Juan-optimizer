import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { kitModels } from '../kits'
import { parseRotation } from '../parse'
import { actionVariants } from '../parseActions'
import { simulateRotation } from '../simulate'

const members: CharacterKey[] = ['Fischl', 'Yoimiya']
const run = (text: string) => {
  const rotation = parseRotation(
    text,
    members.map((characterKey) => ({ characterKey, name: characterKey }))
  )
  const sim = simulateRotation({
    rotation,
    members,
    elements: Object.fromEntries(
      members.map((m) => [m, kitModels[m]!.element])
    ) as never,
    constellations: { Fischl: 6 },
    repeats: 1,
    keep: 'all',
  })
  const skill = sim.actions.findLast(
    (a) => a.characterKey === 'Fischl' && !!a.frameKey?.startsWith('skill')
  )
  return { rotation, sim, skill }
}
const summons = (sim: ReturnType<typeof run>['sim']) =>
  sim.hits.filter((h) => h.label === 'Oz (Summon)').length

/**
 * A player report: "Fischl Q -> Yoimiya 3N5 -> Fischl E" waited for the Burst's Oz to leave and
 * summoned a new one, where the player meant E to call that Oz back to her side (gcsim's
 * skill[recast=1], which recalls any Oz out, the Burst's too)
 */
describe("Fischl's E[recast]: the Oz out called back, not a new summon", () => {
  it('reads E[recast] and gcsim’s E[recast=1], also optional, for Fischl only', () => {
    const fischl = (text: string) =>
      run(`Fischl ${text}`).rotation.steps[0]?.actions[0]
    expect(fischl('E[recast]')).toMatchObject({
      kind: 'skill',
      recast: true,
    })
    expect(fischl('E[recast=1]')).toMatchObject({ recast: true })
    expect(fischl('E[recast]?')).toMatchObject({
      recast: true,
      optional: true,
    })
    const yoimiya = run('Yoimiya E[recast]').rotation
    expect(yoimiya.steps[0]?.actions[0]).not.toHaveProperty('recast')
    expect(yoimiya.warnings.join(' ')).toMatch(
      /only Fischl's Skill recalls a summon/
    )
  })

  it("recalls the Burst's Oz at once; a plain E waits for him to leave, then summons", () => {
    const plain = run('Fischl Q -> Yoimiya N3 -> Fischl E W1')
    const recast = run('Fischl Q -> Yoimiya N3 -> Fischl E[recast] W1')
    expect(recast.skill?.variant?.key).toBe('recast')
    expect(summons(recast.sim)).toBe(0)
    expect(plain.skill?.variant).toBeUndefined()
    expect(summons(plain.sim)).toBe(1)
    // (the Burst's Oz lasts 12 s at C6: the plain E starts once he has left)
    expect(plain.skill!.start - recast.skill!.start).toBeGreaterThan(300)
    expect(plain.sim.notes.join(' ')).toMatch(/E\[recast\] recalls him/)
    expect(recast.sim.notes.join(' ')).not.toMatch(/E\[recast\]/)
  })

  it('a recall after the Burst keeps the Burst’s Oz attacking to his end, no new summon', () => {
    // (the Burst's animation is 148 frames with no Skill cancel; Oz spawns at 113 and stays 12 s at
    // C6; the recall restarts his attack timer, as gcsim's recast does)
    const early = run('Fischl Q E[recast] W14')
    expect(early.skill?.variant?.key).toBe('recast')
    expect(early.skill?.start).toBe(148)
    expect(summons(early.sim)).toBe(0)
    const ticks = early.sim.hits.filter((h) => h.label === 'Oz').map((h) => h.t)
    expect(ticks.length).toBeGreaterThanOrEqual(10)
    expect(Math.min(...ticks)).toBeGreaterThan(148 + 60)
    expect(Math.max(...ticks)).toBeLessThan(113 + 720 + 60)
  })

  it('reads hE[recast] as a held recall', () => {
    expect(
      run('Fischl hE[recast]').rotation.steps[0]?.actions[0]
    ).toMatchObject({ kind: 'skill', hold: true, recast: true })
  })

  it('is written by the player, not a word a rotation search tries', () => {
    expect(actionVariants('Fischl', 6)).not.toContain('E[recast]')
  })

  it('summons when there is no Oz to recall, and says so', () => {
    const { sim, skill } = run('Fischl E[recast] W1')
    expect(skill?.variant).toBeUndefined()
    expect(summons(sim)).toBe(1)
    expect(sim.notes.join(' ')).toMatch(/no Oz out summons him/)
  })

  it('still recalls on its own while the skill is on cooldown (unchanged)', () => {
    const { sim, skill } = run('Fischl E -> Yoimiya N3 -> Fischl E W1')
    expect(skill?.variant?.key).toBe('recast')
    expect(summons(sim)).toBe(1)
  })
})
