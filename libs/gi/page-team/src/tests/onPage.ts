import { fireEvent, screen } from '@testing-library/react'

/** The page's text, one space for each gap */
export const text = (of: Element = document.body) =>
  (of.textContent ?? '').replace(/\s+/g, ' ')
/** (by role is slow on a page this large) */
export const control = (
  name: string | RegExp,
  within: Element = document.body
) =>
  [
    ...within.querySelectorAll<HTMLElement>(
      'button, a, input, [role="button"], [role="menuitem"], [role="option"]'
    ),
  ].find((el) => {
    const by = el.getAttribute('aria-labelledby')
    const label = by
      ? by
          .split(' ')
          .map((id) => document.getElementById(id)?.textContent)
          .join(' ')
      : (el.getAttribute('aria-label') ??
        // (inputs only: jsdom goes through the whole page for it)
        (el instanceof HTMLInputElement
          ? el.labels?.[0]?.textContent
          : undefined) ??
        el.textContent ??
        '')
    return typeof name === 'string' ? label.trim() === name : name.test(label)
  })
export const click = (name: string | RegExp, within?: Element) => {
  const found = control(name, within)
  if (!found) throw new Error(`No control “${name}”`)
  fireEvent.click(found)
}
export const folded = (name: string, within?: Element) =>
  control(name, within)!.getAttribute('aria-expanded') === 'false'
/** The dialog opened last */
export const dialog = () =>
  [...document.querySelectorAll('.MuiModal-root')].at(-1)!
/** The card or panel with `title` at its top */
export const panel = (title: string) =>
  screen
    .queryAllByText(title)
    .map((el) => el.closest('section'))
    .find(Boolean)!
