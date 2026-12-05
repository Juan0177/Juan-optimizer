import { gunzipSync, gzipSync, strFromU8, strToU8 } from 'fflate'

export function compressToB64Gzip(obj: object) {
  // (no timestamp in the header: the same data give the same text, which is not saved again)
  return btoa(
    strFromU8(gzipSync(strToU8(JSON.stringify(obj)), { mtime: 0 }), true)
  )
}

export function unzipFromB64Gzip(b64Gzip: string) {
  return strFromU8(gunzipSync(strToU8(atob(b64Gzip), true)))
}
