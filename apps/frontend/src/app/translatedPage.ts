/** React's nodes a translator took off the page, and what it put there instead */
interface Swap {
  parent: Node
  /** In React's order */
  originals: Node[]
  /** The translator's nodes in their place (or the text it merged the others into) */
  standIns: Node[]
  /** The texts it changed before taking them, as React wrote them */
  written: Map<Node, string>
  /** React's nodes around them */
  previous?: Node
  next?: Node
}

const isReacts = (node: Node) => {
  try {
    return Object.keys(node).some((key) => key.startsWith('__reactFiber$'))
  } catch {
    // (an extension's, which Firefox doesn't let the page read)
    return false
  }
}

let translated = false
export const isPageTranslated = () => translated

/**
 * Keeps the app working on a page the browser translates (Yandex Browser does, whatever the page's
 * `notranslate` says). A translator puts its own elements in the place of React's texts, so React
 * crashes removing one of them, or writes a new number into one that is no longer on the page. Here
 * each swap is noted, and undone right before React touches one of its nodes: React finds the page
 * as it left it, and the translator then translates the new text. Until a page is translated, only
 * the observer runs. Returns what undoes it all.
 */
export function keepTranslatedPageWorking() {
  const proto = Node.prototype
  const { insertBefore, removeChild, appendChild } = proto
  const nodeValue = Object.getOwnPropertyDescriptor(proto, 'nodeValue')!
  const swapOf = new WeakMap<Node, Swap>()
  const standInOf = new WeakMap<Node, Swap>()
  translated = false

  const forget = (swap: Swap) => {
    for (const node of swap.originals) swapOf.delete(node)
    for (const node of swap.standIns) standInOf.delete(node)
  }

  const note = (records: MutationRecord[]) => {
    const changed = new Map<Node, MutationRecord[]>()
    for (const record of records)
      if (record.removedNodes.length) changed.set(record.target, [])
    const written = new Map<Node, string>()
    for (const { type, target, oldValue } of records) {
      if (type !== 'characterData' || written.has(target)) continue
      written.set(target, oldValue ?? '')
      const swap = swapOf.get(target)
      if (swap && !swap.written.has(target))
        swap.written.set(target, oldValue ?? '')
    }
    if (!changed.size) return
    for (const record of records)
      if (record.type === 'childList') changed.get(record.target)?.push(record)
    for (const [parent, list] of changed) noteParent(parent, list, written)
  }

  const noteParent = (
    parent: Node,
    records: MutationRecord[],
    written: Map<Node, string>
  ) => {
    const here = (node: Node) => node.parentNode === parent
    const some = (
      list: 'addedNodes' | 'removedNodes',
      test: (node: Node) => boolean
    ) => records.some((record) => [...record[list]].some(test))
    if (
      !translated &&
      !some('addedNodes', (node) => !isReacts(node)) &&
      ![...written.keys()].some(here)
    )
      return
    if (
      !some(
        'removedNodes',
        (node) => (standInOf.has(node) || isReacts(node)) && !here(node)
      )
    )
      return
    const now: Node[] = [...parent.childNodes]
    const before = childrenBefore(now, records)
    if (!before) return

    // React's nodes in its order, a swap that still stands by its stand-ins
    const nodes: Node[] = []
    const values = new Map(written)
    const redone = new Set<Node>()
    for (const node of before) {
      const swap = standInOf.get(node)
      if (swap && !swap.standIns.every(here)) {
        forget(swap)
        for (const standIn of swap.standIns) redone.add(standIn)
        for (const [text, value] of swap.written) values.set(text, value)
        nodes.push(...swap.originals)
      } else if (!redone.has(node) && (swap || isReacts(node))) nodes.push(node)
    }
    // (a text that now holds its own words and the next ones': the translator merged those into it)
    const merged = new Set(
      nodes.filter((node, at) => {
        let words = written.get(node)
        if (words === undefined || !here(node)) return false
        const own = words
        while (++at < nodes.length && !here(nodes[at]))
          words += nodes[at].nodeValue ?? ''
        return words !== own && words === node.nodeValue
      })
    )
    const kept = (node: Node) => here(node) && !merged.has(node)
    const theirs = (node: Node) =>
      !standInOf.has(node) && (merged.has(node) || !isReacts(node))
    // (not an only text: the browser made that one, for React's `textContent`)
    translated ||=
      merged.size > 0 ||
      (now.some((node) => theirs(node) && !before.includes(node)) &&
        !(now.length === 1 && now[0].nodeType === Node.TEXT_NODE))
    if (!translated) return

    for (let at = 0; at < nodes.length; at++) {
      if (kept(nodes[at])) continue
      const start = at
      while (at + 1 < nodes.length && !kept(nodes[at + 1])) at++
      const swap: Swap = {
        parent,
        originals: nodes.slice(start, at + 1),
        standIns: [],
        written: new Map(),
        previous: nodes[start - 1],
        next: nodes[at + 1],
      }
      let from = swap.previous ? now.indexOf(swap.previous) + 1 : 0
      while (from < now.length && theirs(now[from]))
        swap.standIns.push(now[from++])
      for (const node of swap.originals) {
        const value = values.get(node)
        if (value !== undefined) swap.written.set(node, value)
        swapOf.set(node, swap)
      }
      for (const node of swap.standIns) standInOf.set(node, swap)
      patch()
    }
  }

  const undo = (node: Node | null) => {
    if (!node) return
    const pending = observer.takeRecords()
    if (pending.length) note(pending)
    const swap = swapOf.get(node)
    if (!swap) return
    forget(swap)
    const { parent, originals, standIns, written, previous, next } = swap
    const here = (at: Node | undefined) => at?.parentNode === parent
    const place =
      standIns.find(here) ??
      (here(next) ? next : here(previous) ? previous?.nextSibling : null) ??
      null
    for (const original of originals) {
      insertBefore.call(parent, original, place)
      const value = written.get(original)
      if (value !== undefined) nodeValue.set!.call(original, value)
    }
    for (const standIn of standIns)
      if (here(standIn) && !originals.includes(standIn))
        removeChild.call(parent, standIn)
    observer.takeRecords()
  }

  let patched = false
  const patch = () => {
    if (patched) return
    patched = true
    // (what it took away in a way not seen here: gone already, or its place unknown)
    const mine = (parent: Node, child: Node | null) =>
      child?.parentNode === parent ? child : null
    proto.insertBefore = function <T extends Node>(
      this: Node,
      node: T,
      child: Node | null
    ) {
      undo(node)
      undo(child)
      insertBefore.call(this, node, mine(this, child))
      return node
    }
    proto.appendChild = function <T extends Node>(this: Node, node: T) {
      undo(node)
      appendChild.call(this, node)
      return node
    }
    proto.removeChild = function <T extends Node>(this: Node, child: T) {
      undo(child)
      if (mine(this, child)) removeChild.call(this, child)
      return child
    }
    Object.defineProperty(proto, 'nodeValue', {
      ...nodeValue,
      set(this: Node, value: string | null) {
        undo(this)
        nodeValue.set!.call(this, value)
      },
    })
  }

  const observer = new MutationObserver(note)
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
    characterDataOldValue: true,
  })
  return () => {
    observer.disconnect()
    if (!patched) return
    Object.assign(proto, { insertBefore, removeChild, appendChild })
    Object.defineProperty(proto, 'nodeValue', nodeValue)
  }
}

/** A node's children before the changes, from those it has now */
function childrenBefore(now: Node[], records: MutationRecord[]) {
  const children = [...now]
  for (const { addedNodes, removedNodes, previousSibling, nextSibling } of [
    ...records,
  ].reverse()) {
    if (addedNodes.length) {
      const at = children.indexOf(addedNodes[0])
      if (at < 0) return undefined
      children.splice(at, addedNodes.length)
    }
    if (removedNodes.length) {
      const beside = nextSibling ?? previousSibling
      const at = beside ? children.indexOf(beside) : 0
      if (at < 0) return undefined
      children.splice(beside && !nextSibling ? at + 1 : at, 0, ...removedNodes)
    }
  }
  return children
}
