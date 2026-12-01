import {
  type CreateNodesContextV2,
  type CreateNodesV2,
  createNodesFromFiles,
} from '@nx/devkit'
import { dirname, relative } from 'path'

const ENGINE_ROOT = 'engine'

export type MyPluginOptions = {}

export const createNodesV2: CreateNodesV2<MyPluginOptions> = [
  // look for all package.json files in the workspace
  // (keep this as project.json if you're not using npm workspaces)
  '**/project.json',
  async (configFiles, options, context) => {
    return await createNodesFromFiles(
      (configFile, options, context) =>
        createNodesInternal(configFile, options, context),
      configFiles,
      options,
      context
    )
  },
]

async function createNodesInternal(
  configFilePath: string,
  options: MyPluginOptions | undefined,
  context: CreateNodesContextV2
) {
  const root = dirname(configFilePath)
  const inEngine = root === ENGINE_ROOT || root.startsWith(`${ENGINE_ROOT}/`)
  const cwd = inEngine ? ENGINE_ROOT : '.'
  const biome = inEngine ? 'npx --no-install biome' : 'yarn biome'
  const target = inEngine ? relative(ENGINE_ROOT, root) || '.' : '{projectRoot}'
  const biomeConfig = inEngine
    ? `{workspaceRoot}/${ENGINE_ROOT}/biome.json`
    : '{workspaceRoot}/biome.json'

  // Project configuration to be merged into the rest of the Nx configuration
  return {
    projects: {
      [root]: {
        targets: {
          lint: {
            // Nx target syntax to execute a command. More on {projectRoot} below
            command: `${biome} lint --diagnostic-level=warn ${target}`,
            options: { cwd },
            cache: true,
            inputs: [
              'default',
              '^default',
              biomeConfig,
              {
                externalDependencies: ['@biomejs/biome'],
              },
            ],
          },
          format: {
            // Nx target syntax to execute a command. More on {projectRoot} below
            command: `${biome} format ${target}`,
            options: { cwd },
            cache: true,
            inputs: [
              'default',
              '^default',
              biomeConfig,
              {
                externalDependencies: ['@biomejs/biome'],
              },
            ],
          },
        },
      },
    },
  }
}
