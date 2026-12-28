"""Old-build cleanup for the published site repo (dry run unless --apply).

Keeps every file of the current build (DIST) and every asset reachable from index.html of the
last KEEP deploy commits (references followed through their JS/CSS, as of each commit), and
never touches anything outside assets/. Prints counts; with --apply, `git rm`s the rest.
Deploy commits are the ones deploy_pages.sh makes ("Deploy v…"); with fewer of them in the
local history (a fresh shallow clone), nothing is removed.

usage: python3 -I prune_site.py <site_repo> <dist_dir> <keep_commits> [--apply]
"""
import os
import re
import subprocess
import sys

site, dist, keep_n = sys.argv[1], sys.argv[2], int(sys.argv[3])
apply = '--apply' in sys.argv

def git(*args):
    return subprocess.run(['git', '-C', site, *args], check=True, capture_output=True).stdout

tracked = set(git('ls-files').decode().split('\n')) - {''}
assets = {p for p in tracked if p.startswith('assets/')}
names = {}
for p in assets:
    names.setdefault(os.path.basename(p), set()).add(p)

if not os.path.isfile(os.path.join(dist, 'index.html')):
    sys.exit(f'prune_site: {dist} is not a build (no index.html): nothing removed')
current = set()
for root, _, files in os.walk(dist):
    for f in files:
        current.add(os.path.relpath(os.path.join(root, f), dist))

commits = git('log', f'-{keep_n}', '--grep=^Deploy ', '--format=%H').decode().split()
if len(commits) < keep_n:
    print(f'only {len(commits)} deploy commits in the local history (need {keep_n}): nothing removed')
    sys.exit(0)
# hashed file names (name-HASH.ext) mentioned anywhere in a text file
REF = re.compile(rb'([A-Za-z0-9_.~-]+\.(?:js|mjs|css|webp|png|jpe?g|svg|gif|woff2?|ttf|otf|mp3|wasm|gz|json|txt))')
TEXT = ('.js', '.mjs', '.css', '.html', '.json', '.svg')

blobs = subprocess.Popen(['git', '-C', site, 'cat-file', '--batch'],
                         stdin=subprocess.PIPE, stdout=subprocess.PIPE)
names_in = {}

def named_in(blob):
    """File names mentioned in a git blob (most are the same in every deploy: read once)"""
    if blob not in names_in:
        blobs.stdin.write(blob.encode() + b'\n')
        blobs.stdin.flush()
        size = int(blobs.stdout.readline().split()[2])
        data = blobs.stdout.read(size + 1)
        names_in[blob] = {os.path.basename(m.decode()) for m in REF.findall(data)}
    return names_in[blob]

keep = set(current)
for c in commits:
    blob_of = {}
    for entry in git('ls-tree', '-rz', c).decode().split('\0'):
        if entry:
            meta, path = entry.split('\t', 1)
            blob_of[path] = meta.split()[2]
    seen = set()
    queue = ['index.html']
    while queue:
        path = queue.pop()
        if path in seen:
            continue
        seen.add(path)
        if not path.endswith(TEXT):
            continue
        if path not in blob_of:
            continue
        for name in named_in(blob_of[path]):
            for cand in names.get(name, ()):
                if cand not in seen:
                    queue.append(cand)
    reach = {p for p in seen if p.startswith('assets/')}
    keep |= reach
    print(f'{c[:7]}: {len(reach)} reachable assets')

drop = sorted(p for p in assets if p not in keep)
size = sum(os.path.getsize(os.path.join(site, p)) for p in drop if os.path.exists(os.path.join(site, p)))
print(f'tracked {len(tracked)}, assets {len(assets)}, current build {len(current)}, keep (assets) {len(assets & keep)}')
print(f'drop {len(drop)} files, {size / 1e6:.0f} MB')
print('sample:', drop[:5])
missing = sorted(p for p in current if p not in tracked)
if missing:
    print('WARNING: current build files not in the site repo:', missing[:5])
    if apply:
        sys.exit('prune_site: add the build to the site repo first: nothing removed')
if apply and drop:
    for i in range(0, len(drop), 500):
        git('rm', '-q', '--', *drop[i:i + 500])
    print('removed', len(drop))
