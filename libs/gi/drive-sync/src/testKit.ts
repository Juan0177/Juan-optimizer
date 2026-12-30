import { Blob } from 'node:buffer'
import {
  copyKeyOf,
  getAppStorage,
  loadJsonOrB64GzipFromStorage,
  SandboxStorage,
} from '@genshin-optimizer/common/database'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { vi } from 'vitest'
import { thisDevice } from './device'
import { DriveError } from './drive'
import { type RunFile, runFileName, runProperties, runsAmong } from './runFiles'
import type { SlotNotes } from './store'
import { type Choice, type Env, syncAll } from './sync'
import { newRunsMemory, type RunsLeft, syncRuns } from './syncRuns'
import {
  type DriveFile,
  fileNameOf,
  propertiesOf,
  SLOTS,
  type Slot,
  versionIn,
  versionsIn,
} from './versions'

// (jsdom's can't be read as a stream)
Object.assign(globalThis, { Blob })

/** Random numbers from 0 to 1, the same ones for a seed */
export const randomOf = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
/** Those a random test runs with: `SYNC_SEEDS=<first>,<count>` */
export function seedsOf(count: number): number[] {
  const [first = 0, length = count] =
    process.env['SYNC_SEEDS']?.split(',').map(Number) ?? []
  return Array.from({ length }, (_, i) => first + i)
}

/** A JSON text with one byte for each letter */
export const escaped = (text: string) =>
  text.replace(
    /[\u0100-\uffff]/g,
    (letter) => `\\u${letter.charCodeAt(0).toString(16).padStart(4, '0')}`
  )

/** The player's Drive, and a clock */
export class FakeDrive {
  now = Date.parse('2026-12-30T08:00:00Z')
  files = new Map<string, DriveFile & { content: ArrayBuffer }>()
  isOffline = false
  requests: string[] = []
  /** Run once, before the next save is done: something else happens in between */
  meanwhile: (() => Promise<void>) | undefined
  /** The save after this many more is lost on the way back: Drive has it, the device never hears so */
  failAfter = Number.POSITIVE_INFINITY
  /** The next save is done twice: a browser asks again by itself where no answer comes */
  savesTwice = false

  /** The request after this many more does not get through */
  failIn = Number.POSITIVE_INFINITY
  /** How long it takes till a file saved now is in the list */
  listedAfter = 0
  private listed = new Map<string, number>()
  private saves = 0

  private async asked(name: string) {
    this.requests.push(name)
    const isLost = this.failIn-- <= 0
    if (isLost) this.failIn = Number.POSITIVE_INFINITY
    if (isLost || this.isOffline)
      throw new DriveError('offline', 'No connection')
  }
  private async add(
    name: string,
    properties: Record<string, string>,
    content: ArrayBuffer
  ): Promise<DriveFile> {
    const { meanwhile } = this
    this.meanwhile = undefined
    await meanwhile?.()
    for (const [key, value] of Object.entries(properties))
      if (new TextEncoder().encode(key + value).length > 124)
        throw new Error(`${key} is too long for Drive`)
    const add = (id: string, listedAt: number) => {
      this.now++
      const file = {
        id,
        createdTime: new Date(this.now).toISOString(),
        size: String(content.byteLength),
        appProperties: properties,
        content,
      }
      this.files.set(id, file)
      this.listed.set(id, listedAt)
      return file
    }
    if (this.savesTwice) add(`${name}-first`, this.now)
    this.savesTwice = false
    const file = add(`${name}-file`, this.now + this.listedAfter)
    if (this.failAfter-- <= 0) {
      this.failAfter = Number.POSITIVE_INFINITY
      throw new DriveError('offline', 'Lost on the way back')
    }
    return file
  }
  /** What one page asks of it */
  connect(): Env['drive'] {
    let files: DriveFile[] = []
    let savedRuns: { run: RunFile; at: number }[] = []
    const listedRuns = () => runsAmong(files)
    return {
      ...this.api,
      versions: async () => {
        const versions = await this.api.versions()
        files = this.list()
        if (!files.length) savedRuns = []
        return versions
      },
      listedRuns,
      runs: () => {
        savedRuns = savedRuns.filter(({ at }) => this.now - at < 60_000)
        const runs = [...savedRuns.map(({ run }) => run), ...listedRuns()]
        return [...new Map(runs.map((run) => [run.file, run])).values()]
      },
      saveRun: async (run, content) => {
        await this.asked('saveRun')
        // (Drive's ids are in no order)
        const id = (this.saves++ * 7919 + 5000) % 10007
        const file = await this.add(
          `${runFileName(run)}-${id}`,
          runProperties(run, content.byteLength),
          content
        )
        for (const run of runsAmong([file]))
          savedRuns.push({ run, at: this.now })
      },
      remove: async ({ file }) => {
        savedRuns = savedRuns.filter(({ run }) => run.file !== file)
        await this.api.remove({ file })
      },
    }
  }
  private list = () =>
    [...this.files.values()].filter(
      ({ id }) => (this.listed.get(id) ?? 0) <= this.now
    )
  /** What runs found, as it has it now */
  get runs() {
    return runsAmong([...this.files.values()])
  }
  private readonly api: Omit<Env['drive'], 'runs' | 'listedRuns' | 'saveRun'> =
    {
      hasNews: async () => true,
      versions: async () => {
        await this.asked('versions')
        return versionsIn(this.list())
      },
      read: async ({ file }) => {
        await this.asked('read')
        const found = this.files.get(file)
        if (!found) throw new DriveError('missing', 'No such file')
        return found.content
      },
      save: async (version, content) => {
        await this.asked('save')
        const properties = propertiesOf(version, content.byteLength)
        return versionIn(
          await this.add(fileNameOf(version), properties, content)
        )!
      },
      has: async (file) => {
        await this.asked('has')
        return this.files.has(file)
      },
      remove: async ({ file }) => {
        await this.asked('remove')
        this.files.delete(file)
      },
    }
}

/**
 * A device with its own data: they are the page's (`localStorage`) while it does something, one
 * device at a time
 */
export class FakeDevice {
  private saved: [string, string][] = []
  private notes = new Map<Slot, SlotNotes>()
  private static using: FakeDevice[] = []
  private recent: Env['recent'] = new Map()
  private asked: Env['asked'] = new Map()
  private runs = newRunsMemory()
  private api: Env['drive']
  /** What its last round left of what runs found */
  left: RunsLeft | undefined
  isFree = true
  /** Whether this tab has heard of all another one saved */
  isCurrent = true
  /** How far its clock is off */
  clockOffset = 0
  /** The page is closed after so many steps of a round: nothing more is done, noted or asked then */
  closesAfter = Number.POSITIVE_INFINITY
  private isClosed = false
  site = '2.1.0+beta'
  /** Its storage has the letters of its teams escaped: half the memory */
  isNarrow = false
  /** The entries that this version of the site does not know, and leaves out as it opens a database */
  unknown: RegExp | undefined
  account = 'account'
  db!: ArtCharDatabase

  constructor(
    readonly name: string,
    readonly drive: FakeDrive
  ) {
    this.api = drive.connect()
  }

  private load() {
    localStorage.clear()
    for (const [key, value] of this.saved) localStorage.setItem(key, value)
    this.open()
  }
  private keep() {
    this.saved = Object.keys(localStorage).map((key) => {
      const text = localStorage.getItem(key)!
      return [
        key,
        this.isNarrow && key.startsWith('team_') ? escaped(text) : text,
      ]
    })
  }
  open() {
    if (this.unknown)
      getAppStorage().removeForKeys((key) => this.unknown!.test(key))
    this.db = new ArtCharDatabase(getAppStorage().getDBIndex(), getAppStorage())
  }
  /** `parts`, of which none does anything once the page is closed */
  private whileOpen<T extends object>(
    parts: T,
    isStep: (name: string) => boolean
  ): T {
    return new Proxy(parts, {
      get: (_, name) => {
        const act = Reflect.get(parts, name) as (...args: unknown[]) => unknown
        return (...args: unknown[]) => {
          if (isStep(String(name)) && this.closesAfter-- <= 0)
            this.isClosed = true
          if (this.isClosed) throw new Error('Closed')
          return act(...args)
        }
      },
    })
  }
  async use<T>(act: (device: this) => T | Promise<T>): Promise<T> {
    const before = FakeDevice.using.at(-1)
    before?.keep()
    FakeDevice.using.push(this)
    const time = Date.now()
    if (this.clockOffset) vi.setSystemTime(this.drive.now + this.clockOffset)
    this.load()
    try {
      return await act(this)
    } finally {
      this.keep()
      if (this.clockOffset) vi.setSystemTime(time)
      FakeDevice.using.pop()
      before?.load()
    }
  }
  get env(): Env {
    const device = thisDevice(() => this.isFree)
    return {
      account: this.account,
      site: this.site,
      deviceName: this.name,
      drive: this.whileOpen(this.api, (name) => !/runs$/i.test(name)),
      device: this.whileOpen(
        {
          ...device,
          isCurrent: async () => this.isCurrent,
          opened: (...args) => {
            const texts = device.opened(...args)
            for (const key of [...texts.keys()])
              if (this.unknown?.test(key)) texts.delete(key)
            return texts
          },
        },
        (name) => /^(takeIn|put|use|sign|change|see)$/.test(name)
      ),
      notes: this.whileOpen(
        {
          get: async (slot) => this.notes.get(slot),
          set: async (slot, notes) =>
            void this.notes.set(slot, structuredClone(notes)),
        },
        (name) => name === 'set'
      ),
      now: () => this.drive.now + this.clockOffset,
      recent: this.recent,
      asked: this.asked,
      runs: this.runs,
    }
  }
  sync(choices?: Partial<Record<Slot, Choice>>) {
    return this.use(async () => {
      this.drive.now += 1000
      const asked = new Map(
        SLOTS.flatMap((slot) =>
          choices?.[slot] ? [[slot, choices[slot]]] : []
        )
      )
      try {
        const { env } = this
        const results = await syncAll(env, asked)
        this.left = await syncRuns(env, results)
        if (this.isClosed) throw new Error('Closed')
        this.open()
        return results
      } finally {
        // (what could not be done then is no fault of it)
        if (this.isClosed) this.runs = newRunsMemory()
        this.isClosed = false
      }
    })
  }
  /** Makes another slot's database the active one, as the settings page does */
  switchTo(slot: Slot) {
    return this.use(async () => {
      const { db } = this
      if (db.dbIndex === slot) return
      await db.toExtraLocalDBAsync()
      const saved = loadJsonOrB64GzipFromStorage(copyKeyOf(slot))
      const other = new ArtCharDatabase(slot, new SandboxStorage(saved))
      other.swapStorage(db)
      this.db = other
    })
  }
  /**
   * The returned function: the device went off before its last changes were on its disk. It has the
   * data it had when this was called, or the notes of its rounds from then, or both
   */
  async beforeGoingOff() {
    await this.use(() => undefined)
    const { saved } = this
    const notes = new Map(this.notes)
    return (lost: 'data' | 'notes' | 'both' = 'data') => {
      if (lost !== 'notes') this.saved = saved
      if (lost !== 'data') this.notes = new Map(notes)
      this.reload()
    }
  }
  /** The copy in Drive was deleted: the next round saves these data there again */
  startAnew() {
    this.notes.clear()
    this.recent.clear()
  }
  /** A page opened anew: nothing of the last rounds is in memory */
  reload() {
    this.recent = new Map()
    this.asked = new Map()
    this.runs = newRunsMemory()
    this.api = this.drive.connect()
  }
  /** What a slot has here */
  entries(slot: Slot = 1) {
    return this.use(({ env }) => new Map(env.device.read(slot).texts))
  }
}
