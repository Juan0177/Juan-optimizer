import { CALCULATOR_PATH } from '../../../apps/frontend/seo/teamQuery'
import type { Site } from './site'

/** (chats keep what is behind an address: another page needs another one) */
export const CARD_ADDRESS = 'ui://stellar-optimizer/team-1.html'
export const CARD_TYPE = 'text/html;profile=mcp-app'

/**
 * The page a chat makes for the card: the site's script draws it (apps/frontend/src/chat) in place of
 * the line below, which only shows in an app that does not let the script load
 */
export const card = ({ url }: Site) => ({
  uri: CARD_ADDRESS,
  mimeType: CARD_TYPE,
  text: `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>Team DPS</title>
<style>@keyframes late{to{visibility:visible}}</style>
</head>
<body>
<p style="font:14px system-ui,sans-serif;visibility:hidden;animation:late 0s 6s forwards">This app can't show the card. The calculator opens in a browser: <a href="${url}/${CALCULATOR_PATH}" target="_blank">${url}/${CALCULATOR_PATH}</a></p>
<script type="module" src="${url}/embed/team.js"></script>
</body>
</html>`,
  _meta: {
    ui: {
      prefersBorder: true,
      csp: { connectDomains: [url], resourceDomains: [url] },
    },
    'openai/widgetDomain': url,
    'openai/widgetDescription':
      "The team's DPS, each member's share of it, their builds and the rotation. For a team without ready-made numbers it calculates these first.",
    'openai/widgetCSP': { redirect_domains: [url] },
  },
})
