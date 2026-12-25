"""Loss-aware optimization of the door's embedded glTF textures.

Keeps all geometry, animations, transforms, UVs and material assignments intact.
MR maps use lossless PNG (green roughness / blue metalness); baseColor and normal
use well-supported JPEG.  AO uses grayscale JPEG.
"""
import argparse, io, json, struct, hashlib, shutil
from pathlib import Path
from PIL import Image, ImageChops

ROOT=Path(__file__).resolve().parents[2]
DEFAULT=ROOT/'public/assets/models/door/door-open-animated.glb'

def inspect(raw):
    assert raw[:4]==b'glTF' and struct.unpack_from('<I',raw,4)[0]==2
    assert struct.unpack_from('<I',raw,8)[0]==len(raw)
    jsize=struct.unpack_from('<I',raw,12)[0]
    doc=json.loads(raw[20:20+jsize])
    binary_at=20+jsize
    bsize=struct.unpack_from('<I',raw,binary_at)[0]
    assert raw[binary_at+4:binary_at+8]==b'BIN\\x00'.replace(b'\\x00',b'\x00')
    blob=raw[binary_at+8:binary_at+8+bsize]
    assert len(blob)==bsize
    return doc,blob

def texture_roles(doc):
    roles={}
    for material in doc['materials']:
        pbr=material.get('pbrMetallicRoughness',{})
        for slot,kind in [('baseColorTexture','color'),('metallicRoughnessTexture','packed')]:
            info=pbr.get(slot)
            if info is not None:roles[doc['textures'][info['index']]['source']]=kind
        for slot,kind in [('normalTexture','normal'),('occlusionTexture','ao')]:
            info=material.get(slot)
            if info is not None:roles[doc['textures'][info['index']]['source']]=kind
    return roles

def optimize(source,destination):
    original=source.read_bytes()
    doc,blob=inspect(original)
    roles=texture_roles(doc)
    before_hash=hashlib.sha256(json.dumps(doc.get('animations',[]),sort_keys=True).encode()).hexdigest()
    replacements={}
    stats=[]
    for i,desc in enumerate(doc.get('images',[])):
        if 'bufferView' not in desc:continue
        view_id=desc['bufferView'];view=doc['bufferViews'][view_id]
        offset=view.get('byteOffset',0)
        data=blob[offset:offset+view['byteLength']]
        role=roles.get(i,'color')
        with Image.open(io.BytesIO(data)) as original_image:
            original_image.load()
            old_size=original_image.size
            # 1024 for visible wood and normal details; 512 for small technical masks.
            cap=1024 if role in ('color','normal') else 512
            picture=original_image.convert('L' if role=='ao' else 'RGB')
            picture.thumbnail((cap,cap),Image.Resampling.LANCZOS)
            dest=io.BytesIO()
            if role=='packed':
                picture.save(dest,format='PNG',optimize=True,compress_level=9)
                desc['mimeType']='image/png'
            else:
                quality=83 if role=='color' else (85 if role=='normal' else 78)
                picture.save(dest,format='JPEG',quality=quality,optimize=True,progressive=True,subsampling=0)
                desc['mimeType']='image/jpeg'
            replacements[view_id]=dest.getvalue()
            stats.append({'image':i,'role':role,'old_bytes':len(data),'new_bytes':len(replacements[view_id]),'old_size':old_size,'new_size':picture.size,'format':desc['mimeType']})
    new_binary=bytearray()
    for i,view in enumerate(doc['bufferViews']):
        original_view=blob[view.get('byteOffset',0):view.get('byteOffset',0)+view['byteLength']]
        payload=replacements.get(i,original_view)
        new_binary.extend(b'\x00'*(-len(new_binary)%4))
        view['byteOffset']=len(new_binary);view['byteLength']=len(payload)
        new_binary.extend(payload)
    new_binary.extend(b'\x00'*(-len(new_binary)%4))
    doc['buffers'][0]['byteLength']=len(new_binary)
    new_json=json.dumps(doc,separators=(',',':'),ensure_ascii=False).encode('utf-8')
    new_json+=b' '*(-len(new_json)%4)
    output=struct.pack('<4sII',b'glTF',2,12+8+len(new_json)+8+len(new_binary))
    output+=struct.pack('<I4s',len(new_json),b'JSON')+new_json
    output+=struct.pack('<I4s',len(new_binary),b'BIN\x00')+new_binary
    assert inspect(output)[0]['animations']==inspect(original)[0]['animations']
    assert before_hash==hashlib.sha256(json.dumps(doc['animations'],sort_keys=True).encode()).hexdigest()
    # Pixel payloads are changed; all geometry/animation data stays byte-identical.
    old_g,old_bin=inspect(original);new_g,new_bin=inspect(output)
    image_views={im['bufferView'] for im in old_g['images'] if 'bufferView' in im}
    for i,view in enumerate(old_g['bufferViews']):
        if i in image_views:continue
        nview=new_g['bufferViews'][i]
        old=old_bin[view.get('byteOffset',0):view.get('byteOffset',0)+view['byteLength']]
        new=new_bin[nview.get('byteOffset',0):nview.get('byteOffset',0)+nview['byteLength']]
        assert old==new, ('non-image buffer changed',i)
    destination.parent.mkdir(parents=True,exist_ok=True)
    tmp=destination.with_suffix('.glb.tmp')
    tmp.write_bytes(output);tmp.replace(destination)
    return {'original_bytes':len(original),'optimized_bytes':len(output),'ratio':round(len(output)/len(original),3),'image_stats':stats,'animation_clips':[a.get('name') for a in doc['animations']]}

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--source',type=Path,default=DEFAULT)
    parser.add_argument('--output',type=Path,default=DEFAULT)
    args=parser.parse_args()
    print(json.dumps(optimize(args.source,args.output),indent=2))
