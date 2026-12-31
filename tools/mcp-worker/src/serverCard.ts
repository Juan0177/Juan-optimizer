import { SUPPORTED_PROTOCOL_VERSIONS } from '@modelcontextprotocol/server'

export const TITLE = 'Stellar Optimizer'
export const VERSION = '1.0.0'

/**
 * What programs read of this server before they connect; the site's `/.well-known/ai-catalog.json`
 * sends them here (https://github.com/modelcontextprotocol/experimental-ext-server-card)
 */
export const CARD_PATH = '/api/mcp/server-card'
export const serverCard = (site: string) =>
  Response.json(
    {
      $schema:
        'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json',
      name: 'io.github.s-naveen/stellar-optimizer',
      title: TITLE,
      version: VERSION,
      description:
        'Genshin Impact team DPS, best weapons and artifacts, Energy Recharge needs and DPS rankings',
      websiteUrl: `${site}/mcp/`,
      repository: {
        url: 'https://github.com/s-naveen/stellar-optimizer',
        source: 'github',
        subfolder: 'tools/mcp-worker',
      },
      icons: [
        {
          src: `${site}/android-chrome-512x512.png`,
          mimeType: 'image/png',
          sizes: ['512x512'],
        },
      ],
      remotes: [
        {
          type: 'streamable-http',
          url: `${site}/api/mcp`,
          supportedProtocolVersions: [
            '2026-07-28',
            ...SUPPORTED_PROTOCOL_VERSIONS,
          ],
        },
      ],
    },
    {
      headers: {
        'Content-Type': 'application/mcp-server-card+json',
        'Cache-Control': 'public, max-age=3600',
        'Access-Control-Allow-Origin': '*',
      },
    }
  )
