from pathlib import Path
p=Path('tools/asset-pipeline/build-painted-preview.py')
s=p.read_text(encoding='utf-8')
s=s.replace("v[:,2]*=-1","v[:,0]*=-1").replace("p[:,2]*=-1","p[:,0]*=-1")
s=s.replace("uv.extend([(0,1),(1,1),(1,0),(0,0)]);ix.extend", "tile=rng.randrange(4);tx=(tile%2)*.5;ty=(tile//2)*.5;uv.extend([(tx+.008,ty+.492),(tx+.492,ty+.492),(tx+.492,ty+.008),(tx+.008,ty+.008)]);ix.extend")
s=s.replace(" elif name in ('Icing','Petal'):", """ elif name=='CoarseBristles':
  # The brush is a 2x2 atlas. Short contiguous stroke spans use individual tiles.
  start=0
  while start<len(p)-1:
   end=start+1;length=np.linalg.norm(p[end]-p[start])
   while end<len(p)-1 and length<w*2.1:
    end+=1;length+=np.linalg.norm(p[end]-p[end-1])
   tile=rng.randrange(4);tx=(tile%2)*.5;ty=(tile//2)*.5
   for cross in ([False,True] if len(p)>60 else [False]):
    k=len(v)
    for i in range(start,end+1):
     _,u,b=frame(p,q,i);r=w*.62*(.32+.68*pr[i]);side=b if cross else u
     v.extend([p[i]-side*r,p[i]+side*r]);h=(i-start)/(end-start);uv.extend([(tx+.009+h*.482,ty+.009),(tx+.009+h*.482,ty+.491)])
     if i>start:
      j=k+(i-start)*2;ix.extend([j-2,j-1,j,j-1,j+1,j])
   start=end
 elif name in ('Icing','Petal'):""")
p.write_text(s,encoding='utf-8')
