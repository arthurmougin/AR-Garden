from pathlib import Path
import shutil
ROOT=Path(__file__).resolve().parents[2]
p=ROOT/'experiments/grass-lab/painted.js'
backup=ROOT/'experiments/grass-lab/generated/painted-before-2026-12-21/painted.js'
if not backup.exists():shutil.copy2(p,backup)
s=backup.read_text(encoding='utf-8')
def replace(a,b):
 global s
 assert a in s,a
 s=s.replace(a,b,1)
replace("'mushroom-glow-3'];","'mushroom-glow-3','flower-blue','forest-1','forest-2','forest-3','forest-4','acacia-detail'];")
replace("acacia:1,tree:1","acacia:1,tree:1,forest:0,blueFlowers:0")
replace("stationary('acacia',mat4(acaciaX,acaciaY,acaciaZ,acaciaScale,acaciaScale,acaciaScale,faceDoor(acaciaX,acaciaZ,-.78917,.61417)),root,'painted-tree');", """const acaciaTransform=mat4(acaciaX,acaciaY,acaciaZ,acaciaScale,acaciaScale,acaciaScale,faceDoor(acaciaX,acaciaZ,-.78917,.61417));
 stationary('acacia',acaciaTransform,root,'painted-tree');
 stationary('acacia-detail',acaciaTransform,root,'painted-tree');
 // Replace the original forest tree clusters at their measured trunk anchors.
 const forestBatches=[[],[],[],[]],fr=rng(21012);
 for(const [i,a] of (placements.forest??[]).entries()){
   const y=surface.sample(a.x,a.z)?.y??a.bottom, h=THREE.MathUtils.clamp(a.top-y,4,22);
   const v=i%4,w=h*(.90+fr()*.25),yaw=faceDoor(a.x,a.z,0,1)+(fr()-.5)*.8;
   forestBatches[v].push(mat4(a.x,y,a.z,w,h,w,yaw));
   numbers.forest++;
 }
 for(let i=0;i<4;i++)if(forestBatches[i].length)place('forest-'+(i+1),forestBatches[i],root,'painted-tree');""")
replace("reds=[],whites=[]","reds=[],whites=[],blues=[]")
replace("const isWhite=random()<.53;","const flowerChoice=random(),isWhite=flowerChoice<.40,isBlue=flowerChoice>=.40&&flowerChoice<.65;")
replace("const sy=isWhite?h:h*1.65,sw=isWhite?h:h*1.95;","const sy=isWhite?h:isBlue?h*1.4:h*1.65,sw=isWhite?h:isBlue?h*1.4:h*1.95;")
replace("red:!isWhite","red:!isWhite&&!isBlue,blue:isBlue")
replace("(isWhite?whites:reds).push","(isWhite?whites:isBlue?blues:reds).push")
replace("numbers.flowers++;","numbers.flowers++;if(isBlue)numbers.blueFlowers++;")
replace("place('flower-white',whites,flowerRoot,'flower-wind');","place('flower-white',whites,flowerRoot,'flower-wind');if(blues.length)place('flower-blue',blues,flowerRoot,'flower-wind');")
p.write_text(s,encoding='utf-8')
print('updated painted.js')
