# Listing the connector

ChatGPT, Claude and Google only suggest a connector in a chat when it is in their directory. These are the texts and test cases for them. Submit once the connector is live, and again when its tools change: each of them keeps a copy of the tools it has reviewed. Add to them only what is optional, and give anything else a new address (`/api/mcp/v2`), or the listed versions break.

## ChatGPT

`chatgpt/` is the plugin as [OpenAI wants it](https://developers.openai.com/plugins/deploy/submission): the listing and the test cases are in `plugin.json`. Pack it with the icon:

```sh
cd tools/mcp-worker/listing/chatgpt
mkdir -p assets && cp ../../../../apps/frontend/public/android-chrome-512x512.png assets/icon.png
zip -r ~/Downloads/stellar-optimizer-chatgpt.zip plugin.json mcp.json assets && rm -r assets
```

1. Verify your identity in the [organization settings](https://platform.openai.com/settings/organization/general).
2. Upload the ZIP as a new plugin. The dashboard gives a token for the domain: put it, and nothing else, in `apps/frontend/public/.well-known/openai-apps-challenge` and deploy the site.
3. Select "Scan Tools".
4. Add the link to a short recording: the plugin in use in ChatGPT, on the web and on a phone.
5. Submit. Once it is approved, publish it.

## Claude

Submit it in the [developer portal](https://claude.ai/directory/manage) as an "MCP connector" (any paid plan can). It is scanned at once; then select "Publish".

| Field | Text |
|---|---|
| Server URL | `https://stellaroptimizer.com/api/mcp` |
| Name | Stellar Optimizer |
| One-liner | Genshin Impact team DPS, the best weapons and artifacts for each character, and the Energy Recharge they need. |
| Description | `longDescription` in `chatgpt/plugin.json` |
| Documentation | `https://stellaroptimizer.com/mcp/` |
| Privacy policy | `https://stellaroptimizer.com/privacy/` |
| Support | `https://github.com/s-naveen/stellar-optimizer/issues` |
| Icon | `apps/frontend/public/android-chrome-512x512.png` |
| Slug (permanent) | `stellar-optimizer` |
| Use cases | A team's DPS and who does how much of it; comparing a character's weapons, artifact sets and constellations; whom a weapon or artifact set is best for; how much Energy Recharge a team needs; ranking teams and characters |
| Before connecting | Nothing: no account, no sign-in |
| Data | Reads only. Our own numbers, no health data, no sponsored content |
| Allowed links | `https://stellaroptimizer.com` |

It has a card, so the form asks for 3 to 5 pictures of it (PNG, at least 1000 px wide, only the card), each with its question.

## Google (the Gemini app and Search)

[Apply for the preview](https://connected.google.com/console/help/?apply) of the [Connected Apps Platform](https://developers.google.com/connected-apps) first: it began with developers in the US, and opens in steps. Then create the app in the [console](https://connected.google.com/console), with the connection type "MCP server":

| Field | Text |
|---|---|
| Name | Stellar Optimizer |
| Category (permanent) | The closest one to games or entertainment |
| MCP server endpoint | `https://stellaroptimizer.com/api/mcp/text` (without the card: Google keeps a copy of it, and lets it load no scripts) |
| Authorization | No |
| Icon | `apps/frontend/public/android-chrome-512x512.png` |
| Description | Look up Genshin Impact team DPS, each character's best weapons and artifacts, the Energy Recharge they need, and DPS rankings, calculated hit by hit. |
| Capabilities | See how much damage a team does and who deals it |
| | Compare a character's weapons, artifact sets and constellations by team DPS |
| | Check how much Energy Recharge a teammate needs |
| | Find out whom a weapon or artifact set is best for |
| | Rank teams and main DPS characters |
| Example prompts | @StellarOptimizer how much DPS does Raiden National do? |
| | @StellarOptimizer who is Staff of Homa best for? |
| | How much Energy Recharge does Xiangling need, according to Stellar Optimizer? |
| Terms, privacy, website | `https://stellaroptimizer.com/terms/`, `https://stellaroptimizer.com/privacy/`, `https://stellaroptimizer.com/mcp/` |
| Availability | All countries, the Gemini app and Search |

The console gives a file for the domain: put it at `apps/frontend/public/.well-known/google-connected-apps`, without an ending, and deploy the site. Try the example prompts as a tester, then select "Send for review".

## Meta AI

Connectors there are in a [developer preview](https://dev.meta.ai/products/connectors): sign up, with the address for Google.
