import { offscreen } from '../renderBuildCard'
import { betaMark, page } from '../shareStyle'
import { type ShareLayout, shareKit } from './kit'
import type { SharePalette } from './palettes'

/**
 * A picture's pixels at most: more are slow to make a file of, too many for some browsers, and
 * over the 5 MB that X takes
 */
const MAX_PIXELS = 8e6

/** A picture drawn in a layout and colors, as tall as it turns out */
export function drawPicture<M>(
  layout: ShareLayout<M>,
  model: M,
  palette: SharePalette,
  scale: number,
  beta?: string
): HTMLCanvasElement {
  const W = layout.width(model)
  const scratch = offscreen(8, 8).getContext('2d')
  if (!scratch) throw new Error('Canvas is not supported')
  const H = Math.ceil(layout.draw(shareKit(scratch, palette), model))
  const { canvas, ctx } = page(
    W,
    H,
    Math.min(scale, Math.sqrt((layout.pixels?.(model) ?? MAX_PIXELS) / (W * H)))
  )
  ctx.fillStyle = palette.page
  ctx.fillRect(0, 0, W, H)
  layout.draw(shareKit(ctx, palette), model, H)
  if (beta) betaMark(ctx, W, H, beta, undefined, 24)
  return canvas
}
