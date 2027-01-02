/** The buttons over a page's numbers that choose the fight they are for (settings.ts, fight.js) */
import { ENGLISH, type Language, readGameText } from './language.mts'
import type { View } from './parts.mts'
import { MODES, ROTATIONS, SKILLS, USUAL } from './settings'
import { cap, esc } from './shell.mts'
import { fill } from './texts'

/** The app's own words for them */
interface AppTexts {
  enemy: Record<string, string>
  teamOpt: { timing: Record<string, string>; versions: Record<string, string> }
}
/** …which are in its code in English */
const IN_ENGLISH: AppTexts = {
  enemy: {
    gameMode: 'Game mode',
    gameModeAbyss: 'Spiral Abyss',
    gameModeAbyssShort: 'Abyss',
    gameModeStygian: 'Stygian Onslaught',
    gameModeStygianShort: 'Stygian',
  },
  teamOpt: {
    timing: {
      firstN: 'First {{count}} rotations',
      skill: 'Player skill',
      skillPro: 'Pro',
      skillNormal: 'Normal',
      skillCasual: 'Casual',
      skillProTip:
        'Every input on its earliest frame, as theorycrafting counts it',
      skillNormalHow:
        'Practised: a few frames late where a press can come too early or cut an attack off',
      skillCasualHow:
        'Relaxed: later again, most of all going back and forth between two buttons',
    },
    versions: {
      startFull: 'Full Energy at the start',
      startEmpty: 'No Energy at the start',
    },
  },
}
/** What everyone has of it as the fight starts */
const START = { abyss: 'startFull', stygian: 'startEmpty' } as const

interface Choice {
  is: string
  name: string
  /** What it means, on its button */
  about: string
}

const wordsIn = new Map<string, AppTexts>()
function appTexts(language: Language) {
  const { code } = language
  const known =
    language === ENGLISH
      ? IN_ENGLISH
      : (wordsIn.get(code) ?? readGameText<AppTexts>('page_team', code))
  wordsIn.set(code, known)
  return known
}

export function fightButtons({ language }: View) {
  const {
    enemy,
    teamOpt: { timing, versions },
  } = appTexts(language)
  const group = (
    name: string,
    of: 'mode' | 'skill',
    choices: readonly Choice[]
  ) =>
    `<div role="group" aria-label="${esc(name)}">${choices
      .map(
        ({ is, name, about }) =>
          `<button type="button" data-${of}="${is}" aria-pressed="${USUAL.split('-').includes(is)}" title="${esc(about)}">${esc(name)}</button>`
      )
      .join('')}</div>`
  const modes = MODES.map((is) => {
    const key = `gameMode${cap(is)}`
    return { is, name: enemy[`${key}Short`]!, about: enemy[key]! }
  })
  const skills = SKILLS.map((is) => {
    const key = `skill${cap(is)}`
    return {
      is,
      name: timing[key]!,
      about: timing[is === 'pro' ? `${key}Tip` : `${key}How`]!,
    }
  })
  return `<div class="fights">
${group(enemy['gameMode']!, 'mode', modes)}
${group(timing['skill']!, 'skill', skills)}
<p>${esc(fill(timing['firstN']!, { count: ROTATIONS }))} · ${MODES.map((mode, i) => `<span data-in="${mode}"${i ? ' hidden' : ''}>${esc(versions[START[mode]]!)}</span>`).join('')}</p>
</div>`
}
