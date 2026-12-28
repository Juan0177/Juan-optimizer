import type { ComponentType } from 'react'
import { memo, useInsertionEffect, useRef } from 'react'

type Handler = (...args: unknown[]) => unknown

const isHandler = (name: string, value: unknown): value is Handler =>
  typeof value === 'function' && /^(on|set)[A-Z]/.test(name)

/**
 * A part of a page that costs something to draw: drawn again only when what it shows changes
 * (`memo`). Its handlers (`on…`, `set…`) may be new on every draw of the page: they don't draw it
 * again, and each calls the page's latest.
 */
export function section<P extends object>(
  Component: ComponentType<P>
): ComponentType<P> {
  const Part = memo(Component as ComponentType<Record<string, unknown>>)
  function Section(props: P) {
    const latest = useRef(props as Record<string, unknown>)
    useInsertionEffect(() => {
      latest.current = props as Record<string, unknown>
    })
    const kept = useRef<Record<string, Handler>>({})
    const own = { ...props } as Record<string, unknown>
    for (const [name, value] of Object.entries(props))
      if (isHandler(name, value))
        own[name] = kept.current[name] ??= (...args) =>
          (latest.current[name] as Handler | undefined)?.(...args)
    return <Part {...own} />
  }
  Section.displayName = `Section(${Component.displayName || Component.name})`
  return Section
}
