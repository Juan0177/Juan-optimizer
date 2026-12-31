import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import type { AgentToolDef } from '../catalog'
import { agentInstructions, agentTools, givenInput } from '../catalog'

const tools = Object.values<AgentToolDef>(agentTools)

const beta = JSON.parse(
  readFileSync(
    resolve(__dirname, '../../../../../apps/frontend/beta-content.json'),
    'utf8'
  )
) as Record<string, string[]>

/** Every description in a schema, with where it is */
function described(schema: unknown, at = ''): [string, string][] {
  if (typeof schema !== 'object' || !schema) return []
  return Object.entries(schema).flatMap(([key, value]): [string, string][] =>
    key === 'description' && typeof value === 'string'
      ? [[at, value]]
      : described(value, `${at}/${key}`)
  )
}

describe('what agents are told', () => {
  it.each(
    tools.map((tool) => [tool.name, tool] as const)
  )('%s fits every app', (name, { title, description, input }) => {
    expect(agentTools).toHaveProperty(name)
    expect(name).toMatch(/^[a-z][a-z_]{2,29}$/)
    expect(title.length).toBeLessThanOrEqual(60)
    expect(description).toMatch(/^Use this /)
    expect(description.length).toBeLessThanOrEqual(500)
    const schema = z.toJSONSchema(input)
    expect(schema).toMatchObject({ type: 'object' })
    for (const [at, text] of described(schema))
      expect(text.length, `${at}: ${text}`).toBeLessThanOrEqual(150)
  })

  it('is short of a team where simulate_team says it all, and still checked', () => {
    const { search_rotations } = agentTools
    const told = JSON.stringify(z.toJSONSchema(givenInput(search_rotations)))
    expect(told.length).toBeLessThan(
      JSON.stringify(z.toJSONSchema(search_rotations.input)).length - 500
    )
    const input = { members: [{ character: 'Raiden', constellation: 9 }] }
    expect(givenInput(search_rotations).safeParse(input).success).toBe(true)
    expect(search_rotations.input.safeParse(input).success).toBe(false)
  })

  it('names nothing unreleased', () => {
    const said = JSON.stringify([
      agentInstructions,
      tools.map(({ title, description, input }) => [
        title,
        description,
        z.toJSONSchema(input),
      ]),
    ])
    for (const word of [
      ...beta['characters']!,
      ...beta['weapons']!,
      ...beta['leakNames']!,
    ])
      expect(said).not.toContain(word)
  })

  it('says what is wrong with an input', () => {
    const { error } = agentTools.simulate_team.input.safeParse({
      members: [],
      enemy: { level: 900 },
    })
    expect(z.prettifyError(error!)).toBe(
      [
        '✖ Too small: expected array to have >=1 items',
        '  → at members',
        '✖ Too big: expected number to be <=200',
        '  → at enemy.level',
      ].join('\n')
    )
  })
})
