/**
 * The fights the numbers are calculated for: where a team fights, and how well it is played. A page
 * has the numbers of the first one in it, those of the others are in a file beside it (switched.mts).
 */
export const MODES = ['abyss', 'stygian'] as const
/** Of the player, as the app has them (playerSkill.ts) */
export const SKILLS = ['pro', 'normal', 'casual'] as const
export type Mode = (typeof MODES)[number]
export type Skill = (typeof SKILLS)[number]
export type Setting = `${Mode}-${Skill}`

export const settingOf = (mode: Mode, skill: Skill): Setting =>
  `${mode}-${skill}`
export const SETTINGS = MODES.flatMap((mode) =>
  SKILLS.map((skill) => settingOf(mode, skill))
)
export const USUAL = settingOf('abyss', 'pro')
export const isSetting = (text: unknown): text is Setting =>
  SETTINGS.includes(text as Setting)

/** Where a page's address, and the browser, keep the one chosen (fight.js) */
export const FIGHT_PARAM = 'fight'

/** The DPS is that of these, from the start of the fight */
export const ROTATIONS = 6

/** As the calculation asks for it: in Stygian Onslaught a first rotation of its own counts too */
export function fightOf(setting: Setting) {
  const [mode, playerSkill] = setting.split('-') as [Mode, Skill]
  return {
    mode,
    rotationsCounted: ROTATIONS,
    ...(mode === 'stygian' && { openerCounted: true }),
    playerSkill,
  }
}
