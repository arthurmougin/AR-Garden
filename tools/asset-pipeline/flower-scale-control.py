from pathlib import Path
import shutil
root=Path(__file__).resolve().parents[2];lab=root/'experiments/grass-lab'
backup=lab/'generated/before-flower-scale';backup.mkdir(exist_ok=True)
for p in [lab/'main.js',root/'grass-lab.html']:
 if not (backup/p.name).exists():shutil.copy2(p,backup/p.name)
p=lab/'main.js';s=p.read_text(encoding='utf-8')
def rep(a,b):
 global s
 assert a in s,a
 s=s.replace(a,b,1)
rep("flowerMode:'painted',view:","flowerMode:'painted',flowerScale:1,view:")
rep("flowerMode:params.flowerMode,assets:","flowerMode:params.flowerMode,flowerScale:params.flowerScale,assets:")
rep('function setFlowerMode(mode){','''// Keep a pristine copy of every flower transform and the original low-poly
// mesh. Only the flowers' local dimensions change; roots and scatter stay put.
let flowerScaleBase;
function setFlowerScale(value){
 const scale=THREE.MathUtils.clamp(Number(value),.25,1.25);
 if(!flowerScaleBase){
   const batches=[];
   artwork.flowerRoot.traverse(m=>{if(m.isInstancedMesh)batches.push({mesh:m,base:m.instanceMatrix.array.slice()})});
   const attr=legacyFlowers.geometry.attributes.position,base=attr.array.slice(),anchors=[];
   for(let i=0;i<attr.count;i+=20){
     let lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
     for(let j=i;j<i+20;j++)for(let k=0;k<3;k++){
       lo[k]=Math.min(lo[k],base[j*3+k]);hi[k]=Math.max(hi[k],base[j*3+k]);
     }
     anchors.push([(lo[0]+hi[0])/2,lo[1],(lo[2]+hi[2])/2]);
   }
   flowerScaleBase={batches,attr,base,anchors};
 }
 for(const {mesh,base} of flowerScaleBase.batches){
   const data=mesh.instanceMatrix.array;data.set(base);
   for(let i=0;i<data.length;i+=16)for(const k of [0,1,2,4,5,6,8,9,10])data[i+k]=base[i+k]*scale;
   mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();mesh.computeBoundingBox();
 }
 const {attr,base,anchors}=flowerScaleBase;
 for(let i=0;i<attr.count;i++){
   const a=anchors[Math.floor(i/20)];
   attr.setXYZ(i,a[0]+(base[i*3]-a[0])*scale,a[1]+(base[i*3+1]-a[1])*scale,a[2]+(base[i*3+2]-a[2])*scale);
 }
 attr.needsUpdate=true;legacyFlowers.geometry.computeBoundingSphere();legacyFlowers.geometry.computeBoundingBox();
 params.flowerScale=scale;$('flowerScale').value=scale;$('flowerScaleOut').textContent=Math.round(scale*100)+'%';
}
function setFlowerMode(mode){''')
rep(" $('flowerMode').onchange=e=>setFlowerMode(e.target.value);",""" $('flowerMode').onchange=e=>setFlowerMode(e.target.value);
 $('flowerScale').oninput=e=>setFlowerScale(e.target.value);
 $('flowerHalf').onclick=()=>setFlowerScale(.5);
 $('flowerFull').onclick=()=>setFlowerScale(1);
 if(new URLSearchParams(location.search).has('flower-test'))setFlowerScale(.5);""")
rep("diagnostics.setFlowerMode=setFlowerMode;","diagnostics.setFlowerMode=setFlowerMode;\ndiagnostics.setFlowerScale=setFlowerScale;\ndiagnostics.flowerHeights=()=>{const h=artwork.flowerAnchors.map(a=>a.h*params.flowerScale).sort((a,b)=>a-b);return {nominalMin:h[0],nominalMedian:h[Math.floor(h.length/2)],nominalMax:h.at(-1),count:h.length};};")
p.write_text(s,encoding='utf-8')
p=root/'grass-lab.html';s=p.read_text(encoding='utf-8')
rep('<p id="flowerCost"></p>','''<label class="line">Flower size <output id="flowerScaleOut">100%</output></label><input id="flowerScale" type="range" min=".25" max="1.25" step=".05" value="1">
    <div style="display:flex;gap:6px;margin:6px 0"><button id="flowerHalf">50%</button><button id="flowerFull">Original size</button></div>
    <p id="flowerCost"></p>''')
p.write_text(s,encoding='utf-8')
print('Flower scale control installed; original transforms preserved.')
