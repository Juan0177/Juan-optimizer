import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { allCharacterKeys } from '@genshin-optimizer/gi/consts'
import { exampleOf } from '../../../../tools/seo-builds/example.mjs'

const read = (file: string) =>
  JSON.parse(readFileSync(resolve(__dirname, '../../../..', file), 'utf8'))

it("Claude answers with the numbers of the team's page, for characters there are", () => {
  const example = read('libs/gi/page-mcp/src/example.json')
  expect(example).toEqual(exampleOf(read('apps/frontend/seo-teams.json').teams))
  expect(allCharacterKeys).toEqual(
    expect.arrayContaining(
      example.members.map((member: { character: string }) => member.character)
    )
  )
})
