/**
 * The head of the static pages starts as the app's does (src/app/Header.tsx): its logo, and on the beta its name.
 * juanlab: our icon and the site's name written out (span.word in pages.css), not Stellar's logo
 * (go_logo.svg) with its holiday cap: that drawing is theirs
 */
import { esc } from './words'

/** By address, from the site's root (juanlab: none, favicon-32x32.png is already in public/) */
export const logoFiles: [string, Uint8Array][] = []

/** `up` leads from the page to the site's root, `home` to the app */
export const logo = (name: string, up: string, home: string, beta?: string) =>
  `<a class="brand" href="${home}"><img src="${up}favicon-32x32.png" alt="" width="26" height="26" /><span class="word">${esc(name)}</span></a>${beta ? `<span class="beta">${esc(beta)}</span>` : ''}`
