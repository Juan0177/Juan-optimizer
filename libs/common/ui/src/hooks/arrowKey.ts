/** An arrow key as on a page read from left to right: on a mirrored one, the next is on the left */
export function arrowKey({ key }: { key: string }) {
  if (document.documentElement.dir !== 'rtl') return key
  return { ArrowLeft: 'ArrowRight', ArrowRight: 'ArrowLeft' }[key] ?? key
}
