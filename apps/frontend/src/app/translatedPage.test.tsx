import { act, render } from '@testing-library/react'
import type { ReactNode } from 'react'
import { Component } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { keepTranslatedPageWorking } from './translatedPage'

// A browser's translator runs outside the page's JavaScript: its calls are the browser's own
const native = {
  insertBefore: Node.prototype.insertBefore,
  removeChild: Node.prototype.removeChild,
  appendChild: Node.prototype.appendChild,
  replaceChild: Node.prototype.replaceChild,
}
const ru = (text: string | null) => `[${text}]`
const texts = (root: Node) => {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const found: Text[] = []
  while (walker.nextNode()) {
    const text = walker.currentNode as Text
    if (text.data && !(text.parentElement as HTMLElement).closest('ya-tr'))
      found.push(text)
  }
  return found
}
/** One node in the place of another, in one step */
const swap = (node: Node, by: Node) =>
  native.replaceChild.call(node.parentNode, by, node)
const wrapper = (text: string | null) => {
  const span = document.createElement('ya-tr')
  span.textContent = ru(text)
  return span
}
/** Each run of adjacent texts as one, as Chrome's translator reads them */
const runs = (root: Node) => {
  const all: Text[][] = []
  for (const text of texts(root)) {
    const last = all[all.length - 1]
    if (last && last[last.length - 1].nextSibling === text) last.push(text)
    else all.push([text])
  }
  return all
}

const TRANSLATORS: Record<string, (root: Node) => void> = {
  'puts its element in the place of each text': (root) => {
    for (const text of texts(root)) swap(text, wrapper(text.data))
  },
  'adds its element, then takes the text out': (root) => {
    for (const text of texts(root)) {
      native.insertBefore.call(text.parentNode, wrapper(text.data), text)
      native.removeChild.call(text.parentNode, text)
    }
  },
  'moves the text into its element': (root) => {
    for (const text of texts(root)) {
      const span = document.createElement('ya-tr')
      native.insertBefore.call(text.parentNode, span, text)
      native.appendChild.call(span, text)
    }
  },
  'puts one element in the place of adjacent texts': (root) => {
    for (const run of runs(root)) {
      const span = wrapper(run.map((text) => text.data).join(''))
      native.insertBefore.call(run[0].parentNode, span, run[0])
      for (const text of run) native.removeChild.call(text.parentNode, text)
    }
  },
  'merges adjacent texts, then wraps them': (root) => {
    root.normalize()
    for (const text of texts(root)) swap(text, wrapper(text.data))
  },
}

class Boundary extends Component<{ children: ReactNode }> {
  override state = { error: undefined as Error | undefined }
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  override render() {
    return this.state.error
      ? `Crashed: ${this.state.error.message}`
      : this.props.children
  }
}
const settle = () => act(async () => {})
const read = (container: HTMLElement) =>
  container.textContent?.replace(/[[\]]/g, '')

let stop: () => void
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  stop = keepTranslatedPageWorking()
})
afterEach(() => {
  stop()
  vi.restoreAllMocks()
})

function Timer({ at, running }: { at: string; running: boolean }) {
  return (
    <span>
      {at}
      {running && ' / 0:30'}
    </span>
  )
}

describe.each(
  Object.entries(TRANSLATORS)
)('a translator that %s', (_name, translate) => {
  const show = (node: ReactNode) => {
    const view = render(<Boundary>{node}</Boundary>)
    return {
      container: view.container,
      update: async (next: ReactNode) => {
        view.rerender(<Boundary>{next}</Boundary>)
        await settle()
      },
      translate: async () => {
        translate(view.container)
        await settle()
      },
    }
  }

  it('lets a text go away next to another', async () => {
    const page = show(<Timer at="0:29" running />)
    await page.translate()
    await page.update(<Timer at="0:30" running={false} />)
    expect(read(page.container)).toBe('0:30')
  })

  it('lets a text go away when nothing else changes', async () => {
    const page = show(<Timer at="0:30" running />)
    await page.translate()
    await page.update(<Timer at="0:30" running={false} />)
    expect(read(page.container)).toBe('0:30')
  })

  it('lets a text go away beside an extension’s element, which can’t be read', async () => {
    const theirs = document.createElement('i')
    const { keys } = Object
    vi.spyOn(Object, 'keys').mockImplementation((value: object) => {
      if (value === theirs)
        throw new Error('Permission denied to access object')
      return keys(value)
    })
    const page = show(<Timer at="0:29" running />)
    native.appendChild.call(page.container.querySelector('span')!, theirs)
    await page.translate()
    await page.update(<Timer at="0:30" running={false} />)
    expect(read(page.container)).toBe('0:30')
  })

  it('shows new numbers, translated again each time', async () => {
    const page = show(<Timer at="0:01" running />)
    for (const at of ['0:02', '0:03', '0:04']) {
      await page.translate()
      await page.update(<Timer at={at} running />)
      expect(read(page.container)).toBe(`${at} / 0:30`)
    }
    await page.translate()
    expect(read(page.container)).toBe('0:04 / 0:30')
    expect(page.container.querySelector('ya-tr')).toBeTruthy()
  })

  it('takes a new element before a translated text, and the text itself elsewhere', async () => {
    const at = (icon: boolean, more: boolean) => (
      <p>
        {icon && <b>!</b>}
        {'Waits '}
        <i>1.47</i>
        {' s for '}
        {more ? 'Energy' : 'ER'}
      </p>
    )
    const page = show(at(false, false))
    await page.translate()
    await page.update(at(true, true))
    expect(read(page.container)).toBe('!Waits 1.47 s for Energy')
    await page.translate()
    await page.update(at(false, false))
    expect(read(page.container)).toBe('Waits 1.47 s for ER')
  })

  it('takes a text away, back and away again', async () => {
    const page = show(<Timer at="0:01" running />)
    for (const running of [false, true, false, true]) {
      await page.translate()
      await page.update(<Timer at="0:01" running={running} />)
      expect(read(page.container)).toBe(running ? '0:01 / 0:30' : '0:01')
    }
  })

  it('does not bring back what React took away beside it', async () => {
    const at = (icon: boolean, time: string) => (
      <p>
        {icon && <b>!</b>}
        {time}
        {icon && <i>?</i>}
      </p>
    )
    const page = show(at(true, '0:01'))
    await page.translate()
    await page.update(at(false, '0:01'))
    expect(read(page.container)).toBe('0:01')
    await page.update(at(false, '0:02'))
    expect(read(page.container)).toBe('0:02')
  })

  it('leaves translated text no one changes, and removes it with its page', async () => {
    const page = show(
      <div>
        <Timer at="0:01" running />
        <p>{'Rotation'}</p>
      </div>
    )
    await page.translate()
    const kept = page.container.querySelector('p ya-tr')
    await page.update(
      <div>
        <Timer at="0:02" running />
        <p>{'Rotation'}</p>
      </div>
    )
    expect(page.container.querySelector('p ya-tr')).toBe(kept)
    await page.update(null)
    expect(page.container.textContent).toBe('')
  })
})

// (a page's own script, as some extensions add: its calls go through the page's functions)
const inPage = (root: Node) => {
  for (const text of texts(root)) {
    text.parentNode!.insertBefore(wrapper(text.data), text)
    text.parentNode!.removeChild(text)
  }
}

describe.each([
  ...Object.entries(TRANSLATORS),
  ['runs in the page itself', inPage] as const,
])('any page, a translator that %s', (_name, translate) => {
  // (the same numbers each run)
  const random = (seed: number) => () => {
    seed = (seed * 1103515245 + 12345) % 2147483648
    return seed / 2147483648
  }
  type Part = {
    key: string
    text?: string
    tag?: string
    only?: string
    children?: Part[]
  }
  const parts = (next: () => number, depth: number): Part[] =>
    ['a', 'b', 'c', 'd', 'e'].flatMap((key): Part[] => {
      const roll = next()
      if (roll < 0.35) return []
      if (roll < 0.75 || !depth)
        return [{ key, text: `${key}${Math.floor(next() * 4)} ` }]
      return [
        {
          key,
          tag: next() < 0.5 ? 'b' : 'i',
          only: next() < 0.3 ? `only${Math.floor(next() * 4)}` : undefined,
          children: parts(next, depth - 1),
        },
      ]
    })
  // (texts by place, as `{at}{running && …}`; elements by key or place)
  const draw = (list: Part[]): ReactNode[] =>
    ['a', 'b', 'c', 'd', 'e'].map((key) => {
      const part = list.find((p) => p.key === key)
      if (!part) return null
      if (part.text !== undefined) return part.text
      const Tag = part.tag as 'b'
      return <Tag key={key}>{part.only ?? draw(part.children!)}</Tag>
    })
  const page = (list: Part[]) => <p>{...draw(list)}</p>
  const plain = (container: HTMLElement) =>
    container.innerHTML.replace(/<\/?ya-tr>|[[\]]/g, '')

  it('reads as the page without one, whatever changes', async () => {
    for (let seed = 1; seed <= 60; seed++) {
      const next = random(seed * 7919)
      const view = render(<Boundary>{page(parts(next, 2))}</Boundary>)
      for (let step = 0; step < 8; step++) {
        if (next() < 0.75) translate(view.container)
        await settle()
        const list = parts(next, 2)
        view.rerender(<Boundary>{page(list)}</Boundary>)
        await settle()
        const untranslated = render(page(list))
        expect(plain(view.container), `seed ${seed}, step ${step}`).toBe(
          untranslated.container.innerHTML
        )
        untranslated.unmount()
      }
      view.unmount()
    }
  })
})

describe('a translator that changes its mind', () => {
  it('replaces its own element, then shows the original', async () => {
    const { container, rerender } = render(<Timer at="0:01" running />)
    const [at, rest] = texts(container)
    TRANSLATORS['puts one element in the place of adjacent texts'](container)
    await settle()
    const first = container.querySelector('ya-tr')!
    swap(first, wrapper('again'))
    await settle()
    rerender(<Timer at="0:02" running />)
    await settle()
    expect(container.textContent).toBe('0:02 / 0:30')
    TRANSLATORS['puts one element in the place of adjacent texts'](container)
    await settle()
    const second = container.querySelector('ya-tr')!
    native.insertBefore.call(second.parentNode, at, second)
    native.insertBefore.call(second.parentNode, rest, second)
    native.removeChild.call(second.parentNode, second)
    await settle()
    rerender(<Timer at="0:03" running={false} />)
    expect(container.textContent).toBe('0:03')
  })

  it('takes a text out for good, its words said in another', async () => {
    const { container, rerender } = render(
      <p>
        {'Waits '}
        <i>1 s</i>
        {' more'}
      </p>
    )
    const [first, , last] = texts(container)
    swap(first, wrapper('Waits more '))
    native.removeChild.call(last.parentNode, last)
    await settle()
    rerender(
      <p>
        {'Waits '}
        <i>1 s</i>
        {false}
      </p>
    )
    expect(container.textContent).toBe('[Waits more ]1 s')
  })
})

describe('a page no one translates', () => {
  it('keeps the browser’s own DOM functions', async () => {
    const { rerender } = render(<Timer at="0:01" running />)
    rerender(<Timer at="0:02" running={false} />)
    // (two texts, then an only one: React has the browser write that one)
    for (const done of [false, true, false, true]) {
      rerender(<p>{done ? '147,546' : ['Working', '…']}</p>)
      await settle()
    }
    expect(Node.prototype.removeChild).toBe(native.removeChild)
    expect(Node.prototype.insertBefore).toBe(native.insertBefore)
    expect(Node.prototype.appendChild).toBe(native.appendChild)
  })

  it('still reports a node removed twice', () => {
    const parent = document.body.appendChild(document.createElement('div'))
    const text = parent.appendChild(document.createTextNode('a'))
    parent.removeChild(text)
    expect(() => parent.removeChild(text)).toThrow()
    parent.remove()
  })
})
