"""Install the selected animated door as an optimized web GLB, leaving user export intact."""
from pathlib import Path
import struct,json,io,shutil,hashlib,sys,subprocess
from PIL import Image
import numpy as np
ROOT=Path(__file__).resolve().parents[2]
src=Path.home()/'Downloads'/'door-material-animated.glb'
dest=ROOT/'public/assets/models/door/door-open-animated.glb'
edit=dest.with_name('door-editable-source.glb')
assert src.exists()
if not edit.exists():shutil.copy2(dest,edit)
raw=src.read_bytes();jn=struct.unpack_from('<I',raw,12)[0];g=json.loads(raw[20:20+jn]);blob=raw[28+jn:]
assert len(g['animations'])==1 and g['animations'][0]['name']=='OpenDoor' and len(g['animations'][0]['channels'])==2
assert len(g['materials'])==4 and len(g['meshes'])==31
selected={};roles={}
def role(info,kind):
 if info:roles[g['textures'][info['index']]['source']]=kind
def acc(i):
 a=g['accessors'][i];v=g['bufferViews'][a['bufferView']]
 return np.frombuffer(blob,dtype='<f4',count=a['count']*3,offset=v.get('byteOffset',0)+a.get('byteOffset',0)).reshape(-1,3)
for m in g['materials']:
 group,material=m['name'].split(' / ',1)
 p=m.get('pbrMetallicRoughness',{})
 role(p.get('baseColorTexture'),'color');role(p.get('metallicRoughnessTexture'),'packed');role(m.get('normalTexture'),'normal');role(m.get('occlusionTexture'),'ao')
 tx=p['baseColorTexture'].get('extensions',{}).get('KHR_texture_transform',{})
 selected[group]={'material':material,'tile':1/tx.get('scale',[1,1])[0],'rotation':round(tx.get('rotation',0)*180/np.pi)%360,'roughness':p.get('roughnessFactor',1),'bevel':0}
for node in g['nodes']:
 if node.get('name') not in ('door_panel_1','bar_top'):continue
 a=g['meshes'][node['mesh']]['primitives'][0]['attributes'];p=acc(a['POSITION']);n=acc(a['NORMAL'])
 lo,hi=p.min(0),p.max(0);d=np.minimum(p-lo,hi-p);nn=np.abs(n);q=(nn>.1)&(nn<.95)&(d<.0004)
 selected['panels' if node['name']=='door_panel_1' else 'frame']['bevel']=round(float(np.median((d[q]/(1-nn[q]))*100000))) if q.any() else 0
assert set(selected)=={'frame','panels','hardware','knob'}
replace={}
for i,im in enumerate(g['images']):
 bv=g['bufferViews'][im['bufferView']];off=bv.get('byteOffset',0);data=blob[off:off+bv['byteLength']]
 kind=roles[i]
 with Image.open(io.BytesIO(data)) as image:
  image=image.convert('L' if kind=='ao' else 'RGB')
  image.thumbnail((1024,1024),Image.Resampling.LANCZOS)
  out=io.BytesIO()
  if kind=='packed':
   image.save(out,format='PNG',optimize=True);im['mimeType']='image/png'
  else:
   image.save(out,format='JPEG',quality=94,subsampling=0);im['mimeType']='image/jpeg'
  replace[im['bufferView']]=out.getvalue()
  print(kind,len(data),'->',len(out.getvalue()),flush=True)
# Rebuild only buffer offsets and image payloads. Geometry, skin/animation accessors,
# nodes, texture transforms, material factors and sampler settings remain unchanged.
new=bytearray()
for i,bv in enumerate(g['bufferViews']):
 off=bv.get('byteOffset',0);data=replace.get(i,blob[off:off+bv['byteLength']])
 new.extend(b'\0'*(-len(new)%4));bv['byteOffset']=len(new);bv['byteLength']=len(data);new.extend(data)
new.extend(b'\0'*(-len(new)%4));g['buffers'][0]['byteLength']=len(new)
j=json.dumps(g,separators=(',',':'),ensure_ascii=False).encode();j+=b' '*(-len(j)%4)
out=struct.pack('<4sII',b'glTF',2,28+len(j)+len(new))+struct.pack('<II',len(j),0x4e4f534a)+j+struct.pack('<II',len(new),0x004e4942)+new
tmp=dest.with_suffix('.tmp');tmp.write_bytes(out);tmp.replace(dest)
(ROOT/'public/assets/door-lab/selected-preset.json').write_text(json.dumps({'version':1,'materials':selected},indent=2))
print('Selected',selected,'web GLB',len(out),'original',len(raw),'source sha256',hashlib.sha256(raw).hexdigest())
# Keep the deployed door small even when re-installing materials from the lab.
# Retain a high-quality editable GLB separately; this optimizes only the runtime GLB.
subprocess.run([sys.executable,str(ROOT/'tools/door-lab/optimize-door-textures.py'),'--source',str(dest),'--output',str(dest)],check=True)



# Always refresh the KTX2 companion to avoid stale textures after reinstalling.
subprocess.run([sys.executable,str(ROOT/'tools/door-lab/build-door-ktx2.py')],check=True)
