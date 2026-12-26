"""Conservative black-matte fringe suppression, using real multiview alpha support.
Does not recolour shadows or remove bright detail. Keep originals for comparison.
"""
import argparse,json,os
os.environ.setdefault("OPENBLAS_NUM_THREADS","2")
os.environ.setdefault("OMP_NUM_THREADS","2")
from pathlib import Path
import numpy as np
from PIL import Image,ImageFilter
p=argparse.ArgumentParser()
p.add_argument("dataset",type=Path);p.add_argument("input",type=Path);p.add_argument("output",type=Path)
p.add_argument("--first-flat",type=int,default=162);p.add_argument("--stride",type=int,default=2)
args=p.parse_args()
with args.input.open("rb") as f:
 lines=[];props=[]
 while True:
    line=f.readline()
    if not line:raise ValueError("Malformed PLY")
    lines.append(line)
    if line.startswith(b"element vertex "):count=int(line.split()[2])
    if line.startswith(b"property float "):props.append(line.decode().split()[-1])
    if line.strip()==b"end_header":break
 offset=f.tell()
assert args.input.resolve()!=args.output.resolve()
assert args.input.stat().st_size==offset+count*len(props)*4
data=np.memmap(args.input,mode="r",dtype="<f4",offset=offset,shape=(count,len(props)))
xyz=np.ascontiguousarray(data[:,[props.index(k) for k in ("x","y","z")]])
dc=data[:,[props.index(k) for k in ("f_dc_0","f_dc_1","f_dc_2")]]
luma=np.clip(.5+.28209479*dc,0,1)@np.array([.2126,.7152,.0722],dtype=np.float32)
# Only evaluate dark to mid-dark candidates; bright foreground detail is not touched.
idx=np.where(luma<.30)[0];points=np.ascontiguousarray(xyz[idx])
seen=np.zeros(len(points),dtype=np.int32);background=np.zeros_like(seen);opaque=np.zeros_like(seen)
frames=json.loads((args.dataset/"transforms.json").read_text(encoding="utf-8"))["frames"][args.first_flat::args.stride]
for k,frame in enumerate(frames):
 mat=np.array(frame["transform_matrix"],dtype=np.float32)
 local=(points-mat[:3,3])@mat[:3,:3]
 depth=-local[:,2];front=np.where(depth>.08)[0]
 if not len(front):continue
 z=depth[front];u=np.round(frame["fl_x"]*local[front,0]/z+frame["cx"]).astype(np.int32)
 v=np.round(-frame["fl_y"]*local[front,1]/z+frame["cy"]).astype(np.int32)
 im=Image.open(args.dataset/frame["file_path"]).convert("RGBA").getchannel("A")
 w,h=im.size
 ok=(u>=2)&(u<w-2)&(v>=2)&(v<h-2);ids=front[ok];xx=u[ok];yy=v[ok]
 # Two-pixel foreground guard: never punish the centre of a legitimate thin stroke
 # merely because sampling a nearby pixel hits transparent background.
 guard=np.asarray(im.filter(ImageFilter.MaxFilter(5)))
 alpha=np.asarray(im)
 seen[ids]+=1;background[ids]+=(guard[yy,xx]<12);opaque[ids]+=(alpha[yy,xx]>220)
 if k%30==0:print("alpha support",k+1,"/",len(frames),flush=True)
ratio=background/np.maximum(seen,1)
def smooth(a,b,x):
 t=np.clip((x-a)/(b-a),0,1);return t*t*(3-2*t)
strength=smooth(.04,.28,ratio)*smooth(4,12,seen)*(1-smooth(.09,.30,luma[idx]))
# Correct only black, geometrically unsupported opacity; foreground RGB and SH remain intact.
factor=1-.97*strength
op=props.index("opacity")
old=1/(1+np.exp(-np.clip(data[idx,op],-80,80)))
new=np.clip(old*factor,1e-6,1-1e-6)
modified=np.where(strength>.015)[0]
print("fringe",len(modified),"of",count,"strong suppression",int(np.sum(strength>.7)),"mean loss",float(np.mean(old-new)),flush=True)
args.output.parent.mkdir(exist_ok=True,parents=True)
with args.output.open("wb") as f:
 f.write(b"".join(lines))
 # Keep all centres, opacity values and metadata layout; attenuate just proven candidates.
 out=np.array(data,copy=True);out[idx[modified],op]=np.log(new[modified]/(1-new[modified]));out.tofile(f)
print("WROTE",args.output,flush=True)
