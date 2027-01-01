export type Child = Node | string | false | undefined

/** An element with its properties (an attribute where `aria-` or `data-`) and what is in it */
export function el<Tag extends keyof HTMLElementTagNameMap>(
  tag: Tag,
  props: Partial<Omit<HTMLElementTagNameMap[Tag], 'style'>> &
    Record<`aria-${string}` | `data-${string}`, string | undefined> & {
      style?: string
    } = {},
  ...children: Child[]
): HTMLElementTagNameMap[Tag] {
  const element = document.createElement(tag)
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined) continue
    if (name === 'style' || /^(aria|data)-/.test(name))
      element.setAttribute(name, String(value))
    else Object.assign(element, { [name]: value })
  }
  for (const child of children) if (child) element.append(child)
  return element
}

export function byId(id: string) {
  const element = document.getElementById(id)
  if (!element) throw new Error(`#${id} is not in the page`)
  return element
}

/** What `markup` is as elements. Whatever comes from a link has to be escaped in it: seo/markup.ts does */
export function drawn(markup: string) {
  const template = el('template')
  template.innerHTML = markup
  return template.content
}
