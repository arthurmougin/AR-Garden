"""Deploy verified mobile comparison in a separate Pages subdirectory.

Run after compression, Vite build, and the local rendering smoke test.
"""
from pathlib import Path
import json,shutil,subprocess,time
root=Path(__file__).resolve().parents[1]
def run(*a,cwd=root):
 print('>',*a,flush=True);subprocess.run(a,cwd=cwd,check=True)
def val(*a,cwd=root):return subprocess.check_output(a,cwd=cwd,text=True).strip()
assert val('git','branch','--show-current')=='experiment/gaussian-garden'
assert val('git','remote','get-url','origin').rstrip('/').removesuffix('.git').lower()=='https://github.com/arthurmougin/ar-garden'
work=root/'.gaussian-work';build=work/'build'
rendered=json.loads((work/'mobile-smoke.json').read_text())
assert {r['count'] for r in rendered}=={70160,350000,800000,1500000}
assert all(not r['shaderError'] and not r['errors'] and not r['lod'] for r in rendered)
assert (build/'gaussian-lab.html').is_file()
variants=json.loads((build/'gaussian-generated/variants.json').read_text())
for v in variants:
 p=build/'gaussian-generated'/v['file']
 assert p.stat().st_size==v['bytes'] and v['bytes']<100_000_000
doc=root/'docs/gaussian-intensive-night.md'
with doc.open('a',encoding='utf-8') as f:
 f.write('\n## Delivered comparison\nAll three envelope-free variants achieved their exact count: 350k/10,000 steps, 800k/20,000, 1.5M/37,000 (hard cutoff at 09:00). The full-scene variants were not run before deadline. The SPZ v2 conversions preserved point counts and SH degree 3; source PLYs remain local. The mobile benchmark opens 350k with baked dome, full density, fixed pixel ratio. Other variants are loaded one at a time; original and baked-dome mesh references remain available. Optional LOD and adaptive quality are disabled initially for an apples-to-apples benchmark. Desktop mobile-sized WebGL checks are not S22 measurements.\n')
paths=['experiments/grass-lab/gaussian-lab.js','experiments/grass-lab/main.js','experiments/grass-lab/style.css','gaussian-lab.html','tools/gaussian-compress-night.mjs','tools/gaussian-publish-mobile.py','docs/gaussian-intensive-night.md']
run('git','add','--',*paths)
run('git','commit','-m','Publish compressed 350k, 800k and 1.5M garden comparison')
cred=['git','-c','credential.helper=','-c','credential.helper=!gh auth git-credential']
run(*cred,'push','origin','experiment/gaussian-garden')
run(*cred,'fetch','origin','gh-pages')
dest=work/('pages-intense-'+str(int(time.time())))
run('git','worktree','add','--detach',str(dest),'origin/gh-pages')
try:
 target=dest/'gaussian-intense'
 if target.exists():shutil.rmtree(target)
 shutil.copytree(build,target)
 run('git','add','--','gaussian-intense',cwd=dest)
 run('git','commit','-m','Deploy portrait Gaussian Garden density benchmark',cwd=dest)
 run(*cred,'push','--progress','origin','HEAD:gh-pages',cwd=dest)
 print('PUBLISHED',val('git','rev-parse','HEAD',cwd=dest),flush=True)
finally:
 run('git','worktree','remove','--force',str(dest))
print('https://arthurmougin.github.io/AR-Garden/gaussian-intense/gaussian-lab.html',flush=True)
