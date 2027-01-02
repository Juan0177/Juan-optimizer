/**
 * The numbers of the beta site: the released game's, and what a beta adds to them and changes
 * (numbersFile.mts). tools/seo-builds/teams.mjs writes both.
 */
import type { Team, Teams } from './teams.mts'

const idOf = ({ members }: Team) =>
  members
    .map((m) => m.character)
    .sort()
    .join()

export function withBeta(released: Teams, beta: Teams): Teams {
  const changed = new Set(beta.teams.map(idOf))
  return {
    ...beta,
    teams: [
      ...released.teams.filter((team) => !changed.has(idOf(team))),
      ...beta.teams.map((team) => ({ ...team, isBeta: true })),
    ].sort((a, b) => b.dps - a.dps),
    upgrades: { ...released.upgrades, ...beta.upgrades },
  }
}

/** Of numbers computed on top of the released ones, those that are not the same */
export function onlyBeta(all: Teams, released: Teams): Teams {
  const same = new Set(released.teams.map((team) => JSON.stringify(team)))
  return {
    ...all,
    teams: all.teams.flatMap(({ isBeta, ...team }) =>
      same.has(JSON.stringify(team)) ? [] : [team]
    ),
    upgrades: Object.fromEntries(
      Object.entries(all.upgrades).filter(
        ([name, byRole]) =>
          JSON.stringify(byRole) !== JSON.stringify(released.upgrades[name])
      )
    ),
  }
}
