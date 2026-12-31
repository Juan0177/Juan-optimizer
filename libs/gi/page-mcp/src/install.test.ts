import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  chatGptForm,
  claudeFile,
  claudeLink,
  commands,
  cursorLink,
  DOWNLOADS,
  RUN,
  SITE,
  settingsJson,
  vsCodeLink,
} from './install'

const server = { command: 'npx', args: ['-y', 'stellar-optimizer'] }

describe('what each app is told to run', () => {
  it('is the same command in every form', () => {
    expect(RUN).toBe('npx -y stellar-optimizer')
    expect(JSON.parse(settingsJson)).toEqual({
      mcpServers: { 'stellar-optimizer': server },
    })
    const form = Object.fromEntries(chatGptForm)
    expect(form['Command to launch']).toEqual([server.command])
    expect(form['Arguments']).toEqual(server.args)
  })

  it('is in the link that adds it to Cursor', () => {
    const { protocol, host, pathname, searchParams } = new URL(cursorLink)
    expect(protocol + host + pathname).toBe(
      'cursor:anysphere.cursor-deeplink/mcp/install'
    )
    expect(searchParams.get('name')).toBe('stellar-optimizer')
    expect(JSON.parse(atob(searchParams.get('config')!))).toEqual(server)
  })

  it('is in the link that adds it to VS Code', () => {
    const [path, query] = vsCodeLink.split('?')
    expect(path).toBe('vscode:mcp/install')
    expect(JSON.parse(decodeURIComponent(query))).toEqual({
      name: 'stellar-optimizer',
      ...server,
    })
  })

  it('is the address of the connector in the link that adds it to Claude', () => {
    const { origin, pathname, searchParams } = new URL(claudeLink)
    expect(origin + pathname).toBe('https://claude.ai/customize/connectors')
    expect(Object.fromEntries(searchParams)).toEqual({
      modal: 'add-custom-connector',
      connectorName: 'Stellar Optimizer',
      connectorUrl: 'https://stellaroptimizer.com/api/mcp',
    })
  })

  // juanlab: the root README.md is Juan-optimizer's own (juanlab-pages.yml keeps it), without
  // Stellar's "For AI agents" section; the package's README is still Stellar's
  it.each(['apps/mcp/README.md'])('is in %s too', (file) => {
    const readme = readFileSync(
      resolve(import.meta.dirname, '../../../..', file),
      'utf8'
    )
    for (const step of [
      `${SITE}/${DOWNLOADS}${claudeFile}`,
      commands.claudeCode,
      commands.codex,
      settingsJson,
    ])
      expect(readme).toContain(step)
  })
})
