from pathlib import Path
import json,struct
P=Path(__file__).resolve().parents[2]/'assets/open-brush/pico-backups/2026-12-20/Exports'
for f in P.rglob('*.glb'):
 b=f.read_bytes(); magic,version,length=struct.unpack_from('<4sII',b);n=struct.unpack_from('<I',b,12)[0];g=json.loads(b[20:20+n])
 print(f.name,'size',len(b),'expected',length,'json',n,'nodes',len(g['nodes']),'meshes',len(g['meshes']),'mats',len(g.get('materials',[])))
 print('extensions',g.get('extensionsUsed'),g.get('asset'))
 print('scene',g['scenes'])
 for i,n in enumerate(g['nodes']):
  if 'mesh' in n:
   for p in g['meshes'][n['mesh']]['primitives']:
    pos=g['accessors'][p['attributes']['POSITION']]
    mi=p.get('material');mat=g['materials'][mi] if mi is not None else {}
    print(i,n.get('name'),n.get('translation'),n.get('rotation'),n.get('scale'),pos['count'],pos.get('min'),pos.get('max'),mat.get('name'),p['attributes'])
  else:print(i,n)
 print('MATERIALS')
 for i,m in enumerate(g.get('materials',[])):print(i,m.get('name'),m.get('alphaMode'),m.get('extensions'),m.get('pbrMetallicRoughness'))
 print('images',g.get('images',[])[:6])
