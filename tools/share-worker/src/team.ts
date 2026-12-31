/** What a link's preview shows of its team */
export interface TeamInBrief {
  name: string
  /** The first team's members, as the game's data name them ("RaidenShogun") */
  members: string[]
  dps?: number
}

/** A team link's data, and the results of its team's run (not looked into) after a `~` */
const FORM = /^([zj])\.([A-Za-z0-9_-]+)(~z\.[A-Za-z0-9_-]+)?$/
/** Bytes of the JSON once unpacked: a small text must not unpack to a huge one */
const MAX_JSON = 1_500_000
const MAX_TEAMS = 10
const MAX_MEMBERS = 4
const MAX_NAME = 60

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function bytesOf(base64Url: string) {
  const binary = atob(base64Url.replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(binary, (char) => char.charCodeAt(0))
}

async function inflated(bytes: Uint8Array) {
  const reader = new Blob([bytes])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'))
    .getReader()
  const decoder = new TextDecoder()
  let text = ''
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return text + decoder.decode()
    size += value.byteLength
    if (size > MAX_JSON) {
      await reader.cancel()
      return undefined
    }
    text += decoder.decode(value, { stream: true })
  }
}

/** The team in a link's data; undefined when there is none */
export async function teamInBrief(
  data: string
): Promise<TeamInBrief | undefined> {
  const [, kind, body] = FORM.exec(data) ?? []
  if (!body) return undefined
  try {
    const bytes = bytesOf(body)
    const text =
      kind === 'z' ? await inflated(bytes) : new TextDecoder().decode(bytes)
    const link: unknown = text && JSON.parse(text)
    if (!isObject(link) || link['format'] !== 'stellar-team') return undefined
    const { teams } = link
    if (!Array.isArray(teams) || !teams.length || teams.length > MAX_TEAMS)
      return undefined
    const [first] = teams.map(membersOf)
    if (!first || !teams.every(membersOf)) return undefined
    const { name, reference } = teams[0]
    const dps = isObject(reference) ? reference['dps'] : undefined
    return {
      name: typeof name === 'string' ? name.trim().slice(0, MAX_NAME) : '',
      members: first,
      ...(typeof dps === 'number' && dps > 0 && Number.isFinite(dps)
        ? { dps }
        : {}),
    }
  } catch {
    return undefined
  }
}

function membersOf(team: unknown): string[] | undefined {
  const members = isObject(team) ? team['members'] : undefined
  if (
    !Array.isArray(members) ||
    !members.length ||
    members.length > MAX_MEMBERS
  )
    return undefined
  const keys = members.map((member) =>
    isObject(member) ? member['character'] : undefined
  )
  return keys.every(
    (key): key is string =>
      typeof key === 'string' && /^[A-Za-z]{2,40}$/.test(key)
  )
    ? keys
    : undefined
}
