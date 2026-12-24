import type { SimTeam } from './writtenRotation'

/**
 * What of a team its plays read, as one string: each member's constellation, weapon and the set
 * effects it wears (a single piece has none). A rotation played with another is to be played again.
 */
export const simTeamPrint = ({ members, constellations, gear }: SimTeam) =>
  JSON.stringify(
    [...members].sort().map((key) => {
      const { weapon, refinement, sets } = gear[key] ?? {}
      return [
        key,
        constellations[key] ?? 0,
        weapon ?? null,
        refinement ?? null,
        Object.entries(sets ?? {})
          .flatMap(([set, n = 0]) =>
            n >= 2 ? [`${set}${n >= 4 ? 4 : 2}`] : []
          )
          .sort(),
      ]
    })
  )
