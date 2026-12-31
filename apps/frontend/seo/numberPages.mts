/** The pages of numbers that are in every language */
import { type CalculatorFiles, calculatorPage } from './calculator.mts'
import { artifactsPage, weaponsPage } from './gear.mts'
import { hubPage } from './hub.mts'
import type { Language } from './language.mts'
import { energyPage, rankingPage } from './rankings.mts'
import {
  ARTIFACTS_PATH,
  BUILDS_PATH,
  CALCULATOR_PATH,
  ENERGY_PATH,
  type Options,
  RANKING_PATH,
  TEAMS_PATH,
  WEAPONS_PATH,
} from './shell.mts'
import { teamsPage } from './teamPages.mts'
import type { SiteCharacter, Teams } from './teams.mts'

/** By path, without the language's folder */
export function numberPages(
  opts: Options,
  teams: Teams,
  characters: SiteCharacter[],
  calculator: CalculatorFiles,
  language: Language
): Record<string, string> {
  const args = [opts, teams, characters] as const
  return {
    [BUILDS_PATH]: hubPage(...args, language),
    [TEAMS_PATH]: teamsPage(...args, language),
    [CALCULATOR_PATH]: calculatorPage(opts, teams, calculator, language),
    [RANKING_PATH]: rankingPage(...args, language),
    [ENERGY_PATH]: energyPage(...args, calculator, language),
    [WEAPONS_PATH]: weaponsPage(...args, language),
    [ARTIFACTS_PATH]: artifactsPage(...args, language),
  }
}
