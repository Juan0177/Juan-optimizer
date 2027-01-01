/**
 * The numbers of the beta site: seo-teams.json, and what a beta adds to it and changes
 * (seo-teams-beta.json). tools/seo-builds/teams.mjs writes both.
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
    asMainDps: {
      ...Object.fromEntries(
        Object.entries(released.asMainDps).filter(
          ([name]) => !beta.upgrades[name]
        )
      ),
      ...beta.asMainDps,
    },
  }
}

/** Of numbers computed on top of the released ones, those that are not the same */
export function onlyBeta(all: Teams, released: Teams): Teams {
  const same = new Set(released.teams.map((team) => JSON.stringify(team)))
  const isSame = (name: string) =>
    (['upgrades', 'asMainDps'] as const).every(
      (key) =>
        JSON.stringify(all[key][name]) === JSON.stringify(released[key][name])
    )
  const changedOf = (values: Teams['upgrades']) =>
    Object.fromEntries(Object.entries(values).filter(([name]) => !isSame(name)))
  return {
    ...all,
    teams: all.teams.flatMap(({ isBeta, ...team }) =>
      same.has(JSON.stringify(team)) ? [] : [team]
    ),
    upgrades: changedOf(all.upgrades),
    asMainDps: changedOf(all.asMainDps),
  }
}
