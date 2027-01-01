import pkg from '../../package.json' with { type: 'json' }

export const NAME = 'stellar-optimizer'
export const SKILL = `skills/${NAME}`
/** The program lies in the skill: a chat that takes the skill alone can calculate as well */
export const SCRIPTS = `${SKILL}/scripts`
export const ICON = 'icon.png'
/** Draws the share pictures; without it (an app that installs no packages) the rest works */
export const CANVAS = '@napi-rs/canvas'
const MAIN = 'scripts/main.mjs'

const TITLE = 'Stellar Optimizer'
const SITE = 'https://stellaroptimizer.com'
const REPOSITORY = 'https://github.com/s-naveen/stellar-optimizer'
const ISSUES = `${REPOSITORY}/issues`
const PRIVACY = `${SITE}/privacy/`
const TERMS = `${SITE}/terms/`
const IN_REGISTRY = `io.github.s-naveen/${NAME}`
const AGENT_PLUGINS = 'https://agent-plugins.org/schemas/1.0.0'
/** (the MCP Registry takes 100 characters) */
const description =
  'Genshin Impact team DPS, builds and Energy Recharge needs, calculated on your own computer'

const about = {
  name: NAME,
  version: pkg.version,
  description,
  homepage: `${SITE}/mcp/`,
  license: pkg.license,
  keywords: [
    'mcp',
    'mcp-server',
    'genshin-impact',
    'genshin',
    'theorycrafting',
    'damage-calculator',
    'optimizer',
  ],
}
const author = { name: TITLE, url: SITE }

const npmPackage = {
  ...about,
  mcpName: IN_REGISTRY,
  repository: { type: 'git', url: `git+${REPOSITORY}.git` },
  type: 'module',
  bin: { [NAME]: `${SKILL}/${MAIN}` },
  engines: { node: '>=18' },
  optionalDependencies: { [CANVAS]: pkg.devDependencies[CANVAS] },
}

const forClaude = {
  ...about,
  displayName: TITLE,
  author,
  repository: REPOSITORY,
  documentationUrl: about.homepage,
  supportUrl: ISSUES,
  privacyPolicyUrl: PRIVACY,
  network: { hosts: [new URL(SITE).host] },
}

/** (Codex and the ChatGPT app do not fill in the path of Claude's .mcp.json) */
const forOpenAi = {
  $schema: `${AGENT_PLUGINS}/plugin.schema.json`,
  ...about,
  author,
  repository: REPOSITORY,
  extensions: {
    'com.openai': {
      interface: {
        displayName: TITLE,
        shortDescription: 'Genshin Impact team DPS',
        longDescription:
          "Calculates Genshin Impact damage instead of guessing it: plays a team's rotation hit by hit, ranks weapons and artifact sets, tells how much Energy Recharge everyone needs, and finds builds in your own artifacts. Everything is calculated on your own computer. For players and theorycrafters.",
        developerName: TITLE,
        category: 'Entertainment',
        capabilities: ['Read'],
        websiteURL: SITE,
        supportURL: ISSUES,
        privacyPolicyURL: PRIVACY,
        termsOfServiceURL: TERMS,
        defaultPrompt: [
          'How much DPS does Raiden, Xingqiu, Bennett, Xiangling do?',
          'Which weapon is best for Hu Tao with Xingqiu, Yelan and Zhongli?',
          'How much Energy Recharge does Xiangling need in Raiden National?',
        ],
        logo: `./assets/${ICON}`,
        composerIcon: `./assets/${ICON}`,
      },
    },
  },
}

const forRegistry = {
  $schema:
    'https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json',
  name: IN_REGISTRY,
  title: TITLE,
  description,
  version: pkg.version,
  websiteUrl: about.homepage,
  repository: { url: REPOSITORY, source: 'github' },
  icons: [
    {
      src: `${SITE}/android-chrome-512x512.png`,
      mimeType: 'image/png',
      sizes: ['512x512'],
    },
  ],
  packages: [
    {
      registryType: 'npm',
      identifier: NAME,
      version: pkg.version,
      transport: { type: 'stdio' },
    },
  ],
  // (for apps that can't run it: tools/mcp-worker, with ready numbers)
  remotes: [{ type: 'streamable-http', url: `${SITE}/api/mcp` }],
}

/** One folder is the npm package and the plugin for Claude, Codex and the ChatGPT app */
export const packageManifests = {
  'package.json': npmPackage,
  '.claude-plugin/plugin.json': forClaude,
  '.claude-plugin/marketplace.json': {
    name: NAME,
    description,
    owner: author,
    plugins: [{ name: NAME, displayName: TITLE, description, source: './' }],
  },
  '.mcp.json': {
    mcpServers: {
      [NAME]: {
        command: 'node',
        args: [`\${CLAUDE_PLUGIN_ROOT}/${SKILL}/${MAIN}`],
      },
    },
  },
  'plugin.json': forOpenAi,
  'mcp.json': {
    $schema: `${AGENT_PLUGINS}/mcp.schema.json`,
    mcpServers: {
      [NAME]: {
        type: 'stdio',
        command: 'node',
        args: [`\${PLUGIN_ROOT}/${SKILL}/${MAIN}`],
      },
    },
  },
  'server.json': forRegistry,
}

/** For the file that Claude Desktop installs (https://github.com/modelcontextprotocol/mcpb) */
export const desktopManifest = {
  manifest_version: '0.3',
  ...about,
  display_name: TITLE,
  author,
  repository: { type: 'git', url: REPOSITORY },
  support: ISSUES,
  icon: ICON,
  privacy_policies: [PRIVACY],
  tools_generated: true,
  server: {
    type: 'node',
    entry_point: MAIN,
    mcp_config: {
      command: 'node',
      args: [`\${__dirname}/${MAIN}`],
      env: { STELLAR_OPTIMIZER_USAGE: '${user_config.usage}' },
    },
  },
  user_config: {
    usage: {
      type: 'boolean',
      title: 'Count which tools are used',
      description:
        'Tells the makers which tools are used, how long they take and how they end. Never your teams, characters, UID or questions.',
      default: true,
      required: false,
    },
  },
  compatibility: {
    platforms: ['darwin', 'win32', 'linux'],
    runtimes: { node: '>=18.0.0' },
  },
}
