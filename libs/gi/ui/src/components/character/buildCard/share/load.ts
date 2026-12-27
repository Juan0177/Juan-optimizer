import type { KqmCardData, KqmCardMember } from '../renderKqmCard'
import type {
  VersionsCardData,
  VersionsCardMember,
} from '../renderVersionsCard'
import { loadImage, loadShareFont } from '../shareStyle'
import { elementHue } from './elements'
import type { TeamPictureModel, VersionsPictureModel } from './model'
import { joinNotes } from './notes'

/** The members whose splash art a layout draws, `small`: from its small copy */
export type ArtNeed = { art?: 'main' | 'all'; small?: boolean }

const loadMember = async <M extends KqmCardMember | VersionsCardMember>(
  m: M,
  art: boolean,
  small?: boolean
) => {
  const [face, splash, weapon, sets] = await Promise.all([
    loadImage(m.face),
    loadImage(art ? (small && m.splashSmall) || m.splash || '' : ''),
    loadImage(m.weapon.icon ?? ''),
    Promise.all(m.sets.map((set) => loadImage(set.icon ?? ''))),
  ])
  return {
    ...m,
    hue: elementHue(m),
    face,
    splash,
    weapon: { ...m.weapon, icon: weapon },
    sets: m.sets.map((set, i) => ({ ...set, icon: sets[i] })),
  }
}

const ready = () =>
  Promise.all([loadImage('/favicon.svg'), loadShareFont()]).then(
    async ([mark]) => {
      await document.fonts?.ready
      return mark
    }
  )

export const mainOf = <M extends { share?: number }>(members: readonly M[]) =>
  members.reduce<M | undefined>(
    (best, m) => (!best || (m.share ?? 0) > (best.share ?? 0) ? m : best),
    undefined
  )

export async function teamModel(
  data: KqmCardData,
  { art, small }: ArtNeed
): Promise<TeamPictureModel> {
  const main = mainOf(data.members)
  const [mark, members] = await Promise.all([
    ready(),
    Promise.all(
      data.members.map((m) =>
        loadMember(m, art === 'all' || (art === 'main' && m === main), small)
      )
    ),
  ])
  const { labels, total, dps, seconds, enemy, notes } = data
  return {
    name: data.name,
    mode: data.mode,
    members,
    figure: dps ?? total,
    unit: dps ? labels.dps : labels.dpr,
    line: joinNotes([dps && `${total} ${labels.dpr}`, seconds]),
    total,
    dps,
    seconds,
    rotations: data.rotations.filter((r) => r.turns.length),
    enemy,
    notes,
    foot: joinNotes([enemy && `${labels.enemy} ${enemy}`, notes]),
    stamp: labels.siteName,
    mark,
    labels,
    detailsNote: data.detailsNote, // juanlab
  }
}

export async function versionsModel(
  data: VersionsCardData,
  { art, small }: ArtNeed
): Promise<VersionsPictureModel> {
  const [mark, teams] = await Promise.all([
    ready(),
    Promise.all(
      data.teams.map(async (team) => ({
        ...team,
        members: (
          await Promise.all(
            team.members.map((m) => loadMember(m, art === 'all', small))
          )
        ).map((m) => ({
          ...m,
          share: m.share === undefined ? '–' : `${Math.round(m.share * 100)}%`,
        })),
      }))
    ),
  ])
  const best = Math.max(...data.teams.map((team) => team.value), 0) || 1
  return {
    title: data.title,
    mode: data.mode,
    teams: teams.map((team) => ({
      ...team,
      ratio: team.value / best,
      rotations: team.rotations.filter((r) => r.turns.length),
    })),
    ranked: !!data.ranked,
    foot: data.notes,
    stamp: data.labels.stamp,
    mark,
    labels: data.labels,
    detailsNote: data.detailsNote, // juanlab
  }
}
