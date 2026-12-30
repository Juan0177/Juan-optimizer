/** What the sign-in (tools/drive-worker) says as it sends the browser back here */
export interface SignInAnswer {
  grant?: string
  problem?: 'denied' | 'scope' | 'expired' | 'failed'
}

const PROBLEMS = ['denied', 'scope', 'expired', 'failed'] as const
let answer: SignInAnswer | undefined

/** Takes the answer out of the address, before anything else reads or keeps that */
export function readSignInAnswer() {
  const { hash, pathname, search } = window.location
  const [route, query] = hash.split('?')
  if (route !== '#/setting' || !query) return
  const params = new URLSearchParams(query)
  const grant = params.get('drive')
  const problem = params.get('drive-error')
  if (!grant && !problem) return
  answer = grant
    ? { grant }
    : { problem: PROBLEMS.find((known) => known === problem) ?? 'failed' }
  window.history.replaceState(null, '', `${pathname}${search}${route}`)
}

export const hasSignInAnswer = () => answer !== undefined
/** The answer read, once */
export function takeSignInAnswer(): SignInAnswer | undefined {
  const taken = answer
  answer = undefined
  return taken
}
