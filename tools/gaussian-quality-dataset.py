"""Create a training-resolution dataset without filtering black RGB into transparent edges."""
import argparse,json,shutil
from pathlib import Path
import numpy as np
from PIL import Image
a=argparse.ArgumentParser()
a.add_argument("source",type=Path);a.add_argument("destination",type=Path);a.add_argument("--resolution",type=int,default=1024)
args=a.parse_args();src,dst=args.source,args.destination
assert src.resolve()!=dst.resolve()
dst.mkdir(parents=True,exist_ok=True)
shutil.copy2(src/"init.ply",dst/"init.ply")
def convert(manifest):
    obj=json.loads((src/manifest).read_text(encoding="utf-8"))
    empty=0; partial=0
    for i,frame in enumerate(obj["frames"]):
        path=frame["file_path"];inp=src/path;out=dst/path;out.parent.mkdir(parents=True,exist_ok=True)
        im=Image.open(inp).convert("RGBA");w,h=im.size
        scale=min(1.,args.resolution/max(w,h));nw,nh=round(w*scale),round(h*scale)
        rgba=np.asarray(im,dtype=np.float32)/255
        alpha=rgba[:,:,3]
        def resize(channel):
            return np.asarray(Image.fromarray(channel.astype(np.float32),mode="F").resize((nw,nh),Image.Resampling.LANCZOS))
        # Filter RGB * alpha, then unpremultiply. Intermediate RGB must not interpolate
        # against transparent black; Brush will premultiply exactly once when loading.
        aa=np.clip(resize(alpha),0.,1.)
        rgb=np.stack([resize(rgba[:,:,c]*alpha) for c in range(3)],axis=-1)
        rgb=np.clip(rgb/np.maximum(aa[:,:,None],1e-5),0.,1.)
        rgb[aa<1./255]=0
        data=np.dstack((rgb,aa))
        result=Image.fromarray(np.round(data*255).astype(np.uint8),"RGBA")
        result.save(out,compress_level=3)
        # Brush 0.3.0 reads exactly 16,387 bytes when probing a header.
        # Near-empty transparent PNGs can compress below that size.
        if out.stat().st_size<16387:result.save(out,compress_level=0)
        for k in ("fl_x","cx"):frame[k]*=nw/w
        for k in ("fl_y","cy"):frame[k]*=nh/h
        frame["w"],frame["h"]=nw,nh
        empty+=int(np.max(aa)<.03);partial+=int(np.min(aa)<.99)
        if i%50==0:print(manifest,i+1,"/",len(obj["frames"]),flush=True)
    (dst/manifest).write_text(json.dumps(obj,indent=2))
    print(manifest,"images",len(obj["frames"]),"empty",empty,"alpha views",partial,flush=True)
    assert partial>0,"Envelope-free training requires transparency"
convert("transforms.json")
if (src/"transforms_val.json").is_file():convert("transforms_val.json")
