// @vitest-environment node
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import type { Site } from './parts.mts'
import { SETTINGS } from './settings'
import { numbers, type Packed, switched } from './switched.mts'

const fights = Object.fromEntries(
  SETTINGS.map((setting, i) => [setting, { teams: [{ dps: 70000 - i }] }])
)
const site = { data: fights['abyss-pro'], fights } as unknown as Site
const dpsIn = ({ data }: Site) => data.teams[0]!.dps
const drawn = (render: (site: Site) => string) =>
  switched(site, render, ({ body }) => body)
const packedIn = ({ numbers }: { numbers: Uint8Array }) =>
  JSON.parse(gunzipSync(numbers).toString()) as Packed

describe('a page with the numbers of every fight', () => {
  const page = drawn(
    (site) => `<h1>Hu Tao</h1>
${numbers(`<b>${dpsIn(site)}</b>\n<i>DPS</i>`)}
<p>Calculated hit by hit.</p>`
  )

  it('has those of the usual one in it', () => {
    expect(page.html).toContain('<!--[--><b>70000</b>\n<i>DPS</i><!--]-->')
    expect(page.html).toContain('<p>Calculated hit by hit.</p>')
  })

  it('has all of them beside it, each line once', () => {
    const { lines, fights } = packedIn(page)
    expect(new Set(lines).size).toBe(lines.length)
    expect(
      fights['stygian-casual'].map((part) => part.map((at) => lines[at]))
    ).toEqual([['<b>69995</b>', '<i>DPS</i>']])
  })

  it('is refused where a fight has other parts', () => {
    expect(() =>
      drawn((site) => numbers('a').repeat(dpsIn(site) === 70000 ? 1 : 2))
    ).toThrow('other parts')
  })
})
