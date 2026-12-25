"""Keep the original props GLB, derive painted-mode props and mushroom anchors."""
from pathlib import Path
import struct,json,collections,numpy as np,hashlib
ROOT=Path(__file__).resolve().parents[2]
LAB=ROOT/'experiments/grass-lab';OUT=LAB/'generated/painted';OUT.mkdir(exist_ok=True)
src=(LAB/'prepare.py').read_text(encoding='utf-8')
# Reuse existing extraction writer without mutating its source or generated assets.
head=src[:src.index('groups =')]
exec(compile(head.replace("ROOT = Path(__file__).resolve().parents[2]","ROOT = Path(__file__).resolve().parents[2]").replace("OUT = Path(__file__).resolve().parent / 'generated'","OUT = ROOT / 'experiments/grass-lab/generated/painted'"),str(LAB/'prepare.py'),'exec'))
groups=collections.defaultdict(list);caps=[];stems=[];removed=collections.Counter()
for i,node in enumerate(g['nodes']):
 pr=g['meshes'][node['mesh']]['primitives'][0];a=g['accessors'][pr['attributes']['POSITION']]
 c=g['accessors'][pr['attributes']['COLOR_0']].get('min',[])
 lo=np.array(a['min']);hi=np.array(a['max']);mid=(lo+hi)*.5
 kind=node['name'].split('__')[1]
 if kind in ('ground','sky'):continue
 if kind=='decorations' and a['count']==190:continue
 if kind=='decorations' and a['count']==338 and a['min'][0]<-45 and a['max'][2]>50 and a['min'][2]>10:continue
 if kind=='decorations' and a['count']==20 and tuple(c[:3]) in [(255,10,2),(163,152,1),(44,144,255)]:continue
 if tuple(c[:3])==(255,146,200):removed['old crown']+=1;continue
 if 1767<=i<=1785:removed['old acacia']+=1;continue
 if kind=='decorations' and mid[0]>0 and mid[2]<-27:
  if a['count']==216 and c[0]>=60:
   caps.append((i,lo,hi));removed['old mushroom caps']+=1;continue
  if a['count'] in (84,98,102,1088) and tuple(c[:3]) in ((214,255,95),(101,161,54),(118,146,27)):
   stems.append((i,lo,hi));removed['old mushroom stems']+=1;continue
 groups['props'].append((i,pr))
# Use both disjoint original forest source ranges; memorial figures are excluded.
# Interpolate baked per-shape vertex colours using horizontal door distance.
forest=[]
for i,pr in groups['props']:
 if not (1796<=i<=1840 or 3379<=i<=3400):continue
 a=g['accessors'][pr['attributes']['POSITION']]
 colors=acc(pr['attributes']['COLOR_0'])
 greens=[c[:3] for c in colors if c[1]>c[0] and c[1]>c[2]]
 if not greens:continue
 mid=(np.array(a['min'])+np.array(a['max']))*.5
 distance=float(np.hypot(mid[0]+59.5,mid[2]))
 forest.append((i,distance,greens))
assert len(forest)>45
forest.sort(key=lambda t:(t[1],t[0]))
luminance=lambda c:.2126*c[0]+.7152*c[1]+.0722*c[2]
dark=min((c for i,d,cs in forest if i>=3379 for c in cs),key=luminance)
light=max((tuple(min(255,round(v*1.65+b)) for v,b in zip(c,(12,30,9))) for i,d,cs in forest if i<=1840 for c in cs),key=luminance)
dmin,dmax=forest[0][1],forest[-1][1]
forest_palette={i:tuple(round(l+(s-l)*(d-dmin)/(dmax-dmin)) for l,s in zip(light,dark)) for i,d,cs in forest}
assert all(luminance(forest_palette[a[0]])>=luminance(forest_palette[b[0]])-1e-8 for a,b in zip(forest,forest[1:]))
needle='            col.extend((232,218,170,255) if c==(255,146,200,255) else c)'
assert needle in src
src=src.replace(needle,'            if i in forest_palette and c[1]>c[0] and c[1]>c[2]: c=forest_palette[i]+(c[3],)\n'+needle,1)
manifest={'source':str(SRC.relative_to(ROOT)), 'sha256':source_hash, 'units':'metres','removed':dict(removed),'assets':{}}
tail=src[src.index('for label,prims in groups.items():'):src.index("assert hashlib.sha256(SRC.read_bytes()).hexdigest()==source_hash")]
exec(compile(tail,str(LAB/'prepare.py'),'exec'))
anchors=[]
for i,lo,hi in caps:
 center=(lo+hi)*.5
 near=sorted(stems,key=lambda t:np.linalg.norm(((t[1]+t[2])*.5-center)[[0,2]]))
 top=float(hi[1]);bottom=float(near[0][1][1]) if near else float(lo[1]-1)
 pr=g['meshes'][g['nodes'][i]['mesh']]['primitives'][0]
 c=g['accessors'][pr['attributes']['COLOR_0']]['min'][:3]
 anchors.append({'id':i,'capRGB':c,'x':float(center[0]),'z':float(center[2]),'top':top,'bottom':bottom,'width':float(max(hi[0]-lo[0],hi[2]-lo[2]))})
manifest['mushrooms']=anchors
manifest['forestPalette']={'distance':'horizontal metres from door (-59.5, 0)','light':light,'dark':dark,'shapes':[{'node':i,'distance':round(d,3),'rgb':forest_palette[i]} for i,d,_ in forest]}
print('FOREST',len(forest),'shapes, from',round(dmin,2),'to',round(dmax,2),'metres, RGB',light,'to',dark)
(OUT/'placements.json').write_text(json.dumps(manifest,indent=2))
assert hashlib.sha256(SRC.read_bytes()).hexdigest()==source_hash
print('REMOVED',removed,'mushrooms',len(anchors),'original hash',source_hash)