/** Is the text in a script written from right to left, whose letters join (Arabic)? */
export const isArabic = (value: string) => /[\u0600-\u06ff]/.test(value)

/**
 * Has `ctx` lay a text out in its own direction, where it would take the page's: `+20%` and `C2 · R1`
 * as they are written, also in a picture made on a page that is read from the right.
 */
export function setTextDirection(ctx: CanvasRenderingContext2D, value: string) {
  ctx.direction = isArabic(value) ? 'rtl' : 'ltr'
}
