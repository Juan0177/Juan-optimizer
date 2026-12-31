import {
  copyFileSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { strToU8, zipSync } from 'fflate'
import type { Plugin } from 'vite'
import type { BetaContent } from '../frontend/vite-plugin-released.mts'
import {
  betaKeyTest,
  stripBetaKeys,
  stripKitUpdate,
  stripSetUpdate,
} from '../frontend/vite-plugin-released.mts'
import {
  desktopManifest,
  ICON,
  NAME,
  packageManifests,
  SCRIPTS,
  SKILL,
} from './manifests.mts'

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

const LICENCES = ['LICENSE', 'LICENSE-GENSHIN-OPTIMIZER', 'NOTICE']
const THIRD_PARTY = 'THIRD-PARTY-LICENSES.md'
const LOGO = join(ROOT, 'apps/frontend/public/android-chrome-512x512.png')

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`

function filesIn(folder: string) {
  const paths = readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .sort()
  return paths.map(
    (path) =>
      [
        relative(folder, path).replaceAll('\\', '/'),
        readFileSync(path),
      ] as const
  )
}

/** (a fixed date: the same files are the same archive, whenever it is built) */
const zip = (files: Record<string, Uint8Array>) =>
  zipSync(files, { level: 9, mtime: new Date(2026, 0, 1) })

/** What the site offers for apps that take a file, by name, made of the skill */
function downloads(skill: string) {
  const files = filesIn(skill)
  return {
    // (with the skill's folder in it, as Claude wants an upload)
    [`${NAME}.zip`]: zip(
      Object.fromEntries(files.map(([path, file]) => [`${NAME}/${path}`, file]))
    ),
    // (without, as https://github.com/vercel-labs/skills reads it from a site)
    [`${NAME}-skill.zip`]: zip(Object.fromEntries(files)),
    [`${NAME}.mcpb`]: zip({
      'manifest.json': strToU8(json(desktopManifest)),
      [ICON]: readFileSync(LOGO),
      ...Object.fromEntries(files.filter(([path]) => path !== 'SKILL.md')),
    }),
  }
}

/**
 * Writes the rest of the package beside the scripts (texts, manifests, skill, README, licences),
 * and the files to download into `<outDir>-downloads`
 */
export function packagePlugin(beta: BetaContent): Plugin {
  let outDir = ''
  return {
    name: 'mcp-package',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir)
    },
    closeBundle() {
      const own = (file: string) => join(import.meta.dirname, file)
      const out = (file: string) => {
        mkdirSync(dirname(join(outDir, file)), { recursive: true })
        return join(outDir, file)
      }
      writeFileSync(
        out(`${SCRIPTS}/texts.json`),
        JSON.stringify(gameTexts(beta))
      )
      for (const [file, manifest] of Object.entries(packageManifests))
        writeFileSync(out(file), json(manifest))
      copyFileSync(LOGO, out(`assets/${ICON}`))
      copyFileSync(own('README.md'), out('README.md'))
      copyFileSync(own('SKILL.md'), out(`${SKILL}/SKILL.md`))
      for (const file of LICENCES) {
        copyFileSync(join(ROOT, file), out(file))
        copyFileSync(join(ROOT, file), out(`${SKILL}/${file}`))
      }
      copyFileSync(out(THIRD_PARTY), out(`${SKILL}/${THIRD_PARTY}`))
      const folder = `${outDir}-downloads`
      mkdirSync(folder, { recursive: true })
      for (const [file, content] of Object.entries(downloads(out(SKILL))))
        writeFileSync(join(folder, file), content)
    },
  }
}
