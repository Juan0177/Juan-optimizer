/// <reference types="vite/client" />
import { imageDataToCanvas } from '@genshin-optimizer/common/img-util'
import {
  awakeTimeout,
  BorrowManager,
  WORKER_START_MS,
} from '@genshin-optimizer/common/util'
import type { RecognizeResult, Scheduler, Worker } from 'tesseract.js'
import { createScheduler, createWorker } from 'tesseract.js'
import workerPath from 'tesseract.js/dist/worker.min.js?url'
import plainCore from 'tesseract.js-core/tesseract-core-lstm.wasm.js?url'
import simdCore from 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url'

const workerCount = 2

/** The smallest WebAssembly module with a SIMD instruction */
const SIMD_PROBE = new Uint8Array([
  0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8,
  0, 65, 0, 253, 15, 253, 98, 11,
])

const LANG_PATH = './assets'
/** How long to wait before the data of a language are asked for again (ms) */
const WAITS = [0, 1000, 4000]

/** A reader, or why there is none: `createWorker` never ends when its language's data don't load */
async function startReader(language: string) {
  let endLate: (() => void) | undefined
  try {
    return await new Promise<Worker>((resolve, reject) => {
      const fail = (why: unknown) =>
        reject(why instanceof Error ? why : new Error(String(why)))
      endLate = awakeTimeout(
        () => fail('The reader did not start'),
        WORKER_START_MS
      )
      createWorker(language, undefined, {
        errorHandler: fail,
        workerPath,
        corePath: WebAssembly.validate(SIMD_PROBE) ? simdCore : plainCore,
        langPath: LANG_PATH,
      }).then(resolve, fail)
    })
  } finally {
    endLate?.()
  }
}

/** Has a language's data in the browser's cache, if they can be loaded by now */
async function loadLanguage(language: string) {
  for (const wait of WAITS) {
    await new Promise((resolve) => setTimeout(resolve, wait))
    try {
      const file = await fetch(`${LANG_PATH}/${language}.traineddata.gz`)
      await file.arrayBuffer()
      return
    } catch {
      // (the connection is still lost)
    }
  }
}

const schedulers = new BorrowManager(
  async (language): Promise<Scheduler> => {
    const scheduler = createScheduler()
    let loaded: Promise<void> | undefined
    const promises = Array(workerCount)
      .fill(0)
      .map(async (_) => {
        const worker = await startReader(language).catch(async () => {
          loaded ??= loadLanguage(language)
          await loaded
          return startReader(language)
        })
        scheduler.addWorker(worker)
      })

    await Promise.any(promises).catch(({ errors }: AggregateError) => {
      throw errors[0]
    })
    return scheduler
  },
  (_language, value) => {
    value.then(
      (value) => value.terminate(),
      () => undefined
    )
  }
)

export async function textsFromImage(
  imageData: ImageData,
  options: object | undefined = undefined
): Promise<string[]> {
  const canvas = imageDataToCanvas(imageData)
  const rec = await schedulers.borrow(
    'genshin_fast_09_04_21',
    async (scheduler) =>
      (await (
        await scheduler
      ).addJob('recognize', canvas, options)) as RecognizeResult
  )
  return rec.data.lines.map((line) => line.text)
}
