// @vitest-environment jsdom
import { act, render } from '@testing-library/react'
import { Suspense } from 'react'
import { expect, it, vi } from 'vitest'
import { fetchAhead, isOnlyAhead, lazyPart } from './lazyPart'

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
