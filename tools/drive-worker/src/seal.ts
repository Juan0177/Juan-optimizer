/** What the Worker hands out to get back later: only it can read or make one */

const encoder = new TextEncoder()
const IV_BYTES = 12

/** `kind` goes into the seal: one made as a state can't be used as a grant */
export type SealKind = 'state' | 'grant'

async function keyOf(secret: string): Promise<CryptoKey> {
  const bytes = await crypto.subtle.digest('SHA-256', encoder.encode(secret))
  return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, [
    'encrypt',
    'decrypt',
  ])
}

const toText = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')
const toBytes = (text: string) =>
  Uint8Array.from(
    atob(text.replaceAll('-', '+').replaceAll('_', '/')),
    (char) => char.charCodeAt(0)
  )

export async function seal(
  kind: SealKind,
  value: unknown,
  secret: string
): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES))
  const sealed = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: encoder.encode(kind) },
    await keyOf(secret),
    encoder.encode(JSON.stringify(value))
  )
  const all = new Uint8Array(IV_BYTES + sealed.byteLength)
  all.set(iv)
  all.set(new Uint8Array(sealed), IV_BYTES)
  return toText(all)
}

/** Nothing when it is not one of this Worker's, or was changed */
export async function unseal<T>(
  kind: SealKind,
  text: string,
  secret: string
): Promise<T | undefined> {
  try {
    const all = toBytes(text)
    const plain = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: all.subarray(0, IV_BYTES),
        additionalData: encoder.encode(kind),
      },
      await keyOf(secret),
      all.subarray(IV_BYTES)
    )
    return JSON.parse(new TextDecoder().decode(plain)) as T
  } catch {
    return undefined
  }
}
