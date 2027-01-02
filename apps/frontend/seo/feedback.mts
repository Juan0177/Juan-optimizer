/**
 * The app's Feedback button (src/app/Feedback.tsx) on the static pages: in its words, and to the same
 * place (feedback.js). A link to `FEEDBACK` opens it too.
 */
import { type Language, readGameText } from './language.mts'
import { esc } from './words'

export const FEEDBACK = '#feedback'

/** …which are in its code in English */
const IN_ENGLISH = {
  button: 'Feedback',
  open: 'Send feedback or report a bug',
  title: 'Send feedback',
  close: 'Close',
  kind: 'Kind of feedback',
  bug: 'Bug',
  idea: 'Idea',
  other: 'Other',
  message: 'Message',
  otherPlaceholder: 'Your message',
  contactLabel: 'Discord name',
  contact: 'Discord name, if you would like a reply',
  send: 'Send',
  sending: 'Sending…',
  sent: 'Sent. Thank you!',
  sentNoReply: 'Every message is read.',
  error: 'Could not send. Check your connection and try again.',
  limited: 'Several sent already. Please try again in an hour.',
}
const KINDS = ['bug', 'idea', 'other'] as const

const icon = (path: string) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`
/** As in the app: FeedbackOutlined, CloseRounded and InfoOutlined */
const BUBBLE = icon(
  'M20 2H4c-1.1 0-1.99.9-1.99 2L2 22l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2m0 14H5.17l-.59.59-.58.58V4h16zm-9-4h2v2h-2zm0-6h2v4h-2z'
)
const CROSS = icon(
  'M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z'
)
const INFO = icon(
  'M11 7h2v2h-2zm0 4h2v6h-2zm1-9C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2m0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8'
)

/** At the top of what the site has calculated */
export const generatedNote = ({ html, texts }: Language, site: string) =>
  `<p class="generated">${INFO}<span>${html(texts.shell.generated, { site }, [FEEDBACK])}</span></p>`

/** The button and what it opens, at the end of a page's <body> */
export function feedbackForm(language: Language) {
  const { feedback: t = IN_ENGLISH } = readGameText<{
    feedback?: typeof IN_ENGLISH
  }>('ui', language.code)
  return `<button type="button" class="feedback" popovertarget="feedback" aria-label="${esc(t.open)}">${BUBBLE}<span>${esc(t.button)}</span></button>
<div id="feedback" popover role="dialog" aria-labelledby="feedback-title">
<form data-sending="${esc(t.sending)}" data-limited="${esc(t.limited)}" data-error="${esc(t.error)}">
<div><strong id="feedback-title">${esc(t.title)}</strong><button type="button" popovertarget="feedback" popovertargetaction="hide" aria-label="${esc(t.close)}">${CROSS}</button></div>
<div role="radiogroup" aria-label="${esc(t.kind)}">${KINDS.map((kind, i) => `<label><input type="radio" name="kind" value="${kind}"${i ? '' : ' checked'} /><span>${esc(t[kind])}</span></label>`).join('')}</div>
<textarea name="message" rows="5" minlength="3" maxlength="4000" required autofocus aria-label="${esc(t.message)}" placeholder="${esc(t.otherPlaceholder)}"></textarea>
<input name="contact" maxlength="100" aria-label="${esc(t.contactLabel)}" placeholder="${esc(t.contact)}" />
<div><span role="status"></span><button class="cta">${esc(t.send)}</button></div>
</form>
<p>${esc(t.sent)} <small>${esc(t.sentNoReply)}</small></p>
</div>`
}
