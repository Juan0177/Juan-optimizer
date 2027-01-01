/** What a character's talents and constellations do, and their numbers at every level */
// biome-ignore lint/style/noRestrictedImports: build-time Node code reads the game's texts as the tools do
import type { GameText, TalentText } from '../../../libs/gi/agent/src/gameText'
// biome-ignore lint/style/noRestrictedImports: (the same)
import { talentNumber } from '../../../libs/gi/agent/src/gameText'
import type { Character } from './characters.mts'
import { gameHtml, termsIn } from './gameHtml'
import { at, type View } from './parts.mts'
import { cap, esc, LOC, readJson, scriptTag } from './shell.mts'

/** As the game has it, with what it says once something has enhanced it */
export interface KitTalent extends TalentText {
  upgradedDescription?: GameText
  upgradedFields?: Record<string, GameText>
}
/** By the game's key: "skill", "passive1", "constellation2" */
export type Kit = Partial<Record<string, KitTalent>>
/** By talent, the values its numbers are made of, per level */
export type KitLevels = Partial<Record<string, number[][]>>

const SCRIPT = scriptTag('talents.js')
const LEVELS = 15
/** The highest without constellations */
const SHOWN = 10

const COMBAT = [
  { key: 'auto', id: 'normal-attack', tab: 'Normal Attack' },
  { key: 'skill', id: 'skill', tab: 'Skill', label: 'Elemental Skill' },
  { key: 'burst', id: 'burst', tab: 'Burst', label: 'Elemental Burst' },
]
const PASSIVES = [
  { key: 'passive1', label: 'Ascension 1' },
  { key: 'passive2', label: 'Ascension 4' },
  { key: 'passive3' },
  { key: 'passive' },
  { key: 'lockedPassive' },
  { key: 'sprint', label: 'Alternate Sprint' },
]
const CONSTELLATIONS = [1, 2, 3, 4, 5, 6].map((c) => ({
  key: `constellation${c}`,
  label: `C${c}`,
}))

/** A talent's text, or a Normal Attack's by part (each begins with its name) */
const textsOf = (talent: KitTalent): GameText[] =>
  talent.fields
    ? Object.values({ ...talent.fields, ...talent.upgradedFields })
    : [talent.upgradedDescription ?? talent.description]

/** "59.4%+62.8%" and "233%/292%" are easier to read with spaces */
const spaced = (number: string) =>
  number
    .replace(/\s*[×*]\s*/g, ' × ')
    .replace(/\s*\+\s*/g, ' + ')
    .replace(/\s*\/\s*(?=\d)/g, ' / ')
    .replace(/%(?=\p{L})/gu, '% ')
    .trim()

interface Numbers {
  label: string
  /** At each level, or once where it is always the same */
  values: string[]
}

function numbersOf(
  { skillParams = {}, skillParamsEncoding = {} }: KitTalent,
  params: number[][] = []
) {
  const labels = new Set<string>()
  return Object.entries(skillParams).flatMap(([line, label]): Numbers[] => {
    const written = skillParamsEncoding[line]
    if (!label || !written) return []
    const values = Array.from({ length: LEVELS }, (_, i) =>
      spaced(talentNumber(written, params, i + 1))
    )
    // (what a talent is enhanced to comes after what it was)
    const isAgain = labels.has(label)
    labels.add(label)
    return [
      {
        label: isAgain ? `${label}, enhanced` : label,
        values: new Set(values).size > 1 ? values : values.slice(0, 1),
      },
    ]
  })
}

function numbersTable(id: string, numbers: readonly Numbers[]) {
  const hasLevels = numbers.some(({ values }) => values.length > 1)
  return `<div class="numbers">
${hasLevels ? `<p class="level"><label for="${id}-level">Level <output for="${id}-level">${SHOWN}</output></label><input type="range" id="${id}-level" min="1" max="${LEVELS}" value="${SHOWN}" hidden /></p>\n` : ''}<table><tbody>
${numbers
  .map(
    ({ label, values }) =>
      `<tr><th scope="row">${esc(label)}</th><td${values.length > 1 ? ` data-levels="${esc(values.join('|'))}"` : ''}>${esc(values[SHOWN - 1] ?? values[0]!)}</td></tr>`
  )
  .join('\n')}
</tbody></table>
</div>`
}

/** A talent's name and text, with its picture */
function toRead(view: View, c: Character, key: string, label = '') {
  const talent = c.kit[key]!
  const picture = at(
    view,
    key === 'auto' ? view.art.weaponType(c.weapon) : view.art.talent(c.key, key)
  )
  const isEnhanced = talent.upgradedDescription || talent.upgradedFields
  return `<img class="talent" src="${picture}" alt="" width="48" height="48" loading="lazy" decoding="async" />
<div class="says">
<h3>${label && `<small>${label}</small>`}${esc(talent.name)}</h3>
${gameHtml(...textsOf(talent))}
${isEnhanced ? `<p class="note">Includes what ${esc(c.kit.lockedPassive!.name)} adds.</p>\n` : ''}</div>`
}

const glossary: Record<string, { name: string; description: GameText }> =
  readJson(`${LOC}tooltips_gen.json`)

export function talentsView(view: View, c: Character) {
  const has = ({ key }: { key: string }) => c.kit[key]
  const listOf = (id: string, each: { key: string; label?: string }[]) =>
    `<section id="${id}" class="each">
${each.map(({ key, label }) => `<article>${toRead(view, c, key, label)}</article>`).join('\n')}
</section>`
  const panels = [
    ...COMBAT.filter(has).map(({ key, id, tab, label = tab }) => {
      const numbers = numbersOf(c.kit[key]!, c.levels[key])
      return {
        id,
        tab,
        html: `<section id="${id}" class="one">
<article>${toRead(view, c, key, label)}</article>
${numbers.length ? numbersTable(id, numbers) : ''}
</section>`,
      }
    }),
    ...[
      { id: 'passives', tab: 'Passives', each: PASSIVES.filter(has) },
      {
        id: 'constellations',
        tab: 'Constellations',
        each: CONSTELLATIONS.filter(has),
      },
    ]
      .filter(({ each }) => each.length)
      .map(({ id, tab, each }) => ({ id, tab, html: listOf(id, each) })),
  ]
  const terms = [...termsIn(Object.values(c.kit).map((t) => textsOf(t!)))]
  return `<h2 id="talents">${esc(cap(c.short))}'s talents and constellations</h2>
<div class="kit ${c.element}">
<nav>${panels.map(({ id, tab }) => `<a href="#${id}">${tab}</a>`).join('')}</nav>
${panels.map(({ html }) => html).join('\n')}
${terms
  .map(
    (term) =>
      `<div popover id="term-${term}" class="says"><h3>${esc(glossary[term]!.name)}</h3>
${gameHtml(glossary[term]!.description)}</div>`
  )
  .join('\n')}
</div>
${SCRIPT}`
}
