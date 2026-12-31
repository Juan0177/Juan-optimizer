import type { EnkaShowcase } from '@genshin-optimizer/gi/good'
import type { TFunction } from 'i18next'
import { ENKA_PROXY } from '../juanlab/enkaToGood'

const uidKey = 'GOEnkaUid'
// juanlab: our own Worker, never Stellar Optimizer's (it would get the UID, and answers only its sites)
const production = ENKA_PROXY
const development = 'http://127.0.0.1:8788/enka/'
const uidPattern = /^[1-9]\d{8,9}$/
/** juanlab: our Worker passes on Enka's own statuses */
const errorOf: Record<number, string> = {
  400: 'wrong_uid',
  404: 'not_found',
  424: 'maintenance',
  429: 'busy',
}

export function readEnkaUid() {
  try {
    return globalThis.localStorage?.getItem(uidKey) ?? ''
  } catch {
    return ''
  }
}

/** The Worker shares Enka's TTL cache between the two import entry points. */
export async function fetchEnkaShowcase(
  rawUid: string,
  signal?: AbortSignal
): Promise<{ showcase: EnkaShowcase } | { error: string }> {
  const uid = rawUid.trim()
  if (!uidPattern.test(uid)) return { error: 'wrong_uid' }
  try {
    const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(
      globalThis.location?.host ?? ''
    )
    const response = local
      ? await fetch(development + uid, { signal }).catch((error) => {
          if (signal?.aborted) throw error
          return fetch(production + uid, { signal })
        })
      : await fetch(production + uid, { signal })
    const body = (await response.json().catch(() => ({}))) as
      | (EnkaShowcase & { error?: string })
      | null
    if (!response.ok)
      return {
        error: errorOf[response.status] ?? 'upstream_fail',
      }
    if (!Array.isArray(body?.avatarInfoList) || !body.avatarInfoList.length)
      return { error: 'empty' }
    try {
      globalThis.localStorage?.setItem(uidKey, uid)
    } catch {
      // A private window can still import without remembering the UID.
    }
    return { showcase: body }
  } catch {
    return { error: 'upstream_fail' }
  }
}

export function enkaErrorMessage(t: TFunction<'ui'>, error: string) {
  switch (error) {
    case 'wrong_uid':
      return t(
        'enka.error.wrongUid',
        'Enter the 9- or 10-digit UID shown in the game.'
      )
    case 'not_found':
      return t('enka.error.notFound', 'No player has this UID.')
    case 'profile_unavailable':
      return t(
        'enka.error.unavailable',
        'The game is not sharing this profile right now. Try again later.'
      )
    case 'maintenance':
      return t(
        'enka.error.maintenance',
        'Genshin Impact is under maintenance. Try again once it is over.'
      )
    case 'busy':
      return t(
        'enka.error.busy',
        'Too many requests right now. Try again in a minute.'
      )
    case 'empty':
      return t(
        'enka.error.empty',
        'Add a character to the Character Showcase and turn on Show Character Details, then try again in a few minutes.'
      )
    case 'unknown':
      return t(
        'enka.error.unknown',
        'The characters on this showcase are not in Juan-optimizer yet.'
      )
    default:
      return t(
        'enka.error.fail',
        'Enka.Network could not be reached. Try again in a moment.'
      )
  }
}
