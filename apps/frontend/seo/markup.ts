/**
 * What the static pages and the calculator's script (src/calculator) draw the same way, as HTML.
 * It runs in the browser too, where a link's rotation can hold anything: names, numbers and
 * rotations come here as plain text. Pictures come as HTML.
 */
import { turnsOf } from './rotationText'
import { esc } from './words'

export type IconName =
  | 'search'
  | 'reset'
  | 'pyro'
  | 'hydro'
  | 'anemo'
  | 'electro'
  | 'dendro'
  | 'cryo'
  | 'geo'
  | 'sands'
  | 'goblet'
  | 'circlet'
  | 'atk'
  | 'hp'
  | 'def'
  | 'eleMas'
  | 'enerRech'
  | 'critRate'
  | 'critDMG'
  | 'physical'

/** Of those drawn in the page (icons.mts). With a name where no text beside it says the same */
export const icon = (name: IconName, title = '') =>
  `<svg class="icon" ${title ? `role="img" aria-label="${title}"` : 'aria-hidden="true"'}><use href="#i-${name}"/></svg>`

/** Its address, and how many stars it has */
export interface Picture {
  icon: string
  rarity: number
  /** What its tooltip is about (gear.js), in English: "Staff of Homa R1", "4 Crimson Witch of Flames" */
  gear?: string
}

const gearOf = (gear?: string) => (gear ? ` data-gear="${esc(gear)}"` : '')

/** On the color of its rarity, `size` pixels wide. With a name where no text beside it says the same */
export const tile = (
  { icon, rarity, gear }: Picture,
  size: number,
  name = ''
) =>
  `<img class="tile g${rarity}"${gearOf(gear)} src="${esc(icon)}" alt="${esc(name)}"${name && !gear ? ` title="${esc(name)}"` : ''} width="${size}" height="${size}" loading="lazy" />`

/** "2 Gladiator's Finale + 2 Shimenawa's Reminiscence" are two, one behind the other */
export function tilesOfSets(
  sets: string,
  size: number,
  pictureOf: (name: string) => Picture,
  nameOf: (name: string) => string = () => ''
) {
  const names = sets.split(' + ').map((part) => part.replace(/^\d /, ''))
  return names.length > 1
    ? `<span class="two"${gearOf(sets)} style="--size:${size}px">${names.map((each) => tile(pictureOf(each), Math.round(size * 0.7), nameOf(each))).join('')}</span>`
    : tile({ ...pictureOf(names[0]!), gear: sets }, size, nameOf(names[0]!))
}

/** A picture with what it is beside it, both as HTML */
export const beside = (picture: string, text: string) =>
  `<span class="beside">${picture}<span>${text}</span></span>`

/** As long as `share` (%) of the whole, in the color of what it is in */
export const bar = (share: number, kind = '') =>
  `<span class="bar${kind && ` ${kind}`}"><i style="width:${Math.min(100, Math.max(0.5, share)).toFixed(1)}%"></i></span>`

/** What the main stats are on: the sands, the goblet and the circlet */
export const mainStats = (stats: readonly string[]) =>
  `<span class="mains">${(['sands', 'goblet', 'circlet'] as const)
    .map((slot, i) => `<span>${icon(slot)}${esc(stats[i] ?? '')}</span>`)
    .join(' ')}</span>`

/** A member of a team */
export interface Card {
  element: string
  /** Where their name and picture lead */
  to?: string
  art: string
  name: string
  /** "C6" */
  constellation: string
  /** What it says in large, what that counts, and what else belongs to it: "36,402", "DPS", "24%" */
  figure: string
  unit?: string
  aside?: string
  /** The length of a bar below (%) */
  share?: number
  weapon: { picture: string; name: string; refinement: string }
  sets?: { picture: string; name: string }
  mains: readonly string[]
  numbers: readonly (readonly [name: string, value: string])[]
}

/** What they do, and what they wear for it */
export const memberCard = ({
  element,
  to,
  art,
  name,
  constellation,
  figure,
  unit = '',
  aside = '',
  share,
  weapon,
  sets,
  mains,
  numbers,
}: Card) => `<li class="${element}">
<a${to ? ` href="${esc(to)}"` : ''}>${art}<span class="under"><b>${esc(name)}</b><span>${esc(constellation)}</span></span></a>
<div class="does"><strong>${esc(figure)}</strong> ${esc(unit)}${aside && `<span>${esc(aside)}</span>`}${share === undefined ? '' : bar(share)}</div>
<div class="wears">
${beside(weapon.picture, `<b>${esc(weapon.name)}</b> ${esc(weapon.refinement)}`)}
${sets ? beside(sets.picture, `<b>${esc(sets.name)}</b>`) : ''}
${mainStats(mains)}
</div>
<dl>${numbers.map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>
</li>`

const SIGNS = /(?<=[a-z]\d*[?!]*)\[[^[\]]*\]|\d*\[|\]|(?:[ht]?E|Q)[?!]*/gi
/** "E N2 3[N5 D]" as it is, with the Skills and Bursts in the color of whose they are */
const keysView = (keys: string) =>
  esc(keys).replace(SIGNS, (sign) => {
    if (sign === ']') return '<i>]</i></span>'
    if (sign.endsWith('[')) return `<span>${sign.slice(0, -1)}<i>[</i>`
    return sign.startsWith('[') ? `<i>${sign}</i>` : `<b>${sign}</b>`
  })

/** How a team's member looks in its rotation */
export interface Player {
  name: string
  /** What else the rotation may call them */
  also?: readonly string[]
  element: string
  face: string
}

/**
 * A rotation as a line for each turn: who comes on the field, and what they do. Nothing where it is
 * written in a way that cannot be taken apart
 */
export function rotationTurns(rotation: string, players: readonly Player[]) {
  const turns = turnsOf(
    rotation,
    players.map(({ name, also = [] }) => [name, ...also])
  )
  if (!turns?.length) return ''
  const last = turns.at(-1)
  // (it ends with whom the next one starts with, who has nothing to do yet)
  const isBack =
    turns.length > 1 && !last?.keys.length && last?.member === turns[0]?.member
  return `<ol class="rotation">${(isBack ? turns.slice(0, -1) : turns)
    .map(({ member, keys }) => {
      const { name, element, face } = players[member]!
      return `<li class="${element}">${face}<span class="name">${esc(name)}</span>${keys.length ? `<span class="keys">${keysView(keys)}</span>` : ''}</li>`
    })
    .join('\n')}</ol>`
}
