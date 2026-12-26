"""Offline-only door material bake for the portal lab. Preserve animated pivots and geometry."""
import io,json,struct,subprocess,tempfile,math
from pathlib import Path
import numpy as np
from PIL import Image
root=Path.cwd();src=root/'public/assets/models/door/door-open-animated.glb';out=root/'public/assets/portal-25d';out.mkdir(exist_ok=True,parents=True)
raw=src.read_bytes();n=struct.unpack_from('<I',raw,12)[0];doc=json.loads(raw[20:20+n]);data=raw[28+n:]
old_views=doc['bufferViews'];old_accessors=doc['accessors'];old_textures=doc['textures'];old_images=doc['images']
def getimg(info):
    im=old_images[old_textures[info['index']]['source']];v=old_views[im['bufferView']];o=v.get('byteOffset',0)
    return Image.open(io.BytesIO(data[o:o+v['byteLength']])).convert('RGB')
blob=bytearray();views=[];accessors=[];amap={};vmap={}
def add_view(b,template=None):
    blob.extend(b'\0'*(-len(blob)%4));v=dict(template or {});v.update(buffer=0,byteOffset=len(blob),byteLength=len(b));views.append(v);blob.extend(b);return len(views)-1
def view(i):
    if i not in vmap:
        v=old_views[i];o=v.get('byteOffset',0);vmap[i]=add_view(data[o:o+v['byteLength']],v)
    return vmap[i]
def acc(i):
    if i not in amap:
        a=dict(old_accessors[i]);a['bufferView']=view(a['bufferView']);amap[i]=len(accessors);accessors.append(a)
    return amap[i]
# Rivets were 1,248 triangles EACH. Retain their authored centers, bounds, pivots,
# and material, but tessellate the tiny rounded heads at 48 triangles apiece.
nail_meshes={node['mesh'] for node in doc['nodes'] if node.get('name','').startswith('nail_') and 'mesh' in node}
def new_accessor(array,kind,component,target):
    v=add_view(array.tobytes(),{'target':target})
    entry={'bufferView':v,'componentType':component,'count':int(array.shape[0]),'type':kind}
    if kind=='VEC3' and target==34962:
        entry.update(min=array.min(axis=0).tolist(),max=array.max(axis=0).tolist())
    accessors.append(entry);return len(accessors)-1
def rivet(primitive):
    old=old_accessors[primitive['attributes']['POSITION']]
    low=np.asarray(old['min'],dtype=np.float32);high=np.asarray(old['max'],dtype=np.float32)
    center=(low+high)*.5;radius=np.maximum((high-low)*.5,1e-6)
    positions=[];normals=[];uv=[];indices=[];segments=8;rings=4
    for j in range(rings+1):
        th=math.pi*j/rings
        for i in range(segments+1):
            ph=2*math.pi*i/segments
            unit=np.array([math.cos(ph)*math.sin(th),math.cos(th),math.sin(ph)*math.sin(th)],dtype=np.float32)
            positions.append(center+radius*unit);normal=unit/radius;normals.append(normal/np.linalg.norm(normal));uv.append([i/segments,j/rings])
    for j in range(rings):
        for i in range(segments):
            a=j*(segments+1)+i;b=a+1;c=a+segments+1;d=c+1
            if j>0:indices.extend([a,b,c])
            if j<rings-1:indices.extend([b,d,c])
    primitive['attributes']={'POSITION':new_accessor(np.asarray(positions,dtype='<f4'),'VEC3',5126,34962),'NORMAL':new_accessor(np.asarray(normals,dtype='<f4'),'VEC3',5126,34962),'TEXCOORD_0':new_accessor(np.asarray(uv,dtype='<f4'),'VEC2',5126,34962)}
    primitive['indices']=new_accessor(np.asarray(indices,dtype='<u2'),'SCALAR',5123,34963)
for i,mesh in enumerate(doc['meshes']):
    for p in mesh['primitives']:
        if i in nail_meshes:rivet(p)
        else:
            p['attributes']={k:acc(v) for k,v in p['attributes'].items() if k in ('POSITION','NORMAL','TEXCOORD_0')}
            if 'indices' in p:p['indices']=acc(p['indices'])
print('SIMPLIFIED RIVETS',len(nail_meshes),flush=True)
for anim in doc['animations']:
    for s in anim['samplers']:s['input']=acc(s['input']);s['output']=acc(s['output'])
images=[];textures=[]
binpath=Path('C:/Program Files/KTX-Software/bin/toktx.exe')
with tempfile.TemporaryDirectory() as tmp:
    for i,m in enumerate(doc['materials']):
        p=m['pbrMetallicRoughness'];info=p['baseColorTexture'];img=getimg(info);img.thumbnail((1024,1024),Image.Resampling.LANCZOS)
        rgb=np.asarray(img,dtype=np.float32)/255.;lin=rgb**2.2
        if 'occlusionTexture' in m:
            ao=np.asarray(getimg(m['occlusionTexture']).resize(img.size,Image.Resampling.LANCZOS),dtype=np.float32)[...,0]/255.
            lin*= (.55+.45*ao[...,None])
        if 'normalTexture' in m:
            normal=np.asarray(getimg(m['normalTexture']).resize(img.size,Image.Resampling.LANCZOS),dtype=np.float32)/127.5-1
            shade=np.clip(.88+.20*normal[...,2]+.16*normal[...,0]-.12*normal[...,1],.62,1.22)
            lin*=shade[...,None]
        baked=Image.fromarray(np.uint8(np.clip(lin,0,1)**(1/2.2)*255))
        a=Path(tmp)/f'{i}.png';b=Path(tmp)/f'{i}.ktx2';baked.save(a)
        subprocess.run([str(binpath),'--t2','--genmipmap','--target_type','RGB','--assign_oetf','srgb','--assign_primaries','bt709','--encode','etc1s','--clevel','3','--qlevel','235',str(b),str(a)],check=True,capture_output=True)
        images.append({'mimeType':'image/ktx2','bufferView':add_view(b.read_bytes())})
        tex={'extensions':{'KHR_texture_basisu':{'source':i}}}
        if 'sampler' in old_textures[info['index']]:tex['sampler']=old_textures[info['index']]['sampler']
        textures.append(tex)
        info=dict(info);info['index']=i
        m2={'name':m.get('name','door'),'pbrMetallicRoughness':{'baseColorTexture':info,'metallicFactor':0,'roughnessFactor':1},'doubleSided':True}
        doc['materials'][i]=m2
        print('BAKED',i,b.stat().st_size,flush=True)
doc['bufferViews']=views;doc['accessors']=accessors;doc['images']=images;doc['textures']=textures
doc['extensionsUsed']=['KHR_texture_transform','KHR_texture_basisu'];doc['extensionsRequired']=['KHR_texture_basisu']
doc['buffers'][0]['byteLength']=len(blob);j=json.dumps(doc,separators=(',',':'),ensure_ascii=False).encode();j+=b' '*(-len(j)%4);blob.extend(b'\0'*(-len(blob)%4))
output=struct.pack('<4sII',b'glTF',2,28+len(j)+len(blob))+struct.pack('<I4s',len(j),b'JSON')+j+struct.pack('<I4s',len(blob),b'BIN\0')+blob
(out/'door-lite.glb').write_bytes(output)
print('DOOR',len(raw),'to',len(output),'bytes',flush=True)

