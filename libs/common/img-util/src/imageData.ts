import { clamp } from '@genshin-optimizer/common/util'

type CropOptions = {
  x1?: number
  x2?: number
  y1?: number
  y2?: number
}
export function crop(srcCanvas: HTMLCanvasElement, options: CropOptions) {
  const width = srcCanvas.width
  const height = srcCanvas.height
  let { x1 = 0, x2 = width, y1 = 0, y2 = height } = options
  x1 = clamp(x1, 0, width)
  x2 = clamp(x2, 0, width)
  y1 = clamp(y1, 0, height)
  y2 = clamp(y2, 0, height)
  if (y1 >= y2) {
    console.warn(
      `trying to crop with y1:${y1} y2:${y2}, with src height ${height}.`
    )
    y1 = 0
    y2 = height
  }
  if (x1 >= x2) {
    console.warn(
      `trying to crop with x1:${x1} x2:${x2}, with src width ${width}.`
    )
    x1 = 0
    x2 = width
  }
  const ctx = srcCanvas.getContext('2d', { willReadFrequently: true })!
  return ctx.getImageData(x1, y1, x2 - x1, y2 - y1)
}

export const fileToURL = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
/** Fails for a picture the browser can't show (cut off, or of a kind it doesn't know) */
export async function urlToImageData(urlFile: string): Promise<ImageData> {
  const image = new Image()
  image.src = urlFile
  await image.decode()
  return imageToImageData(image)
}

function imageToImageData(image: HTMLImageElement): ImageData {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  canvas.width = image.width
  canvas.height = image.height
  ctx.drawImage(image, 0, 0, image.width, image.height)
  return ctx.getImageData(0, 0, image.width, image.height)
}

export function imageDataToCanvas(imageData: ImageData): HTMLCanvasElement {
  // create off-screen canvas element
  const canvas = document.createElement('canvas')
  canvas.width = imageData.width
  canvas.height = imageData.height

  // update canvas with new data
  canvas.getContext('2d')!.putImageData(imageData, 0, 0)
  return canvas // produces a PNG file
}
