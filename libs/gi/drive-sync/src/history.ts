import { isReplaced } from './compare'
import type { Drive } from './drive'
import { hasSameData, type Texts } from './entries'
import { merged } from './merge'
import { unpack } from './pack'
import {
  allIn,
  isAmong,
  latestOf,
  newestOfEach,
  type Version,
} from './versions'

/** What a database was at one time */
export interface Point {
  texts: Texts
  /** Whose changes it has (see `versions.ts`) */
  has: readonly string[]
}
export interface Together extends Point {
  /** A change that one of them has (saved in Drive) gave way to one of another */
  isOver: boolean
}

interface Options {
  drive: Pick<Drive, 'read'>
  /** The database's versions in Drive */
  line: readonly Version[]
  /** The version this device has: it may no longer be in Drive */
  last?: Point & { id: string }
  /** What is here now: most of it is in the versions too */
  here: Texts
  upToDate(texts: Texts, dbVersion: number): Texts
}

/** A database's versions in Drive, read and put together */
export class History {
  private line: readonly Pick<Version, 'id' | 'has'>[]
  private read = new Map<string, { texts: Texts; version: Version }>()

  constructor(private options: Options) {
    const { line, last } = options
    this.line = last ? [last, ...line.filter(({ id }) => id !== last.id)] : line
  }

  private async textsOf(id: string): Promise<Texts> {
    const { drive, line, last, here, upToDate } = this.options
    if (id === last?.id) return last.texts
    const known = this.read.get(id)
    if (known) return known.texts
    const version = line.find((v) => v.id === id)!
    const texts = upToDate(
      await unpack(await drive.read(version), here),
      version.dbVersion
    )
    this.read.set(id, { texts, version })
    return texts
  }

  /** `versions`, put together one after the other, the first one on what is here (`own`) */
  async together(
    versions: readonly Pick<Version, 'id' | 'has'>[],
    own?: Together
  ): Promise<Together> {
    let all = own
    for (const version of versions) {
      const drive = await this.textsOf(version.id)
      const has = allIn(version)
      if (!all) {
        all = { texts: drive, has, isOver: false }
        continue
      }
      const origin = await this.originOf(all.has, has)
      const texts = merged({ origin, here: all.texts, drive })
      // (of what is here, only what this device saved: the rest is no version yet)
      const saved = all === own ? this.options.last!.texts : all.texts
      all = {
        texts,
        has: newestOfEach([...all.has, ...has]),
        isOver:
          all.isOver ||
          [saved, drive].some((side) => isReplaced(origin, side, texts)),
      }
    }
    return all ?? { texts: new Map(), has: [], isOver: false }
  }
  /**
   * What two were made from: the latest versions that both have the changes of, put together (they
   * are several when both were made from the same two). When none is left in Drive, nothing: what
   * only one of the two has is then new there, not deleted on the other
   */
  private async originOf(
    ours: readonly string[],
    theirs: readonly string[]
  ): Promise<Texts> {
    const shared = this.line.filter(
      (v) => isAmong(v, ours) && isAmong(v, theirs)
    )
    return (await this.together(latestOf(shared))).texts
  }

  /** A version read before that has just these */
  same(texts: Texts): Version | undefined {
    for (const { texts: other, version } of this.read.values())
      if (hasSameData(texts, other)) return version
    return undefined
  }
}
