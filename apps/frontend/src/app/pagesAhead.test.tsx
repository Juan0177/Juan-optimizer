// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { Component, useEffect, useLayoutEffect, useMemo, useState } from 'react'
import {
  HashRouter,
  Link,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router-dom'
import type { AheadPage } from './PagesAhead'
import { PagesAhead } from './PagesAhead'

let log: string[] = []
let broken = ''
let goTo: (to: string, state?: unknown) => void = () => {}

function Page({ name }: { name: string }) {
  const [typed, setTyped] = useState('')
  const { pathname, state } = useLocation()
  const navigate = useNavigate()
  log.push(`draw ${name}`)
  if (broken === name) throw new Error(`${name} is broken`)
  useLayoutEffect(() => {
    log.push(`show ${name}`)
    return () => void log.push(`hide ${name}`)
  }, [name])
  useEffect(
    () => () => {
      log.push(`drop ${name}`)
    },
    [name]
  )
  return (
    <section data-testid={name}>
      <input value={typed} onChange={(e) => setTyped(e.target.value)} />
      <output>
        {pathname} {JSON.stringify(state)}
      </output>
      <button type="button" onClick={() => navigate('inner')}>
        in {name}
      </button>
    </section>
  )
}
const routes = (
  <Routes>
    <Route index element={<Page name="home" />} />
    <Route path="/list/*" element={<Page name="list" />} />
    <Route path="/teams/*">
      <Route index element={<Page name="teams" />} />
      <Route path=":id" element={<Page name="team" />} />
    </Route>
    <Route path="/other" element={<Page name="other" />} />
  </Routes>
)
const loadHome = vi.fn(async () => undefined)
const pages: AheadPage[] = [
  { path: '/list', pattern: '/list/*', load: async () => undefined },
  { path: '/teams', load: async () => undefined },
  { path: '/', load: loadHome },
]
const column = (pathname: string, content: (page: ReactNode) => ReactNode) => (
  <main data-at={pathname}>{content(routes)}</main>
)
const waiting = <i>waiting</i>

function Menu() {
  const navigate = useNavigate()
  goTo = (to, state) => navigate(to, { state })
  return ['/', '/list', '/teams', '/other'].map((to) => (
    <Link key={to} to={to}>
      go {to}
    </Link>
  ))
}
/** The app's own boundary */
class Crash extends Component<{ children: ReactNode }, { error?: Error }> {
  override state: { error?: Error } = {}
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  override componentDidCatch(
    _: Error,
    { componentStack }: { componentStack?: string | null }
  ) {
    log.push(`crash${componentStack?.includes('at Page') ? ' in Page' : ''}`)
  }
  override render() {
    return this.state.error ? (
      <p>{this.state.error.message}</p>
    ) : (
      this.props.children
    )
  }
}
function App({ on = true, data = 1 }: { on?: boolean; data?: number }) {
  return (
    <HashRouter
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      {useMemo(
        () => (
          <Menu />
        ),
        []
      )}
      <Crash>
        <PagesAhead pages={pages} on={on} data={data} waiting={waiting}>
          {column}
        </PagesAhead>
      </Crash>
    </HashRouter>
  )
}

/** (a page after the other: `act` lets React draw once it is over) */
const settle = async () => {
  for (let i = 0; i < 8; i++)
    await act(async () => void (await vi.advanceTimersByTimeAsync(100)))
}
const click = async (to: string) => {
  await act(async () => void fireEvent.click(screen.getByText(`go ${to}`)))
}
const columns = () => [...document.querySelectorAll('main')]
const onScreen = () =>
  columns()
    .filter((el) => el.style.display !== 'none')
    .map((el) => el.dataset['at'])
const outOfSight = () =>
  columns()
    .filter((el) => el.style.display === 'none')
    .map((el) => el.dataset['at'])

describe('PagesAhead', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    window.location.hash = '#/'
    log = []
    broken = ''
  })
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('draws the other pages out of sight, one after the other, and then only shows them', async () => {
    render(<App />)
    expect(log).toEqual(['draw home', 'show home'])
    expect(columns()).toHaveLength(1)
    await settle()
    expect(onScreen()).toEqual(['/'])
    expect(outOfSight()).toEqual(['/list', '/teams'])
    // (each once, and none of them acts as if it was on screen)
    expect(log).toEqual(['draw home', 'show home', 'draw list', 'draw teams'])

    log = []
    const teams = screen.getByTestId('teams')
    await click('/teams')
    expect(screen.getByTestId('teams')).toBe(teams)
    expect(onScreen()).toEqual(['/teams'])
    expect(outOfSight()).toEqual(['/list'])
    expect(log).toEqual(['hide home', 'show teams', 'drop home'])
    log = []
    await settle()
    expect(outOfSight()).toEqual(['/list', '/'])
    expect(log).toEqual(['draw home'])
  })

  it('opens a page anew each time', async () => {
    render(<App />)
    await settle()
    await click('/list')
    const input = () =>
      screen.getByTestId('list').querySelector('input') as HTMLInputElement
    fireEvent.change(input(), { target: { value: 'typed' } })
    expect(input().value).toBe('typed')
    await click('/')
    await settle()
    expect(onScreen()).toEqual(['/'])
    expect(input().value).toBe('')
    await click('/list')
    expect(onScreen()).toEqual(['/list'])
    expect(input().value).toBe('')
  })

  it('gives a page its address and what the link sends along', async () => {
    render(<App />)
    await settle()
    const said = (name: string) =>
      screen.getByTestId(name).querySelector('output')?.textContent
    expect(said('teams')).toBe('/teams null')
    const teams = screen.getByTestId('teams')
    await act(async () => goTo('/teams', { open: 'import' }))
    expect(screen.getByTestId('teams')).toBe(teams)
    expect(said('teams')).toBe('/teams {"open":"import"}')
    // (its own links are followed from its address; the one inside is another page)
    fireEvent.click(screen.getByText('in teams'))
    await settle()
    expect(window.location.hash).toBe('#/teams/inner')
    expect(onScreen()).toEqual(['/teams/inner'])
    expect(said('team')).toBe('/teams/inner null')
    expect(outOfSight().sort()).toEqual(['/', '/list', '/teams'])
    expect(said('teams')).toBe('/teams null')
    // a page with addresses of its own stays the same one
    await click('/list')
    const list = screen.getByTestId('list')
    fireEvent.click(screen.getByText('in list'))
    await settle()
    expect(screen.getByTestId('list')).toBe(list)
    expect(said('list')).toBe('/list/inner null')
  })

  it('leaves a page whose code does not arrive for the visit', async () => {
    loadHome.mockRejectedValueOnce(new TypeError('gone'))
    render(<App />)
    await settle()
    await click('/teams')
    log = []
    await settle()
    expect(loadHome).toHaveBeenCalled()
    expect(outOfSight()).toEqual(['/list'])
    expect(log).toEqual([])
    await click('/')
    expect(onScreen()).toEqual(['/'])
  })

  it('draws a page as it is opened while its copy is not ready', async () => {
    render(<App on={false} />)
    await settle()
    expect(columns()).toHaveLength(1)
    await click('/teams')
    expect(onScreen()).toEqual(['/teams'])
    expect(columns()).toHaveLength(1)
    await click('/other')
    expect(onScreen()).toEqual(['/other'])
    expect(columns()).toHaveLength(1)
  })

  it('drops the copies once the data are others, and keeps the page on screen', async () => {
    const { rerender } = render(<App data={1} />)
    await settle()
    const [home, list] = ['home', 'list'].map((name) =>
      screen.getByTestId(name)
    )
    rerender(<App data={2} />)
    expect(columns()).toHaveLength(1)
    expect(screen.getByTestId('home')).toBe(home)
    await settle()
    expect(outOfSight()).toEqual(['/list', '/teams'])
    expect(screen.getByTestId('list')).not.toBe(list)
  })

  it('leaves out a page that throws ahead of its visit', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    broken = 'list'
    render(<App />)
    await settle()
    expect(onScreen()).toEqual(['/'])
    expect(outOfSight()).toEqual(['/teams'])
    // once it is opened it is drawn like any other
    broken = ''
    await click('/list')
    expect(onScreen()).toEqual(['/list'])
    // one that throws on screen is the app's to report, with where it happened
    await click('/teams')
    log = []
    broken = 'teams'
    fireEvent.change(
      screen.getByTestId('teams').querySelector('input') as HTMLInputElement,
      { target: { value: 'x' } }
    )
    expect(screen.getByText('teams is broken')).toBeTruthy()
    expect(columns()).toHaveLength(0)
    expect(log).toContain('crash in Page')
    vi.mocked(console.error).mockRestore()
  })
})
