import type { LocationKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '../ArtCharDatabase'
import { DataManager } from '../DataManager'
import type { ImportResult, MergeResultCounter } from '../exim'
import { GOSource } from '../exim'
import { idInFile, isCounted } from '../importIds'
import { importWearers } from '../importWearer'

interface Gear {
  location: LocationKey
  lock: boolean
}

/**
 * Artifacts and weapons. An import tells a piece by what it is, whatever its id in the file, and
 * one that is here keeps its id: builds and Undo know it by that.
 */
export abstract class GearDataManager<
  DataKey extends string,
  Cached extends Saved & { id: string },
  Saved extends Gear,
> extends DataManager<string, DataKey, Cached, Saved, ArtCharDatabase> {
  abstract override validate(obj: unknown): Saved | undefined
  /** What no upgrade changes: only pieces of a kind are compared */
  protected abstract kindOf(piece: Saved): string
  /** Whether `piece` is the same as `here`, of its kind, or a later state of it */
  protected abstract compare(
    piece: Saved,
    here: Saved
  ): 'unchanged' | 'upgraded' | undefined
  /** Tells the wearer of a piece that it is gone */
  protected abstract takeOff(piece: Cached): void
  /** Whether an import may remove a piece that the file does not have */
  protected isRemovable(_piece: Cached) {
    return true
  }

  new(value: Saved): string {
    const id = this.generateKey()
    this.set(id, value)
    return id
  }

  /** The pieces here that `piece` is, or was upgraded from: first the one of its wearer */
  findDups(piece: Saved, ids: readonly string[] = this.keys) {
    const kind = this.kindOf(piece)
    const found: Record<'unchanged' | 'upgraded', Cached[]> = {
      unchanged: [],
      upgraded: [],
    }
    for (const id of ids) {
      const here = this.get(id)
      if (!here || this.kindOf(here) !== kind) continue
      const relation = this.compare(piece, here)
      if (relation) found[relation].push(here)
    }
    const isElsewhere = ({ location }: Cached) =>
      Number(location !== piece.location)
    const byWearer = (a: Cached, b: Cached) => isElsewhere(a) - isElsewhere(b)
    return {
      duplicated: found.unchanged.sort(byWearer),
      upgraded: found.upgraded.sort(byWearer),
    }
  }

  /**
   * Which of the pieces here (`ids`) a file's piece is, and what became of it: `changed` when the
   * file has it from before an upgrade, which only its id can tell
   */
  private findHere(
    piece: Saved,
    fileId: string | undefined,
    ids: readonly string[],
    { byFile, match }: ReturnType<typeof importWearers>
  ): [here: Cached, change: 'unchanged' | 'upgraded' | 'changed'] | [] {
    const sameId = fileId && ids.includes(fileId) && this.get(fileId)
    if (sameId) {
      const change =
        this.compare(piece, sameId) ??
        (this.compare(sameId, piece) && 'changed')
      if (change) return [sameId, change]
    }
    const { duplicated, upgraded } = this.findDups(piece, ids)
    const isWearers =
      byFile && piece.location && upgraded[0]?.location === piece.location
    if (duplicated.length && !isWearers) return [match(duplicated), 'unchanged']
    return upgraded.length ? [match(upgraded), 'upgraded'] : []
  }

  /** Takes in the pieces of a file: a step each, so that the page can be drawn in between */
  protected *importGear(
    pieces: readonly Saved[] | undefined,
    counter: MergeResultCounter<Saved>,
    result: ImportResult
  ): Generator<void> {
    const before = this.values
    counter.beforeMerge = before.length
    if (!Array.isArray(pieces) || !pieces.length)
      return yield* this.missingSteps(this.keys, true, counter)
    counter.import = pieces.length

    const { ignoreDups, ids } = result
    const keepsAll = ignoreDups || result.keepWepArtiNotInImport
    const wearers = importWearers(pieces, result.charsBefore)
    const hasLock = pieces.some((piece) => piece?.lock)
    const idsOfKind = new Map<string, string[]>()
    if (!ignoreDups)
      for (const piece of before) {
        const kind = this.kindOf(piece)
        const ids = idsOfKind.get(kind)
        if (ids) ids.push(piece.id)
        else idsOfKind.set(kind, [piece.id])
      }
    // (a counted id that is free may still be in builds here, for a piece that is gone)
    const isFree = (id: string) =>
      !this.get(id) && !(isCounted(id) && before.length)

    const found = new Set<string>()
    for (const inFile of pieces) {
      const piece = this.validate(inFile)
      if (piece) {
        const fileId = result.source === GOSource ? idInFile(inFile) : undefined
        const left = idsOfKind.get(this.kindOf(piece)) ?? []
        const [here, change] = this.findHere(
          piece,
          fileId,
          left.filter((id) => !found.has(id)),
          wearers
        )
        if (here) {
          found.add(here.id)
          super.remove(here.id, false)
          this.takeOff(here)
        }
        const id =
          here?.id ?? (fileId && isFree(fileId) ? fileId : this.generateKey())
        if (fileId && fileId !== id) ids.set(fileId, id)
        const staysUpgraded = here && change === 'changed' && keepsAll
        const merged: Saved = {
          ...(staysUpgraded ? this.deCache(here) : piece),
          location: wearers.wearer(piece.location, here?.location),
          // (a file without a single lock is from a scanner that does not read them)
          lock: here && !hasLock ? here.lock : piece.lock,
        }
        this.setValidated(id, merged, !here)
        if (change) counter[staysUpgraded ? 'unchanged' : change].push(merged)
      } else counter.invalid.push(inFile)
      yield
    }

    const missing = before.filter(
      (piece) => !found.has(piece.id) && this.isRemovable(piece)
    )
    yield* this.missingSteps(
      missing.map(({ id }) => id),
      keepsAll,
      counter
    )
  }
}
