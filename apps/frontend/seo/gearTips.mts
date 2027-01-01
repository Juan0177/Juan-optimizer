/**
 * All about a weapon or an artifact set, as the app's tooltips have it: a file for each language,
 * which a page reads once someone points at one of its pictures (gear.js).
 */
import { createHash } from 'node:crypto'
import { stripSetUpdate } from '../vite-plugin-released.mts'
import type { Art } from './art.mts'
import { gameHtml } from './gameHtml'
import { drawingsFor } from './icons.mts'
import { type Language, readGameText } from './language.mts'
import { type IconName, icon, tile } from './markup'
import { setRarity } from './parts.mts'
import { esc, type Options, readJson } from './shell.mts'

const LEVEL = 90
const ASCENSION = 6
const LEAST_RARITY = { weapon: 3, set: 4 }

interface Grown {
  type: string
  base: number
  curve: string
}
interface WeaponData {
  weaponType: string
  rarity: number
  mainStat: Grown
  subStat?: Grown
  ascensionBonus: { atk?: number[] }
}
const stats: {
  weapon: {
    data: Record<string, WeaponData>
    expCurve: Record<string, number[]>
  }
  art: { data: Record<string, unknown> }
} = readJson('engine/packages/data/stats/src/allStat_gen.json')

const STAT_ICONS: Record<string, IconName> = {
  atk: 'atk',
  atk_: 'atk',
  hp_: 'hp',
  def_: 'def',
  eleMas: 'eleMas',
  enerRech_: 'enerRech',
  critRate_: 'critRate',
  critDMG_: 'critDMG',
  physical_dmg_: 'physical',
}

/** A weapon's stats at its highest level, as the game shows them (weaponStats.ts has the app's) */
export function weaponStatsOf(key: string) {
  const { mainStat, subStat, ascensionBonus } = stats.weapon.data[key]!
  const at = ({ base, curve }: Grown) =>
    base * stats.weapon.expCurve[curve]![LEVEL]!
  const shown = (key: string, value: number) => ({
    key,
    text: key.endsWith('_')
      ? `${(100 * value).toFixed(1)}%`
      : String(Math.round(value)),
  })
  return [
    shown(mainStat.type, at(mainStat) + (ascensionBonus.atk?.[ASCENSION] ?? 0)),
    ...(subStat?.type ? [shown(subStat.type, at(subStat))] : []),
  ]
}

/** One text for all refinements, with what differs in braces: `{20%|25%|30%|35%|40%}` */
export function packed(texts: readonly string[]) {
  if (texts.some((text) => /[{|}]/.test(text)))
    throw new Error(`[seo-pages] a text with braces: ${texts[0]}`)
  const oneOf = (values: readonly string[]) =>
    new Set(values).size > 1 ? `{${values.join('|')}}` : values[0]!
  const parts = texts.map((text) => text.split(/(\d[\d.,]*%?)/))
  return new Set(parts.map(({ length }) => length)).size > 1
    ? oneOf(texts)
    : parts[0]!.map((_, i) => oneOf(parts.map((each) => each[i]!))).join('')
}

const head = (picture: string, name: string, below = '') =>
  `<header>${picture}<span><b>${esc(name)}</b>${below && `<small>${below}</small>`}</span></header>`
const section = (title: string, text: string, pieces?: number) =>
  `<section${pieces ? ` data-pieces="${pieces}"` : ''}><h4>${esc(title)}</h4>${text}</section>`

interface GearText {
  passiveName?: string
  passiveDescription?: Record<string, string | Record<string, string>>
  setEffects?: Record<string, string>
}
const namesIn = (file: string): Record<string, string> =>
  readGameText(`${file}_gen`, 'en')

function aboutWeapon(key: string, name: string, language: Language, art: Art) {
  const { code, stats: statNames, texts } = language
  const { rarity, weaponType } = stats.weapon.data[key]!
  const { passiveName, passiveDescription } = textOf(`weapon_${key}_gen`, code)
  const passives = Object.values(passiveDescription ?? {}).map((each) =>
    gameHtml(each)
  )
  const hasPassive = passives.some(Boolean)
  const level = (
    readGameText('ui', code)['levelShort'] ?? 'Lv. {{level}}'
  ).replace('{{level}}', `${LEVEL}/${LEVEL}`)
  const refinement =
    passives.length > 1
      ? ` · ${texts.words.refinement.replace('{{count}}', packed(passives.map((_, i) => String(i + 1))))}`
      : ''
  return `${head(
    tile({ icon: art.weapon(name), rarity }, 52),
    language.weapon(name),
    `<span class="stars">${'★'.repeat(rarity)}</span><img src="${art.weaponType(weaponType)}" alt="" width="14" height="14" />${esc(level)}${refinement}`
  )}<dl>${weaponStatsOf(key)
    .map(
      ({ key: stat, text }) =>
        `<div><dt>${icon(STAT_ICONS[stat]!)}${esc(statNames[stat]!.replace(/%$/, ''))}</dt><dd>${text}</dd></div>`
    )
    .join('')}</dl>${hasPassive ? section(passiveName!, packed(passives)) : ''}`
}

function aboutSet(
  key: string,
  name: string,
  language: Language,
  art: Art,
  setUpdates: readonly string[]
) {
  const { code } = language
  const file = `artifact_${key}_gen`
  const text = textOf(file, code)
  stripSetUpdate(`${file}.json`, text, setUpdates)
  const labels = readGameText('sheet', code)
  return `${head(
    tile({ icon: art.set(name), rarity: setRarity(name) }, 44),
    language.setName(name)
  )}${Object.entries(text.setEffects!)
    .map(([pieces, effect]) =>
      section(labels[`${pieces}set`]!, gameHtml(effect), Number(pieces))
    )
    .join('')}`
}

/** (in English where the game is not in the language) */
const textOf = (file: string, code: string): GearText => {
  const own = readGameText(file, code)
  return Object.keys(own).length ? own : readGameText(file, 'en')
}

/** The files by language, with their addresses from the site's root */
export function createGearTips(
  { exclude, beta }: Options,
  art: Art,
  languages: readonly Language[]
) {
  const setUpdates = exclude ? (beta?.setUpdates ?? []) : []
  const isLeftOut = (key: string) => !!exclude?.has(key)
  const weapons = Object.entries(namesIn('weaponNames')).filter(
    ([key]) =>
      !isLeftOut(key) &&
      (stats.weapon.data[key]?.rarity ?? 0) >= LEAST_RARITY.weapon
  )
  const sets = Object.entries(namesIn('artifactNames')).filter(
    ([key, name]) =>
      !isLeftOut(key) &&
      key in stats.art.data &&
      setRarity(name) >= LEAST_RARITY.set
  )
  return new Map(
    languages.map((language) => {
      const about = Object.fromEntries([
        ...weapons.map(([key, name]) => [
          name,
          aboutWeapon(key, name, language, art),
        ]),
        ...sets.map(([key, name]) => [
          name,
          aboutSet(key, name, language, art, setUpdates),
        ]),
      ])
      const content = JSON.stringify({
        drawings: drawingsFor(Object.values(about).join('')),
        about,
      })
      const hash = createHash('sha1').update(content).digest('hex').slice(0, 8)
      return [
        language.lang,
        { file: `assets/gear-${language.lang}-${hash}.json`, content },
      ]
    })
  )
}
