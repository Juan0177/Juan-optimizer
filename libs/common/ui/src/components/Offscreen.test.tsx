import { act, cleanup, render, screen } from '@testing-library/react'
import {
  createContext,
  memo,
  startTransition,
  Suspense,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Offscreen } from './Offscreen'

const Lang = createContext('en')
let log: string[] = []
let setInner: (n: number) => void = () => {}
function store(value: number) {
  const listeners = new Set<() => void>()
  return {
    get: () => value,
    set: (next: number) => {
      value = next
      for (const listener of listeners) listener()
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}
const count = store(1)

const Page = memo(function Page({ name }: { name: string }) {
  const [inner, set] = useState(0)
  setInner = set
  const lang = useContext(Lang)
  const stored = useSyncExternalStore(count.subscribe, count.get)
  const ref = useRef<HTMLParagraphElement>(null)
  log.push(`render ${name}`)
  useLayoutEffect(() => {
    log.push(`layout ${name} ${!!ref.current}`)
    return () => {
      log.push(`layout end ${name}`)
    }
  }, [name])
  useEffect(() => {
    log.push(`effect ${name}`)
    return () => {
      log.push(`effect end ${name}`)
    }
  }, [name])
  return (
    <p ref={ref} data-testid={name}>
      {name} {lang} {stored} {inner}
    </p>
  )
})

let show: (page: string) => void = () => {}
let setLang: (lang: string) => void = () => {}
function App({ pages }: { pages: string[] }) {
  const [shown, setShown] = useState(pages[0])
  const [lang, set] = useState('en')
  show = (page) => startTransition(() => setShown(page))
  setLang = set
  return (
    <Lang.Provider value={lang}>
      {pages.map((page) => (
        <Offscreen key={page} hidden={page !== shown}>
          <Page name={page} />
        </Offscreen>
      ))}
    </Lang.Provider>
  )
}
const page = (name: string) => screen.getByTestId(name)

describe('Offscreen', () => {
  afterEach(() => {
    cleanup()
    log = []
    count.set(1)
  })

  it('draws hidden children after the shown ones, takes no room, and runs their layout effects once shown', async () => {
    await act(async () => {
      render(<App pages={['a', 'b']} />)
    })
    expect(log).toEqual([
      'render a',
      'layout a true',
      'effect a',
      'render b',
      'effect b',
    ])
    expect(page('b').style.display).toBe('none')
    log = []
    const element = page('b')
    await act(async () => show('b'))
    expect(page('b')).toBe(element)
    expect(page('b').style.display).toBe('')
    expect(page('a').style.display).toBe('none')
    // (nothing is drawn again: neither page changed)
    expect(log).toEqual(['layout end a', 'layout b true'])
  })

  it('follows the data, the context and its own state while hidden', async () => {
    await act(async () => {
      render(<App pages={['a', 'b']} />)
    })
    expect(page('b').textContent).toBe('b en 1 0')
    await act(async () => count.set(2))
    await act(async () => setLang('de'))
    await act(async () => setInner(5))
    expect(page('b').textContent).toBe('b de 2 5')
    expect(page('b').style.display).toBe('none')
    expect(log.filter((entry) => entry.startsWith('layout b'))).toEqual([])
    // (a change that comes together with showing it)
    await act(async () => {
      count.set(3)
      show('b')
    })
    expect(page('b').textContent).toBe('b de 3 5')
    expect(page('b').style.display).toBe('')
    expect(page('a').textContent).toBe('a de 3 0')
  })

  it('ends what it started when it is dropped without being shown', async () => {
    const { rerender } = render(<App pages={['a', 'b']} />)
    await act(async () => {})
    log = []
    await act(async () => rerender(<App pages={['a']} />))
    expect(log).toEqual(['effect end b'])
    expect(screen.queryByTestId('b')).toBeNull()
  })

  it('waits for its texts or code out of sight', async () => {
    let done = () => {}
    let ready = false
    const loading = new Promise<void>((resolve) => {
      done = () => {
        ready = true
        resolve()
      }
    })
    const Waits = () => {
      if (!ready) throw loading
      return <p data-testid="waits">here</p>
    }
    const tree = (hidden: boolean) => (
      <>
        <p>shown</p>
        <Offscreen hidden={hidden}>
          <div data-testid="box">
            <Suspense fallback={<i data-testid="wait" />}>
              <Waits />
            </Suspense>
          </div>
        </Offscreen>
      </>
    )
    const { rerender } = render(tree(true))
    await act(async () => {})
    expect(screen.getByText('shown').style.display).toBe('')
    expect(page('box').style.display).toBe('none')
    expect(page('wait')).toBeTruthy()
    await act(async () => done())
    expect(page('waits')).toBeTruthy()
    expect(screen.queryByTestId('wait')).toBeNull()
    await act(async () => rerender(tree(false)))
    expect(page('box').style.display).toBe('')
  })

  it('lets a click come first', async () => {
    vi.useRealTimers()
    let slow = 0
    const Slow = () => {
      slow++
      const end = performance.now() + 4
      while (performance.now() < end);
      return null
    }
    let press: () => void = () => {}
    const Button = () => {
      const [pressed, set] = useState(false)
      press = () => set(true)
      return <b data-testid="button">{pressed ? 'pressed' : 'idle'}</b>
    }
    const env = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    const before = env.IS_REACT_ACT_ENVIRONMENT
    env.IS_REACT_ACT_ENVIRONMENT = false
    try {
      const { createRoot } = await import('react-dom/client')
      const el = document.createElement('div')
      document.body.append(el)
      const root = createRoot(el)
      root.render(
        <>
          <Button />
          <Offscreen hidden>
            <div>
              {Array.from({ length: 50 }, (_, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list
                <Slow key={i} />
              ))}
            </div>
          </Offscreen>
        </>
      )
      await vi.waitFor(() => expect(slow).toBeGreaterThan(3), { interval: 1 })
      expect(slow).toBeLessThan(50)
      press()
      await vi.waitFor(
        () => expect(el.querySelector('b')?.textContent).toBe('pressed'),
        { interval: 1 }
      )
      expect(el.querySelector('div')).toBeNull()
      await vi.waitFor(() => expect(el.querySelector('div')).toBeTruthy(), {
        timeout: 3000,
      })
      expect(el.querySelector('div')?.style.display).toBe('none')
      root.unmount()
      el.remove()
    } finally {
      env.IS_REACT_ACT_ENVIRONMENT = before
    }
  })
})
