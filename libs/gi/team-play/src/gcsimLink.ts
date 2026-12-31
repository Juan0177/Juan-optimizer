/** A link to a sim's config: gcsim.app's share, sim.kqm.gg's, or an entry of KQM's database */
export interface GcsimLink {
  site: 'gcsim' | 'kqm' | 'kqmdb'
  key: string
  /** Its host, to say where the config came from */
  host: string
}

const KEY = '([A-Za-z0-9_-]{1,150})\\/?(?:[?#]\\S*)?'
const LINKS: { site: GcsimLink['site']; host: string; pattern: RegExp }[] = [
  {
    site: 'gcsim',
    host: 'gcsim.app',
    pattern: new RegExp(
      `^https?:\\/\\/(?:www\\.)?gcsim\\.app\\/(?:sh|(?:v\\d+\\/)?viewer\\/share)\\/${KEY}$`,
      'i'
    ),
  },
  {
    site: 'kqm',
    host: 'sim.kqm.gg',
    pattern: new RegExp(
      `^https?:\\/\\/(?:www\\.)?sim\\.kqm\\.gg\\/(?:sh|(?:v\\d+\\/)?viewer\\/share)\\/${KEY}$`,
      'i'
    ),
  },
  {
    site: 'kqmdb',
    host: 'db.kqm.gg',
    pattern: new RegExp(
      `^https?:\\/\\/(?:www\\.)?db\\.kqm\\.gg\\/db\\/${KEY}$`,
      'i'
    ),
  },
]

/** The link a text is, alone (spaces around it aside) */
export function gcsimLinkOf(text: string): GcsimLink | undefined {
  const t = text.trim()
  for (const { site, host, pattern } of LINKS) {
    const key = pattern.exec(t)?.[1]
    if (key) return { site, key, host }
  }
  return undefined
}

// juanlab: our own Worker (tools/gcsim-worker/juanlab.toml), never Stellar Optimizer's
export const production =
  'https://juanlab-gcsim.gianni-nacu-4055.workers.dev/gcsim/'
const development = 'http://127.0.0.1:8789/gcsim/'
const MAX_CONFIG = 200_000
const FETCH_TIMEOUT_MS = 20_000

function clipConfig(raw: string): { config: string; truncated?: boolean } {
  if (raw.length <= MAX_CONFIG) return { config: raw }
  const cut = raw.lastIndexOf('\n', MAX_CONFIG)
  return {
    config: raw.slice(0, cut > 0 ? cut : MAX_CONFIG),
    truncated: true,
  }
}

/**
 * The config a link holds: KQM's database answers the page itself; a share is read through the
 * site's Worker (gcsim.app's API sends no CORS headers). `error`: `not_found`, `busy` or
 * `upstream_fail`.
 */
export async function fetchGcsimConfig(
  link: GcsimLink,
  signal?: AbortSignal
): Promise<{ config: string; truncated?: boolean } | { error: string }> {
  const controller = new AbortController()
  const onAbort = () => controller.abort()
  if (signal?.aborted) controller.abort()
  else signal?.addEventListener('abort', onAbort, { once: true })
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
  try {
    if (link.site === 'kqmdb') {
      const q = JSON.stringify({ query: { _id: link.key }, limit: 1 })
      const response = await fetch(
        `https://db.kqm.gg/api/db?q=${encodeURIComponent(q)}`,
        { signal: controller.signal }
      )
      if (response.status === 429) return { error: 'busy' }
      if (!response.ok) return { error: 'upstream_fail' }
      const body = (await response.json()) as {
        data?: { _id?: string; config?: unknown }[]
      }
      const entry = body.data?.find((e) => e._id === link.key)
      return typeof entry?.config === 'string' && entry.config.trim()
        ? clipConfig(entry.config)
        : { error: 'not_found' }
    }
    const path = `${link.site}/${link.key}`
    const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(
      globalThis.location?.host ?? ''
    )
    const response = local
      ? await fetch(development + path, { signal: controller.signal }).catch(
          (error) => {
            if (controller.signal.aborted) throw error
            return fetch(production + path, { signal: controller.signal })
          }
        )
      : await fetch(production + path, { signal: controller.signal })
    const body = (await response.json().catch(() => ({}))) as {
      config?: unknown
      truncated?: boolean
      error?: string
    }
    if (!response.ok)
      return {
        error:
          body.error ?? (response.status === 429 ? 'busy' : 'upstream_fail'),
      }
    if (typeof body.config !== 'string' || !body.config.trim())
      return { error: 'upstream_fail' }
    const clipped = clipConfig(body.config)
    return body.truncated || clipped.truncated
      ? { config: clipped.config, truncated: true }
      : { config: clipped.config }
  } catch (error) {
    if (signal?.aborted) throw error
    return { error: 'upstream_fail' }
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  }
}
