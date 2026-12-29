// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { inbox } from './inbox.js'

let items
let list
let told
const root = () => document.querySelector('main')
const openKey = () => root().querySelector('[aria-current]')?.dataset.key
const rows = () =>
  [...root().querySelectorAll('a.row')].map((x) => x.dataset.key)
const statusOf = (key) => items.find((x) => x.key === key).status
const tab = (name) =>
  [...root().querySelectorAll('.tabs button')].find((x) =>
    x.textContent.startsWith(name)
  )
const press = (key, target = document.body) =>
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
const search = (text) => {
  const input = root().querySelector('input')
  input.value = text
  input.dispatchEvent(new Event('input'))
}

const isOpen = ({ status }) => status !== 'done'
const page = {
  ...{ title: 'Feedback', icon: 'feedback', searchHint: '', pickHint: '' },
  defaults: { show: 'open', find: '', id: '' },
  tabs: [
    ['open', 'Open', isOpen],
    ['done', 'Done', (x) => !isOpen(x)],
    ['all', 'All', () => true],
  ],
  filters: () => [],
  matches: () => true,
  textOf: ({ text }) => text,
  idOf: ({ key }) => key,
  sorted: (all) => all,
  groupOf: () => '',
  row: ({ text }) => text,
  head: ({ text }) => text,
  body: ({ text }) => `All of ${text}`,
  actions: () => [{ text: 'Done', keys: 'D', status: 'done' }],
  mark: (item, status) => {
    items = items.map((x) => (x.key === item.key ? { ...x, status } : x))
    list.show(items)
  },
  told: (_item, status, undo) => {
    told = { status, undo }
  },
  nothing: () => 'Nothing here',
}
const start = (address = '/') => {
  history.replaceState(null, '', address)
  document.body.innerHTML = '<main></main>'
  list = inbox(root(), page)
  list.show(items)
}

beforeEach(() => {
  Element.prototype.scrollIntoView = () => {}
  items = ['a', 'b', 'c'].map((key) => ({
    ...{ key, status: 'new', text: `message ${key}` },
  }))
  return () => list.close()
})

describe('opening', () => {
  it('opens the first by itself, which counts as seen after a while in view', () => {
    vi.useFakeTimers()
    vi.spyOn(document, 'hasFocus').mockReturnValue(true)
    start()
    expect(openKey()).toBe('a')
    expect(statusOf('a')).toBe('new')
    vi.advanceTimersByTime(3500)
    expect(statusOf('a')).toBe('seen')
    vi.useRealTimers()
  })
  it('goes on with J and back with K, what was opened by hand is seen', () => {
    start()
    press('j')
    expect([openKey(), statusOf('b')]).toEqual(['b', 'seen'])
    press('k')
    expect([openKey(), rows()]).toEqual(['a', ['a', 'b', 'c']])
    press('k')
    expect(openKey()).toBe('a')
  })
  it('opens the one in the address, wherever it is', () => {
    items[2].status = 'done'
    start('/?id=c')
    expect([openKey(), rows()]).toEqual(['c', ['a', 'b', 'c']])
    expect(root().textContent).toContain('All of message c')
  })
})

describe('marking', () => {
  it('goes on to the next one, and Undo comes back', () => {
    start()
    press('j')
    press('d')
    expect([openKey(), rows(), statusOf('b')]).toEqual([
      'c',
      ['a', 'c'],
      'done',
    ])
    told.undo()
    expect([openKey(), rows(), statusOf('b')]).toEqual([
      ...['b', ['a', 'b', 'c'], 'seen'],
    ])
  })
  it('of the last one opens the one before, of the only one none', () => {
    start('/?id=c')
    press('d')
    expect(openKey()).toBe('b')
    press('d')
    press('d')
    expect([openKey(), rows()]).toEqual([undefined, []])
    expect(root().textContent).toContain('Nothing here')
  })
  it('with a key does nothing while one is typing', () => {
    start()
    press('d', root().querySelector('input'))
    expect(statusOf('a')).toBe('new')
  })
})

describe('finding', () => {
  it('lists what has every word, on every tab', () => {
    items[1].status = 'done'
    start()
    search('MESSAGE b')
    expect(rows()).toEqual([])
    expect(tab('Done').textContent).toBe('Done1')
    tab('Done').click()
    expect([rows(), openKey()]).toEqual([['b'], 'b'])
    expect(location.search).toContain('show=done')
  })
  it('ends with Escape', () => {
    start()
    search('b')
    expect(rows()).toEqual(['b'])
    press('Escape', root().querySelector('input'))
    expect(rows()).toEqual(['a', 'b', 'c'])
  })
})

it('keeps what is open when a new one comes in', () => {
  start()
  press('j')
  items = [{ key: 'n', status: 'new', text: 'message n' }, ...items]
  list.show(items)
  expect([openKey(), rows()]).toEqual(['b', ['n', 'a', 'b', 'c']])
})
