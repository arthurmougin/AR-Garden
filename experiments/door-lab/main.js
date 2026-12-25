import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import './style.css';
const $=id=>document.getElementById(id);
const publicAsset=path=>new URL(path.replace(/^\//,''),new URL(import.meta.env.BASE_URL,location.href)).href;
const groups=[
 {id:'frame',label:'Frame wood',note:'3 frame timbers',kind:'wood',tile:.65,default:'oak-aged'},
 {id:'panels',label:'Door planks',note:'5 vertical boards',kind:'wood',tile:.65,default:'oak-dark'},
 {id:'hardware',label:'Iron hardware',note:'Bars, hinges, anchors and nails',kind:'metal',tile:.32,default:'Metal046B'},
 {id:'knob',label:'Knob',note:'Handle, stem and rose',kind:'metal',tile:.12,default:'brass-aged'}
];
const builtins=[
 {id:'oak-aged',name:'Aged oak · solid preview',kind:'wood',color:'#705033',roughness:.79,metalness:0},
 {id:'oak-dark',name:'Dark wood · solid preview',kind:'wood',color:'#4c3525',roughness:.84,metalness:0},
 {id:'oak-honey',name:'Honey wood · solid preview',kind:'wood',color:'#a47a46',roughness:.73,metalness:0},
 {id:'iron-dark',name:'Dark iron · solid preview',kind:'metal',color:'#373d3c',roughness:.72,metalness:1},
 {id:'brass-aged',name:'Aged brass · solid preview',kind:'metal',color:'#94703a',roughness:.54,metalness:1},
 {id:'brass-light',name:'Polished brass · solid preview',kind:'metal',color:'#c7a160',roughness:.27,metalness:1},
 {id:'brass-dark',name:'Tarnished brass · solid preview',kind:'metal',color:'#67532d',roughness:.8,metalness:1}
];
let selectedProductionPreset=null;
let catalog=[...builtins],state={},door,clip,mixer,action,duration=1,time=0,playing=false,playDirection=1,ready=false;
const woodMeshes={frame:[],panels:[]};
const materials={},counts={},requests={},textureLoader=new THREE.TextureLoader(),textureCache=new Map();
const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});
renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.75));renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;
$('canvas').appendChild(renderer.domElement);
const scene=new THREE.Scene();scene.background=new THREE.Color('#303a35');
const camera=new THREE.PerspectiveCamera(39,1,.02,30);
const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.target.set(0,1.04,0);controls.minDistance=.2;controls.maxDistance=8;
const pmrem=new THREE.PMREMGenerator(renderer);
const room=new RoomEnvironment();scene.environment=pmrem.fromScene(room,.05).texture;room.dispose();pmrem.dispose();
const hemi=new THREE.HemisphereLight(0xfff0d8,0x555748,1.25);scene.add(hemi);
const key=new THREE.DirectionalLight(0xffebd0,3.1);key.position.set(-3,4,2);scene.add(key);
const fill=new THREE.DirectionalLight(0xc9d9ee,1.1);fill.position.set(-1,2,-3);scene.add(fill);
const floor=new THREE.Mesh(new THREE.CircleGeometry(4,64),new THREE.MeshStandardMaterial({color:'#39443d',roughness:1}));floor.rotation.x=-Math.PI/2;floor.position.y=-.018;scene.add(floor);
const shadowCanvas=document.createElement('canvas');shadowCanvas.width=shadowCanvas.height=128;
const ctx=shadowCanvas.getContext('2d');const grad=ctx.createRadialGradient(64,64,5,64,64,64);grad.addColorStop(0,'rgba(0,0,0,.40)');grad.addColorStop(1,'rgba(0,0,0,0)');ctx.fillStyle=grad;ctx.fillRect(0,0,128,128);
const shadow=new THREE.Mesh(new THREE.PlaneGeometry(1.7,1.2),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(shadowCanvas),transparent:true,depthWrite:false}));shadow.rotation.x=-Math.PI/2;shadow.position.y=-.015;scene.add(shadow);
function view(mode){const pos=mode==='back'?[4.2,1.20,0]:mode==='angle'?[-3.5,1.49,1.85]:[-4.2,1.15,0];camera.position.set(...pos);controls.target.set(0,1.04,0);controls.update();for(const id of ['front','angle','back'])$(id).classList.toggle('selected',id===mode)}
view('front');
function resize(){const w=$('canvas').clientWidth,h=$('canvas').clientHeight;if(!w||!h)return;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
new ResizeObserver(resize).observe($('canvas'));resize();
function groupId(name){if(/^door_panel/i.test(name))return 'panels';if(/^bar_(top|left|right)/i.test(name))return 'frame';if(/^knob/i.test(name))return 'knob';if(/^(metal_|hinge_|nail_)/i.test(name))return 'hardware';return null;}
function uvGeometry(mesh,id,index){
 let g=mesh.geometry.clone();if(!g.attributes.normal)g.computeVertexNormals();if(g.index)g=g.toNonIndexed();
 const a=g.attributes.position,uv=new Float32Array(a.count*2),p0=new THREE.Vector3(),p1=new THREE.Vector3(),p2=new THREE.Vector3(),n=new THREE.Vector3();
 const horizontal=id==='frame'&&/^bar_top/.test(mesh.name);
 const offset=(index*.379)%1;
 for(let i=0;i<a.count;i+=3){
  p0.fromBufferAttribute(a,i);p1.fromBufferAttribute(a,i+1);p2.fromBufferAttribute(a,i+2);n.subVectors(p1,p0).cross(p2.sub(p0));
  const ax=Math.abs(n.x),ay=Math.abs(n.y),az=Math.abs(n.z);
  for(let j=i;j<i+3;j++){
   const x=a.getX(j)*100,y=a.getY(j)*100,z=a.getZ(j)*100;
   let u,v;
   if(ax>=ay&&ax>=az){u=z;v=y;if(horizontal)[u,v]=[y,z];}
   else if(az>=ay){u=x;v=y;if(horizontal)[u,v]=[y,x];}
   else{u=horizontal?x:z;v=horizontal?z:x;}
   uv[j*2]=u+offset;uv[j*2+1]=v+offset*.43;
  }
 }
 g.setAttribute('uv',new THREE.BufferAttribute(uv,2));g.setAttribute('uv1',new THREE.BufferAttribute(uv.slice(),2));mesh.geometry=g;
}
// Restore real rounded edges in the eight wood meshes without touching
// the original model, hierarchy, dimensions, hardware or animation.
function updateBevel(id){
 if(!woodMeshes[id])return;
 const mm=state[id].bevel;
 for(const entry of woodMeshes[id]){
  if(entry.mm===mm)continue;
  const {mesh,original,index}=entry;
  const old=mesh.geometry;
  original.computeBoundingBox();
  const box=original.boundingBox,sz=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
  const scale=mesh.getWorldScale(new THREE.Vector3()).x;
  const radius=Math.min(mm/1000/scale,Math.min(sz.x,sz.y,sz.z)*.49);
  const base=radius>0?new RoundedBoxGeometry(sz.x,sz.y,sz.z,2,radius).translate(center.x,center.y,center.z):original.clone();
  mesh.geometry=base;uvGeometry(mesh,id,index);base.dispose();old.dispose();
  entry.mm=mm;
 }
}
function status(s){$('status').textContent=s;}
function defaults(){return Object.fromEntries(groups.map(g=>[g.id,selectedProductionPreset?.[g.id]&&catalog.some(m=>m.id===selectedProductionPreset[g.id].material)?{...selectedProductionPreset[g.id]}:{material:g.kind==='wood'&&catalog.some(m=>m.id==='Wood060')?'Wood060':catalog.some(m=>m.id===g.default)?g.default:(g.id==='hardware'?'iron-dark':g.default),tile:g.tile,rotation:g.kind==='wood'?90:0,roughness:1,bevel:g.kind==='wood'?8:0}]))}
function readPreset(){try{return JSON.parse(localStorage.getItem('door-lab-v2'))}catch{return null}}
function remember(){localStorage.setItem('door-lab-v2',JSON.stringify(state))}
function texture(url,srgb){
 if(!textureCache.has(url))textureCache.set(url,textureLoader.loadAsync(publicAsset(url)).then(t=>{t.colorSpace=srgb?THREE.SRGBColorSpace:THREE.NoColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());return t}));
 return textureCache.get(url).then(t=>t.clone());
}
function adjust(id){
 const m=materials[id],s=state[id];if(!m||!s)return;
 for(const t of [m.map,m.normalMap,m.roughnessMap,m.metalnessMap,m.aoMap])if(t){t.repeat.setScalar(1/s.tile);t.rotation=s.rotation*Math.PI/180;t.center.set(.5,.5);t.needsUpdate=true;}
 const item=catalog.find(c=>c.id===s.material);m.roughness=item?.maps?.roughness?Math.min(1,s.roughness):Math.min(1,(item?.roughness??.8)*s.roughness);
}
async function apply(id){
 const s=state[id],item=catalog.find(c=>c.id===s.material),m=materials[id];if(!item||!m)return;
 const token=(requests[id]??0)+1;requests[id]=token;
 const map={map:'color',normalMap:'normal',roughnessMap:'roughness',metalnessMap:'metalness',aoMap:'ao'};
 try{
  const loaded=await Promise.all(Object.entries(map).map(async([prop,role])=>[prop,item.maps?.[role]?await texture(item.maps[role],role==='color'):null]));
  if(requests[id]!==token){for(const [,t] of loaded)t?.dispose();return;}
  for(const [prop,t] of loaded){m[prop]?.dispose();m[prop]=t;}
  m.color.set(item.maps?.color?'#ffffff':item.color);m.metalness=item.maps?.metalness?1:(item.metalness??(item.kind==='metal'?1:0));
  m.normalScale.set(.7,.7);m.aoMapIntensity=.8;m.name=id+' / '+item.name;adjust(id);m.needsUpdate=true;
  const sw=$(id+'-swatch');sw.style.backgroundImage=item.maps?.color?'url("'+publicAsset(item.maps.color)+'")':'none';sw.style.backgroundColor=item.color??'#514e46';
  status('Applied '+item.name+' to '+groups.find(g=>g.id===id).label);remember();
 }catch(e){status('Texture load failed: '+e.message);console.error(e);}
}
function renderGroups(){
 $('groups').replaceChildren();
 for(const g of groups){
  const card=document.createElement('section');card.className='group';
  card.innerHTML='<div class="group-title"><div class="swatch" id="'+g.id+'-swatch"></div><div><h3>'+g.label+'</h3><p>'+g.note+'</p></div></div><select aria-label="'+g.label+' material" id="'+g.id+'-material"></select><div class="row"><label for="'+g.id+'-tile">Tile size</label><input id="'+g.id+'-tile" type="range" min=".05" max="2" step=".025"><output id="'+g.id+'-tile-out"></output></div><div class="row"><label>Grain / UV</label><button id="'+g.id+'-rotate">Rotate 90°</button><output id="'+g.id+'-rot-out"></output></div><div class="row"><label for="'+g.id+'-rough">Roughness</label><input id="'+g.id+'-rough" type="range" min=".15" max="1.5" step=".05"><output id="'+g.id+'-rough-out"></output></div>';
  if(g.kind==='wood')card.insertAdjacentHTML('beforeend','<div class="row"><label for="'+g.id+'-bevel">Edge radius</label><input id="'+g.id+'-bevel" type="range" min="0" max="18" step="1"><output id="'+g.id+'-bevel-out"></output></div>');
  $('groups').append(card);const s=state[g.id],sel=$(g.id+'-material');
  const choices=catalog.filter(m=>m.kind===g.kind||m.kind==='other');if(!choices.some(m=>m.id===s.material))choices.push(...catalog.filter(m=>m.id===s.material));
  for(const m of choices){const opt=new Option(m.name,m.id);sel.add(opt);}
  sel.value=s.material;sel.onchange=()=>{s.material=sel.value;apply(g.id)};
  const tile=$(g.id+'-tile'),rough=$(g.id+'-rough'),rot=$(g.id+'-rotate');
  function sync(){tile.value=s.tile;$(g.id+'-tile-out').value=s.tile.toFixed(2)+' m';rough.value=s.roughness;$(g.id+'-rough-out').value=s.roughness.toFixed(2)+'×';$(g.id+'-rot-out').value=s.rotation+'°';if(g.kind==='wood'){const r=$(g.id+'-bevel');r.value=s.bevel;$(g.id+'-bevel-out').value=s.bevel+' mm';updateBevel(g.id);}adjust(g.id);remember();}
  if(g.kind==='wood')$(g.id+'-bevel').oninput=e=>{s.bevel=Number(e.target.value);sync();};
  tile.oninput=()=>{s.tile=Number(tile.value);sync();};rough.oninput=()=>{s.roughness=Number(rough.value);sync();};rot.onclick=()=>{s.rotation=(s.rotation+90)%360;sync();};sync();
 }
}
async function loadCatalog(refresh=false){
 const r=await fetch(refresh?'/__door-materials/refresh':publicAsset('/assets/door-lab/materials/manifest.json'),{method:refresh?'POST':'GET',cache:'no-store'});if(!r.ok)throw Error('Material scan unavailable');
 const data=await r.json();catalog=[...builtins,...data.materials];
 $('catalogStatus').textContent=data.materials.length+' downloaded PBR set'+(data.materials.length!==1?'s':'')+' · '+(data.errors?.length?data.errors.length+' import errors':'2K previews');
 if(data.errors?.length)status(data.errors.join('; '));
}
function setTime(v){time=THREE.MathUtils.clamp(v,0,duration);if(action){action.time=time;mixer.update(0);} $('time').value=time/duration;$('timeValue').value=Math.round(time/duration*100)+'%';}
function animationUI(){ $('play').textContent=playing?'Ⅱ Pause':time>=duration-.001?'↻ Replay':'▶ Open';}
$('play').onclick=()=>{if(!ready)return;if(playing){playing=false;}else{if(time>=duration-.001)setTime(0);playing=true;playDirection=1;}animationUI()};
$('close').onclick=()=>{playing=false;setTime(0);animationUI()};
$('time').oninput=e=>{playing=false;setTime(Number(e.target.value)*duration);animationUI()};
$('front').onclick=()=>view('front');$('angle').onclick=()=>view('angle');$('back').onclick=()=>view('back');$('resetCam').onclick=()=>view('front');
$('lighting').onchange=e=>{const v=e.target.value;if(v==='day'){key.color.set(0xffffff);key.intensity=4;hemi.color.set(0xe4efff);hemi.intensity=1.75;scene.environmentIntensity=1.2;renderer.toneMappingExposure=1.15;}else if(v==='inn'){key.color.set(0xffb76b);key.intensity=1.75;hemi.color.set(0xffd49d);hemi.intensity=.7;scene.environmentIntensity=.5;renderer.toneMappingExposure=1.05;}else{key.color.set(0xffebd0);key.intensity=3.1;hemi.color.set(0xfff0d8);hemi.intensity=1.25;scene.environmentIntensity=1;renderer.toneMappingExposure=1.15;}};
if(import.meta.env.PROD){$('refresh').disabled=true;$('refresh').title='Downloads scanning is only available in the local development lab.';}
$('refresh').onclick=async()=>{const btn=$('refresh');btn.disabled=true;status('Scanning completed ZIPs in Downloads…');try{await loadCatalog(true);renderGroups();await Promise.all(groups.map(g=>apply(g.id)));status('Catalog refreshed. Choose the newly imported textures.');}catch(e){status(e.message)}finally{btn.disabled=false;}};
$('resetAll').onclick=()=>{state=defaults();renderGroups();groups.forEach(g=>apply(g.id));};
function download(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);}
$('save').onclick=()=>download(new Blob([JSON.stringify({version:1,materials:state},null,2)],{type:'application/json'}),'door-material-preset.json');
$('load').onclick=()=>$('presetFile').click();
$('presetFile').onchange=async e=>{try{const p=JSON.parse(await e.target.files[0].text());restore(p.materials);renderGroups();await Promise.all(groups.map(g=>apply(g.id)));status('Preset loaded');}catch(e){status('Invalid preset: '+e.message)}e.target.value='';};
function restore(p){state=defaults();for(const g of groups){const v=p?.[g.id];if(v&&catalog.some(m=>m.id===v.material))state[g.id]={material:v.material,tile:THREE.MathUtils.clamp(Number(v.tile)||g.tile,.05,2),rotation:([0,90,180,270].includes(v.rotation)?v.rotation:0),roughness:THREE.MathUtils.clamp(Number(v.roughness)||1,.15,1.5),bevel:g.kind==='wood'?THREE.MathUtils.clamp(Number.isFinite(v.bevel)?v.bevel:8,0,18):0};}}
$('export').onclick=async()=>{if(!ready)return;const b=$('export');b.disabled=true;const was=time;playing=false;setTime(0);try{status('Exporting textured animated GLB…');const result=await new GLTFExporter().parseAsync(door,{binary:true,animations:[clip],trs:true,maxTextureSize:2048});download(new Blob([result],{type:'model/gltf-binary'}),'door-material-animated.glb');status('Exported GLB with OpenDoor animation and four material groups.');}catch(e){status('Export failed: '+e.message);console.error(e)}finally{setTime(was);animationUI();b.disabled=false;}};
const clock=new THREE.Clock();
renderer.setAnimationLoop(()=>{const dt=Math.min(.1,clock.getDelta());if(playing){setTime(time+dt*playDirection);if(time>=duration){playing=false;animationUI();}}controls.update();renderer.render(scene,camera);});
async function init(){
 try{
  await loadCatalog().catch(e=>{status(e.message);$('catalogStatus').textContent='Solid preview presets only; scan ZIPs to import PBR textures.';});
  const preset=await fetch(publicAsset('/assets/door-lab/selected-preset.json'),{cache:'no-store'}).then(r=>r.ok?r.json():null).catch(()=>null);selectedProductionPreset=preset?.materials??null;
  restore(readPreset());
  const gltf=await new GLTFLoader().loadAsync(publicAsset('/assets/models/door/door-editable-source.glb'));door=gltf.scene;door.name='GardenDoor';
  groups.forEach(g=>{materials[g.id]=new THREE.MeshStandardMaterial({name:g.label,side:THREE.DoubleSide,roughness:.8});counts[g.id]=0});
  let index=0,unknown=[];
  door.traverse(o=>{if(!o.isMesh)return;const id=groupId(o.name);if(!id){unknown.push(o.name);return;}if(woodMeshes[id])woodMeshes[id].push({mesh:o,original:o.geometry.clone(),index,mm:null});uvGeometry(o,id,index++);o.material=materials[id];counts[id]++;});
  if(unknown.length)throw Error('Unclassified door meshes: '+unknown.join(', '));
  scene.add(door);clip=gltf.animations.find(a=>a.name==='OpenDoor');if(!clip)throw Error('Missing OpenDoor animation');
  duration=clip.duration;mixer=new THREE.AnimationMixer(door);action=mixer.clipAction(clip);action.setLoop(THREE.LoopOnce,1);action.clampWhenFinished=true;action.play();action.paused=true;setTime(0);
  renderGroups();await Promise.all(groups.map(g=>apply(g.id)));ready=true;$('loading').hidden=true;status('Ready · 31 meshes / 4 material groups');
  window.doorLab={get ready(){return ready},get state(){return structuredClone(state)},get counts(){return {...counts}},get catalog(){return catalog.map(x=>x.id)},get time(){return time},get duration(){return duration},get materialNames(){return Object.fromEntries(groups.map(g=>[g.id,materials[g.id].name]))},setTime,scene:door};
 }catch(e){$('loading').textContent=e.message;status(e.message);console.error(e)}
}
init();
