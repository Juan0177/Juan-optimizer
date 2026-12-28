import { isValidElement, type ReactNode } from 'react'

/** Looks up a translation (`ns:key`), with its values */
export type Translator = (
  key: string,
  values?: Record<string, unknown>
) => string

const titled = (word: string) => word.charAt(0).toUpperCase() + word.slice(1)

/**
 * A node's text: the sheets name things with translation elements (`Translate`: `ns`, `key18`),
 * items by their own (`weaponKey`, `setKey`) and a resonance by its element; read with `tr`, the
 * game text's markup left out
 */
export function nodeText(node: ReactNode, tr?: Translator): string {
  if (node === null || node === undefined || typeof node === 'boolean')
    return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map((n) => nodeText(n, tr)).join('')
  if (!isValidElement(node)) return ''
  const props = node.props as Record<string, unknown>
  if (
    tr &&
    typeof props['ns'] === 'string' &&
    typeof props['key18'] === 'string'
  ) {
    const key = `${props['ns']}:${props['key18']}`
    const text = tr(key, props['values'] as Record<string, unknown> | undefined)
    if (text && text !== key && text !== props['key18'])
      return text
        .replace(/<[^>]*>/g, '')
        .replace(/\s+/g, ' ')
        .trim()
  }
  if (tr && typeof props['weaponKey'] === 'string')
    return tr(`weaponNames_gen:${props['weaponKey']}`)
  if (tr && typeof props['setKey'] === 'string')
    return tr(`artifactNames_gen:${props['setKey']}`)
  if (typeof props['element'] === 'string' && props['children'] === undefined)
    return `${titled(props['element'])} Resonance`
  return nodeText(props['children'] as ReactNode, tr)
}

/** The translation namespaces a node's text needs (`Translate` elements') */
export function textNamespaces(node: ReactNode, into = new Set<string>()) {
  if (Array.isArray(node)) for (const n of node) textNamespaces(n, into)
  else if (isValidElement(node)) {
    const props = node.props as Record<string, unknown>
    if (typeof props['ns'] === 'string') into.add(props['ns'])
    textNamespaces(props['children'] as ReactNode, into)
  }
  return into
}
