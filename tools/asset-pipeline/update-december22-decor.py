from pathlib import Path
import shutil,json,struct
ROOT=Path(__file__).resolve().parents[2]
BASE=ROOT/'assets/open-brush/pico-backups/2026-12-22-decor-update'
s=(ROOT/'tools/asset-pipeline/extract-native-painted-assets.py').read_text(encoding='utf-8')
def rep(a,b):
 global s
 assert a in s,a
 s=s.replace(a,b,1)
rep("ROOT=a.ROOT;SRC=a.BASE/'champignons.tilt'","ROOT=a.ROOT;SRC=ROOT/'assets/open-brush/pico-backups/2026-12-22-decor-update/AR-Garden-Decors.tilt'")
rep("P=a.BASE/'Exports/champignons/glb/champignons.glb'","P=SRC.parent/'glb/AR-Garden-Decors.glb'")
rep("generated/painted-native';","generated/painted-native-dec22';")
start=s.index('groups={');end=s.index('\nlabels=',start)
s=s[:start]+"groups={'mushroom-painted-cream':[179,180],'mushroom-painted-violet':[181,182]}"+s[end:]
rep("palette=[t['color'] for t in s[38:44]]","palette=[]")
s=s[:s.index('# Keep backup of procedural conversion')]
ns={'__file__':str(ROOT/'tools/asset-pipeline/extract-native-painted-assets.py')}
exec(compile(s,'extract-native-painted-assets.py','exec'),ns)
assert ns['complete']
for n,r in ns['report'].items():
 assert r['triangles']>0 and .75<r['bounds'][1][1]-r['bounds'][0][1]<1.6,(n,r)
 p=ns['STAGE']/(n+'.glb')
 shutil.copy2(p,ns['DEST']/p.name)
(ns['DEST']/'mushroom-dec22-source.json').write_text(json.dumps(ns['report'],indent=2))
print('INSTALLED',ns['report'])
