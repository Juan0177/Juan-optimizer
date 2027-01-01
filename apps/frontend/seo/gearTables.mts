/** A team member's weapons and artifact sets, ranked by what their team does with them */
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
const shareOfBest = (
  { percentOfBest, missesEnergyNeeds }: Ranked,
  most: number
) =>
  `<td class="n"><span class="share">${missesEnergyNeeds ? '<small>not enough Energy</small> ' : ''}${pct(percentOfBest)}</span>${bar((percentOfBest / most) * 100, missesEnergyNeeds ? 'late' : '')}</td>`

interface Table<T> {
  /** "Weapon", over the names */
  head: string
  /** "weapons": what there are more of */
  many: string
  ranked: readonly T[]
  /** Those to see before the others are asked for (gear.js) */
  isShown: (one: T, index: number) => boolean
  cell: (one: T) => string
}

function rankedTable<T extends Ranked>({
  head,
  many,
  ranked,
  isShown,
  cell,
}: Table<T>) {
  const most = Math.max(
    ...ranked.filter(isShown).map(({ percentOfBest }) => percentOfBest)
  )
  const rows = ranked.map(
    (one, i) =>
      `<tr${isShown(one, i) ? '' : ' hidden'}><td class="r">${i + 1}</td><td>${cell(one)}</td>${shareOfBest(one, most)}</tr>`
  )
  return `<table class="ranks"><thead><tr><th></th><th>${head}</th><th class="n">Team DPS</th></tr></thead><tbody>
${rows.join('\n')}
</tbody></table>${ranked.every(isShown) ? '' : `\n<button type="button" class="all" hidden>Show all ${ranked.length} ${many}</button>`}`
}

export function weaponsTable(
  view: View,
  { bestWeapons, bestSets, all }: TeamMember
) {
  const usual = bestSets[0]?.sets
  const shown = new Set(bestWeapons.map(({ rank }) => rank))
  return rankedTable({
    head: 'Weapon',
    many: 'weapons',
    ranked: all.weapons,
    isShown: ({ rank }) => shown.has(rank),
    cell: ({ weapon, refinement, rarity, from, sets }) =>
      beside(
        weaponTile(view, { name: weapon, refinement }, 44),
        `<b>${esc(weapon)}</b> R${refinement}<small>${rarity}★, ${esc(from)}${sets === usual ? '' : `, with ${esc(sets)}`}</small>`
      ),
  })
}

export const setsTable = (view: View, { bestSets, all }: TeamMember) =>
  rankedTable({
    head: 'Set',
    many: 'sets',
    ranked: all.sets,
    isShown: (_, i) => i < bestSets.length,
    cell: (worn) =>
      beside(
        setTiles(view, worn.sets, 44),
        `<b>${esc(worn.sets)}</b><small>${mainStats(worn.mainStats.split(' / '))}</small>`
      ),
  })

/** What a member wears in their team, in a table's cell */
export const wornText = ({ energyRecharge: { has, needs } }: TeamMember) =>
  `${pct(has)} Energy Recharge${needs > 100 ? `, needs ${pct(needs)}` : ''}`
