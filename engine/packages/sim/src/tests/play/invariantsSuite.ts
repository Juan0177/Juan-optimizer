import { describe, expect, it } from 'vitest'
import { parseRotation } from '../../parse'
import { simulateRotation } from '../../simulate'
import type { SimulationResult } from '../../simulationTypes'
import type { RotationTemplate } from '../../templates'
import { constellationsOf, elementsOf, names } from '../kit'

function playTemplate(t: RotationTemplate, swapFrames?: number) {
  const rotation = parseRotation(t.text, names(t.members))
  if (t.opener)
    rotation.opener = parseRotation(t.opener, names(t.members)).steps
  return simulateRotation({
    rotation,
    members: t.members,
    elements: elementsOf(t.members),
    constellations: constellationsOf(
      t.members,
      t.checked?.constellations ?? {}
    ),
    gear: t.checked?.gear as never,
    ...(swapFrames !== undefined && { swapFrames }),
  })
}

/** A play's data, without what a kit makes anew each play (functions) */
const data = (sim: SimulationResult) =>
  JSON.parse(JSON.stringify(sim)) as SimulationResult

export function templateInvariants(templates: RotationTemplate[]) {
  describe('every built-in rotation, played', () => {
    it.each(
      templates.map((t) => [t.id, t] as const)
    )('%s: is the same play every time', (_, t) => {
      expect(data(playTemplate(t))).toEqual(data(playTemplate(t)))
    })

    it.each(
      templates.map((t) => [t.id, t] as const)
    )('%s: has well-formed hits, actions and windows', (_, t) => {
      const sim = playTemplate(t)
      expect(Number.isFinite(sim.frames) && sim.frames > 0).toBe(true)
      const team = new Set(t.members)
      for (const h of sim.hits) {
        expect(Number.isFinite(h.t) && h.t >= 0, h.label).toBe(true)
        expect(team.has(h.characterKey), h.characterKey).toBe(true)
        expect(h.path.length, h.label).toBeGreaterThan(0)
      }
      let last = Number.NEGATIVE_INFINITY
      for (const a of sim.actions) {
        expect(a.start, a.text).toBeGreaterThanOrEqual(last)
        expect(a.frames, a.text).toBeGreaterThanOrEqual(0)
        last = a.start
      }
      for (const w of sim.buffWindows)
        expect(w.end, w.path.join('.')).toBeGreaterThanOrEqual(w.start)
    })

    it.each(
      templates.map((t) => [t.id, t] as const)
    )('%s: a slower swap never makes it shorter', (_, t) => {
      const quick = playTemplate(t, 0).frames
      const usual = playTemplate(t).frames
      const slow = playTemplate(t, 30).frames
      expect(usual).toBeGreaterThanOrEqual(quick)
      expect(slow).toBeGreaterThanOrEqual(usual)
    })
  })
}
