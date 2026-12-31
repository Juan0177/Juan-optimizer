/** Where the site's pages are, from its root */
export const TEAMS_PATH = 'teams/'
export const BUILDS_PATH = 'optimizers/'
export const CALCULATOR_PATH = 'genshin-dps-calculator/'
export const RANKING_PATH = 'genshin-dps-ranking/'
export const ENERGY_PATH = 'genshin-energy-recharge/'
export const WEAPONS_PATH = 'genshin-weapons/'
export const ARTIFACTS_PATH = 'genshin-artifact-sets/'

/** Those in every language, as the home page is */
export const NUMBER_PATHS: readonly string[] = [
  BUILDS_PATH,
  TEAMS_PATH,
  RANKING_PATH,
  WEAPONS_PATH,
  ARTIFACTS_PATH,
  ENERGY_PATH,
  CALCULATOR_PATH,
]
/** Where a language's pages are, from the site's root. `lang`: as in their HTML */
export const folderOf = (lang: string) =>
  lang === 'en' ? '' : `${lang.toLowerCase()}/`
