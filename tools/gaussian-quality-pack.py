"""Native rendering quality: prune a fresh trained garden checkpoint without downscaling."""
from pathlib import Path
import argparse,numpy as np,json,re
p=argparse.ArgumentParser();p.add_argument("checkpoint",type=Path);p.add_argument("output",type=Path)
p.add_argument("--steps",type=int,required=True);a=p.parse_args();a.output.mkdir(parents=True,exist_ok=True)
with a.checkpoint.open("rb") as f:
    lines=[];props=[]
    while True:
        b=f.readline()
        if not b:raise ValueError("Invalid PLY header")
        lines.append(b)
        if b.startswith(b"element vertex "):count=int(b.split()[2])
        if b.startswith(b"property float "):props.append(b.decode().split()[-1])
        if b.strip()==b"end_header":break
    offset=f.tell()
assert a.checkpoint.stat().st_size==offset+count*len(props)*4
assert count>=180000,f"Need at least 180k trained splats, got {count}"
data=np.memmap(a.checkpoint,mode="r",dtype="<f4",offset=offset,shape=(count,len(props)))
xyz=data[:,[props.index(k) for k in ("x","y","z")]]
opacity=1/(1+np.exp(-np.clip(data[:,props.index("opacity")],-80,80)))
s=np.sort(np.exp(np.clip(data[:,[props.index(k) for k in ("scale_0","scale_1","scale_2")]],-30,20)),axis=1)
dist=np.maximum(.7,np.linalg.norm(xyz-np.array([-59.25,-.55,0]),axis=1)-2.5)
area=s[:,1]*s[:,2]*(900/dist)**2
score=opacity*np.minimum(area,40.)**.68
order=np.argsort(score)[::-1]
grid=np.floor(xyz).astype(np.int32)
_,first=np.unique(grid[order],axis=0,return_index=True)
manifest=[]
for goal in sorted(set([180000,min(260000,count),count])):
    chosen=np.zeros(count,dtype=bool);cutoff=score[order[goal-1]]
    reps=order[first];reps=reps[score[reps]>=cutoff*.12]
    if len(reps)>goal:reps=reps[np.argsort(score[reps])[-goal:]]
    chosen[reps]=True;chosen[order[~chosen[order]][:goal-int(chosen.sum())]]=True
    assert int(chosen.sum())==goal
    id=f"quality-v2-{goal//1000}k";out=a.output/(id+".ply")
    header=re.sub(rb"element vertex \d+",f"element vertex {goal}".encode(),b"".join(lines),count=1)
    with out.open("wb") as f:f.write(header);np.asarray(data[chosen],dtype="<f4").tofile(f)
    manifest.append(dict(id=id,label=f"{goal//1000}k revised flowers + alpha",count=goal,sourceCount=count,steps=a.steps,envelope=True,optimized=goal<count,path=str(out.resolve()),qualityRevision=2))
    print("PRUNED",count,"->",goal,out,flush=True)
(a.output/"quality-ply.json").write_text(json.dumps(manifest,indent=2))
