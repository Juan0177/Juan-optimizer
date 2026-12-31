import { digest } from './digest'
import { type Account, Drive, DriveError } from './drive'
import { DRIVE_WORKER, isLocal } from './juanlab'
import { kept } from './store'
import { notesKey, SLOTS } from './versions'

/*
 * Signing in with Google, through the site's Worker (tools/drive-worker): Google gives lasting access
 * only to a server that holds the app's secret. The Worker keeps nothing: Google's answer comes back
 * here sealed (`grant`), and it opens it again for whoever has the key this device made before it
 * left for Google.
 */

// juanlab: our own Worker
const WORKER = isLocal(globalThis.location?.hostname ?? '')
  ? 'http://localhost:8789/api/drive'
  : DRIVE_WORKER
/** How long the player may take at Google */
const SIGN_IN_TIME = 60 * 60_000
/** A token is asked for anew when it has less than this left */
const SPARE_TIME = 2 * 60_000

/** Leaves for Google; the player comes back to the settings page (`answer.ts`) */
export async function goToGoogle() {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  const key = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  await kept.set('pending', { key, at: Date.now() })
  const check = await digest(key)
  const query = new URLSearchParams({ site: location.origin, check })
  location.assign(`${WORKER}/start?${query}`)
}

/** Back from Google with a grant: whether it was this device that asked for it */
export async function finishSignIn(grant: string): Promise<Account> {
  const pending = await kept.get('pending')
  await kept.remove('pending')
  if (!pending || Date.now() - pending.at > SIGN_IN_TIME)
    throw new DriveError('signin', 'No sign-in was under way here')
  const auth = await renewed({ grant, key: pending.key })
  const account = await new Drive(async () => auth.token).account()
  // (what is known of an earlier connection counts only while that lasts: after it, data deleted
  // here are not to be deleted everywhere)
  if ((await kept.get('account'))?.id !== account.id)
    await kept.remove(...SLOTS.map(notesKey))
  await kept.set('account', account)
  await kept.set('auth', auth)
  return account
}

export async function accessToken(isStale = false): Promise<string> {
  const auth = await kept.get('auth')
  if (!auth) throw new DriveError('signin', 'Not signed in')
  if (!isStale && auth.token && (auth.until ?? 0) - Date.now() > SPARE_TIME)
    return auth.token
  const next = await renewed(auth)
  // (signed out meanwhile: it stays so)
  if ((await kept.get('auth'))?.grant === auth.grant)
    await kept.set('auth', next)
  return next.token
}

async function renewed({ grant, key }: { grant: string; key: string }) {
  let response: Response
  try {
    response = await fetch(`${WORKER}/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ grant, key }),
      signal: AbortSignal.timeout(30_000),
    })
  } catch (e) {
    throw new DriveError('offline', String(e))
  }
  if (!response.ok)
    throw new DriveError(
      response.status === 401
        ? 'signin'
        : response.status === 429 || response.status >= 500
          ? 'busy'
          : 'other',
      `The sign-in answered ${response.status}`
    )
  const { token, expiresIn } = (await response.json()) as {
    token: string
    expiresIn: number
  }
  return { grant, key, token, until: Date.now() + expiresIn * 1000 }
}
