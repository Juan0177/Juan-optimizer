import type { RotationMember } from '@genshin-optimizer/engine/sim'
import type { Team } from '@genshin-optimizer/gi/db'
import {
  firstPlayed,
  rotationTurns,
} from '@genshin-optimizer/gi/rotation-search'
import type { CardOpener } from '@genshin-optimizer/gi/share-picture'
import type { TFunction } from 'i18next'
/** A rotation's first one, with its label in the player's language */
export function shownFirst(
  text: string,
  opener: string,
  names: readonly RotationMember[],
  t: TFunction
) {
  const first = firstPlayed(text, opener, names)
  return (
    first && {
      label: first.isSetup
        ? t('page_team:teamOpt.search.firstSetup', 'Setup')
        : t('page_team:teamOpt.search.firstRotation', 'First rotation'),
      text: first.text,
    }
  )
}

export interface ShownRotation {
  turns: string[]
  /** Absent: the fight starts with the rotation itself */
  opener?: CardOpener
}

/**
 * A tab's written rotation and its first one as turns, a member written by its key ("TravelerCryo")
 * by its name; none when the tab plays the attacks entered
 */
export function shownRotation(
  document: NonNullable<Team['rotationDocuments']>['kqm'],
  names: readonly RotationMember[],
  t: TFunction
): ShownRotation {
  if (!document || document.UseAttacks === '1') return { turns: [] }
  const { Text: text = '', Opener: opener = '' } = document
  const turnsOf = (written: string) =>
    rotationTurns(written).map((turn) =>
      names.reduce(
        (line, { characterKey, name }) =>
          line.replace(new RegExp(`\\b${characterKey}\\b`, 'g'), name),
        turn
      )
    )
  const first = shownFirst(text, opener, names, t)
  return {
    turns: turnsOf(text),
    ...(first && {
      opener: { label: first.label, turns: turnsOf(first.text) },
    }),
  }
}
