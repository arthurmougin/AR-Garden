"""Produce a KHR_texture_basisu GLB from the existing compatible animated door.
Requires Khronos KTX-Software 4.4.2 (toktx and ktx2check) and Pillow.
Preserves animation, geometry, material slots and texture transforms.
"""
import io,json,struct,subprocess,tempfile,copy,sys
from pathlib import Path
from PIL import Image
ROOT=Path(__file__).resolve().parents[2]
SRC=ROOT/'public/assets/models/door/door-open-animated.glb'
OUT=ROOT/'public/assets/models/door/door-open-animated-ktx2.glb'
BIN=Path('C:/Program Files/KTX-Software/bin')
def parse(raw):
 n=struct.unpack_from('<I',raw,12)[0]
 j=json.loads(raw[20:20+n])
 off=20+n
 length=struct.unpack_from('<I',raw,off)[0]
 return j,raw[off+8:off+8+length]
def roles(g):
 result={}
 for m in g['materials']:
  p=m.get('pbrMetallicRoughness',{})
  for info,role in [(p.get('baseColorTexture'),'color'),(p.get('metallicRoughnessTexture'),'packed'),(m.get('normalTexture'),'normal'),(m.get('occlusionTexture'),'ao')]:
   if info is not None:result[g['textures'][info['index']]['source']]=role
 return result
def run(args):subprocess.run(args,check=True,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
def write(g,blob):
 j=json.dumps(g,separators=(',',':'),ensure_ascii=False).encode()
 j+=b' '*(-len(j)%4)
 blob+=b'\x00'*(-len(blob)%4)
 return struct.pack('<4sII',b'glTF',2,28+len(j)+len(blob))+struct.pack('<I4s',len(j),b'JSON')+j+struct.pack('<I4s',len(blob),b'BIN\x00')+blob
def main():
 raw=SRC.read_bytes()
 g,data=parse(raw)
 original=copy.deepcopy(g)
 r=roles(g)
 images={}
 with tempfile.TemporaryDirectory(prefix='garden-ktx2-') as tmp:
  tmp=Path(tmp)
  for idx,desc in enumerate(g['images']):
   v=g['bufferViews'][desc['bufferView']]
   payload=data[v.get('byteOffset',0):v.get('byteOffset',0)+v['byteLength']]
   role=r[idx]
   im=Image.open(io.BytesIO(payload)).convert('RGB')
   input=tmp/f'{idx:02d}-{role}.png'
   out=tmp/f'{idx:02d}-{role}.ktx2'
   im.save(input,format='PNG')
   perceptual=role=='color'
   format_args=['--assign_oetf','srgb','--assign_primaries','bt709'] if perceptual else ['--assign_oetf','linear','--assign_primaries','none']
   encode=['--encode','etc1s','--clevel','2','--qlevel','150'] if role in ('color','ao') else ['--encode','uastc','--uastc_quality','2','--uastc_rdo_l',('0.6' if role=='normal' else '1.5'),'--zcmp','15']
   cmd=[str(BIN/'toktx.exe'),'--t2','--genmipmap','--target_type','RGB',*format_args,*encode,str(out),str(input)]
   print('ENCODING',idx,role,im.size,flush=True)
   try:run(cmd)
   except subprocess.CalledProcessError as e:
    print('ENCODER ERROR',e.stderr,flush=True);raise
   run([str(BIN/'ktx2check.exe'),str(out)])
   encoded=out.read_bytes()
   assert encoded.startswith(b'\xABKTX 20\xBB\r\n\x1A\n')
   images[desc['bufferView']]=encoded
   print('RESULT',idx,role,len(payload),'->',len(encoded),flush=True)
  blob=bytearray()
  for i,view in enumerate(g['bufferViews']):
   old=data[view.get('byteOffset',0):view.get('byteOffset',0)+view['byteLength']]
   b=images.get(i,old)
   blob.extend(b'\x00'*(-len(blob)%4))
   view['byteOffset']=len(blob);view['byteLength']=len(b)
   blob.extend(b)
  for image in g['images']:image['mimeType']='image/ktx2'
  for tex in g['textures']:
   idx=tex.pop('source')
   tex.setdefault('extensions',{})['KHR_texture_basisu']={'source':idx}
  g['buffers'][0]['byteLength']=len(blob)
  g['extensionsUsed']=list(dict.fromkeys(g.get('extensionsUsed',[])+['KHR_texture_basisu']))
  g['extensionsRequired']=list(dict.fromkeys(g.get('extensionsRequired',[])+['KHR_texture_basisu']))
  output=write(g,bytes(blob))
  converted,_=parse(output)
  for k in ('nodes','meshes','animations','materials','accessors','samplers'):
   assert converted.get(k)==original.get(k),k
  # Non-image buffers must remain bit-identical.
  for i,v in enumerate(original['bufferViews']):
   if i in images:continue
   old=data[v.get('byteOffset',0):v.get('byteOffset',0)+v['byteLength']]
   newv=converted['bufferViews'][i]
   new=output[28+struct.unpack_from('<I',output,12)[0]+newv['byteOffset']:28+struct.unpack_from('<I',output,12)[0]+newv['byteOffset']+newv['byteLength']]
   assert new==old,i
  OUT.write_bytes(output)
  print('FINAL',str(OUT),'bytes',len(output),'vs legacy',len(raw),'animations',len(converted['animations']),'images',len(images),flush=True)
if __name__=='__main__':main()
