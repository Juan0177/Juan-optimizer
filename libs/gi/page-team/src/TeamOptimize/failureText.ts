import type {
  TeamOptPoolChange,
  TeamOptShortfall,
} from '@genshin-optimizer/engine/optimizers/team'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import {
  allCharacterKeys,
  allWeaponKeys,
  charKeyToLocGenderedCharKey,
} from '@genshin-optimizer/gi/consts'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { simText } from '@genshin-optimizer/gi/i18n'
import { KeyMap } from '@genshin-optimizer/gi/keymap'
import type { RunFailure } from '@genshin-optimizer/gi/rotation-search'
import type { TFunction } from 'i18next'
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { listOf } from './SlotsUnfilled'

const NAMESPACES = ['page_team', 'charNames_gen', 'weaponNames_gen', 'simText']

/** What stopped it, in a few words */
export const failureTitle = (failure: RunFailure, t: TFunction): string => {
  switch (failure.type) {
    case 'slots':
      return t('teamOpt.problem.slots', 'Not enough artifacts for the team')
    case 'sets':
      return t('teamOpt.problem.sets', 'The allowed sets can’t be worn')
    case 'requirements':
      return t('teamOpt.problem.requirements', 'A minimum is out of reach')
    case 'settings':
      return t('teamOpt.problem.settings', 'A setting needs a change')
    case 'unplayable':
      return failure.isWritten
        ? t('teamOpt.problem.unplayable', 'This rotation can’t be played')
        : t('teamOpt.problem.noRotation', 'No rotation to start from')
    case 'broken':
      switch (failure.why) {
        case 'load':
          return t('teamOpt.problem.load', 'Part of the site didn’t load')
        case 'memory':
          return t('teamOpt.problem.memory', 'Your browser ran out of memory')
        default:
          return t('teamOpt.problem.other', 'Something went wrong on our side')
      }
  }
}

/** …why, and what to do about it, where that says all of it */
export const failureAdvice = (failure: RunFailure, t: TFunction) => {
  if (failure.type === 'unplayable')
    return failure.isWritten
      ? t(
          'teamOpt.problem.unplayableWhy',
          'None of its actions could be played. See the warnings below the rotation for what to correct.'
        )
      : t(
          'teamOpt.problem.noRotationWhy',
          'The search couldn’t work out a first rotation for this team. Write one yourself, then search again.'
        )
  if (failure.type !== 'broken') return undefined
  switch (failure.why) {
    case 'load':
      return t(
        'teamOpt.problem.loadWhy',
        'The connection dropped, or the site was updated since you opened it. Reload the page: your teams and settings are saved.'
      )
    case 'memory':
      return t(
        'teamOpt.problem.memoryWhy',
        'Close other tabs or programs, then try again.'
      )
    default:
      return t(
        'teamOpt.problem.otherWhy',
        'It’s not your artifacts or settings. Try again, and if it comes back, send feedback: what happened goes with it.'
      )
  }
}

/** The names of the characters and weapons a message has by key ("YumemizukiMizuki") */
export const withNames = (
  message: string,
  t: TFunction,
  gender: GenderKey
): string =>
  simText(message).replace(/\b[A-Z][A-Za-z]+\b/g, (word) =>
    (allCharacterKeys as readonly string[]).includes(word)
      ? characterName(word as CharacterKey, t, gender)
      : (allWeaponKeys as readonly string[]).includes(word)
        ? t(`weaponNames_gen:${word}`, word)
        : word
  )

export const characterName = (
  key: CharacterKey,
  t: TFunction,
  gender: GenderKey
): string => t(`charNames_gen:${charKeyToLocGenderedCharKey(key, gender)}`, key)

/** A minimum that is missed: what is reached of it and what it needs */
export const shortfallText = (
  { path, value, min }: TeamOptShortfall,
  t: TFunction
) => {
  const key = path.at(-1) ?? ''
  const format = (x: number) =>
    key.endsWith('_')
      ? `${+(x * 100).toFixed(1)}%`
      : `${+x.toFixed(Math.abs(x) >= 100 ? 0 : 1)}`
  return `${KeyMap.getStr(key) ?? key} ${t('teamOpt.result.reachesNeeds', {
    defaultValue: '{{value}}, needs {{min}}',
    value: format(value),
    min: format(min),
  })}`
}

/** A failure in one line, for places with no room for `RunProblem` */
export function useFailureText() {
  const { t, i18n } = useTranslation(NAMESPACES, { useSuspense: false })
  const { gender } = useDBMeta()
  return useCallback(
    (failure: RunFailure): string => {
      const title = failureTitle(failure, t)
      const names = (keys: string[]) =>
        listOf(
          keys.map((k) => characterName(k as CharacterKey, t, gender)),
          i18n?.language
        )
      switch (failure.type) {
        case 'settings':
          return withNames(failure.message, t, gender)
        case 'slots':
          return `${title}: ${names(Object.keys(failure.slots))}.`
        case 'sets':
          return `${title}: ${names(failure.characterKeys)}.`
        case 'requirements':
          return `${title}. ${Object.entries({
            ...failure.kept,
            ...failure.shortfalls,
          })
            .map(
              ([ck, missed]) =>
                `${characterName(ck as CharacterKey, t, gender)}: ${(missed ?? []).map((s) => shortfallText(s, t)).join(', ')}.`
            )
            .join(' ')}`
        case 'unplayable':
          return `${title}. ${failureAdvice(failure, t)}`
        case 'broken':
          return [
            `${title}.`,
            failureAdvice(failure, t),
            failure.why === 'other' && failure.detail && `(${failure.detail})`,
          ]
            .filter(Boolean)
            .join(' ')
      }
    },
    [t, i18n, gender]
  )
}

export const changeName = (
  { everyone, levelLow }: TeamOptPoolChange,
  t: TFunction
): string => {
  const level =
    levelLow === undefined
      ? undefined
      : levelLow > 0
        ? t('teamOpt.problem.fromLevel', {
            defaultValue: 'artifacts from +{{level}}',
            level: levelLow,
          })
        : t('teamOpt.problem.anyLevel', 'artifacts of any level')
  const others =
    everyone && t('teamOpt.problem.others', 'other characters’ artifacts')
  return [others, level].filter(Boolean).join(' + ')
}
