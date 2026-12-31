/**
 * Static, crawlable pages for search engines and AI crawlers (neither runs the app's JavaScript).
 *
 * The app is a single page with hash routes (`/#/characters/…`), which search engines treat as one
 * URL. At build time this emits plain HTML pages at real paths instead:
 * - `/<name>-optimizer/` for every playable character. Characters with a computed build
 *   (apps/frontend/seo-builds.json, made by tools/seo-builds) get its set, main stat, substat and
 *   weapon rankings, those in a computed team (seo-teams.json) what they do and wear in it, and are
 *   indexed. The others are useful entry points into the app but too similar to each other to index
 *   (Google's doorway/scaled-content policies), so they are `noindex, follow` and left out of the
 *   sitemap until they get computed numbers.
 * - `/teams/` and `/teams/<members>/`: known teams with their DPS (seo/teams.mts)
 * - `/genshin-dps-calculator/`: any team's DPS, calculated in the browser (seo/calculator.mts)
 * - `/mcp/`: how AI agents calculate with the engine, and files for them (seo/agents.mts)
 * - `/optimizers/`, all characters' best builds side by side (seo/hub.mts), `/genshin-dps-ranking/`
 *   and `/genshin-energy-recharge/` (seo/rankings.mts)
 * - `/faq/`, `/privacy/` and `/terms/` (seo/legal.mts)
 * - `/fr/`, `/es/`…: the app's home page in other languages (hreflang-linked with `/`), and the
 *   pages of numbers in them (seo/numberPages.mts, texts in seo/texts/)
 * - `/data/team-dps.json` and `.csv`: the teams' numbers for others to use (seo/data.mts), and
 *   `/data/index.json` with a file for each team and character, for programs (seo/facts.ts)
 * - `sitemap.xml` (indexed pages only), `robots.txt` and `llms.txt`
 * The sitemap's lastmod dates are set when publishing (tools/site/seo-publish.mjs), from what
 * actually changed since the deployed version.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Plugin, Rolldown } from 'vite'
// biome-ignore lint/style/noRestrictedImports: build-time Node code reads the same character list the app uses
import * as charConsts from '../../engine/packages/data/consts/src/character'
import {
  agentsPage,
  COMMANDS,
  CONNECTOR,
  downloadFiles,
  readDownloads,
} from './seo/agents.mts'
import type { CalculatorFiles } from './seo/calculator.mts'
import { characterInTeams, isInTeams } from './seo/characterTeams.mts'
import { DATA_CSV, DATA_JSON, dataFiles } from './seo/data.mts'
import { factFiles } from './seo/factFiles.mts'
import { landingPages, linkLanguages } from './seo/landings.mts'
import { ENGLISH, otherLanguages, PAGES } from './seo/language.mts'
import { privacyPage, termsPage } from './seo/legal.mts'
import { numberPages } from './seo/numberPages.mts'
import type { PageData } from './seo/pageData'
import {
  ARTIFACTS_PATH,
  CALCULATOR_PATH,
  cap,
  ELEMENT_LABEL,
  ELEMENTS,
  type Element,
  ENERGY_PATH,
  esc,
  fmtInt,
  isPublic,
  LEAVE_WWW,
  LOC,
  list,
  type Options,
  page,
  pct,
  publicUrl,
  RANKING_PATH,
  ROOT,
  readJson,
  readLoc,
  relCell,
  slugify,
  stat,
  WEAPONS_PATH,
} from './seo/shell.mts'
import { fewFiveStars, teamPage } from './seo/teamPages.mts'
import {
  NICKNAMES,
  type Team,
  type Teams,
  teamLabel,
  teamName,
  teamPath,
  withPlayersNames,
} from './seo/teams.mts'

const WEAPON_LABEL: Record<string, string> = {
  sword: 'sword',
  claymore: 'claymore',
  polearm: 'polearm',
  bow: 'bow',
  catalyst: 'catalyst',
}
/** Player shorthand for short texts like meta descriptions: "ATK%/EM/CRIT Rate" */
const statShort = (k: string) =>
  ({ eleMas: 'EM', enerRech_: 'ER' })[k] ?? stat(k).replace(/ Bonus$/, '')
/** Names the community searches with, e.g. "tsaritsa optimizer" */
const ALIASES: Record<string, { name: string; short: string; slug: string }> = {
  Anastasya: {
    name: 'Tsaritsa (Anastasya)',
    short: 'the Tsaritsa',
    slug: 'tsaritsa',
  },
}
/** What the optimizer models for characters whose talent names are not out yet */
const KIT_NOTES: Record<string, string[]> = {
  Danica: [
    'Storm Anchor: Electro RES shred, with extra Electro and Cryo shred in Radiance',
    "Attendant Form: Maid: Royal Guard (party ATK from Danica's ATK) or Maid: Cleaner (Will to Purge damage bonus)",
    'Elemental Burst cast in Radiance: Stellar-Conduct, and the A4 ATK SPD stacks',
    'Stellar-Conduct hits, C2 "Let Us Toast" stacks and the C6 Elevated Stellar-Conduct damage',
  ],
  Anastasya: [
    'Blessing of Love or Honor, and To the New World',
    'Radiance: Stellar-Conduct or Stellar Swirl, including Stellar Swirl vortices',
    'Accolades for the whole party, with or without Sealing',
    'Stellar hits from the skill, burst and Honor Normal Attacks',
  ],
  Valeriy: [
    'Offensive Directive: flat Electro or Stellar-Conduct damage for the active character',
    'Impact Momentum spent by the special Charged Attack (A4), up to 130 at C4',
    'Radiance: Stellar-Conduct, the C2 party Elemental Mastery and the C6 CRIT buffs',
  ],
  Mitya: [
    'Detection Core states (Steady or Overloaded) and Gradient Beacons for the A1 Elemental Mastery',
    'Stellar-Conduct hits from beacons and core detonations',
  ],
}
/** A character's `allStat_gen.json` skillParam entry: talent → parameter → values per level */
type SkillParams = Record<string, number[][]>
/**
 * Characters also played as supports: what they give the party, from their kit data (talent level 9
 * where it scales). Shown first on their page; the computed rankings there are for their DPS build.
 * The role weight comes from the user: Danica is mainly a support, Mitya and the Tsaritsa are
 * played as supports and DPS about equally.
 */
const SUPPORT_NOTES: Record<string, (sp: SkillParams) => string> = {
  Danica: (sp) => {
    // burst parameters in the order of libs/gi/sheets/src/Characters/Danica:
    // [5] party ATK as a share of her ATK, [6] its cap, [10] Energy cost
    const share = sp.burst[5][8]
    const cap = sp.burst[6][8]
    const energy = sp.burst[10][0]
    const [[perHundredAtk], [maxBase]] = sp.passive3
    const [[shred], [radShred], [radCryoShred]] = sp.passive1
    const p = (x: number) => pct(x * 100)
    return `<section class="summary">
<h2>Danica as a support</h2>
<p>Danica is mainly played as a support, in Maid: Royal Guard form. What she gives the party, at talent level 9:</p>
<ul>
<li><strong>Party ATK:</strong> after her Elemental Burst in Radiance: Stellar-Conduct, Maid: Royal Guard gives every party member ATK equal to ${p(share)} of Danica's own ATK, up to ${fmtInt(cap)}. That cap needs about ${fmtInt(Math.round(cap / share / 100) * 100)} ATK, so in practice every point of her ATK counts.</li>
<li><strong>Stellar-Conduct:</strong> every 100 ATK she has raises the party's Base Stellar-Conduct DMG by ${p(perHundredAtk)}, up to ${p(maxBase)} at ${fmtInt(Math.round((maxBase / perHundredAtk) * 100))} ATK.</li>
<li><strong>RES shred:</strong> her Storm Anchor lowers enemies' Electro RES by ${p(shred)}, and in Radiance by another ${p(radShred)} plus ${p(radCryoShred)} Cryo RES, whatever her stats.</li>
</ul>
<p>So a support Danica wants ATK: ATK% main stats (or an Energy Recharge sands if she needs one), ATK% substats and a weapon with high base ATK, plus enough Energy Recharge for her ${energy}-Energy burst. In the app, turn on Maid: Royal Guard and the burst enhancement to see the exact ATK she gives each teammate.</p>
<p class="note">The rankings below are for her on-field DPS build (Maid: Cleaner).</p>
</section>`
  },
  Mitya: (sp) => {
    // libs/gi/sheets/src/Characters/Mitya: burst [2] beacons created, [4] Energy cost
    const beacons = sp.burst[2][0]
    const energy = sp.burst[4][0]
    const [[emPerBeacon]] = sp.passive1
    const [[perEm], [maxBase]] = sp.passive3
    const p = (x: number) => pct(x * 100)
    return `<section class="summary">
<h2>Mitya as a support</h2>
<p>Mitya is played both as a support and as a DPS, about equally. What he gives the party:</p>
<ul>
<li><strong>Elemental Mastery:</strong> with a Steady State Detection Core, every party member gains ${emPerBeacon} Elemental Mastery for each Gradient Beacon Mitya has. His Elemental Burst creates ${beacons} beacons.</li>
<li><strong>Stellar-Conduct:</strong> every point of Elemental Mastery he has raises the party's Base Stellar-Conduct DMG by ${Number((perEm * 100).toPrecision(3))}%, up to ${p(maxBase)} at ${fmtInt(Math.round(maxBase / perEm))} Elemental Mastery.</li>
</ul>
<p>So a support Mitya wants Elemental Mastery, about ${fmtInt(Math.round(maxBase / perEm))} for the full Stellar-Conduct bonus, plus enough Energy Recharge for his ${energy}-Energy burst.</p>
<p class="note">The rankings below are for his DPS build (Overloaded Detection Core).</p>
</section>`
  },
  Anastasya: (sp) => {
    // libs/gi/sheets/src/Characters/Anastasya: burst [1] Love's Stellar Glimmer DMG bonus, last: Energy cost
    const loveBonus = sp.burst[1][8]
    const energy = sp.burst[sp.burst.length - 1][0]
    const [[critDmg], [accoladesDuration]] = sp.passive1
    const [, [swirlMult]] = sp.passive2
    const [, [perHundredAtk], [maxBase]] = sp.passive3
    const p = (x: number) => pct(x * 100)
    const capAtk = fmtInt(Math.round((maxBase / perHundredAtk) * 100))
    return `<section class="summary">
<h2>The Tsaritsa as a support</h2>
<p>The Tsaritsa is played both as a support and as a DPS, about equally, in Stellar-Conduct and Stellar Swirl teams. What she gives the party, at talent level 9:</p>
<ul>
<li><strong>CRIT DMG:</strong> her Elemental Skill gives every party member Accolades for ${accoladesDuration}s: +${p(critDmg)} CRIT DMG.</li>
<li><strong>Stellar Glimmer DMG:</strong> with the Blessing of Love, her Elemental Burst To the New World increases nearby party members' Stellar Glimmer reaction DMG (Stellar-Conduct and Stellar Swirl) by ${p(loveBonus)}.</li>
<li><strong>Base DMG:</strong> every 100 ATK she has raises the party's Base Stellar-Conduct and Stellar Swirl DMG by ${p(perHundredAtk)}, up to ${p(maxBase)} at ${capAtk} ATK.</li>
<li><strong>Stellar Swirl:</strong> while she is in the party, Stellar Swirl's base reaction multiplier is ${p(swirlMult)} higher.</li>
</ul>
<p>So a support Tsaritsa wants ATK, about ${capAtk} for the full base DMG bonus, plus enough Energy Recharge for her ${energy}-Energy burst.</p>
<p class="note">The rankings below are for her DPS build (Blessing of Honor), in both team types.</p>
</section>`
  },
}
/** Not a playable character */
const EXCLUDED = new Set(['Somnia'])
/** Placeholder talent names in unreleased data ("C1", "Danica Normal Attack", …) */
const PLACEHOLDER =
  /^(C[1-6]|Ascension Talent \d|Stellar Talent|Life Talent|.*\b(Normal Attack|Elemental Skill|Elemental Burst))$/

type Character = {
  key: string
  name: string
  /** used inside sentences ("the Tsaritsa"); usually the name */
  short: string
  slug: string
  element: Element
  weapon: string
  rarity: number
  upcoming: boolean
  talents: { label: string; names: string[] }[]
  /** computed builds (tools/seo-builds): none, one, or one per team type */
  builds: ComputedBuild[]
  /** SUPPORT_NOTES section, for characters who are (also) played as supports */
  support?: string
}
/** "Tsaritsa" for "Tsaritsa (Anastasya)" */
const plainName = (c: Character) => c.name.replace(/ \(.*\)$/, '')
const optimizerPath = (c: Character) => `${c.slug}-optimizer/`
const siteCharacter = (c: Character) => ({
  key: c.key,
  name: plainName(c),
  path: optimizerPath(c),
  rarity: c.rarity,
  element: c.element,
  weaponType: c.weapon,
  isUpcoming: c.upcoming,
})

/** One character's entry in seo-builds.json (see tools/seo-builds/generate.tool.test.ts) */
type ComputedBuild = {
  /** for characters with several builds: what tells them apart, e.g. "Stellar Swirl team" */
  variant?: string
  label: string
  target: string
  sets: { sets: Record<string, number>; rel: number }[]
  mains: {
    sands: string
    goblet: string
    circlet: string
    rel: number
    swappable: boolean
  }[]
  rolls: { key: string; rolls: number }[]
  weapons: {
    key: string
    rarity: number
    refinement: number
    rel: number
    cycled?: boolean
    /** always shown, wherever it ranks (e.g. a weapon at both R1 and R5) */
    pinned?: boolean
    /** the assumption behind its passive, e.g. the party it counts */
    note?: string
  }[]
  scalesWith: string[]
}
type Builds = {
  generated: string
  characters: Record<string, ComputedBuild[]>
}

const setName = (k: string): string =>
  readLoc(`artifact_${k}_gen.json`).setName ?? k
const weaponName = (k: string): string =>
  readLoc(`weapon_${k}_gen.json`).name ?? k
/** "4-piece Heart of the Furnace" or "2-piece Gladiator's Finale + 2-piece Wanderer's Troupe" */
function setLabel(sets: Record<string, number>) {
  return Object.entries(sets)
    .sort((a, b) => b[1] - a[1])
    .map(([k, n]) => `${n}-piece ${setName(k)}`)
    .join(' + ')
}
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

/**
 * A character's computed builds without the excluded weapons and artifact sets; the rest re-ranked
 * against the best one left (`rel`, in %)
 */
function withoutExcluded(
  list: ComputedBuild[],
  exclude?: Set<string>
): ComputedBuild[] {
  if (!exclude?.size) return list
  const rescale = <T extends { rel: number }>(rows: T[]) => {
    const top = Math.max(...rows.map((r) => r.rel))
    return rows.map((r) => ({
      ...r,
      rel: top > 0 ? (r.rel / top) * 100 : r.rel,
    }))
  }
  return list.map((b) => ({
    ...b,
    sets: rescale(
      b.sets.filter((s) => !Object.keys(s.sets).some((k) => exclude.has(k)))
    ),
    weapons: rescale(b.weapons.filter((w) => !exclude.has(w.key))),
  }))
}

function loadCharacters(builds: Builds, opts: Options): Character[] {
  const allStats = readJson('engine/packages/data/stats/src/allStat_gen.json')
  const stats = allStats.char.data
  const skillParams: Record<string, SkillParams> = allStats.char.skillParam
  const names: Record<string, string> = readJson(`${LOC}charNames_gen.json`)
  const genFiles = new Set(readdirSync(resolve(ROOT, LOC)))
  const talentNames = (locKey: string) => {
    const file = `char_${locKey}_gen.json`
    if (!genFiles.has(file)) return []
    const gen = readJson(LOC + file)
    const pick = (keys: string[]) =>
      keys
        .map((k) => gen[k]?.name as string | undefined)
        .filter((n): n is string => !!n && !PLACEHOLDER.test(n.trim()))
    return [
      { label: 'Combat talents', names: pick(['auto', 'skill', 'burst']) },
      {
        label: 'Passive talents',
        names: pick(['passive1', 'passive2', 'passive3', 'passive']),
      },
      {
        label: 'Constellations',
        names: pick([1, 2, 3, 4, 5, 6].map((i) => `constellation${i}`)),
      },
    ].filter((g) => g.names.length)
  }

  const travelers = new Set<string>(charConsts.allTravelerKeys)
  const chars: Character[] = []
  for (const key of charConsts.allCharacterKeys) {
    if (EXCLUDED.has(key) || opts.exclude?.has(key)) continue
    if (travelers.has(key)) {
      const element = key.slice('Traveler'.length).toLowerCase() as Element
      if (!ELEMENTS.includes(element)) continue
      const data = stats.Traveler
      const name = `${ELEMENT_LABEL[element]} Traveler`
      chars.push({
        key,
        name,
        short: name,
        slug: slugify(name),
        element,
        weapon: data.weaponType,
        rarity: data.rarity,
        upcoming: false,
        talents: talentNames(`${key}F`),
        builds: [],
      })
      continue
    }
    const data = stats[key]
    if (!data || !names[key]) continue
    const alias = ALIASES[key]
    chars.push({
      key,
      name: alias?.name ?? names[key],
      short: alias?.short ?? names[key],
      slug: alias?.slug ?? slugify(names[key]),
      element: data.ele,
      weapon: data.weaponType,
      rarity: data.rarity,
      upcoming: !!opts.upcoming?.has(key),
      talents: talentNames(key),
      builds: withoutExcluded(builds.characters[key] ?? [], opts.exclude),
      support: skillParams[key] && SUPPORT_NOTES[key]?.(skillParams[key]),
    })
  }
  return chars.sort((a, b) => a.name.localeCompare(b.name))
}

/** The computed teams of the characters on this site */
function loadTeams(chars: Character[], opts: Options): Teams {
  const names: Record<string, string> = readJson(`${LOC}charNames_gen.json`)
  // (the Traveler's as libs/gi/agent says them)
  const byGameName = new Map(
    chars.map((c) => [
      names[c.key] ?? `Traveler (${ELEMENT_LABEL[c.element]})`,
      siteCharacter(c),
    ])
  )
  const leftOut = new Set([...(opts.exclude ?? [])].map((key) => names[key]))
  const json: Teams = readJson('apps/frontend/seo-teams.json')
  // juanlab: seo-teams.json links to Stellar Optimizer's site; the pages and data files open the
  // team in this one
  const data: Teams = {
    ...json,
    teams: json.teams.map((team) => ({
      ...team,
      link: team.link.replace(
        /^https:\/\/(www\.)?stellaroptimizer\.com\//,
        opts.siteUrl
      ),
    })),
  }
  for (const { character } of data.teams.flatMap((team) => team.members))
    if (!byGameName.has(character) && !leftOut.has(character))
      throw new Error(`[seo-pages] a team has ${character}, who has no page`)
  return withPlayersNames(
    {
      ...data,
      teams: data.teams.filter((team) =>
        team.members.every((m) => byGameName.has(m.character))
      ),
    },
    byGameName
  )
}

/** The portraits this build has, by character: only what the bundle holds has an address */
function portraitsOf(chars: Character[], bundle: Rolldown.OutputBundle) {
  const files = new Map(
    Object.values(bundle).flatMap((file) =>
      file.type === 'asset'
        ? file.names.map((name) => [name.replace(/\.\w+$/, ''), file.fileName])
        : []
    )
  )
  const portraits = new Map<string, string>()
  for (const { key } of chars) {
    const folder = key.startsWith('Traveler') ? 'TravelerF' : key
    const [, name = ''] =
      readFileSync(
        resolve(ROOT, `libs/gi/assets/src/gen/chars/${folder}/index.ts`),
        'utf8'
      ).match(/import icon from '\.\/(.+)\.png'/) ?? []
    const file = files.get(name)
    if (!file) throw new Error(`[seo-pages] ${key} has no portrait (${name})`)
    portraits.set(key, file)
  }
  return portraits
}

/** The 5★ to 3★ weapons of each type */
function weaponsByType(opts: Options) {
  const data: Record<string, { weaponType: string; rarity: number }> = readJson(
    'engine/packages/data/stats/src/allStat_gen.json'
  ).weapon.data
  const byType: PageData['weapons'] = {}
  for (const [key, { weaponType, rarity }] of Object.entries(data)) {
    if (rarity < 3 || opts.exclude?.has(key)) continue
    const name = weaponName(key)
    if (name === key && /[a-z][A-Z]/.test(key)) continue
    ;(byType[weaponType] ??= []).push({ name, rarity })
  }
  for (const weapons of Object.values(byType))
    weapons.sort((a, b) => b.rarity - a.rarity || a.name.localeCompare(b.name))
  return byType
}

/** The worker's script that calculates, for a card in a chat, which has no page of ours around it */
function engineIn(bundle: Rolldown.OutputBundle) {
  const file = Object.keys(bundle).find((name) =>
    /\/agent\.worker-[^/]+\.js$/.test(name)
  )
  if (!file) throw new Error("[seo-pages] the engine's worker is not built")
  return file
}

/** What the calculator's script needs of the game, and where its files are */
function calculatorData(
  opts: Options,
  chars: Character[],
  teams: Teams,
  bundle: Rolldown.OutputBundle
): PageData {
  const portraits = portraitsOf(chars, bundle)
  const usual = new Map(
    teams.teams.flatMap(({ members }) =>
      members.map((m) => [m.character, m.constellation])
    )
  )
  return {
    texts: opts.englishTexts,
    characters: chars.map((c) => {
      const name = plainName(c)
      const isFull = c.rarity === 4 || c.key.startsWith('Traveler')
      return {
        key: c.key,
        name,
        ...(NICKNAMES[name] && { also: NICKNAMES[name] }),
        element: c.element,
        rarity: c.rarity,
        weapon: c.weapon,
        constellation: usual.get(name) ?? (isFull ? 6 : 0),
        icon: portraits.get(c.key)!,
      }
    }),
    weapons: weaponsByType(opts),
  }
}

function calculatorFiles(
  opts: Options,
  chars: Character[],
  teams: Teams,
  bundle: Rolldown.OutputBundle
): CalculatorFiles {
  const script = Object.values(bundle).find(
    (file) => file.type === 'chunk' && file.name === 'calculator'
  )
  if (!script) throw new Error('[seo-pages] the calculator has no script')
  return {
    data: calculatorData(opts, chars, teams, bundle),
    sets: Object.entries<string>(readLoc('artifactNames_gen.json')).flatMap(
      ([key, name]) => (opts.exclude?.has(key) ? [] : [name])
    ),
    script: script.fileName,
  }
}

const substatOrder = (b: ComputedBuild) =>
  b.rolls.map((r) => esc(stat(r.key))).join(' &gt; ')
const rollsText = (b: ComputedBuild) =>
  list(b.rolls.map((r) => `${r.rolls} into ${esc(stat(r.key))}`))
const mainsText = (m: ComputedBuild['mains'][number]) =>
  `${esc(stat(m.sands))} sands, ${esc(stat(m.goblet))} goblet, ${esc(stat(m.circlet))} circlet`
type Weapon = ComputedBuild['weapons'][number]
/** A weapon at one refinement (the same weapon can be ranked at R1 and R5) */
const weaponId = (w: Weapon) => `${w.key}@${w.refinement}`
const weaponCell = (w: Weapon) =>
  `<td>${esc(weaponName(w.key))}${
    w.cycled
      ? '<small>averaged over its rotating ATK, EM and Stellar effects</small>'
      : ''
  }${w.note ? `<small>${esc(w.note)}</small>` : ''}</td><td>${w.rarity}★ R${w.refinement}</td>`
/** "Jade Vista R5": the best 4★ in a summary */
const best4Text = (b: ComputedBuild) => {
  const w = b.weapons.find((x) => x.rarity === 4)
  return w && w !== b.weapons[0]
    ? `${esc(weaponName(w.key))} R${w.refinement}`
    : ''
}
/** The rows a weapon table shows: the top `n`, plus the best 4★ and pinned weapons below them */
const shownWeapons = (b: ComputedBuild, n: number) =>
  b.weapons.filter(
    (w, i) => i < n || w.pinned || w === b.weapons.find((x) => x.rarity === 4)
  )
const setCell = (sets: Record<string, number>) => {
  const two = twoPieceBonuses(sets)
  return `<td>${esc(setLabel(sets))}${two ? `<small>${esc(two)}</small>` : ''}</td>`
}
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
  c: Character,
  builds: ComputedBuild[],
  generated: string
) {
  const each = (b: ComputedBuild) => (b.variant ? `${esc(b.variant)}: ` : '')
  return `<h2 id="how">How this was calculated</h2>
<ul>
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
<p>Your own best build depends on the artifacts you have, your team and your rotation. <a href="../#/characters/${c.key}">Optimize ${esc(c.short)} with your artifacts</a> to get it.</p>`
}

/** One computed build: answer first, then the rankings and how they were made */
function singleBuildSections(
  opts: Options,
  c: Character,
  b: ComputedBuild,
  generated: string
) {
  const Short = cap(c.short)
  const top = b.sets[0]
  const mains = b.mains[0]
  const bestWeapon = b.weapons[0]
  const best4 = b.weapons.find((w) => w.rarity === 4)
  const weaponRow = (w: ComputedBuild['weapons'][number], i: number) =>
    `<tr><td class="r">${i + 1}</td>${weaponCell(w)}${relCell(w.rel)}</tr>`

  return `<section class="summary">
<h2>${esc(Short)}'s best DPS build</h2>
<dl>
<dt>Artifacts</dt><dd>${esc(setLabel(top.sets))}</dd>
<dt>Main stats</dt><dd>${mainsText(mains)}</dd>
<dt>Substats</dt><dd>${substatOrder(b)}</dd>
<dt>Weapon</dt><dd>${esc(weaponName(bestWeapon.key))}${
    best4 && best4 !== bestWeapon ? `; best 4★: ${best4Text(b)}` : ''
  }</dd>
</dl>
<p class="note">Computed by ${esc(opts.siteName)}'s damage engine. Situation: ${esc(b.label)}. Maximizing: ${esc(b.target)}. <a href="#how">How this was calculated</a></p>
</section>
<a class="cta" href="../#/characters/${c.key}">Optimize ${esc(c.short)} with your artifacts</a>
<h2>Best artifact sets for ${esc(c.short)}'s DPS build</h2>
<table><thead><tr><th></th><th>Set</th><th>Damage</th></tr></thead><tbody>
${b.sets
  .slice(0, 6)
  .map(
    (s, i) =>
      `<tr><td class="r">${i + 1}</td>${setCell(s.sets)}${relCell(s.rel)}</tr>`
  )
  .join('\n')}
</tbody></table>
<p class="note">Damage relative to the best set, each with its own best main stats and substats.</p>
<h2>Best main stats for the DPS build</h2>
<table><thead><tr><th>Sands</th><th>Goblet</th><th>Circlet</th><th>Damage</th></tr></thead><tbody>
${b.mains
  .map(
    (m) =>
      `<tr><td>${esc(stat(m.sands))}</td><td>${esc(stat(m.goblet))}</td><td>${esc(stat(m.circlet))}</td>${relCell(m.rel)}</tr>`
  )
  .join('\n')}
</tbody></table>
${
  mains.swappable
    ? `<p class="note">${esc(stat(mains.sands))} and ${esc(stat(mains.goblet))} can swap between the sands and the goblet: same stats, same damage.</p>`
    : ''
}
<h2>Substat priority</h2>
<p>Of the 20 extra substat rolls in a KQM Standards build, the optimizer puts ${rollsText(b)}.</p>
<p>${scalesText(c, b)}</p>
<h2>Best weapons for ${esc(c.short)}'s DPS build</h2>
<table><thead><tr><th></th><th>Weapon</th><th></th><th>Damage</th></tr></thead><tbody>
${shownWeapons(b, 8)
  .map((w) => weaponRow(w, b.weapons.indexOf(w)))
  .join('\n')}
</tbody></table>
<p class="note">Damage relative to the best weapon, with ${esc(setLabel(top.sets))} and the best main stats and substats for each weapon.</p>
${howCalculated(c, [b], generated)}`
}

/**
 * Rows for a table comparing several builds: the union of each build's top `n` rows, by their best
 * value in any build. `cells[i]` is the row's value in build `i` (undefined: not in its rankings).
 */
function compareRows<T>(
  builds: ComputedBuild[],
  pick: (b: ComputedBuild) => (T & { rel: number })[],
  id: (x: T) => string,
  n: number
) {
  // the union of each build's top `n` rows, then every build's value for each of them
  const rows = new Map<string, { item: T; cells: (number | undefined)[] }>()
  for (const b of builds)
    for (const x of pick(b).slice(0, n))
      if (!rows.has(id(x))) rows.set(id(x), { item: x, cells: [] })
  for (const [key, row] of rows)
    row.cells = builds.map((b) => pick(b).find((x) => id(x) === key)?.rel)
  const best = (r: { cells: (number | undefined)[] }) =>
    Math.max(...r.cells.map((v) => v ?? 0))
  return [...rows.values()].sort((a, b) => best(b) - best(a))
}

/** Several computed builds (e.g. one per team type), side by side */
function multiBuildSections(
  opts: Options,
  c: Character,
  builds: ComputedBuild[],
  generated: string
) {
  const Short = cap(c.short)
  const heads = builds
    .map((b) => `<th>${esc(b.variant ?? b.label)}</th>`)
    .join('')
  const row = (label: string, f: (b: ComputedBuild) => string) =>
    `<tr><th scope="row">${label}</th>${builds.map((b) => `<td>${f(b)}</td>`).join('')}</tr>`
  const best4 = (b: ComputedBuild) => b.weapons.find((w) => w.rarity === 4)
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
    4
  )
  const weapons = compareRows(builds, (b) => b.weapons, weaponId, 6)
  // each build's best 4★ and the pinned weapons, if the top rows don't have them
  for (const b of builds)
    for (const w of shownWeapons(b, 0))
      if (!weapons.some((r) => weaponId(r.item) === weaponId(w)))
        weapons.push({
          item: w,
          cells: builds.map(
            (o) => o.weapons.find((x) => weaponId(x) === weaponId(w))?.rel
          ),
        })
  weapons.sort(
    (a, b) =>
      Math.max(...b.cells.map((v) => v ?? 0)) -
      Math.max(...a.cells.map((v) => v ?? 0))
  )

  return `<section class="summary">
<h2>${esc(Short)}'s best DPS builds</h2>
<table><thead><tr><th></th>${heads}</tr></thead><tbody>
${row('Artifacts', (b) => esc(setLabel(b.sets[0].sets)))}
${row('Main stats', (b) => mainsText(b.mains[0]))}
${row('Substats', substatOrder)}
${row('Weapon', (b) => {
  const w4 = best4(b)
  return `${esc(weaponName(b.weapons[0].key))}${
    w4 && w4 !== b.weapons[0] ? `<small>best 4★: ${best4Text(b)}</small>` : ''
  }`
})}
</tbody></table>
<p class="note">Computed by ${esc(opts.siteName)}'s damage engine for each team type. <a href="#how">How this was calculated</a></p>
</section>
<a class="cta" href="../#/characters/${c.key}">Optimize ${esc(c.short)} with your artifacts</a>
<h2>Best artifact sets for ${esc(c.short)}'s DPS build</h2>
<table><thead><tr><th>Set</th>${heads}</tr></thead><tbody>
${sets.map((r) => `<tr>${setCell(r.item.sets)}${r.cells.map(relCell).join('')}</tr>`).join('\n')}
</tbody></table>
<p class="note">Damage relative to the best set for that team type, each with its own best main stats and substats.</p>
<h2>Best main stats for the DPS build</h2>
<table><thead><tr><th>Sands</th><th>Goblet</th><th>Circlet</th>${heads}</tr></thead><tbody>
${mains
  .map(
    (r) =>
      `<tr><td>${esc(stat(r.item.sands))}</td><td>${esc(stat(r.item.goblet))}</td><td>${esc(stat(r.item.circlet))}</td>${r.cells.map(relCell).join('')}</tr>`
  )
  .join('\n')}
</tbody></table>
${
  builds[0].mains[0].swappable
    ? `<p class="note">${esc(stat(builds[0].mains[0].sands))} and ${esc(stat(builds[0].mains[0].goblet))} can swap between the sands and the goblet: same stats, same damage.</p>`
    : ''
}
<h2>Substat priority</h2>
<p>Of the 20 extra substat rolls in a KQM Standards build, the optimizer puts:</p>
<ul>
${builds.map((b) => `<li>${esc(b.variant ?? b.label)}: ${rollsText(b)}.</li>`).join('\n')}
</ul>
<p>${scalesText(c, builds[0])}</p>
<h2>Best weapons for ${esc(c.short)}'s DPS build</h2>
<table><thead><tr><th>Weapon</th><th></th>${heads}</tr></thead><tbody>
${weapons.map((r) => `<tr>${weaponCell(r.item)}${r.cells.map(relCell).join('')}</tr>`).join('\n')}
</tbody></table>
<p class="note">Damage relative to the best weapon for that team type, with that team type's best set and the best main stats and substats for each weapon. A dash: not in that team type's top ${builds[0].weapons.length}.</p>
${howCalculated(c, builds, generated)}`
}

/** "Stellar-Conduct and Stellar Swirl teams" from variants "Stellar-Conduct team", "Stellar Swirl team" */
function variantsText(builds: ComputedBuild[]) {
  const v = builds.map((b) => b.variant ?? b.label)
  return v.every((x) => x.endsWith(' team'))
    ? `${list(v.map((x) => x.slice(0, -' team'.length)))} teams`
    : list(v)
}

/** Whether its page has numbers of its own */
const isWorthIndexing = (c: Character, teams: Teams) =>
  c.builds.length > 0 || isInTeams(plainName(c), teams)

/** The computed builds of a character: one, or several side by side */
function buildSections(
  opts: Options,
  c: Character,
  builds: ComputedBuild[],
  generated: string
) {
  return builds.length === 1
    ? singleBuildSections(opts, c, builds[0], generated)
    : multiBuildSections(opts, c, builds, generated)
}

function characterPage(
  opts: Options,
  c: Character,
  all: Character[],
  generated: string,
  teams: Teams
) {
  const element = ELEMENT_LABEL[c.element]
  const weapon = WEAPON_LABEL[c.weapon] ?? c.weapon
  // "the Tsaritsa (Anastasya)" in running text, the plain name otherwise
  const named = c.short === c.name ? c.name : `${c.short} (${c.key})`
  const builds = c.builds
  const b = builds[0]
  const own = characterInTeams(plainName(c), teams, builds.length > 0)
  const title = !b
    ? own
      ? `${c.name} Build: Best Teams, Weapons & Artifacts by DPS`
      : `${c.name} Optimizer: Build Calculator for Your Own Artifacts`
    : c.support
      ? `${c.name} Optimizer: Support & DPS Builds, Artifacts & Weapons`
      : `${c.name} Optimizer: Best DPS Build, Artifacts & Weapons`
  const description = b
    ? builds.length > 1
      ? `${cap(c.short)}${c.support ? ' as a support, plus' : ':'} computed DPS builds for ${variantsText(builds)}: best sets, main stats and weapons. Optimize yours, free.`
      : `${c.support ? `${cap(c.short)} as a support, plus the computed DPS build: ` : `${cap(c.short)}'s best DPS build: `}${setLabel(b.sets[0].sets)}, ${statShort(b.mains[0].sands)}/${statShort(b.mains[0].goblet)}/${statShort(b.mains[0].circlet)}, ${weaponName(b.weapons[0].key)}. Optimize yours, free.`
    : own
      ? `${cap(c.short)}'s best team does ${fmtInt(own.best.dps)} DPS. Best teams, weapons and artifacts, Energy Recharge needs, and what constellations add, calculated hit by hit.`
      : `Optimize ${named}'s Genshin Impact build from your own artifacts: it tries the combinations you own and calculates the damage. Free, in your browser.`
  const related = all.filter((o) => o.element === c.element && o.key !== c.key)
  const kit = KIT_NOTES[c.key] ?? []
  const appLink = `../#/characters/${c.key}`
  const body = `<h1>${esc(c.name)}${own && !b ? ': best teams, weapons and artifacts by DPS' : ' Optimizer'}</h1>
${c.upcoming ? '<p><span class="badge">Upcoming character</span></p>\n' : ''}<p class="lead">${own && !b ? `${own.answer} ` : ''}Build, artifact and weapon optimizer for ${esc(named)}, the ${c.rarity}★ ${element} character who fights with a ${weapon} in Genshin Impact.${
    c.upcoming
      ? ` ${esc(cap(c.short))} isn't released yet: the kit follows the current beta data, so numbers can still change.`
      : ''
  }</p>
${c.support ?? ''}${b ? '' : (own?.summary ?? '')}${b ? buildSections(opts, c, builds, generated) : `<a class="cta" href="${appLink}">Optimize ${esc(c.short)} with your artifacts</a>`}
${own?.sections ?? ''}
<h2>What you can do for ${esc(c.short)}</h2>
<ul>
<li>Calculate another team with ${esc(c.short)} in the <a href="../${CALCULATOR_PATH}?team=${encodeURIComponent(plainName(c))}">team DPS calculator</a>.</li>
<li>Find the best artifact set and main stats for ${esc(c.short)} from the artifacts you own.</li>
<li>Try other weapons and compare how each build changes ${esc(c.short)}'s damage, healing or shields.</li>
<li>Build teams with buffs, resonances and reactions, and read every talent's damage number.</li>
<li>Set minimum stats such as Energy Recharge or CRIT Rate and only see builds that reach them.</li>
<li>Find out which substats and artifacts are worth leveling next.</li>
</ul>
${
  kit.length
    ? `<h2>What the optimizer models for ${esc(c.short)}</h2>\n<ul>${kit
        .map((k) => `<li>${esc(k)}</li>`)
        .join('')}</ul>`
    : ''
}
${c.talents
  .map(
    (g) =>
      `<h2>${esc(cap(c.short))}: ${g.label.toLowerCase()}</h2>\n<ul>${g.names
        .map((n) => `<li>${esc(n)}</li>`)
        .join('')}</ul>`
  )
  .join('\n')}
${
  related.length
    ? `<h2>More ${element} character optimizers</h2>\n<ul class="chips">${related
        .map(
          (o) => `<li><a href="../${o.slug}-optimizer/">${esc(o.name)}</a></li>`
        )
        .join('')}</ul>`
    : ''
}`
  return page({
    opts,
    path: `${c.slug}-optimizer/`,
    title: `${title} | ${opts.siteName}`,
    description,
    body,
    index: isWorthIndexing(c, teams),
    dateModified:
      [b && generated, own && teams.generated]
        .filter((date) => !!date)
        .sort()
        .pop() || undefined,
    breadcrumb: [
      { name: opts.siteName, path: '' },
      { name: 'Character optimizers', path: 'optimizers/' },
      { name: `${c.name} Optimizer`, path: `${c.slug}-optimizer/` },
    ],
  })
}

/** Plain answers, written to be quoted (search snippets, AI answers) */
function faqPage(opts: Options, all: Character[], data: Teams) {
  const { teams } = data
  const { one, none } = fewFiveStars(data, all.map(siteCharacter))
  const teamLink = (team: Team) =>
    `<a href="../${teamPath(team)}">${esc(teamName(team))}</a> (${fmtInt(team.dps)} DPS)`
  const computed = all.filter((c) => c.builds.length)
  const upcoming = all.filter((c) => c.upcoming)
  const link = (c: Character) =>
    `<a href="../${optimizerPath(c)}">${esc(plainName(c))}</a>`
  const qa: { q: string; a: string }[] = [
    {
      q: `What is ${opts.siteName}?`,
      a: `${esc(opts.siteName)} is a free Genshin Impact build optimizer that runs in your browser. You import your artifacts and weapons, pick a character and a target (a talent's damage, healing or shield), and it searches the combinations of artifacts you own for the build that gives the highest number, using the game's damage formulas.`,
    },
    {
      q: 'Is it free? Do I need an account?',
      a: 'It is free, with no account and no ads.',
    },
    {
      q: 'Where is my data stored?',
      // juanlab: Juan-optimizer counts no visits; Google Drive sync only with its privacy page
      a:
        opts.privacyPage === false
          ? `In your browser's storage on your own device, and you can export a backup file at any time. Your artifacts, weapons and characters leave it only when you send them: with a team you share, or with the details of a message in Feedback. The site counts no visits.`
          : opts.privacyPage
            ? `In your browser's storage on your own device, and you can export a backup file at any time. Your artifacts, weapons and characters leave it only when you ask for that: with Google Drive sync, with a team you share, or with the details of a message in Feedback. The site counts no visits. More on the <a href="../privacy/">privacy page</a>.`
            : `In your browser's storage on your own device, and you can export a backup file at any time. Your artifacts, weapons and characters leave it only when you ask for that: with Google Drive sync, with a link to a team, or with a message you send us. The site counts visits, and which pages and features are used, without cookies or an ID for you, and sends itself the errors it runs into. You can turn this off in Settings. More on the <a href="../privacy/">privacy page</a>.`,
    },
    ...(opts.privacyPage === false
      ? []
      : [
          {
            q: 'Can I use it on more than one device?',
            a: 'Yes. Connect Google Drive in Settings on each device, and your characters, gear, teams, rotations and their results are the same on all of them. They are kept in your own Google Drive, in a hidden folder that only this site can open, together with earlier versions you can go back to. Without it, download the database on one device and upload the file on the other.',
          },
        ]),
    {
      q: 'How do I import my artifacts?',
      a: 'Scan your inventory with a scanner such as Inventory Kamera, Irminsul or AdeptiScanner, which save a GOOD file, then import that file in the app. You can also add artifacts from screenshots or by hand.',
    },
    {
      q: 'Which characters are supported?',
      a: upcoming.length
        ? `Every playable character, including upcoming ones from the current beta data: ${list(
            upcoming.map(link)
          )}. Upcoming kits can still change before release.`
        : 'Every playable character.',
    },
    {
      q: 'How does it find the best build?',
      a: 'It goes through the artifact combinations you own that fit your rules (sets, main stats, minimum stats such as Energy Recharge) and keeps the builds with the highest result. Combinations that provably cannot win are skipped, so millions are checked in seconds, on your graphics card when the browser supports WebGPU.',
    },
    {
      q: 'Where do the "best build" rankings on character pages come from?',
      a: `The optimizer computes them: for ${list(
        computed.map(link)
      )} it ranks artifact sets, main stats and weapons for a DPS build, with KQM Standards artifacts in one stated situation. Each page lists its assumptions. Your best build depends on your own artifacts and team, which the app works out for you.`,
    },
    {
      q: "How do I calculate my team's DPS?",
      a: `Pick the four characters in the <a href="../${CALCULATOR_PATH}">team DPS calculator</a>: it plays a rotation hit by hit and gives the team's DPS, each member's share and the Energy Recharge they need, with standard builds or the weapons and constellations you choose. For the number with your own artifacts, import them into <a href="../">${esc(opts.siteName)}</a>. The <a href="../teams/">team DPS ranking</a> has ${teams.length} known teams.`,
    },
    {
      q: 'Which Genshin Impact team does the most damage?',
      a: `Of the ${teams.length} teams calculated for version ${esc(data.game)}, ${teamLink(teams[0])}. With one 5★ character it is ${teamLink(one[0])}, with 4★ characters only ${teamLink(none[0])}. All of them use weapons that are not from a limited banner. The <a href="../teams/">team DPS ranking</a> has the others.`,
    },
    {
      q: 'How much Energy Recharge does my character need?',
      a: `It depends on the team and its rotation. The <a href="../${ENERGY_PATH}">Energy Recharge calculator</a> gives it for yours, and has the usual need of every character in known teams.`,
    },
    {
      q: 'Does it include teams and buffs?',
      a: 'Yes. Add up to four characters to a team and their buffs, elemental resonance and reactions are included in the damage.',
    },
    {
      q: 'How is it different from Genshin Optimizer and gcsim?',
      a: `<a href="https://github.com/frzyc/genshin-optimizer">Genshin Optimizer</a> finds the artifacts that give one character the highest number you choose. <a href="https://gcsim.app/">gcsim</a> plays a team whose builds and rotation you write down, many times over, with random CRITs and particles. ${esc(opts.siteName)} is built on the work of the first and uses the frame data of the second: it plays the whole team's rotation, chooses everyone's builds and artifacts for it, and searches for better rotations. It can export a team to gcsim to compare.`,
    },
    // juanlab: without the page for AI agents, no answer about them
    ...(opts.agentsPage === false
      ? []
      : [
          {
            q: 'Can ChatGPT, Claude or another AI agent use it?',
            a: `Yes. ${esc(opts.siteName)} has a free connector for ChatGPT, Claude, Gemini and other chats on the web and on your phone, with the DPS of ${teams.length} teams, and a card that calculates any other. For agents on your own computer there is a program that also searches for rotations and finds builds from your own artifacts. The <a href="../mcp/">page for AI agents</a> has the setup of both.`,
          },
        ]),
    {
      q: 'Where does the rotation timing come from?',
      a: 'The rotation simulator uses frame data, hitmarks and ICDs adapted from <a href="https://github.com/genshinsim/gcsim">gcsim</a> and <a href="https://github.com/KQM-git/kqmsim">kqmsim</a>, the open-source Genshin Impact combat simulators, and its results are checked against their simulations. Thanks to their maintainers and contributors.',
    },
  ]
  const strip = (h: string) => h.replace(/<[^>]+>/g, '')
  const body = `<h1>${esc(opts.siteName)} FAQ</h1>
<p class="lead">Questions about the Genshin Impact build optimizer: what it does, your data, importing artifacts and the computed builds.</p>
<dl class="faq">
${qa.map(({ q, a }) => `<dt>${esc(q)}</dt>\n<dd>${a}</dd>`).join('\n')}
</dl>
<a class="cta" href="../">Open ${esc(opts.siteName)}</a>`
  return page({
    opts,
    path: 'faq/',
    title: `${opts.siteName} FAQ: Genshin Impact Build Optimizer`,
    description: `${opts.siteName} FAQ: a free Genshin Impact build optimizer in your browser, no account. Your data stays on your device; import artifacts from scanners.`,
    body,
    breadcrumb: [
      { name: opts.siteName, path: '' },
      { name: 'FAQ', path: 'faq/' },
    ],
    extraLd: [
      {
        '@type': 'FAQPage',
        mainEntity: qa.map(({ q, a }) => ({
          '@type': 'Question',
          name: q,
          acceptedAnswer: { '@type': 'Answer', text: strip(a) },
        })),
      },
    ],
  })
}

/** https://llmstxt.org: a short Markdown map of the site for AI tools */
function llmsTxt(opts: Options, all: Character[], { teams, game }: Teams) {
  const computed = all.filter((c) => c.builds.length)
  const upcoming = all.filter((c) => c.upcoming)
  const upcomingNote = upcoming.length
    ? `, and supports upcoming characters such as ${list(
        upcoming.map((c) => c.name)
      )} from beta data`
    : ''
  return `# ${opts.siteName}

> Free Genshin Impact artifact and build optimizer that runs in the browser, with no account. It finds the best artifacts, main stats and weapons for each character from the player's own inventory, using full damage calculations${upcomingNote}.

The app itself needs JavaScript. The pages below are plain HTML.

## For AI agents

${
  // juanlab: without the page for AI agents, not Stellar's program and connector
  opts.agentsPage === false
    ? 'Look the team up below, or give the player a link'
    : `Calculate a team's DPS, a build or an Energy Recharge need instead of guessing it. This runs the engine of ${opts.siteName} (Node.js 18 or newer, no account, no key):

${COMMANDS.map((command) => `    ${command}`).join('\n')}

- [MCP server and more](${opts.siteUrl}mcp/): setup as an MCP server or a skill for ChatGPT, Claude, Codex, Cursor and others, and the tools for agents in the browser
- ${CONNECTOR}: the connector for chats on the web (ChatGPT, Claude, Gemini, Grok, Perplexity, Le Chat), a remote MCP server without sign-in. It answers from the teams and builds below

Without either, look the team up below, or give the player a link`
} that calculates it in their browser. Constellations, weapons and refinements are optional, \`&rotation=\` is for a rotation of their own:

    ${opts.siteUrl}${CALCULATOR_PATH}?team=Hu+Tao+C1+/+Staff+of+Homa+R1,Xingqiu,Yelan,Zhongli

## Team DPS

Each team played hit by hit against one level 100 enemy with 10% RES, with KQM-standard builds and no weapons from limited banners (version ${game}). The pages have the rotation, everyone's build, Energy Recharge needs, and the best weapons and artifact sets for each member. All of it as data: [JSON](${opts.siteUrl}${DATA_JSON}), [CSV](${opts.siteUrl}${DATA_CSV}).

${teams
  .map(
    (team) =>
      `- [${teamLabel(team)}: ${teamName(team)}](${opts.siteUrl}${teamPath(team)}): ${fmtInt(team.dps)} DPS`
  )
  .join('\n')}

## Computed DPS builds

${computed
  .map((c) => {
    const best = c.builds
      .map(
        (b) =>
          `${b.variant ? `${b.variant}: ` : ''}${setLabel(b.sets[0].sets)} with ${weaponName(b.weapons[0].key)}`
      )
      .join('; ')
    return `- [${c.name} Optimizer](${opts.siteUrl}${c.slug}-optimizer/): best artifact sets, main stats, substats and weapons for ${c.short}'s DPS build, computed by the optimizer (best: ${best})${c.support ? `, plus what ${c.short} gives the party as a support` : ''}`
  })
  .join('\n')}

## Site

- [FAQ](${opts.siteUrl}faq/): what the optimizer does, data privacy, importing artifacts
${opts.privacyPage === false ? '' : `- [Privacy](${opts.siteUrl}privacy/): what is stored where, Google Drive sync${opts.privacyPage ? ', messages, imports' : ', links to a team, what the site counts, what the connector gets'}\n`}${opts.termsPage === false ? '' : `- [Terms](${opts.siteUrl}terms/): free, as it is. When you quote the numbers, name the site with a link\n`}- [Builds for every character](${opts.siteUrl}optimizers/): best weapon, artifacts, main stats and Energy Recharge side by side. Each character's page has their best teams and what constellations add
- [Team DPS](${opts.siteUrl}teams/): the teams above, compared
- [DPS ranking by character](${opts.siteUrl}${RANKING_PATH}): at C0, C2 and C6 and with their weapon, and which constellations add most
- [Energy Recharge calculator](${opts.siteUrl}${ENERGY_PATH}): how much each member of a team needs, and every character's usual need
- [Weapons](${opts.siteUrl}${WEAPONS_PATH}): for which characters each weapon is best, and the best ones that are not from a limited banner
- [Artifact sets](${opts.siteUrl}${ARTIFACTS_PATH}): for which characters each set is best
- [Team DPS calculator](${opts.siteUrl}${CALCULATOR_PATH}): any other team, calculated in the browser
- [Team link format](${opts.siteUrl}import-spec/): how a site or an agent links a team, with its builds and rotation, into the optimizer
- [${opts.siteName}](${opts.siteUrl}): the optimizer app
`
}

/** A tiny page at the other name that forwards to the canonical one (e.g. /anastasya-optimizer/). */
function aliasPage(opts: Options, from: string, to: Character) {
  const url = `${opts.siteUrl}${to.slug}-optimizer/`
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${esc(to.name)} Optimizer | ${esc(opts.siteName)}</title>
<link rel="canonical" href="${url}" />
<meta name="robots" content="noindex, follow" />
<meta http-equiv="refresh" content="0; url=../${to.slug}-optimizer/" />
</head>
<body><p><a href="../${to.slug}-optimizer/">${esc(to.name)} Optimizer</a> (${esc(from)})</p></body>
</html>
`
}

/**
 * The page for addresses that don't exist (GitHub Pages and Cloudflare Pages both serve 404.html;
 * without one, Cloudflare answers every unknown address with the app's home page). Served at any
 * path, so its links are root-relative.
 */
function notFoundPage(opts: Options) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Page not found | ${esc(opts.siteName)}</title>
<meta name="robots" content="noindex" />
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0e1020;color:#ece5d8;font:16px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif}main{max-width:34rem;padding:2rem}h1{font:600 2.2rem "Iowan Old Style",Palatino,Georgia,serif;margin:0 0 .5rem}a{color:#ece5d8;text-decoration-color:rgba(236,229,216,.35);text-underline-offset:3px}</style>
</head>
<body><main>
<h1>Page not found</h1>
<p>There's no page at this address. Open <a href="/">${esc(opts.siteName)}</a>, or see the <a href="/optimizers/">character optimizers</a>.</p>
</main>
${opts.bodyEndHtml ?? ''}
</body>
</html>
`
}

export function seoPagesPlugin(opts: Options): Plugin {
  return {
    name: 'seo-pages',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: (html) => {
        const page = isPublic(opts)
          ? html.replace('<head>', (head) => `${head}\n    ${LEAVE_WWW}`)
          : html
        // juanlab: no versions in other languages to link to
        return opts.languagePages === false
          ? page
          : linkLanguages(page, opts, publicUrl(opts))
      },
    },
    // (after Vite's own, which puts the built index.html in the bundle)
    generateBundle: {
      order: 'post',
      handler(_output, bundle) {
        const buildsFile = resolve(__dirname, 'seo-builds.json')
        const builds: Builds = existsSync(buildsFile)
          ? JSON.parse(readFileSync(buildsFile, 'utf8'))
          : { generated: '', characters: {} }
        const chars = loadCharacters(builds, opts)
        const teams = loadTeams(chars, opts)
        const emit = (fileName: string, source: string | Uint8Array) =>
          this.emitFile({ type: 'asset', fileName, source })
        for (const c of chars)
          emit(
            `${optimizerPath(c)}index.html`,
            characterPage(opts, c, chars, builds.generated, teams)
          )
        for (const [key, alias] of Object.entries(ALIASES)) {
          const c = chars.find((x) => x.key === key)
          const other = slugify(key)
          if (c && other !== alias.slug)
            emit(`${other}-optimizer/index.html`, aliasPage(opts, key, c))
        }
        const siteCharacters = chars.map(siteCharacter)
        const calculator = calculatorFiles(opts, chars, teams, bundle)
        // juanlab: with languagePages false the pages of numbers are in English only
        const languages = [
          ENGLISH,
          ...(opts.languagePages === false
            ? []
            : otherLanguages(siteCharacters)),
        ]
        for (const language of languages)
          for (const [path, html] of Object.entries(
            numberPages(opts, teams, siteCharacters, calculator, language)
          ))
            emit(`${language.folder}${path}index.html`, html)
        for (const team of teams.teams)
          emit(
            `${teamPath(team)}index.html`,
            teamPage(opts, teams, team, siteCharacters)
          )
        for (const [file, text] of Object.entries({
          ...dataFiles(opts, teams),
          ...factFiles(
            teams,
            siteCharacters,
            calculator.data,
            engineIn(bundle)
          ),
        }))
          emit(file, text)
        const downloads = readDownloads()
        if (opts.agentsPage !== false)
          emit('mcp/index.html', agentsPage(opts, teams, downloads))
        if (downloads && opts.agentsPage !== false)
          for (const [file, source] of Object.entries(
            downloadFiles(opts, downloads)
          ))
            emit(file, source)
        emit('faq/index.html', faqPage(opts, chars, teams))
        if (opts.privacyPage !== false)
          emit('privacy/index.html', (opts.privacyPage ?? privacyPage)(opts))
        if (opts.termsPage !== false) emit('terms/index.html', termsPage(opts))
        emit('llms.txt', llmsTxt(opts, chars, teams))
        emit('404.html', notFoundPage(opts))
        const home = bundle['index.html']
        if (home?.type !== 'asset')
          throw new Error(
            '[seo-pages] the built index.html is not in the bundle'
          )
        const html =
          typeof home.source === 'string'
            ? home.source
            : new TextDecoder().decode(home.source)
        if (opts.languagePages !== false)
          for (const [file, text] of landingPages(html, opts)) emit(file, text)
        // indexed pages only; tools/site/seo-publish.mjs sets each lastmod from real changes
        const today = new Date().toISOString().slice(0, 10)
        const urls = isPublic(opts)
          ? [
              ...languages.flatMap(({ folder }) =>
                PAGES.map((path) => folder + path)
              ),
              ...(opts.agentsPage === false ? [] : ['mcp/']),
              'import-spec/',
              'faq/',
              ...(opts.privacyPage === false ? [] : ['privacy/']),
              ...(opts.termsPage === false ? [] : ['terms/']),
              ...chars
                .filter((c) => isWorthIndexing(c, teams))
                .map(optimizerPath),
              ...teams.teams.map(teamPath),
            ]
          : []
        emit(
          'sitemap.xml',
          `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) =>
      `  <url><loc>${opts.siteUrl}${u}</loc><lastmod>${today}</lastmod></url>`
  )
  .join('\n')}
</urlset>
`
        )
        emit(
          'robots.txt',
          // (search engines, AI answers and AI training may all use it: https://contentsignals.org)
          `User-agent: *\nContent-Signal: search=yes, ai-input=yes, ai-train=yes\nAllow: /\n${isPublic(opts) ? `\nSitemap: ${opts.siteUrl}sitemap.xml\n` : ''}`
        )
      },
    },
  }
}
