/**
 * A character's computed DPS builds (seo-builds.json): the best sets, main stats, substats and
 * weapons of one, or of several side by side
 */
import {
  type Character,
  type ComputedBuild,
  plainName,
  setName,
  weaponName,
} from './characters.mts'
import { shareOfBest } from './gearTables.mts'
import {
  bar,
  beside,
  characterOf,
  mainStats,
  setTiles,
  type View,
  weaponTile,
} from './parts.mts'
import { cap, esc, list, readLoc, stat } from './shell.mts'

const setsText = (sets: Record<string, number>, piece = '') =>
  Object.entries(sets)
    .sort(([, a], [, b]) => b - a)
    .map(([key, count]) => `${count}${piece} ${setName(key)}`)
    .join(' + ')
/** "4-piece Heart of the Furnace" or "2-piece Gladiator's Finale + 2-piece Wanderer's Troupe" */
export const setLabel = (sets: Record<string, number>) =>
  setsText(sets, '-piece')
/** For 2+2 rows: what the two 2-piece bonuses give, e.g. "ATK +18% and Elemental Mastery +80" */
function twoPieceBonuses(sets: Record<string, number>) {
  if (Object.values(sets).some((n) => n !== 2)) return ''
  return list(
    Object.keys(sets).map((k) =>
      String(readLoc(`artifact_${k}_gen.json`).setEffects?.['2'] ?? '')
        .replace(
          /^Increases Elemental Mastery by (\d+)\.?$/,
          'Elemental Mastery +$1'
        )
        .replace(/\.$/, '')
    )
  )
}

const substatOrder = (b: ComputedBuild) =>
  b.rolls.map((r) => esc(stat(r.key))).join(' &gt; ')
const mainsOf = ({
  sands,
  goblet,
  circlet,
}: Pick<ComputedBuild['mains'][number], 'sands' | 'goblet' | 'circlet'>) =>
  [sands, goblet, circlet].map(stat)

type Weapon = ComputedBuild['weapons'][number]
/** A weapon at one refinement (the same weapon can be ranked at R1 and R5) */
const weaponId = (w: Weapon) => `${w.key}@${w.refinement}`
const weaponView = (view: View, w: Weapon, size = 44) =>
  beside(
    weaponTile(view, weaponName(w.key), size),
    `<b>${esc(weaponName(w.key))}</b> R${w.refinement}<small>${[
      `${w.rarity}★`,
      w.cycled && 'averaged over its rotating ATK, EM and Stellar effects',
      w.note && esc(w.note),
    ]
      .filter(Boolean)
      .join(', ')}</small>`
  )
const setsView = (view: View, sets: Record<string, number>, size = 44) => {
  const two = twoPieceBonuses(sets)
  return beside(
    setTiles(view, setsText(sets), size),
    `<b>${esc(setsText(sets))}</b>${two ? `<small>${esc(two)}</small>` : ''}`
  )
}
const best4Of = (b: ComputedBuild) => {
  const found = b.weapons.find((each) => each.rarity === 4)
  return found === b.weapons[0] ? undefined : found
}
/** The rows a weapon table shows: the top `n`, plus the best 4★ and pinned weapons below them */
const shownWeapons = (b: ComputedBuild, n: number) =>
  b.weapons.filter(
    (w, i) => i < n || w.pinned || w === b.weapons.find((x) => x.rarity === 4)
  )
/** "This damage scales with …", and why the element's DMG Bonus is missing if it is */
function scalesText(c: Character, b: ComputedBuild) {
  const ele = `${c.element}_dmg_`
  const scales = b.scalesWith.filter((k) => !['atk', 'hp', 'def'].includes(k))
  return `This damage scales with ${esc(list(scales.map(stat)))}.${
    b.scalesWith.includes(ele)
      ? ''
      : ` ${esc(stat(ele))} doesn't raise it: Stellar-Conduct damage counts as reaction damage.`
  }`
}

/** The assumptions behind the computed builds, and the way to your own build */
function howCalculated(
  view: View,
  c: Character,
  builds: ComputedBuild[],
  generated: string
) {
  const each = (b: ComputedBuild) => (b.variant ? `${esc(b.variant)}: ` : '')
  return `<h2 id="how">How this was calculated</h2>
<ul class="how">
${builds
  .map(
    (b) =>
      `<li>${each(b)}DPS build. Situation: ${esc(b.label)}. Maximized: ${esc(b.target)}, as an average hit (CRIT Rate × CRIT DMG).</li>`
  )
  .join('\n')}
<li>Level 90, talents 9/9/9, constellation 0.</li>${
    builds.some((b) => b.weapons.some((w) => w.note))
      ? '\n<li>Weapons whose passive counts party members (marked in the weapon table) are ranked with three teammates of other elements.</li>'
      : ''
  }
<li>Artifacts: 5★ +20 with KQM Standards substats: 2 rolls of every substat plus 20 more placed by the optimizer, at most 2 per artifact and none on a piece whose main stat is the same stat.</li>
<li>Weapons: level 90, 5★ at refinement 1 and 4★ at refinement 5.</li>
<li>Enemy: level 100 with 10% RES.</li>
<li>Solo, no team buffs. Set and weapon effects the character can trigger alone are at full stacks; effects that need teammates, shields, healing or taking damage are off, and effects that rotate are averaged.</li>
<li>No Energy Recharge requirement: check that your build has enough to use the Elemental Burst on rotation.</li>
${
  c.upcoming
    ? `<li>${esc(cap(c.short))} isn't released yet: these numbers use the beta data of ${esc(generated)} and can change before release.</li>`
    : `<li>Computed on ${esc(generated)}.</li>`
}
</ul>
<p>Your own best build depends on the artifacts you have, your team and your rotation. <a href="${view.to(`#/characters/${c.key}`)}">Optimize ${esc(c.short)} with your artifacts</a> to get it.</p>`
}

/** Rows for a table comparing builds: `cells[i]` is its value in build `i` (none: not ranked there) */
interface Row<T> {
  item: T
  cells: (number | undefined)[]
}
const bestOf = ({ cells }: Row<unknown>) =>
  Math.max(...cells.map((v) => v ?? 0))

/** The union of each build's top `n` rows, by their best value in any build */
function compareRows<T>(
  builds: ComputedBuild[],
  pick: (b: ComputedBuild) => (T & { rel: number })[],
  id: (x: T) => string,
  n: number
) {
  const rows = new Map<string, Row<T>>()
  for (const b of builds)
    for (const x of pick(b).slice(0, n))
      if (!rows.has(id(x))) rows.set(id(x), { item: x, cells: [] })
  for (const [key, row] of rows)
    row.cells = builds.map((b) => pick(b).find((x) => id(x) === key)?.rel)
  return [...rows.values()].sort((a, b) => bestOf(b) - bestOf(a))
}

const shareCell = (rel: number | undefined) =>
  rel === undefined
    ? '<td class="n">–</td>'
    : shareOfBest({ percentOfBest: rel })

/** What the optimizer puts the free rolls into, next to each other */
function rollsView(b: ComputedBuild) {
  const most = Math.max(...b.rolls.map(({ rolls }) => rolls))
  return `<div class="adds">${b.rolls
    .map(
      ({ key, rolls }) =>
        `<span>${esc(stat(key))}</span>${bar((rolls / most) * 100)}<b>${rolls}</b>`
    )
    .join('')}</div>`
}

/** What tells the builds apart, over their columns; one alone has no name there */
const headOf = (b: ComputedBuild, isAlone: boolean) =>
  isAlone ? 'Damage' : esc(b.variant ?? b.label)

/** One computed build, or several (e.g. one per team type) side by side */
export function buildSections(
  view: View,
  c: Character,
  builds: ComputedBuild[],
  generated: string
) {
  const isAlone = builds.length === 1
  const { element } = characterOf(view, plainName(c))
  const heads = builds
    .map((b) => `<th class="n">${headOf(b, isAlone)}</th>`)
    .join('')
  const sets = compareRows(
    builds,
    (b) => b.sets,
    (s) => JSON.stringify(s.sets),
    6
  )
  const mains = compareRows(
    builds,
    (b) => b.mains,
    (m) => [m.sands, m.goblet, m.circlet].join('/'),
    isAlone ? 10 : 4
  )
  const weapons = compareRows(
    builds,
    (b) => b.weapons,
    weaponId,
    isAlone ? 8 : 6
  )
  for (const b of builds)
    for (const w of shownWeapons(b, 0))
      if (!weapons.some((r) => weaponId(r.item) === weaponId(w)))
        weapons.push({
          item: w,
          cells: builds.map(
            (o) => o.weapons.find((x) => weaponId(x) === weaponId(w))?.rel
          ),
        })
  weapons.sort((a, b) => bestOf(b) - bestOf(a))
  const [{ mains: first }] = builds
  const rows = (cells: readonly string[]) =>
    `<tbody>\n${cells.map((each) => `<tr>${each}</tr>`).join('\n')}\n</tbody>`
  const ofWhich = isAlone ? '' : ' for that team type'
  const tables = isAlone ? 'ranks' : 'ranks several'

  return `<section class="${element}">
<h2>${esc(cap(c.short))}'s best DPS build${isAlone ? '' : 's'}</h2>
<p class="note">Computed by ${esc(view.opts.siteName)}'s damage engine${isAlone ? `. Situation: ${esc(builds[0].label)}. Maximizing: ${esc(builds[0].target)}` : ' for each team type'}. <a href="#how">How this was calculated</a></p>
${builds
  .map((b) => {
    const best4 = best4Of(b)
    return `<div class="panel">
${isAlone ? '' : `<h3>${esc(b.variant ?? b.label)}</h3>\n`}<dl class="facts three">
<div><dt>Weapon</dt><dd>${weaponView(view, b.weapons[0], 52)}</dd>${best4 ? `<dd>${beside(weaponTile(view, weaponName(best4.key), 52), `<b>${esc(weaponName(best4.key))}</b> R${best4.refinement}<small>the best 4★</small>`)}</dd>` : ''}</div>
<div><dt>Artifacts</dt><dd>${setsView(view, b.sets[0].sets, 52)}</dd><dd>${mainStats(mainsOf(b.mains[0]))}</dd></div>
<div><dt>Substats: ${substatOrder(b)}</dt><dd>${rollsView(b)}</dd></div>
</dl>
</div>`
  })
  .join('\n')}
<p>Of the 20 extra substat rolls in a KQM Standards build, the optimizer puts ${builds
    .map((b) =>
      [
        list(b.rolls.map((r) => `${r.rolls} into ${esc(stat(r.key))}`)),
        isAlone ? '' : ` (${esc(b.variant ?? b.label)})`,
      ].join('')
    )
    .join('; ')}. ${scalesText(c, builds[0])}</p>
<div class="columns">
<section>
<h2>Best artifact sets for ${esc(c.short)}'s DPS build</h2>
<table class="${tables}"><thead><tr><th>Set</th>${heads}</tr></thead>${rows(
    sets.map(
      (r) =>
        `<td>${setsView(view, r.item.sets)}</td>${r.cells.map(shareCell).join('')}`
    )
  )}</table>
<p class="note">Damage relative to the best set${ofWhich}, each with its own best main stats and substats.</p>
<h2>Best main stats for the DPS build</h2>
<table class="${tables}"><thead><tr><th>Sands, goblet and circlet</th>${heads}</tr></thead>${rows(
    mains.map(
      (r) =>
        `<td>${mainStats(mainsOf(r.item))}</td>${r.cells.map(shareCell).join('')}`
    )
  )}</table>
${
  first[0].swappable
    ? `<p class="note">${esc(stat(first[0].sands))} and ${esc(stat(first[0].goblet))} can swap between the sands and the goblet: same stats, same damage.</p>\n`
    : ''
}</section>
<section>
<h2>Best weapons for ${esc(c.short)}'s DPS build</h2>
<table class="${tables}"><thead><tr><th>Weapon</th>${heads}</tr></thead>${rows(
    weapons.map(
      (r) =>
        `<td>${weaponView(view, r.item)}</td>${r.cells.map(shareCell).join('')}`
    )
  )}</table>
<p class="note">${
    isAlone
      ? `Damage relative to the best weapon, with ${esc(setLabel(builds[0].sets[0].sets))} and the best main stats and substats for each weapon.`
      : `Damage relative to the best weapon for that team type, with that team type's best set and the best main stats and substats for each weapon. A dash: not in that team type's top ${builds[0].weapons.length}.`
  }</p>
</section>
</div>
${howCalculated(view, c, builds, generated)}
</section>`
}

/** "Stellar-Conduct and Stellar Swirl teams" from variants "Stellar-Conduct team", "Stellar Swirl team" */
export function variantsText(builds: ComputedBuild[]) {
  const v = builds.map((b) => b.variant ?? b.label)
  return v.every((x) => x.endsWith(' team'))
    ? `${list(v.map((x) => x.slice(0, -' team'.length)))} teams`
    : list(v)
}

/** The best set and weapon of each, in a line */
export const buildsText = (builds: ComputedBuild[]) =>
  builds
    .map(
      (b) =>
        `${b.variant ? `${b.variant}: ` : ''}${setLabel(b.sets[0].sets)} with ${weaponName(b.weapons[0].key)}`
    )
    .join('; ')
