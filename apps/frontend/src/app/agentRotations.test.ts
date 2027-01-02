// biome-ignore lint/style/noRestrictedImports: what the tools play, without the tools
import { knownRotation } from '../../../../libs/gi/agent/src/knownTeams'
import { keyOf, readNumbers } from '../../../../tools/seo-builds/files.mjs'
import { fightOf, SETTINGS } from '../../seo/settings'

it.each(SETTINGS)('the tools play a team as its page has it: %s', (setting) => {
  const { teams } = readNumbers(setting, { beta: true })
  const { mode, playerSkill } = fightOf(setting)
  expect(teams.length).toBeGreaterThan(0)
  for (const { members, rotation, opener } of teams) {
    const played = knownRotation({
      members: members.map(({ character, constellation }) => ({
        characterKey: keyOf(character),
        constellation,
        build: { mains: {} },
      })),
      fight: { mode },
      played: { playerSkill },
    } as never)
    expect(
      { text: played?.text, opener: played?.opener },
      members.map(({ character }) => character).join()
    ).toEqual({ text: rotation, opener })
  }
})
