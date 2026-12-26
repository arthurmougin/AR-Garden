from pathlib import Path
import subprocess as sp, shutil as sh
root=Path(__file__).resolve().parents[1]
def run(*a,cwd=root): sp.run([str(x) for x in a],cwd=cwd,check=True)
def copy(src,dst):
 dst.parent.mkdir(parents=True,exist_ok=True)
 sh.copy2(src,dst)
def tree(src,dst): sh.copytree(src,dst,dirs_exist_ok=True)
def clean(p):
 if p.exists(): sh.rmtree(p)
tmp=root/'.git'/'full-release'
site=tmp/'AR-Garden'
clean(tmp); tmp.mkdir()
run('node',root/'node_modules/typescript/bin/tsc','--noEmit')
run('python',root/'tools/build-grass-lab-pages.py')
tree(root/'.git/grass-lab-pages-site/AR-Garden',site)
def stage(name,html):
 p=tmp/('stage-'+name);p.mkdir();copy(root/html,p/'index.html');return p
def build(p,name): run('node',root/'node_modules/vite/bin/vite.js','build',p,'--base','/AR-Garden/'+name+'/','--outDir',site/name,'--emptyOutDir')
def pub(p,rel):copy(root/'public'/rel,p/'public'/rel)
garden=['assets/models/garden/garden-no-sky-gpu-instanced.glb','assets/models/garden/garden-sky-only.glb']
p=stage('experience','index.html')
tree(root/'src',p/'src')
for rel in garden+['assets/models/door/door-open-animated.glb','assets/models/door/door-open-animated-ktx2.glb','assets/experience.json','basis/basis_transcoder.js','basis/basis_transcoder.wasm']:pub(p,rel)
gaussian_assets=root/'public/assets/gaussian-experience'
if (gaussian_assets/'envelope.json').is_file():tree(gaussian_assets,p/'public/assets/gaussian-experience')
build(p,'experience')
if (gaussian_assets/'envelope.json').is_file():
 run('python',root/'tools/build-gaussian-experience.py')
 tree(root/'.gaussian-work/build-experience-157',site/'experience-157')
p=stage('door-lab','door-lab.html')
for rel in ['experiments/door-lab/main.js','experiments/door-lab/style.css']:copy(root/rel,p/rel)
pub(p,'assets/models/door/door-editable-source.glb')
tree(root/'public/assets/door-lab',p/'public/assets/door-lab')
build(p,'door-lab')
p=stage('studio','studio.html')
copy(root/'src/studio.ts',p/'src/studio.ts')
for rel in garden:pub(p,rel)
for category in ['local','references','variants']:
 for f in (root/'assets/open-brush'/category).glob('*.glb'):copy(f,p/'assets/open-brush'/category/f.name)
build(p,'studio')
copy(root/'experiments/grass-lab/generated/old_planks_02_LICENSE.txt',site/'WOOD-LICENSE.txt')
print('RELEASE',site, sum(f.stat().st_size for f in site.rglob('*') if f.is_file()),flush=True)
for f in site.rglob('*'):
 if f.is_file() and f.stat().st_size>95_000_000:raise RuntimeError('Oversized file '+str(f))

