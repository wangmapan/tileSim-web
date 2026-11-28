import base64, json, subprocess, sys
from pathlib import Path

REPO = 'repos/wangmapan/tileSim-web'
BRANCH = 'codex/experiment-layout-polish'

def run(args, data=None):
    p = subprocess.run(args, input=data, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if p.returncode:
        raise RuntimeError(f"{' '.join(args)}\n{p.stderr.decode(errors='replace')}")
    return p.stdout.decode()

base_sha = run(['gh','api',f'{REPO}/git/ref/heads/{BRANCH}','--jq','.object.sha']).strip()
base_tree = run(['gh','api',f'{REPO}/git/commits/{base_sha}','--jq','.tree.sha']).strip()
print(f'remote base {base_sha} tree {base_tree}', flush=True)
status = run(['git','diff','--name-status','-M',f'{base_sha}', 'HEAD']).splitlines()
entries = []
paths = []
for row in status:
    parts = row.split('\t')
    kind = parts[0]
    if kind.startswith('R'):
        paths.append(('D', parts[1])); paths.append(('A', parts[2]))
    elif kind.startswith('C'):
        paths.append(('A', parts[2]))
    else:
        paths.append((kind, parts[1]))
mode_map = {}
for row in run(['git','ls-tree','-r','HEAD','--full-name']).splitlines():
    meta, path = row.split('\t', 1)
    mode, typ, _sha = meta.split()
    mode_map[path] = (mode, typ)
blob_cache = {}
for idx, (kind, path) in enumerate(paths, 1):
    if kind == 'D':
        entries.append({'path': path, 'mode': '100644', 'type': 'blob', 'sha': None})
        continue
    if path not in mode_map:
        raise RuntimeError(f'path missing in HEAD: {path}')
    mode, typ = mode_map[path]
    if typ != 'blob':
        raise RuntimeError(f'unsupported changed tree object {path}: {typ}')
    if path not in blob_cache:
        content = subprocess.check_output(['git','show',f'HEAD:{path}'])
        body = json.dumps({'content': base64.b64encode(content).decode(), 'encoding': 'base64'}).encode()
        result = json.loads(run(['gh','api','--method','POST',f'{REPO}/git/blobs','--input','-'], body))
        blob_cache[path] = result['sha']
    entries.append({'path': path, 'mode': mode, 'type': 'blob', 'sha': blob_cache[path]})
    if idx % 20 == 0 or idx == len(paths): print(f'uploaded {idx}/{len(paths)} blobs', flush=True)
body = json.dumps({'base_tree': base_tree, 'tree': entries}).encode()
tree = json.loads(run(['gh','api','--method','POST',f'{REPO}/git/trees','--input','-'], body))
tree_sha = tree['sha']
print(f'created tree {tree_sha}', flush=True)
commit_body = json.dumps({
    'message': 'feat: integrate operator kernel and execution partition runs',
    'tree': tree_sha,
    'parents': [base_sha],
}).encode()
commit = json.loads(run(['gh','api','--method','POST',f'{REPO}/git/commits','--input','-'], commit_body))
commit_sha = commit['sha']
print(f'created commit {commit_sha}', flush=True)
ref_body = json.dumps({'sha': commit_sha, 'force': False}).encode()
run(['gh','api','--method','PATCH',f'{REPO}/git/refs/heads/{BRANCH}','--input','-'], ref_body)
print(f'updated {BRANCH} -> {commit_sha}', flush=True)
Path('tmp/github-api-push-result.json').write_text(json.dumps({'base':base_sha,'tree':tree_sha,'commit':commit_sha,'branch':BRANCH}, indent=2), encoding='utf-8')
