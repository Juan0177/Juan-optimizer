import { describe, expect, it } from 'vitest'
import { withRunVerdict } from '../runTeam'
import type { TeamOptEvaluation } from '../solveTypes'

describe("a replayed score with the run's verdict on the requirements", () => {
  // (the replay times its own ER calculator: here it finds Bennett short, the run did not)
  const replayed: TeamOptEvaluation = {
    total: 1200,
    members: { Bennett: 200, Xiangling: 1000 },
    attacks: { Bennett: [200], Xiangling: [1000] },
    unmet: { Bennett: [0] },
    shortfalls: { Bennett: [{ index: 0, value: 1.8, min: 1.85 } as never] },
  }
  const run: TeamOptEvaluation = {
    total: 1150,
    members: { Bennett: 190, Xiangling: 960 },
    attacks: { Bennett: [190], Xiangling: [960] },
    unmet: {},
  }

  it("keeps the replay's damage and the run's met or unmet", () => {
    const scored = withRunVerdict(replayed, run)
    expect(scored.total).toBe(1200)
    expect(scored.members).toEqual(replayed.members)
    expect(scored.attacks).toEqual(replayed.attacks)
    expect(scored.unmet).toEqual({})
    expect(scored.shortfalls).toBeUndefined()
  })

  it("carries the run's own shortfalls when it has them", () => {
    const short = {
      ...run,
      unmet: { Xiangling: [1] },
      shortfalls: { Xiangling: [] },
    }
    expect(withRunVerdict(replayed, short)).toMatchObject({
      unmet: { Xiangling: [1] },
      shortfalls: { Xiangling: [] },
    })
  })
})
