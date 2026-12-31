/** What the pictures are drawn with: the browser's own, or what `drawPicturesWith` was given */
export interface PictureTools {
  canvas(width: number, height: number): HTMLCanvasElement
  /** Undefined: it can't be had, and is left out of the picture */
  image(src: string): Promise<HTMLImageElement | undefined>
  /** Has the pictures' font ready ("Inter") */
  font?(): Promise<void>
}

const inBrowser: PictureTools = {
  canvas(width, height) {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    return canvas
  },
  image: (src) =>
    new Promise((resolve) => {
      const img = new Image()
      img.decoding = 'async'
      img.onload = () => resolve(img)
      img.onerror = () => resolve(undefined)
      img.src = src
    }),
}

let tools = inBrowser

/** Draws every picture with these from now on: for a program that has no browser's canvas */
export function drawPicturesWith(own: PictureTools) {
  tools = own
}
export const ownFont = () => tools.font

export const offscreen = (width: number, height: number) =>
  tools.canvas(width, height)

const loadedImages = new Map<string, Promise<HTMLImageElement | undefined>>()

/** An image, loaded once; one that failed is asked for again the next time */
export function loadImage(src: string): Promise<HTMLImageElement | undefined> {
  if (!src) return Promise.resolve(undefined)
  const cached = loadedImages.get(src)
  if (cached) return cached
  const pending = tools.image(src).then((image) => {
    if (!image) loadedImages.delete(src)
    return image
  })
  loadedImages.set(src, pending)
  return pending
}

/** "#61dbbb" → "97, 219, 187" */
export function hexRgb(hex: string) {
  const v = Number.parseInt(hex.slice(1, 7), 16)
  return `${(v >> 16) & 255}, ${(v >> 8) & 255}, ${v & 255}`
}
