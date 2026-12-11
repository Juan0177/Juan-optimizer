/**
 * Lightweight startup log for feedback messages: keeps the last errors and clicks, and snapshots
 * what is currently open on the page when the Feedback button is pressed. Kept dependency-free so
 * the full feedback panel and debug context builder load only when a user actually opens Feedback.
 */

/** The last errors the app hit (window errors, unhandled rejections, console.error) */
export const recentErrors: { at: string; message: string; stack?: string }[] =
  []
const RECENT = 25
/** The last steps taken: pages opened and things clicked, oldest first */
export const recentSteps: { at: string; step: string }[] = []
const STEPS = 40
/** The most of the page's text a message carries */
const PAGE_TEXT = 12_000

const stackOf = (value: unknown) => {
  const stack =
    value instanceof Error
      ? value.stack
      : typeof (value as { componentStack?: unknown })?.componentStack ===
          'string'
        ? (value as { componentStack: string }).componentStack
        : undefined
  return stack?.trim().split('\n').slice(0, 14).join('\n').slice(0, 1600)
}
const note = (message: string, stack?: string) => {
  recentErrors.push({
    at: new Date().toISOString(),
    message: message.slice(0, 400),
    stack,
  })
  if (recentErrors.length > RECENT) recentErrors.shift()
}
const step = (text: string) => {
  recentSteps.push({ at: new Date().toISOString(), step: text.slice(0, 200) })
  if (recentSteps.length > STEPS) recentSteps.shift()
}

export const oneLine = (text: string | null | undefined, max = 60) =>
  (text ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
/** An element's name as a screen reader says it (its label, else its text) */
function nameOf(el: Element) {
  const labelledBy = el.getAttribute('aria-labelledby')?.split(' ')[0]
  const input = el instanceof HTMLInputElement ? el : undefined
  return oneLine(
    el.getAttribute('aria-label') ||
      (labelledBy && document.getElementById(labelledBy)?.textContent) ||
      (input && (input.labels?.[0]?.textContent || input.placeholder)) ||
      el.getAttribute('title') ||
      el.textContent
  )
}
/** A window's name: its label, else its title or first heading (none when it has neither) */
const windowName = (el: Element) =>
  el.hasAttribute('aria-label') || el.hasAttribute('aria-labelledby')
    ? oneLine(nameOf(el), 50)
    : oneLine(
        el.querySelector(
          'h1,h2,h3,h4,h5,h6,.MuiDialogTitle-root,.MuiCardHeader-title'
        )?.textContent,
        50
      )
const shown = (el: Element) =>
  el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'

/** An object, unless it has nothing set (left out then) */
export function nonEmpty<T extends object>(obj: T | undefined) {
  return obj &&
    Object.values(obj).some((v) =>
      v && typeof v === 'object' ? Object.keys(v).length : v !== undefined
    )
    ? obj
    : undefined
}

const CLICKABLE =
  'button,a[href],summary,label,select,input,[role="button"],[role="tab"],[role="menuitem"],[role="option"],[role="checkbox"],[role="switch"],[role="radio"],[role="link"],[role="slider"]'
const route = () =>
  globalThis.location?.hash.slice(1).replace(/\?.*$/, '') || '/'

let installed = false
/** Starts keeping the last errors and steps (once) */
export function installFeedbackLog() {
  if (installed || typeof window === 'undefined') return
  installed = true
  window.addEventListener('error', (e) =>
    note(
      `${e.message} (${e.filename?.split('/').pop()}:${e.lineno}:${e.colno})`,
      stackOf(e.error)
    )
  )
  window.addEventListener('unhandledrejection', (e) =>
    note(
      `Unhandled: ${String((e.reason as Error)?.message ?? e.reason)}`,
      stackOf(e.reason)
    )
  )
  const original = console.error
  console.error = (...args: unknown[]) => {
    try {
      note(
        args
          .map((a) =>
            a instanceof Error
              ? `${a.message}`
              : typeof a === 'string'
                ? a
                : typeof (a as { componentStack?: unknown })?.componentStack ===
                    'string'
                  ? '(components in the stack)'
                  : JSON.stringify(a)?.slice(0, 200)
          )
          .join(' '),
        args.map(stackOf).find(Boolean)
      )
    } catch {
      // (an error that cannot be shown: skipped)
    }
    original.apply(console, args)
  }
  step(`page ${route()}`)
  window.addEventListener('hashchange', () => step(`page ${route()}`))
  document.addEventListener(
    'click',
    (e) => {
      const el =
        e.target instanceof Element ? e.target.closest(CLICKABLE) : null
      if (!el || el.closest('[data-feedback-panel]')) return
      const role =
        el.getAttribute('role') ??
        (el instanceof HTMLInputElement ? el.type : el.tagName.toLowerCase())
      const input = el instanceof HTMLInputElement ? el : undefined
      const state =
        input && (input.type === 'checkbox' || input.type === 'radio')
          ? input.checked
            ? ' (on)'
            : ' (off)'
          : ''
      const dialog = el.closest('[role="dialog"],[role="alertdialog"]')
      const where = dialog && dialog !== el ? windowName(dialog) : ''
      step(
        `click ${role} “${nameOf(el)}”${state}${where ? ` in “${where}”` : dialog ? ' in a window' : ''}`
      )
    },
    true
  )
}

/** What is open on the page as the sender sees it: its windows, chosen tabs and switches */
export function pageView() {
  if (typeof document === 'undefined') return undefined
  const all = (selector: string) =>
    [...document.querySelectorAll(selector)].filter(
      (el) => shown(el) && !el.closest('[data-feedback-panel]')
    )
  const names = (els: Element[], max: number) =>
    [...new Set(els.map(nameOf).filter(Boolean))].slice(0, max)
  const switches = all(
    'input[type="checkbox"]:checked,[role="switch"][aria-checked="true"]'
  )
  return nonEmpty({
    windows: [
      ...new Set(
        all('[role="dialog"],[role="alertdialog"]').map(
          (el) => windowName(el) || 'a window'
        )
      ),
    ],
    tabs: names(all('[role="tab"][aria-selected="true"]'), 20),
    pressed: names(all('[aria-pressed="true"]'), 30),
    on: names(switches, 30),
    scroll: Math.round(globalThis.scrollY) || undefined,
    // (the page's words and figures as shown: its results, progress and notices)
    text: document.body.innerText
      .split('\n')
      .map((line) => line.replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .join(' · ')
      .slice(0, PAGE_TEXT),
  })
}
