/// <reference path="../untyped.d.ts" />
import createCache, { type StylisElement } from '@emotion/cache'
import cssjanus from 'cssjanus'
import { prefixer } from 'stylis'

/**
 * Swaps left and right in each declaration. (stylis-plugin-rtl does it by whole rules, and leaves out
 * those in `@container`.)
 */
function createMirror() {
  // (the prefixer has some rules written twice, of the same declarations)
  const mirrored = new WeakSet<StylisElement>()
  return (element: StylisElement) => {
    if (element.type !== 'decl' || mirrored.has(element)) return
    mirrored.add(element)
    const value = cssjanus
      .transform(`a{${element.value}}`)
      .slice(2, -1)
      // (a closed section's arrow)
      .replace(/rotate\((-?)90deg\)/g, (_, minus: string) =>
        minus ? 'rotate(90deg)' : 'rotate(-90deg)'
      )
      // (Arabic letters join: spaced, a word falls apart)
      .replace(/^letter-spacing:.*;/, 'letter-spacing:normal;')
    if (value === element.value) return
    element.value = value
    element.length = value.indexOf(':')
    element.props = value.slice(0, element.length)
    element.children = value.slice(element.length + 1, -1)
  }
}

export const rightToLeftCache = createCache({
  key: 'rtl',
  prepend: true,
  stylisPlugins: [createMirror(), prefixer],
})
export const leftToRightCache = createCache({ key: 'ltr', prepend: true })
