import { copyFileSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { Plugin } from 'vite'
import pkg from '../../package.json' with { type: 'json' }
import type { BetaContent } from '../frontend/vite-plugin-released.mts'
import {
  betaKeyTest,
  stripBetaKeys,
  stripKitUpdate,
  stripSetUpdate,
} from '../frontend/vite-plugin-released.mts'

const ROOT = resolve(import.meta.dirname, '../..')
const ENGLISH = join(ROOT, 'libs/gi/dm-localization/assets/locales/en')

const READ =
  /^(charNames|weaponNames|artifactNames|(char|weapon|artifact)_.+)_gen$/

/** The game's English texts the tools read: names, talents, weapon and set effects */
function gameTexts(beta: BetaContent) {
  const isBeta = betaKeyTest(beta)
  const texts: Record<string, unknown> = {}
  for (const file of readdirSync(ENGLISH)) {
    const namespace = file.replace(/\.json$/, '')
    if (!READ.test(namespace) || isBeta(namespace)) continue
    const text = JSON.parse(readFileSync(join(ENGLISH, file), 'utf8'))
    stripBetaKeys(text, isBeta)
    stripKitUpdate(file, text, beta.kitUpdates ?? [])
    stripSetUpdate(file, text, beta.setUpdates ?? [])
    texts[namespace] = text
  }
  return texts
}

/** What `npx` installs: one command, nothing to download besides */
const manifest = {
  name: 'stellar-optimizer',
  version: pkg.version,
  description:
    'Genshin Impact team DPS for AI agents: an MCP server that simulates rotations and finds builds on your own computer',
  keywords: [
    'mcp',
    'mcp-server',
    'genshin-impact',
    'genshin',
    'theorycrafting',
    'damage-calculator',
    'optimizer',
  ],
  homepage: 'https://stellaroptimizer.com',
  license: pkg.license,
  type: 'module',
  bin: { 'stellar-optimizer': 'main.mjs' },
  engines: { node: '>=20' },
}

/** Writes the rest of the package beside the scripts: texts, manifest, README, licences */
export function packagePlugin(beta: BetaContent): Plugin {
  let outDir = ''
  return {
    name: 'mcp-package',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir)
    },
    closeBundle() {
      const write = (file: string, content: unknown) =>
        writeFileSync(join(outDir, file), JSON.stringify(content))
      write('texts.json', gameTexts(beta))
      write('package.json', manifest)
      copyFileSync(
        join(import.meta.dirname, 'README.md'),
        join(outDir, 'README.md')
      )
      for (const file of ['LICENSE', 'LICENSE-GENSHIN-OPTIMIZER', 'NOTICE'])
        copyFileSync(join(ROOT, file), join(outDir, file))
    },
  }
}
