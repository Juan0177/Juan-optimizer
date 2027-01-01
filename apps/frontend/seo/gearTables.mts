/** A team member's best weapons and artifact sets, ranked by what their team does with them */
import {
  bar,
  beside,
  mainStats,
  setTiles,
  type View,
  weaponTile,
} from './parts.mts'
import { esc, pct } from './shell.mts'
import type { TeamMember } from './teams.mts'

interface Ranked {
  percentOfBest: number
  missesEnergyNeeds?: boolean
}
/** (one that leaves them short of Energy can do more on paper: its bar is no longer for that) */
export const shareOfBest = (
  { percentOfBest, missesEnergyNeeds }: Ranked,
  most = 100
) =>
  `<td class="n"><span class="share">${missesEnergyNeeds ? '<small>not enough Energy</small> ' : ''}${pct(percentOfBest)}</span>${bar((percentOfBest / most) * 100, missesEnergyNeeds ? 'late' : '')}</td>`

const mostOf = (ranked: readonly Ranked[]) =>
  Math.max(...ranked.map(({ percentOfBest }) => percentOfBest))

const table = (what: string, rows: readonly string[]) =>
  `<table class="ranks"><thead><tr><th></th><th>${what}</th><th class="n">Team DPS</th></tr></thead><tbody>
${rows.map((row) => `<tr>${row}</tr>`).join('\n')}
</tbody></table>`

export function weaponsTable(view: View, member: TeamMember) {
  const usual = member.bestSets[0]?.sets
  const most = mostOf(member.bestWeapons)
  return table(
    'Weapon',
    member.bestWeapons.map(
      (w) =>
        `<td class="r">${w.rank}</td><td>${beside(
          weaponTile(view, w.weapon, 44),
          `<b>${esc(w.weapon)}</b> R${w.refinement}<small>${w.rarity}★, ${esc(w.from)}${w.sets === usual ? '' : `, with ${esc(w.sets)}`}</small>`
        )}</td>${shareOfBest(w, most)}`
    )
  )
}

export const setsTable = (view: View, member: TeamMember) =>
  table(
    'Set',
    member.bestSets.map(
      (s, i) =>
        `<td class="r">${i + 1}</td><td>${beside(
          setTiles(view, s.sets, 44),
          `<b>${esc(s.sets)}</b><small>${mainStats(s.mainStats.split(' / '))}</small>`
        )}</td>${shareOfBest(s, mostOf(member.bestSets))}`
    )
  )

/** What a member wears in their team, in a table's cell */
export const wornText = ({ energyRecharge: { has, needs } }: TeamMember) =>
  `${pct(has)} Energy Recharge${needs > 100 ? `, needs ${pct(needs)}` : ''}`
