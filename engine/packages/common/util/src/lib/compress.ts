import { gunzipSync, gzipSync, strFromU8, strToU8 } from 'fflate'

export function compressToB64Gzip(obj: object) {
  // (no timestamp in the header: the same data give the same text, which is not saved again)
  return btoa(
    strFromU8(gzipSync(strToU8(JSON.stringify(obj)), { mtime: 0 }), true)
  )
}

/** Off-main-thread gzip via native CompressionStream when available, falling back to fflate. */
export async function compressToB64GzipAsync(obj: object): Promise<string> {
  if (typeof CompressionStream === 'undefined') return compressToB64Gzip(obj)
  try {
    const input = strToU8(JSON.stringify(obj))
    const stream = new CompressionStream('gzip')
    const writer = stream.writable.getWriter()
    const writePromise = writer.write(input).then(() => writer.close())
    const reader = stream.readable.getReader()
    const readPromise = (async () => {
      const chunks: Uint8Array[] = []
      let total = 0
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        chunks.push(value)
        total += value.byteLength
      }
      return { chunks, total }
    })()
    const [, { chunks, total }] = await Promise.all([writePromise, readPromise])
    const bytes = new Uint8Array(total)
    let offset = 0
    for (const chunk of chunks) {
      bytes.set(chunk, offset)
      offset += chunk.byteLength
    }
    // Zero the RFC 1952 MTIME header field when FHCRC is absent so identical inputs stay identical.
    if (
      bytes.length >= 10 &&
      bytes[0] === 0x1f &&
      bytes[1] === 0x8b &&
      (bytes[3] & 2) === 0
    ) {
      bytes[4] = 0
      bytes[5] = 0
      bytes[6] = 0
      bytes[7] = 0
    }
    return btoa(strFromU8(bytes, true))
  } catch {
    return compressToB64Gzip(obj)
  }
}

export function unzipFromB64Gzip(b64Gzip: string) {
  return strFromU8(gunzipSync(strToU8(atob(b64Gzip), true)))
}
