import type { Outstanding, Processed } from './processImg'
import { processEntry } from './processImg'

export type ScanningData = {
  processedNum: number
  outstandingNum: number
  scanningNum: number
  /** Names of the pictures that couldn't be read */
  unreadable: string[]
}
export type { Processed }

const maxProcessingCount = 3,
  maxProcessedCount = 16

type textsFromImageFunc = (
  imageData: ImageData,
  options?: object | undefined
) => Promise<string[]>

export class ScanningQueue {
  private debug: boolean
  private textsFromImage: textsFromImageFunc
  constructor(textsFromImage: textsFromImageFunc, debug = false) {
    this.textsFromImage = textsFromImage
    this.debug = debug
  }
  private processed = [] as Processed[]
  private outstanding = [] as Outstanding[]
  private scanning = new Set<Outstanding>()
  private unreadable = [] as string[]
  callback = (() => {}) as (data: ScanningData) => void

  addFiles(files: Outstanding[]) {
    const idle = !(
      this.processed.length +
      this.outstanding.length +
      this.scanning.size
    )
    if (idle) this.unreadable = []
    this.outstanding.push(...files)
    this.processQueue()
  }
  processQueue() {
    const numProcessing = Math.min(
      maxProcessedCount - this.processed.length - this.scanning.size,
      maxProcessingCount - this.scanning.size,
      this.outstanding.length
    )
    for (const entry of this.outstanding.splice(0, numProcessing))
      this.scan(entry)
    this.callCB()
  }
  private async scan(entry: Outstanding) {
    this.scanning.add(entry)
    const result = await processEntry(
      entry,
      this.textsFromImage,
      this.debug
    ).catch((error: unknown) => {
      // (a DOMException: the file is no picture the browser knows)
      if (!(error instanceof DOMException)) console.error(error)
      return undefined
    })
    if (!this.scanning.delete(entry)) return // probably because the queue has been cleared.
    if (result) this.processed.push(result)
    else this.unreadable.push(entry.fName)
    this.processQueue()
  }
  private callCB() {
    this.callback({
      processedNum: this.processed.length,
      outstandingNum: this.outstanding.length,
      scanningNum: this.scanning.size,
      unreadable: [...this.unreadable],
    })
  }
  shiftProcessed(): Processed | undefined {
    const procesesd = this.processed.shift()
    if (procesesd) this.processQueue()
    return procesesd
  }
  clearQueue() {
    this.processed = []
    this.outstanding = []
    this.scanning.clear()
    this.unreadable = []
    this.callCB()
  }
}
