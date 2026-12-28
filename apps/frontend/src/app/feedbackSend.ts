import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { currentRelease, ENKA_PROXY } from '@genshin-optimizer/gi/ui'
import { countUse } from '@genshin-optimizer/gi/usage'
import type { FeedbackCrash, pageView } from './feedbackContext'
import { feedbackContext } from './feedbackContext'
import { currentBuild } from './updateCheck'

/**
 * juanlab: from Stellar Optimizer's feedback, which went to its own server. Here messages go to
 * JuanLab's Worker (JuanLab: tools/enka-proxy/worker.js, path /feedback), which opens a public
 * GitHub issue (Juan0177/Juan-optimizer: kind, message, page, version) and sends everything to
 * Discord (contact, screenshots and details too, which stay private). No copy of the sender's data
 * is sent (Stellar's `data`): only the page's and team's details, when asked.
 */
const FEEDBACK_URL = `${ENKA_PROXY}feedback`

export type FeedbackKind = 'bug' | 'idea' | 'other'

export interface FeedbackPost {
  kind: FeedbackKind
  message: string
  contact?: string
  /** Screenshots, as data URLs made small on the page */
  images?: string[]
  /** With the page's details (juanlab: no copy of the sender's data) */
  details: boolean
  database: ArtCharDatabase
  pathname: string
  language?: string
  gender?: string
  /** What was open on the page before the feedback panel opened */
  view?: ReturnType<typeof pageView>
  crash?: FeedbackCrash
}

/**
 * Sends a message (with its details when asked): how it went, and the GitHub issue it became
 * (juanlab)
 */
export async function sendFeedback(
  post: FeedbackPost
): Promise<{ status: 'sent' | 'limited' | 'error'; issue?: string }> {
  const { database, pathname, details } = post
  const context = details
    ? await feedbackContext(database, pathname, {
        language: post.language,
        gender: post.gender,
        view: post.view,
        crash: post.crash,
      }).catch((e) => ({
        contextError: String((e as Error)?.message ?? e),
      }))
    : undefined
  try {
    const response = await fetch(FEEDBACK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: post.kind,
        message: post.message,
        contact: post.contact,
        page: pathname,
        version: currentRelease.version,
        build: currentBuild,
        site: globalThis.location?.host,
        images: post.images ?? [],
        // (what the page shows and how it is set up, for finding the problem)
        context,
        crash: post.crash ? true : undefined,
        // (left empty: a field only bots fill in)
        website: '',
      }),
    })
    if (response.status === 429) return { status: 'limited' }
    if (!response.ok) return { status: 'error' }
    countUse(post.crash ? 'crash-report' : 'feedback-sent')
    const sent = (await response.json().catch(() => ({}))) as {
      issue?: string
    }
    return { status: 'sent', issue: sent.issue }
  } catch {
    return { status: 'error' }
  }
}
