# Stellar Optimizer for AI agents

Lets an AI agent work out Genshin Impact damage properly: it plays a team's rotation hit by hit and
finds builds with the calculation engine of [Stellar Optimizer](https://stellaroptimizer.com),
instead of guessing from memory. Everything is calculated on your own computer. No account, no key.

Ask for things like:

- "How much DPS does Raiden, Xingqiu, Bennett, Xiangling do?"
- "Is Homa or a refined Dragon's Bane better for my Hu Tao team, and by how much?"
- "How much Energy Recharge does my Xiangling need in this rotation?"
- "Find a better rotation for this team."
- "Here is my GOOD file. Which artifacts should each of them wear?"

## Install

**Claude Desktop**: download
[stellar-optimizer.mcpb](https://stellaroptimizer.com/ai-agents/stellar-optimizer.mcpb) and open it.

All others need [Node.js](https://nodejs.org) 18 or newer. If one of them can't start it on Windows, put
`cmd /c` before `npx`.

**Claude Code**

```sh
claude mcp add --scope user stellar-optimizer -- npx -y stellar-optimizer
```

**ChatGPT desktop app and Codex** (they share their settings)

```sh
codex mcp add stellar-optimizer -- npx -y stellar-optimizer
```

They stop a tool after 60 seconds. On a slow computer, give it longer in `~/.codex/config.toml`:

```toml
[mcp_servers.stellar-optimizer]
command = "npx"
args = ["-y", "stellar-optimizer"]
tool_timeout_sec = 300
```

**Cursor, Windsurf, Gemini CLI and others**: add this to their MCP settings.

```json
{
  "mcpServers": {
    "stellar-optimizer": {
      "command": "npx",
      "args": ["-y", "stellar-optimizer"]
    }
  }
}
```

**VS Code**

```sh
code --add-mcp '{"name":"stellar-optimizer","command":"npx","args":["-y","stellar-optimizer"]}'
```

## Tools

| Tool | What it does |
|---|---|
| `simulate_team` | A team's DPS from its rotation: each member's share, stats and Energy Recharge needs. Names are enough; whatever is missing is filled in and named |
| `rank_builds` | The best weapons and artifact sets for a character in a team, and where each weapon comes from |
| `search_rotations` | A better rotation for a team: plays thousands of them for half a minute, or as long as you say, and gives the good ones builds of their own |
| `find_teams` | Known teams and rotations for a character, with their sources |
| `search_game_data`, `get_game_data` | Characters, talents, constellations, weapons and sets, with the exact numbers |
| `load_inventory`, `list_inventory` | Your own characters and gear, from a UID or a GOOD file of a scanner |
| `list_teams` | The teams you saved in Stellar Optimizer, from its database file |
| `optimize_artifacts` | Who should wear which of your artifacts for the most team DPS |
| `get_guide` | How to write a rotation, and what is assumed |
| `open_team` | Opens a team in Stellar Optimizer in your browser |

## Without MCP

An agent with a shell can use the same tools directly:

```sh
npx -y stellar-optimizer simulate_team '{"members": [{"character": "Raiden"}, {"character": "Xingqiu"}, {"character": "Bennett"}, {"character": "Xiangling"}]}'
npx -y stellar-optimizer help
```

## Privacy

Teams, builds and files stay on your computer. Only `load_inventory` with a UID goes online: it asks
stellaroptimizer.com for the characters that UID shows in game (from enka.network). What is loaded is
forgotten when the agent closes.

## License

AGPL-3.0-or-later. Source: https://github.com/s-naveen/stellar-optimizer
