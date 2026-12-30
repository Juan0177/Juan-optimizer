/** Google's sign-in (https://developers.google.com/identity/protocols/oauth2/web-server) */

export interface GoogleEnv {
  GOOGLE_CLIENT_ID: string
  GOOGLE_CLIENT_SECRET: string
  /** Stand-ins for Google's own addresses, in tests */
  GOOGLE_AUTH_URL?: string
  GOOGLE_TOKEN_URL?: string
}

/** The app's own hidden folder in the player's Drive, and nothing else in it */
const SCOPE = 'https://www.googleapis.com/auth/drive.appdata'
const TIMEOUT = 20_000

interface Tokens {
  access_token?: string
  refresh_token?: string
  expires_in?: number
  scope?: string
  error?: string
}

export function signInUrl(
  env: GoogleEnv,
  redirect: string,
  state: string
): string {
  const query = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: redirect,
    response_type: 'code',
    scope: SCOPE,
    access_type: 'offline',
    // (without it Google gives a refresh token only the first time)
    prompt: 'consent',
    state,
  })
  return `${env.GOOGLE_AUTH_URL ?? 'https://accounts.google.com/o/oauth2/v2/auth'}?${query}`
}

async function tokens(
  env: GoogleEnv,
  asked: Record<string, string>
): Promise<Tokens> {
  try {
    const response = await fetch(
      env.GOOGLE_TOKEN_URL ?? 'https://oauth2.googleapis.com/token',
      {
        method: 'POST',
        body: new URLSearchParams({
          client_id: env.GOOGLE_CLIENT_ID,
          client_secret: env.GOOGLE_CLIENT_SECRET,
          ...asked,
        }),
        signal: AbortSignal.timeout(TIMEOUT),
      }
    )
    const answer: Tokens = await response.json()
    return response.ok ? answer : { error: answer.error ?? 'unknown' }
  } catch {
    return { error: 'unreachable' }
  }
}

/** The lasting access that a finished sign-in gives, or why it gives none */
export async function refreshTokenFor(
  env: GoogleEnv,
  redirect: string,
  code: string
): Promise<{ refresh: string } | { problem: 'scope' | 'failed' }> {
  const answer = await tokens(env, {
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirect,
  })
  if (!answer.refresh_token) return { problem: 'failed' }
  // (each permission has its own box to tick)
  return answer.scope?.split(' ').includes(SCOPE)
    ? { refresh: answer.refresh_token }
    : { problem: 'scope' }
}

/** An access token for the next hour, or whether the access has ended */
export async function accessTokenFor(
  env: GoogleEnv,
  refresh: string
): Promise<{ token: string; expiresIn: number } | { hasEnded: boolean }> {
  const answer = await tokens(env, {
    grant_type: 'refresh_token',
    refresh_token: refresh,
  })
  return answer.access_token
    ? { token: answer.access_token, expiresIn: answer.expires_in ?? 3600 }
    : { hasEnded: answer.error === 'invalid_grant' }
}
