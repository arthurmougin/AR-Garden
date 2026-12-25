"""Build the standalone Grass Lab without publishing source sketches or other apps.
Run from AR-Garden root: python tools/build-grass-lab-pages.py
Requires local npm install. Output: .git/grass-lab-pages-site/AR-Garden
"""
from pathlib import Path
import json,shutil,subprocess
root=Path(__file__).resolve().parents[1]
stage=root/'.git'/'grass-lab-pages-stage'
out=root/'.git'/'grass-lab-pages-site'/'AR-Garden'
stage.mkdir(parents=True,exist_ok=True)
lab=stage/'experiments'/'grass-lab';gen=lab/'generated';painted=gen/'painted'
painted.mkdir(parents=True,exist_ok=True)
src=root/'experiments'/'grass-lab'
for p in src.glob('*.js'):shutil.copy2(p,lab/p.name)
shutil.copy2(src/'style.css',lab/'style.css')
shutil.copy2(root/'grass-lab.html',stage/'index.html')
base_keys=['dome','dry','flowers','path','pond','props','terrain','terrain-pond-view']
painted_keys=['tree','ivy','ivy-branch','acacia','flower-red','flower-white','mushroom-red-stem','mushroom-red-cap','mushroom-glow-1','mushroom-glow-2','mushroom-glow-3','props','flower-blue','acacia-detail','mushroom-painted-cream','mushroom-painted-violet']
for key in base_keys:shutil.copy2(src/'generated'/f'{key}.glb',gen/f'{key}.glb')
for extra in ['old_planks_02_diff_1k.jpg','ring-legacy-ranges.json']:
 shutil.copy2(src/'generated'/extra,gen/extra)
for key in painted_keys:shutil.copy2(src/'generated'/'painted'/f'{key}.glb',painted/f'{key}.glb')
for key in ['grass-atlas.png','coarse-bristles.png']:shutil.copy2(src/'generated'/'painted'/key,painted/key)
data=json.loads((src/'generated'/'painted'/'placements.json').read_text(encoding='utf-8'))
(painted/'placements.json').write_text(json.dumps({'mushrooms':data['mushrooms']},separators=(',',':')),encoding='utf-8')
# Static URLs in staged copies: Vite 8 does not transform arbitrary concatenated URLs.
def patch(name,old,new):
 p=lab/name;s=p.read_text(encoding='utf-8')
 if old not in s:raise RuntimeError('Asset URL definition changed: '+name)
 p.write_text(s.replace(old,new,1),encoding='utf-8')
def urls(prefix,keys):
 return '{'+','.join(json.dumps(k)+":new URL("+json.dumps(prefix+k)+",import.meta.url).href" for k in keys)+'}'
patch('main.js',"const asset=name=>new URL('./generated/'+name+'.glb',import.meta.url).href;",'const assetMap='+urls('./generated/',[k+'.glb' for k in base_keys])+';const asset=name=>assetMap[name+".glb"];')
patch('painted.js',"const url=n=>new URL('./generated/painted/'+n,import.meta.url).href;",'const assetMap='+urls('./generated/painted/',[k+'.glb' for k in painted_keys]+['placements.json'])+';const url=n=>assetMap[n];')
# Keep the latest authored Mrsha variants as independent assets. Their names are
# selected dynamically by the UI and cannot be statically discovered by Vite.
patch('mrsha.js',"const url=n=>new URL('./generated/mrsha-variants-dec23/'+n,import.meta.url).href;",
      "const url=n=>new URL('./assets/mrsha-variants-dec23/'+n,document.baseURI).href;")
subprocess.run(['node',str(root/'node_modules'/'vite'/'bin'/'vite.js'),'build',str(stage),'--base','./','--outDir',str(out),'--emptyOutDir'],check=True,cwd=root)
shutil.copy2(out/'index.html',out/'grass-lab.html')
shutil.copytree(src/'generated'/'mrsha-variants-dec23',
                out/'assets'/'mrsha-variants-dec23',dirs_exist_ok=True)
(out/'.nojekyll').write_text('',encoding='utf-8')
license=root/'node_modules'/'three'/'LICENSE'
if license.exists():shutil.copy2(license,out/'THREE-LICENSE.txt')
(out/'NOTICE.txt').write_text('Garden of Sanctuary - an unofficial fan-made visual experiment based on The Wandering Inn by pirateaba. Garden and painted artwork by Arthur Mougin. Built with Three.js (MIT; see THREE-LICENSE.txt). Painted geometry exported from Open Brush (https://github.com/icosa-foundation/open-brush). No affiliation with the original author or Open Brush.\n',encoding='utf-8')
print('BUILT',out,'files',len(list(out.rglob('*'))),'bytes',sum(p.stat().st_size for p in out.rglob('*') if p.is_file()))
