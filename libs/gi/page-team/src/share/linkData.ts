import { hash53 } from '@genshin-optimizer/engine/optimizers/team'
import { sharedTeamData, TeamShareError } from '@genshin-optimizer/gi/ui'

/*
 * A link can have its team in it (`/t/z.…`, as the DPS calculator's do), so that nobody has to keep
 * it. What is opened from it goes by a short id of these data, and this browser tab keeps them.
 */
const DATA = /^[jz]\.[\w-]+$/
/** ("0" is in no short link's id) */
const DATA_ID = /^0[a-z\d]+$/
const keptAt = (id: string) => `stellar-link-${id}`
const given = new Map<string, string>()

/** The id of the team a link's end (`/t/<it>`) stands for */
export function shareIdIn(end: string): string {
  if (!DATA.test(end)) return end
  const id = `0${hash53(end)}`
  given.set(id, end)
  try {
    sessionStorage.setItem(keptAt(id), end)
  } catch {
    // (no room, or none at all: it is there until the page is left)
  }
  return id
}

/** Whether the team was in the link itself */
export const isGiven = (id: string) => DATA_ID.test(id)

/** The data of the team with this id */
export async function shareData(id: string): Promise<string> {
  if (!isGiven(id)) return sharedTeamData(id)
  const data = given.get(id) ?? sessionStorage.getItem(keptAt(id))
  if (!data) throw new TeamShareError('gone')
  return data
}
