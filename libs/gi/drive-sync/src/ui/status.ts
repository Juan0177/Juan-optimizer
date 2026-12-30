import type { TFunction } from 'i18next'
import type { Shown } from '../shown'

export type StatusName =
  | 'ok'
  | 'syncing'
  | 'waiting'
  | 'questions'
  | NonNullable<Shown['problem']>

/** The one thing to say of the sync now */
export function statusOf(shown: Shown): StatusName {
  const { problem, isSyncing, questions, isWaiting, syncedAt } = shown
  if (problem === 'signin' || problem === 'gone' || problem === 'newer')
    return problem
  if (isSyncing) return 'syncing'
  if (problem && problem !== 'other') return problem
  if (questions.length) return 'questions'
  if (problem) return problem
  if (isWaiting) return 'waiting'
  return syncedAt ? 'ok' : 'syncing'
}
/** Whether the player has to do something for the sync to go on */
export const needsPlayer = (status: StatusName) =>
  ['signin', 'gone', 'newer', 'questions', 'full'].includes(status)

export function statusText(t: TFunction<'settings'>, status: StatusName) {
  switch (status) {
    case 'ok':
      return t('driveSync.status.ok', 'Up to date')
    case 'syncing':
      return t('driveSync.status.syncing', 'Syncing…')
    case 'waiting':
      return t(
        'driveSync.status.waiting',
        'Changes from another device come in once nothing is open or running here'
      )
    case 'questions':
      return t(
        'driveSync.status.questions',
        'This device and your Google Drive have different databases'
      )
    case 'offline':
      return t(
        'driveSync.status.offline',
        'No connection: your changes are saved on this device and sync later'
      )
    case 'busy':
    case 'missing':
      return t(
        'driveSync.status.busy',
        'Google Drive isn’t answering: trying again soon'
      )
    case 'full':
      return t(
        'driveSync.status.full',
        'Your Google storage is full: free up some space there to go on'
      )
    case 'signin':
      return t(
        'driveSync.status.signin',
        'Syncing has stopped: Google asks you to sign in again'
      )
    case 'gone':
      return t(
        'driveSync.status.gone',
        'The copy in your Google Drive was deleted'
      )
    case 'newer':
      return t(
        'driveSync.status.newer',
        'Another device uses a newer version of this site: reload the page to go on'
      )
    case 'other':
      return t(
        'driveSync.status.other',
        'Something went wrong: trying again soon'
      )
  }
}
