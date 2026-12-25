// juanlab: three teams for Stygian Onslaught, a difficulty's name with its level
import type { StygianDifficultyKey } from '@genshin-optimizer/engine/fight'
import type { TFunction } from 'i18next'
import { levelOf } from './season'

/** `t` with the texts of `page_team` */
export const difficultyName = (
  t: TFunction,
  difficulty: StygianDifficultyKey
): string => {
  const level = levelOf(difficulty)
  return difficulty === 'fearless'
    ? t('page_team:enemy.fearless', {
        defaultValue: 'Fearless · Lv. {{level}}',
        level,
      })
    : t('page_team:enemy.dire', {
        defaultValue: 'Dire · Lv. {{level}}',
        level,
      })
}
