import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { agentTools } from '@genshin-optimizer/gi/agent/catalog'
import { describe, expect, it } from 'vitest'
import { desktopManifest, packageManifests } from '../../manifests.mjs'

const main = 'skills/stellar-optimizer/scripts/main.mjs'
const openAi =
  packageManifests['plugin.json'].extensions['com.openai'].interface

describe("the package's manifests", () => {
  it('start the same program everywhere', () => {
    const args = (file: '.mcp.json' | 'mcp.json') =>
      packageManifests[file].mcpServers['stellar-optimizer'].args
    expect(packageManifests['package.json'].bin).toEqual({
      'stellar-optimizer': main,
    })
    expect(args('.mcp.json')).toEqual([`\${CLAUDE_PLUGIN_ROOT}/${main}`])
    expect(args('mcp.json')).toEqual([`\${PLUGIN_ROOT}/${main}`])
    expect(main.endsWith(desktopManifest.server.entry_point)).toBe(true)
  })

  it('have the name in the MCP Registry that the npm package gives', () => {
    const { name, packages } = packageManifests['server.json']
    const { name: npm, version, mcpName } = packageManifests['package.json']
    expect(mcpName).toBe(name)
    expect(packages[0]).toMatchObject({ identifier: npm, version })
  })

  it('show an icon in the MCP Registry that the site has', () => {
    const [icon] = packageManifests['server.json'].icons
    const { origin, pathname } = new URL(icon!.src)
    expect(origin).toBe('https://stellaroptimizer.com')
    expect(
      existsSync(resolve(__dirname, '../../../frontend/public', `.${pathname}`))
    ).toBe(true)
  })

  it('keep to the lengths that the directories take', () => {
    expect(
      packageManifests['server.json'].description.length
    ).toBeLessThanOrEqual(100)
    expect(openAi.displayName.length).toBeLessThanOrEqual(30)
    expect(openAi.shortDescription.length).toBeLessThanOrEqual(30)
    expect(openAi.defaultPrompt.length).toBeLessThanOrEqual(3)
    for (const prompt of openAi.defaultPrompt)
      expect(prompt.length).toBeLessThanOrEqual(128)
  })
})

// juanlab: the root README.md is Juan-optimizer's own (juanlab-pages.yml keeps it), without
// Stellar's "For AI agents" section; the package's README is still Stellar's
it.each(['../../README.md'])('%s has every tool', (file) => {
  const readme = readFileSync(resolve(__dirname, file), 'utf8')
  for (const name of Object.keys(agentTools))
    expect(readme).toContain(`\`${name}\``)
})

describe('the skill', () => {
  const skill = readFileSync(resolve(__dirname, '../../SKILL.md'), 'utf8')

  it('says when to use it within the 1024 characters a skill has for that', () => {
    const [, name] = skill.match(/^name: (.*)$/m) ?? []
    const [, description = ''] = skill.match(/^description: (.*)$/m) ?? []
    expect(name).toBe('stellar-optimizer')
    expect(description).toMatch(/Genshin Impact/)
    expect(description.length).toBeLessThanOrEqual(1024)
  })
})
