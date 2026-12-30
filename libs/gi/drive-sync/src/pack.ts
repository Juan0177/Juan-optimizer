import type { Changes, Texts } from './entries'
import { isSameText, unescaped } from './json'

/*
 * A version's file in Drive: gzip of a text, one line per entry: its key, a tab, then `=` and its
 * JSON as it is (which has no line break), or `~` and the text as a JSON string (which could have).
 *
 * A database can have 70 MB of texts: the page answers in between their parts.
 */

const TAB = 9
const LINE = 10
/** How much is done at once (characters or bytes) */
const AT_ONCE = 1_000_000

/** (not out of sight: timers are slow there, and the page may be closed soon) */
const pause = async () => {
  if (document.visibilityState === 'visible')
    await new Promise((resolve) => setTimeout(resolve))
}

export async function pack(texts: Texts): Promise<ArrayBuffer> {
  const { readable, writable } = new CompressionStream('gzip')
  const packed = new Response(readable).arrayBuffer()
  const writer = writable.getWriter()
  const encoder = new TextEncoder()
  let lines = ''
  for (const [key, saved] of texts) {
    // (the same database is the same file, whichever device it is from)
    const text = unescaped(saved)
    lines += `${key}\t${text.includes('\n') ? `~${JSON.stringify(text)}` : `=${text}`}\n`
    if (lines.length < AT_ONCE) continue
    await writer.write(encoder.encode(lines))
    lines = ''
    await pause()
  }
  await writer.write(encoder.encode(lines))
  await writer.close()
  return packed
}

async function unzipped(packed: ArrayBuffer): Promise<Uint8Array> {
  const reader = new Blob([packed])
    .stream()
    .pipeThrough(new DecompressionStream('gzip'))
    .getReader()
  const parts: Uint8Array[] = []
  let size = 0
  let sincePause = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    parts.push(value)
    size += value.length
    sincePause += value.length
    if (sincePause < AT_ONCE) continue
    sincePause = 0
    await pause()
  }
  const bytes = new Uint8Array(size)
  let at = 0
  for (const part of parts) {
    bytes.set(part, at)
    at += part.length
  }
  return bytes
}

/**
 * The entries of a file. A text that `known` has too is the same string: a database that hardly
 * changed takes no second time its memory
 */
export async function unpack(
  packed: ArrayBuffer,
  known?: Texts
): Promise<Map<string, string>> {
  const bytes = await unzipped(packed)
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
  const texts = new Map<string, string>()
  let pausedAt = 0
  for (let start = 0; start < bytes.length; ) {
    const end = bytes.indexOf(LINE, start)
    const tab = bytes.indexOf(TAB, start)
    if (end < 0 || tab < 0 || tab > end) throw new Error('Not a saved database')
    const key = decoder.decode(bytes.subarray(start, tab))
    const line = decoder.decode(bytes.subarray(tab + 1, end))
    const text = line[0] === '~' ? JSON.parse(line.slice(1)) : line.slice(1)
    const same = known?.get(key)
    texts.set(key, isSameText(same, text) ? same! : text)
    start = end + 1
    if (start - pausedAt < AT_ONCE) continue
    pausedAt = start
    await pause()
  }
  return texts
}

/**
 * Up to how many characters a note has its entries as a list, the only form that the site read
 * before 2.2.1. A browser takes 127 MB in one note, which has up to four such lists
 */
const LIST_AT_MOST = 10_000_000

/** What one has otherwise than another, where it is much */
export interface PackedChanges {
  texts: ArrayBuffer
  gone: readonly string[]
}
export async function packedChanges(
  changes: Changes
): Promise<PackedChanges | Changes> {
  const size = changes.reduce((sum, [, text]) => sum + (text?.length ?? 0), 0)
  if (size <= LIST_AT_MOST) return changes
  const texts = new Map<string, string>()
  const gone: string[] = []
  for (const [key, text] of changes)
    if (text === null) gone.push(key)
    else texts.set(key, text)
  return { texts: await pack(texts), gone }
}
export async function changesIn(
  changes: PackedChanges | Changes,
  known?: Texts
): Promise<Changes> {
  if (!('texts' in changes)) return changes
  return [
    ...(await unpack(changes.texts, known)),
    ...changes.gone.map((key): Changes[number] => [key, null]),
  ]
}
export const hasNone = (changes: PackedChanges | Changes) =>
  !('texts' in changes) && !changes.length
