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
    pattern: new RegExp(`^https?:\\/\\/sim\\.kqm\\.gg\\/sh\\/${KEY}$`, 'i'),
  },
  {
    site: 'kqmdb',
    host: 'db.kqm.gg',
    pattern: new RegExp(`^https?:\\/\\/db\\.kqm\\.gg\\/db\\/${KEY}$`, 'i'),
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

const production = 'https://stellaroptimizer.com/api/gcsim/'
const development = 'http://127.0.0.1:8789/gcsim/'

/**
 * The config a link holds: KQM's database answers the page itself; a share is read through the
 * site's Worker (gcsim.app's API sends no CORS headers). `error`: `not_found`, `busy` or
 * `upstream_fail`.
 */
export async function fetchGcsimConfig(
  link: GcsimLink,
  signal?: AbortSignal
): Promise<{ config: string } | { error: string }> {
  try {
    if (link.site === 'kqmdb') {
      const q = JSON.stringify({ query: { _id: link.key }, limit: 1 })
      const response = await fetch(
        `https://db.kqm.gg/api/db?q=${encodeURIComponent(q)}`,
        { signal }
      )
      if (!response.ok) return { error: 'upstream_fail' }
      const body = (await response.json()) as {
        data?: { _id?: string; config?: unknown }[]
      }
      const entry = body.data?.find((e) => e._id === link.key)
      return typeof entry?.config === 'string' && entry.config.trim()
        ? { config: entry.config }
        : { error: 'not_found' }
    }
    const path = `${link.site}/${link.key}`
    const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(
      globalThis.location?.host ?? ''
    )
    const response = local
      ? await fetch(development + path, { signal }).catch((error) => {
          if (signal?.aborted) throw error
          return fetch(production + path, { signal })
        })
      : await fetch(production + path, { signal })
    const body = (await response.json().catch(() => ({}))) as {
      config?: unknown
      error?: string
    }
    if (!response.ok)
      return {
        error:
          body.error ?? (response.status === 429 ? 'busy' : 'upstream_fail'),
      }
    return typeof body.config === 'string' && body.config.trim()
      ? { config: body.config }
      : { error: 'upstream_fail' }
  } catch (error) {
    if (signal?.aborted) throw error
    return { error: 'upstream_fail' }
  }
}
