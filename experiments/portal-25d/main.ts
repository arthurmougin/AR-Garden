import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {KTX2Loader} from 'three/addons/loaders/KTX2Loader.js';
import {makeARPlacement} from '../../src/placement';
import {withDoorOpeningPause} from '../../src/doorOpeningTiming';
import {simplifyDoor} from './door';
import {makeGarden,asset,type GardenMode} from './garden';
const q=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
const canvas=q<HTMLCanvasElement>('view'),overlay=q<HTMLDivElement>('overlay'),modeSelect=q<HTMLSelectElement>('mode'),wind=q<HTMLInputElement>('wind'),avatarCheck=q<HTMLInputElement>('avatar'),detail=q<HTMLInputElement>('detail'),xrButton=q<HTMLButtonElement>('xr'),actionButton=q<HTMLButtonElement>('action'),resetButton=q<HTMLButtonElement>('reset'),dist=q<HTMLInputElement>('distance'),status=q<HTMLDivElement>('status'),metrics=q<HTMLDivElement>('metrics'),details=q<HTMLPreElement>('details');
const options=new URLSearchParams(location.search);
modeSelect.value='hybrid';
if([...modeSelect.options].some(o=>o.value===options.get('mode')))modeSelect.value=options.get('mode')!;
if(options.has('no-wind'))wind.checked=false;
if(options.has('detail'))detail.checked=true;
const renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:false,stencil:true,powerPreference:'high-performance'});
renderer.setPixelRatio(devicePixelRatio||1);renderer.setSize(innerWidth,innerHeight,false);
renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.NoToneMapping;renderer.setClearColor(0x1d231f,1);
const gl=renderer.getContext() as WebGL2RenderingContext;
const ktx=new KTX2Loader().setTranscoderPath(new URL('basis/',document.baseURI).href).detectSupport(renderer).setWorkerLimit(2);
const loader=new GLTFLoader().setKTX2Loader(ktx);
const scene=new THREE.Scene(),empty=new THREE.Scene(),camera=new THREE.PerspectiveCamera(58,innerWidth/innerHeight,.025,400);
const xrCamera=new THREE.PerspectiveCamera(65,1,.025,400);
const viewPos=new THREE.Vector3(),sourceEye=new THREE.Vector3(),zero=new THREE.Vector3(10000,0,0);
let lateral=0,eyeHeight=1.58,session:XRSession|null=null,opened=false,opening=false,mode:GardenMode=modeSelect.value as GardenMode,gardenReady=false,placementState='',lastTime=0;
let fps=0,frameMs=0,gpuMs:number|null=null,cpuMs=0,frameCount=0,sampleStart=0,timings:number[]=[];
const ext=gl.getExtension('EXT_disjoint_timer_query_webgl2'),pending:WebGLQuery[]=[];
function cameraFlat(){camera.position.set(lateral,eyeHeight,Number(dist.value));camera.lookAt(0,1.12,0);}
cameraFlat();
function label(value:string){status.textContent=value;}
window.addEventListener('error',e=>label('Erreur : '+e.message));window.addEventListener('unhandledrejection',e=>label('Erreur : '+String(e.reason)));
function resetMetrics(){fps=0;frameMs=0;gpuMs=null;cpuMs=0;sampleStart=0;frameCount=0;timings=[];}
function updateUI(){
 if(session){
   xrButton.textContent='Quitter AR';q('flat').hidden=true;
   actionButton.textContent=placement.isPlaced?(opened?'Porte ouverte':opening?'Ouverture…':'Ouvrir la porte'):'Placer la porte';
   actionButton.disabled=mode==='empty'||(placement.isPlaced?(opened||opening):placementState!=='candidate');
 }else{
   xrButton.textContent='Entrer en AR';q('flat').hidden=false;actionButton.textContent=opened?'Porte ouverte':opening?'Ouverture…':'Ouvrir la porte';
   actionButton.disabled=mode==='empty'||opened||opening||!gardenReady;
 }
 resetButton.disabled=false;
}
const [{scene:doorAsset,animations},garden]=await Promise.all([loader.loadAsync(asset('door-lite.glb')),makeGarden(ktx,options.has('inset')?THREE.MathUtils.clamp(Number(options.get('inset'))||0,0,.8):.5,options.get('flowers')!=='flat',options.get('grass-relief')!=='0')]);
const placement=makeARPlacement(doorAsset,scene,animations);
for(const object of [...scene.children])if(object.isLight)scene.remove(object);
scene.add(new THREE.HemisphereLight(0xffe6c6,0x776b56,1.18));
const sun=new THREE.DirectionalLight(0xfff0df,.75);sun.position.set(-2,3,4);scene.add(sun);
const door=placement.door;
const doorStats=simplifyDoor(door);
const a=doorStats.aperture,overlap=.012;
// The exact terrain lip is 26–31 mm above the frame base at the 0.5 m inset.
// Allow another ~25 mm for the 8 mm stencil-to-terrain clipping depth at close range.
// Trim only the lower edge; keep the top, side overlaps and aperture depth unchanged.
const requestedBottom=options.has('stencil-bottom')?Number(options.get('stencil-bottom')):.06;
const stencilBottom=a.bottom+THREE.MathUtils.clamp(Number.isFinite(requestedBottom)?requestedBottom:.06,-overlap,.12);
const stencilTop=a.top+overlap;
const apertureMat=new THREE.MeshBasicMaterial({colorWrite:false,depthWrite:false,depthTest:false,side:THREE.DoubleSide,stencilWrite:true,stencilRef:1,stencilFunc:THREE.AlwaysStencilFunc,stencilFail:THREE.KeepStencilOp,stencilZFail:THREE.KeepStencilOp,stencilZPass:THREE.ReplaceStencilOp});
const aperture=new THREE.Mesh(new THREE.PlaneGeometry(a.right-a.left+2*overlap,stencilTop-stencilBottom),apertureMat);
aperture.position.set((a.left+a.right)/2,(stencilBottom+stencilTop)/2,a.z);aperture.renderOrder=-100;aperture.frustumCulled=false;aperture.visible=false;door.add(aperture);
garden.world.rotation.y=Math.PI/2;garden.world.position.copy(garden.entrance).applyAxisAngle(new THREE.Vector3(0,1,0),Math.PI/2).negate();garden.world.position.z+=a.z-.003;garden.world.visible=false;door.add(garden.world);
const mixer=new THREE.AnimationMixer(door),clip=withDoorOpeningPause(THREE.AnimationClip.findByName(animations,'OpenDoor')!);
const action=mixer.clipAction(clip);action.setLoop(THREE.LoopOnce,1);action.clampWhenFinished=true;
let avatar:Awaited<ReturnType<typeof import('./avatar').loadAvatar>>|null=null,avatarPromise:Promise<Awaited<ReturnType<typeof import('./avatar').loadAvatar>>>|null=null;
async function toggleAvatar(){
 if(avatarCheck.checked&&!avatar){
   label('Chargement de Mrsha…');
   if(!avatarPromise)avatarPromise=import('./avatar').then(m=>m.loadAvatar(loader));
   try{avatar=await avatarPromise;garden.world.add(avatar.root);avatar.reset();label('Mrsha prête.');}catch(e){label('Mrsha : '+String(e));avatarCheck.checked=false;avatarPromise=null;}
 }
 if(avatar)avatar.root.visible=avatarCheck.checked;
}
let loadVersion=0;
async function choose(next:GardenMode){
 mode=next;const id=++loadVersion;gardenReady=false;label('Chargement du rendu '+modeSelect.selectedOptions[0].textContent+'…');updateUI();
 try{await garden.choose(next);if(id!==loadVersion)return;gardenReady=true;resetMetrics();label(session&&!placement.isPlaced?'Scanne le sol puis un mur vertical.':'Rendu prêt.');}
 catch(e){if(id!==loadVersion)return;label('Erreur : '+String(e));gardenReady=false;}
 updateUI();
}
function resetDoor(){
 mixer.stopAllAction();action.reset();opened=false;opening=false;aperture.visible=false;garden.world.visible=false;avatar?.reset();resetMetrics();
}
function openDoor(){
 if(!door.visible||opened||opening||!gardenReady||mode==='empty')return;
 action.reset().play();opening=true;avatar?.reset();label('Ouverture…');updateUI();
}
function flatReset(){resetDoor();door.visible=true;door.position.set(0,0,0);door.quaternion.identity();lateral=0;eyeHeight=1.58;dist.value='2.15';cameraFlat();label('Glisse pour modifier le point de vue.');updateUI();}

window.addEventListener('garden:placement-state',event=>{
 const d=(event as CustomEvent).detail;if(d?.mode!=='ar')return;placementState=d.state;
 if(!session)return;
 const msg:Record<string,string>={'scan-floor':'Vise le sol pour détecter sa hauteur.','scan-wall':'Vise un mur vertical.','candidate':'Surface détectée : place la porte.','placed':'Porte placée. Ouvre-la.','unavailable':'Recherche d’une surface…'};
 if(!placement.isPlaced)label(msg[placementState]??'Scanne le sol et le mur.');updateUI();
});
async function enterXR(){
 if(session){await session.end();return;}
 if(!navigator.xr){label('WebXR non disponible sur ce navigateur.');return;}
 try{
   const granted=await navigator.xr.requestSession('immersive-ar',{requiredFeatures:['hit-test'],optionalFeatures:['dom-overlay','local-floor'],domOverlay:{root:overlay}});
   session=granted;resetDoor();let localFloor=false;
   try{await granted.requestReferenceSpace('local-floor');localFloor=true;}catch{}
   await placement.init(granted,localFloor);renderer.xr.enabled=true;renderer.xr.setReferenceSpaceType(localFloor?'local-floor':'local');
   let native=1;try{native=XRWebGLLayer.getNativeFramebufferScaleFactor(granted)||1;}catch{}
   renderer.xr.setFramebufferScaleFactor(native);renderer.setClearColor(0x000000,0);await renderer.xr.setSession(granted);placement.activate();lastTime=0;resetMetrics();
   const select=()=>{if(mode==='empty')return;if(!placement.isPlaced){if(placement.place()){label('Porte placée.');updateUI();}}else openDoor();};
   granted.addEventListener('select',select);
   granted.addEventListener('end',()=>{granted.removeEventListener('select',select);session=null;renderer.xr.enabled=false;placement.dispose();renderer.setClearColor(0x1d231f,1);renderer.setPixelRatio(devicePixelRatio||1);renderer.setSize(innerWidth,innerHeight,false);flatReset();},{once:true});
   label('Scanne le sol, puis un mur vertical.');updateUI();
 }catch(e){label('WebXR : '+String(e));if(session)await session.end().catch(()=>{});session=null;renderer.xr.enabled=false;placement.dispose();renderer.setClearColor(0x1d231f,1);flatReset();}
}
overlay.addEventListener('beforexrselect',e=>{if((e.target as HTMLElement)?.closest('footer'))e.preventDefault();});
xrButton.onclick=()=>void enterXR();actionButton.onclick=()=>{if(session&&!placement.isPlaced){if(placement.place()){label('Porte placée.');updateUI();}}else openDoor();};
resetButton.onclick=()=>{if(session){resetDoor();placement.reset();placement.activate();updateUI();label('Scanne un mur.');}else flatReset();};
modeSelect.onchange=()=>{void choose(modeSelect.value as GardenMode);};
avatarCheck.onchange=()=>void toggleAvatar();detail.onchange=()=>{details.hidden=!detail.checked;};details.hidden=!detail.checked;
dist.oninput=cameraFlat;
let pointer=-1,x0=0,y0=0;
canvas.addEventListener('pointerdown',e=>{if(session)return;pointer=e.pointerId;x0=e.clientX;y0=e.clientY;canvas.setPointerCapture(pointer);});
canvas.addEventListener('pointermove',e=>{if(pointer!==e.pointerId||session)return;lateral=THREE.MathUtils.clamp(lateral-(e.clientX-x0)*.005,-1.05,1.05);eyeHeight=THREE.MathUtils.clamp(eyeHeight+(e.clientY-y0)*.003,.65,1.95);x0=e.clientX;y0=e.clientY;cameraFlat();});
canvas.addEventListener('pointerup',()=>{pointer=-1;});canvas.addEventListener('pointercancel',()=>{pointer=-1;});
window.addEventListener('resize',()=>{if(session)return;camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setPixelRatio(devicePixelRatio||1);renderer.setSize(innerWidth,innerHeight,false);});
const layerInfo=()=>{
 const layer=session?renderer.xr.getBaseLayer():null;
 if(layer){const l=layer as unknown as Record<string,number>;return [l.framebufferWidth??l.textureWidth??0,l.framebufferHeight??l.textureHeight??0];}
 return [canvas.width,canvas.height];
};
let renderIndex=0,lastCpu=0;
function draw(t:number,frame?:XRFrame){
 const dt=lastTime?Math.min(.1,Math.max(0,(t-lastTime)/1000)):0;const actual=lastTime?t-lastTime:0;lastTime=t;
 if(session&&frame&&mode!=='empty'){placement.update(frame,renderer.xr.getReferenceSpace());}
 if(opening){mixer.update(dt);if(action.time>=clip.duration-.001){opening=false;opened=true;updateUI();label('Porte ouverte.');}}
 const showGarden=(opening||opened)&&gardenReady&&mode!=='door'&&mode!=='empty';
 aperture.visible=showGarden;garden.world.visible=showGarden;
 if(showGarden){
   if(session&&frame){const ref=renderer.xr.getReferenceSpace(),pose=ref?frame.getViewerPose(ref):null;if(pose){const p=pose.transform.position;viewPos.set(p.x,p.y,p.z);}}else viewPos.copy(camera.position);
   sourceEye.copy(viewPos);garden.world.worldToLocal(sourceEye);garden.setFrame(t/1000,wind.checked,sourceEye);
   if(avatar&&avatarCheck.checked){avatar.tick(dt);garden.setLight(avatar.root.position,avatar.root.position,.55,0,.10);}else garden.setLight(zero,zero,0,0,.10);
 }
 if(ext&&detail.checked&&pending.length&&renderIndex%5===0){
   const query=pending[0];if(gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE)){
     if(!gl.getParameter(ext.GPU_DISJOINT_EXT))gpuMs=gl.getQueryParameter(query,gl.QUERY_RESULT)/1e6;
     gl.deleteQuery(query);pending.shift();
   }
 }
 let query:WebGLQuery|null=null; if(ext&&detail.checked&&renderIndex%15===0&&pending.length<2){query=gl.createQuery();if(query)gl.beginQuery(ext.TIME_ELAPSED_EXT,query);}
 const begin=performance.now();renderer.render(mode==='empty'?empty:scene,session?xrCamera:camera);lastCpu=performance.now()-begin;
 if(query&&ext){gl.endQuery(ext.TIME_ELAPSED_EXT);pending.push(query);}
 renderIndex++;if(!sampleStart)sampleStart=t;frameCount++;cpuMs+=lastCpu;if(actual>0&&actual<2000)timings.push(actual);
 if(t-sampleStart>=750){
   fps=1000*frameCount/(t-sampleStart);const sorted=timings.slice().sort((a,b)=>a-b);frameMs=sorted[Math.floor((sorted.length-1)*.95)]??0;
   const [w,h]=layerInfo(),calls=renderer.info.render.calls,tris=renderer.info.render.triangles;
   metrics.textContent=(session?'XR':'FLAT')+' '+fps.toFixed(0)+' FPS\n'+calls+' calls · '+Math.round(tris/1000)+'k tris';
   if(detail.checked)details.textContent=w+'×'+h+' · DPR '+devicePixelRatio+' · p95 '+frameMs.toFixed(1)+'ms · CPU submit '+(cpuMs/frameCount).toFixed(2)+'ms · GPU '+(gpuMs===null?'n/a':gpuMs.toFixed(2)+'ms')+'\nDoor '+doorStats.originalCalls+'→'+doorStats.calls+' draws · aperture Z '+a.z.toFixed(3)+' m · bottom '+stencilBottom.toFixed(3)+' m · '+mode;
   sampleStart=t;frameCount=0;timings=[];cpuMs=0;
 }
}
const api={renderer,scene,door,garden,doorStats,aperture,choose,openDoor,flatReset,get mode(){return mode;},get opened(){return opened;},get fps(){return fps;},get gardenReady(){return gardenReady;},get triangles(){return renderer.info.render.triangles;},get calls(){return renderer.info.render.calls;}};
Object.assign(window,{portalLab:api});
flatReset();await choose(mode);xrButton.disabled=false;updateUI();renderer.setAnimationLoop(draw);

