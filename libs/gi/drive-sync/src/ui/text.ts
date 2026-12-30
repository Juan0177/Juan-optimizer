import { dateLocale } from '@genshin-optimizer/gi/i18n'
import type { TFunction } from 'i18next'
import type { About } from '../versions'

export function whenText(at: number, language: string) {
  const date = new Date(at)
  const isToday = date.toDateString() === new Date().toDateString()
  return date.toLocaleString(dateLocale(language), {
    ...(!isToday && { dateStyle: 'medium' }),
    timeStyle: 'short',
  })
}

export function countsText(
  t: TFunction<'settings'>,
  { characters, artifacts, weapons, teams }: About['counts']
) {
  return t('driveSync.counts', {
    defaultValue:
      '{{characters}} characters, {{artifacts}} artifacts, {{weapons}} weapons, {{teams}} teams',
    characters: characters.toLocaleString(),
    artifacts: artifacts.toLocaleString(),
    weapons: weapons.toLocaleString(),
    teams: teams.toLocaleString(),
  })
}
