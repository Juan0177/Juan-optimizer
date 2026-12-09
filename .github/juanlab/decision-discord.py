#!/usr/bin/env python3
"""
JuanLab: when an issue gets the `decisione` label (a choice the scheduled Stellar sync can't make on its
own), the Discord bot posts it in the decisions channel, pinging the owner, with one button per option,
a button to answer in words and a link to the issue. Run by .github/workflows/juanlab-decisions.yml.

The clicks reach JuanLab's Worker (tools/enka-proxy/worker.js, /discord/interactions), which writes the
choice as a comment on the issue; the next sync run reads it and carries on.

The options come from a block in the issue body:

    <!-- decisione
    {"opzioni": [{"id": "nostra", "label": "Keep ours"}, {"id": "upstream", "label": "Take Stellar's"}]}
    -->

Without it there are only the "answer in words" and link buttons.

Environment: DISCORD_BOT_TOKEN (secret), DISCORD_CHANNEL_ID and DISCORD_USER_ID (repository variables),
ISSUE_NUMBER, ISSUE_TITLE, ISSUE_URL, ISSUE_BODY. Without the token or the channel nothing is posted.
"""
import argparse
import json
import os
import re
import sys
import urllib.error
import urllib.request

COLOR = 0xF5A524
DESCRIPTION_MAX = 3500  # Discord allows 4096 in an embed's description
MAX_OPTIONS = 4  # a row holds 5 buttons: up to 4 options plus "Answer in words"
OPTION_ID = re.compile(r'^[a-z0-9_-]{1,40}$')
BLOCK = re.compile(r'<!--\s*decisione\s*(\{.*?\})\s*-->', re.S)


def options(body: str) -> list[dict]:
    match = BLOCK.search(body or '')
    if not match:
        return []
    try:
        data = json.loads(match.group(1))
    except json.JSONDecodeError as error:
        print(f'::warning::The decisione block is not valid JSON ({error}): only the answer-in-words button.')
        return []
    found = []
    for option in data.get('opzioni', [])[:MAX_OPTIONS]:
        oid, label = str(option.get('id', '')).strip(), str(option.get('label', '')).strip()
        if OPTION_ID.match(oid) and label:
            found.append({'id': oid, 'label': label[:80]})
    return found


def summary(body: str) -> str:
    text = BLOCK.sub('', body or '')
    text = re.sub(r'<!--.*?-->', '', text, flags=re.S).strip()
    return text if len(text) <= DESCRIPTION_MAX else text[: DESCRIPTION_MAX - 1] + '…'


def payload(number: int, title: str, url: str, body: str, user: str) -> dict:
    buttons = [
        {'type': 2, 'style': 1 if i == 0 else 2, 'label': o['label'], 'custom_id': f"dec:{number}:{o['id']}"}
        for i, o in enumerate(options(body))
    ]
    buttons.append({'type': 2, 'style': 2, 'label': 'Answer in words', 'emoji': {'name': '✏️'}, 'custom_id': f'dec-testo:{number}'})
    ping = f'<@{user}> ' if user else ''
    return {
        'content': f'{ping}the Stellar Optimizer sync needs a decision.',
        'allowed_mentions': {'users': [user] if user else []},
        'embeds': [{
            'title': f'#{number} {title}'[:256],
            'url': url,
            'description': summary(body) or '(no details in the issue)',
            'color': COLOR,
            'footer': {'text': 'Juan0177/Juan-optimizer · your choice becomes a comment on the issue'},
        }],
        'components': [
            {'type': 1, 'components': buttons},
            {'type': 1, 'components': [{'type': 2, 'style': 5, 'label': 'Open the issue', 'url': url}]},
        ],
    }


def post(token: str, channel: str, data: dict) -> None:
    request = urllib.request.Request(
        f'https://discord.com/api/v10/channels/{channel}/messages',
        data=json.dumps(data).encode(),
        method='POST',
        headers={
            'Authorization': f'Bot {token}',
            'Content-Type': 'application/json',
            'User-Agent': 'DiscordBot (https://github.com/Juan0177/Juan-optimizer, 1.0)',
        },
    )
    with urllib.request.urlopen(request, timeout=30) as response:
        response.read()


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument('--dry-run', action='store_true', help='print the message instead of posting it')
    args = parser.parse_args()
    env = os.environ
    number = int(env['ISSUE_NUMBER'])
    data = payload(number, env.get('ISSUE_TITLE', ''), env.get('ISSUE_URL', ''), env.get('ISSUE_BODY', ''),
                   env.get('DISCORD_USER_ID', '').strip())
    if args.dry_run:
        print(json.dumps(data, ensure_ascii=False, indent=2))
        return 0
    token, channel = env.get('DISCORD_BOT_TOKEN', '').strip(), env.get('DISCORD_CHANNEL_ID', '').strip()
    if not token or not channel:
        print('::warning::DISCORD_BOT_TOKEN (secret) or DISCORD_CHANNEL_ID (variable) is missing: no message sent.')
        return 0
    try:
        post(token, channel, data)
    except urllib.error.HTTPError as error:
        print(f'::error::Discord answered {error.code}: {error.read().decode(errors="replace")[:300]}')
        return 1
    print(f'Decision #{number} posted on Discord.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
