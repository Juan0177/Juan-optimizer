/** The pages of numbers that are in every language */
import { type CalculatorFiles, calculatorPage } from './calculator.mts'
import { energyPage } from './energy.mts'
import { artifactsPage, weaponsPage } from './gear.mts'
import { hubPage } from './hub.mts'
import type { Language } from './language.mts'
import type { Site } from './parts.mts'
import { rankingPage } from './rankings.mts'
import {
  ARTIFACTS_PATH,
  CALCULATOR_PATH,
  ENERGY_PATH,
  GUIDES_PATH,
  RANKING_PATH,
  TEAMS_PATH,
  WEAPONS_PATH,
} from './shell.mts'
import type { SwitchedPage } from './switched.mts'
import { teamsPage } from './teamPages.mts'

/** By path, without the language's folder */
export const numberPages = (
  site: Site,
  calculator: CalculatorFiles,
  language: Language
): Record<string, Partial<SwitchedPage> & { html: string }> => ({
  [GUIDES_PATH]: { html: hubPage(site, language) },
  [TEAMS_PATH]: teamsPage(site, language),
  [CALCULATOR_PATH]: calculatorPage(site, calculator, language),
  [RANKING_PATH]: rankingPage(site, language),
  [ENERGY_PATH]: energyPage(site, calculator, language),
  [WEAPONS_PATH]: weaponsPage(site, language),
  [ARTIFACTS_PATH]: artifactsPage(site, language),
})
