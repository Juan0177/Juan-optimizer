// biome-ignore-all lint/style/noRestrictedImports: parts of the same tool
import { expect, it } from 'vitest'
import { familyOf } from './sources.mjs'

it.each([
  ['Reddit', 'reddit.com', 'old.reddit.com', 'com.reddit.frontpage'],
  ['Google', 'google.com', 'google.de', 'google.co.in'],
  ['Google', 'com.google.android.googlequicksearchbox'],
  ['X (Twitter)', 't.co', 'x.com', 'com.twitter.android'],
])('knows the addresses of %s', (name, ...hosts) => {
  for (const host of hosts) expect(familyOf(host)).toBe(name)
})

it('leaves others as they are', () => {
  for (const host of ['', 'notreddit.com', 'docs.google.com', 'max.com'])
    expect(familyOf(host)).toBe(host)
})
