from pathlib import Path
import numpy as np,json,re
work=Path('.gaussian-work')
state=json.loads((work/'intensive-status.json').read_text(encoding='utf-8-sig'))
dst=work/'optimized-checkpoints';dst.mkdir(exist_ok=True)
targets={350000:(90000,180000),800000:(120000,260000),1500000:(350000,)}
records=[]
for v,goal in [(v,g) for v in state['results'] for g in targets[v['checkpoint']['count']]]:
 p=Path(v['checkpoint']['path'])
 with p.open('rb') as f:
  props=[];count=0;head=[]
  while True:
   b=f.readline();head.append(b)
   if b.startswith(b'element vertex'): count=int(b.split()[2])
   if b.startswith(b'property '): props.append(b.decode().split()[-1])
   if b.strip()==b'end_header': break
  off=f.tell()
 a=np.memmap(p,mode='r',dtype='<f4',offset=off,shape=(count,len(props)))
 xyz=a[:,[props.index(k) for k in ['x','y','z']]]
 opacity=1/(1+np.exp(-np.clip(a[:,props.index('opacity')],-80,80)))
 scales=np.exp(np.clip(a[:,[props.index(k) for k in ['scale_0','scale_1','scale_2']]],-30,20))
 ss=np.sort(scales,axis=1)
 # Bound the largest possible projected ellipse at native mobile resolution.
 # Protect fine detail: a concave area weight, cap broad splats, prioritize opaque
 # Gaussians, and keep a spatial representative when its contribution is non-trivial.
 dist=np.maximum(0.7,np.linalg.norm(xyz-np.array([-59.25,-0.55,0]),axis=1)-2.5)
 area=ss[:,1]*ss[:,2]*(900/dist)**2
 score=opacity*np.minimum(area,40.)**.68
 # Native doorway view at all rotations; keep a spatial coverage floor, not a pure
 # global opacity threshold, which would wipe thin distant vegetation.
 order=np.argsort(score)[::-1]
 grid=np.floor(xyz/1.0).astype(np.int32)
 _,first=np.unique(grid[order],axis=0,return_index=True)
 chosen=np.zeros(count,dtype=bool)
 cutoff=score[order[goal-1]]
 reps=order[first]
 reps=reps[score[reps]>=cutoff*.12]
 chosen[reps]=True
 chosen[order[~chosen[order]][:goal-int(chosen.sum())]]=True
 assert chosen.sum()==goal
 out=dst/f'opt-{count//1000}k-to-{goal//1000}k.ply'
 header=b''.join(head);header=re.sub(rb'element vertex \d+',f'element vertex {goal}'.encode(),header,count=1)
 with out.open('wb') as f:
  f.write(header)
  np.asarray(a[chosen],dtype='<f4').tofile(f)
 # Opacity-weighted projected-area proxy, not measured visual quality.
 energy=opacity*area
 print('PRUNED',count,'to',goal,'coverage reps',len(reps),'score retained',float(score[chosen].sum()/score.sum()),'area proxy retained',float(energy[chosen].sum()/energy.sum()),flush=True)
 records.append({'id':out.stem,'label':f'{goal//1000}k optimized from {count//1000}k','count':goal,'sourceCount':count,'steps':int(p.stem.split('_')[-1]),'envelope':True,'optimized':True,'path':str(out)})
(dst/'optimized.json').write_text(json.dumps(records,indent=2))
