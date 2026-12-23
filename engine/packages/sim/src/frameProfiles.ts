import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { FRAME_ACTIONS } from './actionFrames'
import { chargeAfter, type FrameTrace } from './frameTrace'
import { kitModels } from './kits'
import type { RotationAction } from './parse'
import { parseActions } from './parseActions'
import { actionVariants } from './rotationTokens'
import { type SimulationRequest, simulateRotation } from './simulate'
import type { FrameData, SimulationResult } from './simulationTypes'
import type { ActionVariant } from './types'

export interface FrameProfile {
  key: string
  action: RotationAction
  variant?: ActionVariant
  trace: FrameTrace
  setup?: string
  source: string
  basis?: 'estimate' | 'count' | 'play'
}

type Team = Pick<
  SimulationRequest,
  'members' | 'constellations' | 'elements' | 'gear'
>

// State entry sequences, never timing tables. Only versions the current kit actually plays are kept.
const setups: Partial<Record<CharacterKey, string[]>> = {
  Anastasya: [
    'hE',
    'hE Q',
    'hE Q N5',
    'hE Q N5 E',
    'hE Q N5 E E',
    'hE Q N5 E E E',
  ],
  AratakiItto: ['N4', 'N4 CA', 'N4 CA CA'],
  Alhaitham: ['hE'],
  Chasca: ['E'],
  Chiori: ['E'],
  Clorinde: ['E'],
  Columbina: ['W2'],
  Cyno: ['Q'],
  Danica: ['E', 'E N4', 'Q'],
  Dehya: ['E', 'Q'],
  Diluc: ['E', 'E E'],
  Diona: ['Q'],
  Durin: ['E'],
  Faruzan: ['E'],
  Fischl: ['E'],
  Flins: ['E', 'E E'],
  Freminet: ['E', 'E N2', 'E N4'],
  Furina: ['CA'],
  Gaming: ['E', 'Q E'],
  Ganyu: ['E'],
  HuTao: ['E'],
  Iansan: ['E'],
  Ifa: ['E'],
  Jahoda: ['E'],
  Kachina: ['E', 'hE'],
  KamisatoAyato: ['E'],
  Keqing: ['E'],
  Kinich: ['E', 'E N4'],
  KujouSara: ['E'],
  LanYan: ['E'],
  Lauma: ['CA N1'],
  Linnea: ['E', 'E E E E'],
  Lohen: ['E N4'],
  Lyney: ['Q'],
  Mavuika: ['hE', 'Q'],
  Mitya: ['E', 'E E'],
  Mualani: ['E', 'E D J D'],
  Nefer: ['E N1'],
  Nilou: ['E'],
  Odette: ['E'],
  Prune: ['E'],
  RaidenShogun: ['Q'],
  Razor: ['Q'],
  Skirk: ['E'],
  Tartaglia: ['E'],
  Tighnari: ['E'],
  Valeriy: ['E', 'E CA E'],
  Varesa: ['E', 'Q', 'Q E', 'Q E C P'],
  Varka: ['E', 'E CA N5', 'E CA N5 CA N5'],
  Vesna: ['E', 'E E', 'E E E', 'E E E Q', 'E E E Q E'],
  Vodyanitsa: ['N4', 'CA', 'E', 'Q', 'D', 'J'],
  Wanderer: ['E'],
  Xianyun: ['E', 'E E', 'E E E', 'Q'],
  Xiao: ['Q'],
  Xilonen: ['E'],
  Zibai: ['E', 'E N4'],
}

function sourceFor(member: CharacterKey, key: string) {
  const source = kitModels[member]?.source ?? member
  if (member === 'Anastasya' && /@honor|@doom|@c6doom|skillHold/.test(key))
    return 'kqmsim · 47a6bc7 · live 7.3'
  if (member === 'Vodyanitsa' && /^(normal|charged|burst)/.test(key))
    return 'gcsim · 346047506'
  if (member === 'Vodyanitsa' && key.startsWith('skill'))
    return "gcsim's count sheet"
  if (member === 'Linnea' && !/^charged/.test(key)) return "gcsim's count sheet"
  if (member === 'Danica' && /anchor|battleMaid|cleansingEdict/.test(key))
    return 'Danica.ts · live 7.3'
  if (member === 'Danica') return 'kqmsim · 7bdf45f · live 7.3'
  return source
    .replace(
      /^https:\/\/github.com\/KQM-git\/kqmsim\/tree\/(\w{7})\w+\/internal\/characters\//,
      'kqmsim · $1 · '
    )
    .replace('gcsim (AGPLv3), internal/characters/', 'gcsim · ')
}

export function playedProfile(
  step: SimulationResult['actions'][number],
  action: RotationAction
): FrameProfile | undefined {
  if (!step.frameKey || !step.trace) return
  return {
    key: step.trace.key,
    action,
    variant: step.trace.timingVariant ?? step.variant,
    trace: step.trace,
    source: sourceFor(step.characterKey, step.trace.key),
    basis:
      step.characterKey === 'Danica'
        ? /cleansingEdict/.test(step.frameKey)
          ? 'estimate'
          : 'play'
        : step.characterKey === 'Anastasya' &&
            /@honor|@doom|@c6doom|skillHold/.test(step.trace.key)
          ? 'count'
          : (step.characterKey === 'Vodyanitsa' &&
                step.frameKey.startsWith('skill')) ||
              (step.characterKey === 'Linnea' &&
                !step.frameKey.startsWith('charged'))
            ? 'count'
            : undefined,
  }
}

export function actionFrameProfiles(
  team: Team,
  member: CharacterKey,
  frameData?: FrameData
) {
  const kit = kitModels[member]
  const profiles = new Map<string, FrameProfile>()
  if (!kit) return profiles
  const words = [
    ...FRAME_ACTIONS.map((a) => a.text),
    'N6',
    ...actionVariants(member, team.constellations[member]).map(
      (t) => t.split(' ')[0]
    ),
  ]
  if (kit.plungeHeights)
    words.push('LP', 'HP', 'LP[collision]', 'HP[collision]')
  if (member === 'Fischl') words.push('E[recast]')
  if (member === 'Alhaitham') words.push('LP[short]')
  if (member === 'Kirara') words.push('hE[short]')
  const read = (text: string) => parseActions(text, [], member, member)
  const actions = words.flatMap(read)
  const probe = (
    setup: string,
    action: RotationAction,
    leader?: CharacterKey,
    leadText = ''
  ) => {
    const before = setup ? read(setup) : []
    const lead = leader
      ? [
          {
            characterKey: leader,
            actions: parseActions(leadText, [], leader, leader),
          },
        ]
      : []
    const sim = simulateRotation({
      members: team.members,
      constellations: team.constellations,
      elements: team.elements,
      gear: team.gear,
      rotation: {
        steps: [
          ...lead,
          { characterKey: member, actions: [...before, action] },
        ],
        warnings: [],
        loopsTo: member,
      },
      frameData,
      repeats: 1,
      keep: 'all',
      recordMeters: false,
      recordFrames: true,
    })
    const step = sim.actions.find(
      (a) => a.index === before.length + (lead[0]?.actions.length ?? 0)
    )
    if (!step?.trace || profiles.has(step.trace.key)) return
    const profile = playedProfile(step, action)
    if (!profile) return
    profile.setup = leader
      ? `${leader} ${leadText} → ${member} ${setup}`
      : setup
    profiles.set(profile.key, profile)
  }
  for (const a of actions) probe('', a)
  probe('D', read('J')[0])
  if (member === 'KaedeharaKazuha')
    for (const setup of ['E', 'hE']) probe(setup, read('P')[0])
  for (const setup of chargeAfter[member] ?? [])
    for (const action of actions.filter((a) => a.kind === 'charged'))
      probe(setup, action)
  for (const setup of setups[member] ?? []) {
    for (const action of actions) {
      if (
        member === 'Vodyanitsa' &&
        action.kind !== 'normal' &&
        action.kind !== 'charged'
      )
        continue
      if (member === 'Anastasya' && setup !== 'hE' && action.text !== 'E')
        continue
      if (member === 'Mavuika' && setup === 'Q' && action.spins) continue
      probe(setup, action)
    }
  }
  if (team.members.includes('Xianyun') && member !== 'Xianyun')
    for (const action of actions.filter(
      (a) => a.kind === 'plunge' || a.kind === 'jump'
    ))
      probe(action.kind === 'plunge' ? 'J' : '', action, 'Xianyun', 'Q')
  if (
    team.members.includes('Xingqiu') &&
    ['Nefer', 'Columbina', 'Prune'].includes(member)
  )
    probe(
      member === 'Nefer' ? 'E N1' : member === 'Prune' ? 'E' : 'E W2',
      read(member === 'Prune' ? 'E' : 'CA')[0],
      'Xingqiu',
      'E Q'
    )
  const other = team.members.find((m) => m !== member)
  if (other && member === 'Danica') probe('', read('CA')[0], other, 'N1')
  return profiles
}
