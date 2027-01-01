import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { TeamOptEvaluation } from '@genshin-optimizer/engine/optimizers/team'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type {
  LoadoutDatum,
  TeamOpt,
  TeamOptAttack,
} from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import { InApp, standInForBrowser } from '../tests/openTeam'
import { MemberRotation } from './MemberRotation'

vi.mock('@genshin-optimizer/gi/char-cards', async (original) => ({
  ...(await original<object>()),
  charSplash: () => '',
}))

beforeAll(standInForBrowser)
afterEach(cleanup)

const keys: CharacterKey[] = ['Flins', 'Ineffa', 'Aino']
const attack = (path: string[], hits: number): TeamOptAttack => ({
  path,
  hits,
  hitMode: 'avgHit',
})
const shared = (hits: number): TeamOptAttack => ({
  ...attack(['reaction', 'lunarcharged'], hits),
  reactionContributors: keys,
})
const attacks: TeamOpt['attacks'] = {
  Flins: [attack(['normal', '0'], 5), shared(6)],
  Ineffa: [attack(['skill', 'dmg'], 1), shared(4)],
  Aino: [],
}
const evaluation: TeamOptEvaluation = {
  total: 250_000,
  members: { Flins: 92_000, Ineffa: 107_000, Aino: 51_000 },
  attacks: { Flins: [50_000, 80_000], Ineffa: [60_000, 60_000], Aino: [] },
  shared: {
    Flins: { 1: { Flins: 30_000, Ineffa: 30_000, Aino: 20_000 } },
    Ineffa: { 1: { Flins: 12_000, Ineffa: 17_000, Aino: 31_000 } },
  },
  unmet: {},
}

it('lists what a member adds to a shared reaction, whoever triggers it', () => {
  const database = new ArtCharDatabase(1, new SandboxStorage())
  const teamId = database.teams.new({
    loadoutData: keys.map((key) => ({
      teamCharId: database.teamChars.new(key),
    })) as LoadoutDatum[],
  })
  const members = teamOptMembers(database, teamId)
  const figuresOf = (key: CharacterKey) => {
    const { container } = render(
      <InApp database={database}>
        <MemberRotation
          teamId={teamId}
          member={members.find((m) => m.characterKey === key)!}
          teamData={undefined}
          attacks={attacks[key]!}
          teamAttacks={attacks}
          setAttacks={() => {}}
          evaluation={evaluation}
          buffs={[]}
          mainStatAssumptionLevel={0}
          members={members}
          onField="Flins"
          played
        />
      </InApp>
    )
    const figures = [...container.querySelectorAll('span')]
      .map((span) => span.textContent ?? '')
      .filter((text) => /^\d+(\.\d+)?K$/i.test(text))
    const triggered = screen
      .queryAllByRole('img', { name: /^Triggered by/ })
      .map((img) => img.getAttribute('aria-label'))
    cleanup()
    return { figures, triggered }
  }
  const flins = figuresOf('Flins')
  expect(flins.figures.map(Number.parseFloat)).toEqual(
    expect.arrayContaining([50, 30, 12])
  )
  expect(flins.triggered).toEqual(['Triggered by Ineffa'])
  const aino = figuresOf('Aino')
  expect(aino.figures.map(Number.parseFloat)).toContain(51)
  expect(aino.triggered).toEqual(['Triggered by Flins, Ineffa'])
})
