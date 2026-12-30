import { followAppBusy, isAppBusy } from '@genshin-optimizer/gi/ui'

/*
 * Whether the player is in the middle of something here: another device's changes come in after it.
 */

/** Nothing changes under a click or a scroll */
const QUIET = 1500
/** A field left with what was typed in it is no longer being typed in */
const TYPING = 30_000

let lastInput = Number.NEGATIVE_INFINITY
let isPressed = false

/** Follows what the player does on the page; the returned function stops it */
export function followInput(): () => void {
  const onInput = () => {
    lastInput = performance.now()
  }
  const onPress = () => {
    isPressed = true
    onInput()
  }
  const onRelease = () => {
    isPressed = false
    onInput()
  }
  const events: [string, () => void][] = [
    ['pointerdown', onPress],
    ['pointerup', onRelease],
    ['pointercancel', onRelease],
    ['keydown', onInput],
    ['wheel', onInput],
    ['touchmove', onInput],
  ]
  const options = { capture: true, passive: true }
  for (const [name, act] of events) window.addEventListener(name, act, options)
  return () => {
    for (const [name, act] of events)
      window.removeEventListener(name, act, options)
    isPressed = false
  }
}

/** Whether the player did something on this page in the last `ms` */
export const wasUsed = (ms: number) => performance.now() - lastInput < ms

function isTyping() {
  const at = document.activeElement
  return (
    (at instanceof HTMLTextAreaElement ||
      (at instanceof HTMLInputElement &&
        !/^(button|checkbox|radio|range|submit)$/.test(at.type)) ||
      (at instanceof HTMLElement && at.isContentEditable)) &&
    wasUsed(TYPING)
  )
}

/** (dialogs and menus; one kept in the page while closed is hidden from screen readers) */
const isAnythingOpen = () =>
  !!document.querySelector('.MuiModal-root:not([aria-hidden="true"])')

/**
 * `isAsked`: the player asked for it just now, so only a run (which has the databases it started
 * with) and a page out of sight are waited for
 */
export function isFree(isAsked: boolean): boolean {
  if (document.visibilityState !== 'visible' || isAppBusy()) return false
  return (
    isAsked ||
    (!isPressed && !wasUsed(QUIET) && !isTyping() && !isAnythingOpen())
  )
}

/** Held by each tab with a run, as long as that goes on */
const RUN = 'stellar-run'
/** (a page that loads is busy too, but only for a moment) */
const RUN_AFTER = 500

/**
 * Tells the site's other tabs of a run in this one: it saves what it finds with the databases it
 * started with, so none may be changed under it. The returned function stops it
 */
export function followRuns(): () => void {
  if (!navigator.locks) return () => undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let end: (() => void) | undefined
  const stop = () => {
    clearTimeout(timer)
    timer = undefined
    end?.()
    end = undefined
  }
  const begin = () => {
    const run = new Promise<void>((resolve) => {
      end = resolve
    })
    navigator.locks
      .request(RUN, { mode: 'shared' }, () => run)
      .catch(() => undefined)
  }
  const onChange = () => {
    if (!isAppBusy()) stop()
    else if (!timer) timer = setTimeout(begin, RUN_AFTER)
  }
  onChange()
  const stopFollowing = followAppBusy(onChange)
  return () => {
    stopFollowing()
    stop()
  }
}

/** Whether another tab of the site has a run (this one's own is known: `isFree`) */
export async function isRunElsewhere(): Promise<boolean> {
  if (isAppBusy()) return false
  const { held = [] } = await navigator.locks
    .query()
    .catch((): LockManagerSnapshot => ({}))
  return held.some(({ name }) => name === RUN)
}
