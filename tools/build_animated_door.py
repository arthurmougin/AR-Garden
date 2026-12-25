"""Reproduce the verified OpenDoor clip in the user's reorganized scene.glb.
The original download is never modified. The source clip has a knob rotation
(0..0.35s, 30deg) and an outward hinge rotation (0.35..1.8s, 120deg).
"""
from pathlib import Path
import struct,json,math,copy
root=Path(__file__).resolve().parents[1]
src=Path.home()/'Downloads'/'scene.glb'
dest=root/'public'/'assets'/'models'/'door'/'door-open-animated.glb'
with src.open('rb') as f:
 magic,version,length=struct.unpack('<III',f.read(12))
 size,chunk_type=struct.unpack('<II',f.read(8))
 gltf=json.loads(f.read(size))
 binary_length,binary_type=struct.unpack('<II',f.read(8))
 binary=bytearray(f.read(binary_length))
assert magic==0x46546c67 and version==2
assert len(gltf['nodes'])==31 and not gltf.get('animations')
nodes=gltf['nodes']
assert nodes[0]['name']=='door_panel_1' and nodes[5]['name']=='knob'
assert nodes[23]['name']=='metal_anchor_top' and nodes[27]['name']=='metal_anchor_bottom'
assert nodes[26]['name']=='hinge_top' and nodes[30]['name']=='hinge_bottom'
nodes[0]['children'] += [26,30]
nodes[23]['children'].remove(26)
nodes[27]['children'].remove(30)
nodes[5]['children']=[33]
nodes.extend([
 {'name':'Hinge_Pivot__opens_outward_120deg','translation':[-.05,0,-.45],'rotation':[0,0,0,1],'children':[32]},
 {'name':'Hinge_Offset__preserve_rest_position','translation':[.05,0,.45],'children':[0]},
 {'name':'Knob_Pivot__turn_30deg','translation':[-.0005,.0098,.00335],'rotation':[0,0,0,1],'children':[34]},
 {'name':'Knob_Offset__preserve_rest_position','translation':[.0005,-.0098,-.00335],'children':[6,7]}
])
gltf['scenes'][0]['nodes']=[31,20]
def accessor(arr,typ):
 vals=[v for part in arr for v in (part if isinstance(part,(tuple,list)) else [part])]
 raw=struct.pack('<'+'f'*len(vals),*vals)
 off=len(binary)
 binary.extend(raw)
 view=len(gltf['bufferViews'])
 gltf['bufferViews'].append({'buffer':0,'byteOffset':off,'byteLength':len(raw)})
 acc=len(gltf['accessors'])
 d={'bufferView':view,'componentType':5126,'count':len(arr),'type':typ}
 if typ=='SCALAR':d['min']=[float(min(vals))];d['max']=[float(max(vals))]
 gltf['accessors'].append(d)
 return acc
knobTimes=[0,.1,.23,.35,1.8]
knobDeg=[0,5,24,30,30]
hingeTimes=[0,.35,.5,.7,.9,1.1,1.3,1.5,1.7,1.8]
hingeDeg=[0,0,3.586987,17.5981,38.7,63.116,87.05,106.7,118.3,120]
def quat(axis,angle):
 a=math.radians(angle)/2
 return ([math.sin(a),0,0,math.cos(a)] if axis=='x' else [0,-math.sin(a),0,math.cos(a)])
k0=accessor(knobTimes,'SCALAR')
k1=accessor([quat('x',v) for v in knobDeg],'VEC4')
h0=accessor(hingeTimes,'SCALAR')
h1=accessor([quat('y',v) for v in hingeDeg],'VEC4')
gltf['animations']=[{'name':'OpenDoor','samplers':[{'input':k0,'output':k1,'interpolation':'LINEAR'},{'input':h0,'output':h1,'interpolation':'LINEAR'}],
 'channels':[{'sampler':0,'target':{'node':33,'path':'rotation'}},{'sampler':1,'target':{'node':31,'path':'rotation'}}]}]
gltf['buffers'][0]['byteLength']=len(binary)
header=json.dumps(gltf,separators=(',',':'),ensure_ascii=False).encode('utf-8')
header+=b' ' *((-len(header))%4)
binary+=b'\0' *((-len(binary))%4)
data=struct.pack('<III',0x46546c67,2,12+8+len(header)+8+len(binary))
data+=struct.pack('<II',len(header),0x4e4f534a)+header
data+=struct.pack('<II',len(binary),0x004e4942)+binary
dest.parent.mkdir(parents=True,exist_ok=True)
dest.write_bytes(data)
assert len(gltf['animations'])==1 and len(gltf['animations'][0]['channels'])==2
print('OUTPUT',dest,'SIZE',len(data),'animations',gltf['animations'][0]['name'])
