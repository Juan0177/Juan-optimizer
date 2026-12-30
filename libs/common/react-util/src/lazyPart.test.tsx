// @vitest-environment jsdom
import { act, render } from '@testing-library/react'
import { Suspense } from 'react'
import { describe, expect, it, vi } from 'vitest'
import {
  fetchAhead,
  fetchNextAhead,
  isOnlyAhead,
  lazyPart,
  onDemand,
} from './lazyPart'

/** What a part's built `import()` of `file` is, and what its script comes to */
function script(file: string) {
  let settle = { come: () => {}, fail: () => {} }
  const load = vi.fn(
    () =>
      new Promise((resolve, reject) => {
        settle = {
          come: () => resolve({ default: () => 'part' }),
          fail: () => reject(new TypeError('no')),
        }
      })
  )
  const text = `()=>h(()=>import(\`${file}\`),__vite__mapDeps([0,1]))`
  return {
    load: Object.assign(load, { toString: () => text }),
    come: () => settle.come(),
    fail: () => settle.fail(),
    isOnlyAhead: () =>
      isOnlyAhead(Object.assign(new TypeError(), { script: file })),
  }
}

it('tells a script fetched ahead from one that is needed', () => {
  const ahead = script('./ahead-Ab12.js')
  const needed = script('./needed-Ab12.js')
  void lazyPart(ahead.load).ahead()
  void lazyPart(needed.load).preload()
  expect(ahead.isOnlyAhead()).toBe(true)
  expect(needed.isOnlyAhead()).toBe(false)
  expect(isOnlyAhead(new TypeError('another'))).toBe(false)
  expect(isOnlyAhead(undefined)).toBe(false)
})

it('needs one fetched ahead once it is shown', async () => {
  const shown = script('./shown-Ab12.js')
  const Part = lazyPart(shown.load)
  void Part.ahead()
  const { container } = render(
    <Suspense fallback="waiting">
      <Part />
    </Suspense>
  )
  expect(container.textContent).toBe('waiting')
  expect(shown.isOnlyAhead()).toBe(false)
  await act(async () => shown.come())
  expect(container.textContent).toBe('part')
  expect(shown.load).toHaveBeenCalledTimes(1)
})

it('stays needed when it is fetched ahead too', () => {
  const both = script('./both-Ab12.js')
  const Part = lazyPart(both.load)
  void Part.preload()
  void Part.ahead()
  expect(both.isOnlyAhead()).toBe(false)
})

it('asks again for one that did not arrive ahead', async () => {
  const again = script('./again-Ab12.js')
  const Part = lazyPart(again.load)
  const first = Part.ahead()
  again.fail()
  await expect(first).rejects.toThrow('no')
  const second = Part.preload()
  expect(again.isOnlyAhead()).toBe(false)
  again.come()
  await second
  expect(again.load).toHaveBeenCalledTimes(2)
})

it('fetches a script that is no part ahead', async () => {
  const plain = script('./plain-Ab12.js')
  const fetched = fetchAhead(plain.load)
  expect(plain.isOnlyAhead()).toBe(true)
  plain.fail()
  await expect(fetched).rejects.toThrow('no')
  expect(plain.isOnlyAhead()).toBe(false)
})

describe('what the page may need later', () => {
  it('is fetched one after the other, each once', async () => {
    const part = script('./part-Ab12.js')
    const other = script('./other-Ab12.js')
    lazyPart(part.load)
    const loadOther = onDemand(other.load)
    const first = fetchNextAhead()
    expect(part.load).toHaveBeenCalledTimes(1)
    expect(other.load).not.toHaveBeenCalled()
    expect(part.isOnlyAhead()).toBe(true)
    part.come()
    await first
    void fetchNextAhead()
    expect(other.load).toHaveBeenCalledTimes(1)
    expect(other.isOnlyAhead()).toBe(true)
    // (asked for while it is on its way: the page waits for it from here on)
    const used = loadOther()
    expect(other.isOnlyAhead()).toBe(false)
    other.come()
    await used
    expect(fetchNextAhead()).toBeUndefined()
  })

  it('is not fetched ahead once it was asked for', () => {
    const shown = script('./asked-Ab12.js')
    const used = script('./used-Ab12.js')
    void lazyPart(shown.load).preload()
    void onDemand(used.load)()
    expect(fetchNextAhead()).toBeUndefined()
    expect(shown.isOnlyAhead()).toBe(false)
    expect(used.isOnlyAhead()).toBe(false)
  })

  it('is left for the page when it did not arrive', async () => {
    const gone = script('./gone-Ab12.js')
    const Part = lazyPart(gone.load)
    const fetched = fetchNextAhead()
    gone.fail()
    await expect(fetched).rejects.toThrow('no')
    expect(fetchNextAhead()).toBeUndefined()
    void Part.preload()
    expect(gone.load).toHaveBeenCalledTimes(2)
    expect(gone.isOnlyAhead()).toBe(false)
  })

  it('has one script of several parts fetched once', () => {
    const both = script('./shared-Ab12.js')
    lazyPart(both.load)
    const Shown = lazyPart(both.load)
    void Shown.preload()
    expect(fetchNextAhead()).toBeUndefined()
    expect(both.isOnlyAhead()).toBe(false)
  })
})
