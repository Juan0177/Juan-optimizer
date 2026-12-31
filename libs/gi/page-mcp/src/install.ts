/**
 * How each AI app gets the npm package (apps/mcp), or on the web the connector (tools/mcp-worker):
 * what this page and the static one tell to do
 */

export const SITE = 'https://stellaroptimizer.com'
export const PACKAGE = 'stellar-optimizer'
const server = { command: 'npx', args: ['-y', PACKAGE] }
/** The command for every agent that can run one */
export const RUN = [server.command, ...server.args].join(' ')

export const commands = {
  claudeCode: `claude mcp add --scope user ${PACKAGE} -- ${RUN}`,
  codex: `codex mcp add ${PACKAGE} -- ${RUN}`,
  skill: `npx skills add ${SITE}`,
}

export const CONNECTOR = `${SITE}/api/mcp`
/** https://claude.com/docs/connectors/building/directory-vs-custom#share-an-install-link */
export const claudeLink = `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=${encodeURIComponent('Stellar Optimizer')}&connectorUrl=${encodeURIComponent(CONNECTOR)}`

/** What most apps take in their MCP settings */
export const settingsJson = `{
  "mcpServers": {
    "${PACKAGE}": {
      "command": "${server.command}",
      "args": ${JSON.stringify(server.args).replace(',', ', ')}
    }
  }
}`

/** https://cursor.com/docs/mcp/install-links */
export const cursorLink = `cursor://anysphere.cursor-deeplink/mcp/install?name=${PACKAGE}&config=${encodeURIComponent(btoa(JSON.stringify(server)))}`
/** https://code.visualstudio.com/api/extension-guides/ai/mcp */
export const vsCodeLink = `vscode:mcp/install?${encodeURIComponent(JSON.stringify({ name: PACKAGE, ...server }))}`

/** ChatGPT's form for a new MCP server: its fields as it names them (each argument has its own) */
export const chatGptForm: [field: string, values: string[]][] = [
  ['Name', [PACKAGE]],
  ['Type', ['STDIO']],
  ['Command to launch', [server.command]],
  ['Arguments', server.args],
]

/** The files for apps that take one, beside the static page */
export const DOWNLOADS = 'mcp/'
export const claudeFile = `${PACKAGE}.mcpb`
export const skillFile = `${PACKAGE}.zip`
