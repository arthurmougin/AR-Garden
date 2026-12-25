import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const view = byId<HTMLElement>('view'), status = byId('status');
const asset = byId<HTMLSelectElement>('asset'), dome = byId<HTMLInputElement>('dome'), flat = byId<HTMLInputElement>('flat');
const frame = byId<HTMLInputElement>('frame'), fps = byId<HTMLInputElement>('fps'), play = byId<HTMLButtonElement>('play'), clear = byId<HTMLButtonElement>('clear'), files = byId<HTMLInputElement>('files');
const urls = import.meta.glob('../assets/open-brush/{local,references,variants}/*.glb', { eager: true, query: '?url', import: 'default' }) as Record<string,string>;
const prefix = '../assets/open-brush/';
const options: [string,string][] = [
 ['Jardin — ivoire (optimisé)', 'variants/garden-runtime-ivory.glb'],
 ['Jardin — rose (optimisé)', 'original-runtime'],
 ['Jardin sans dôme — ivoire', 'references/garden-layout-no-dome-ivory.glb'],
 ['Jardin sans floraison', 'references/garden-layout-no-dome-no-blossoms.glb'],
 ['Arbre — ivoire', 'local/tree-complete-ivory.glb'],
 ['Arbre — rose original', 'local/tree-complete-pink.glb'],
 ['Tronc et branches', 'local/tree-trunk.glb'],
 ...Object.keys(urls).filter(k=>k.includes('/local/')&&!k.includes('tree-complete')&&!k.includes('tree-trunk')).map(k=>[k.split('/').pop()!.replace('.glb',''),k.slice(prefix.length)] as [string,string])
];
for(const [title,key] of options){const o=new Option(title,key);asset.add(o);}
const renderer = new THREE.WebGLRenderer({antialias:true, powerPreference:'low-power'});
renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.5));
renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.setClearColor(0xa6c3d5);
view.prepend(renderer.domElement);
const scene=new THREE.Scene();
const camera=new THREE.PerspectiveCamera(65,1,.05,400);
const controls=new OrbitControls(camera,renderer.domElement);
controls.enableDamping=false;
scene.add(new THREE.HemisphereLight(0xfff5df,0x75876b,2.0));
const sun=new THREE.DirectionalLight(0xfff2d5,2.0);sun.position.set(-20,60,15);scene.add(sun);
const loader=new GLTFLoader();
const root=new THREE.Group();scene.add(root);
let model:THREE.Object3D|undefined, shell:THREE.Object3D|undefined, poses:THREE.Object3D[]=[];
let generation=0, frameGeneration=0, timer:number|undefined, playing=false, current=0;
const materialMap=new Map<THREE.Mesh,THREE.Material|THREE.Material[]>();
const basicMap=new Map<THREE.Material,THREE.MeshBasicMaterial>();
function draw(){if(!document.hidden)renderer.render(scene,camera);}
function resize(){const w=view.clientWidth,h=view.clientHeight;if(!w||!h)return;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();draw();}
new ResizeObserver(resize).observe(view);controls.addEventListener('change',draw);
function dispose(obj:THREE.Object3D){const geos=new Set<THREE.BufferGeometry>(),mats=new Set<THREE.Material>();obj.traverse(n=>{if(n instanceof THREE.Mesh){geos.add(n.geometry);const old=materialMap.get(n)??n.material;for(const m of Array.isArray(old)?old:[old])mats.add(m);materialMap.delete(n);}});for(const g of geos)g.dispose();for(const m of mats){basicMap.get(m)?.dispose();basicMap.delete(m);m.dispose();}}
function setFlat(){root.traverse(n=>{if(!(n instanceof THREE.Mesh))return;const old=materialMap.get(n)??n.material;materialMap.set(n,old);const basic=(m:THREE.Material)=>{if(!basicMap.has(m)){const src=m as THREE.MeshStandardMaterial;basicMap.set(m,new THREE.MeshBasicMaterial({color:src.color??0xffffff,vertexColors:src.vertexColors,map:src.map,side:src.side,transparent:src.transparent,opacity:src.opacity,alphaTest:src.alphaTest}));}return basicMap.get(m)!;};n.material=flat.checked?(Array.isArray(old)?old.map(basic):basic(old)):old;});draw();}
function fit(obj:THREE.Object3D){const b=new THREE.Box3().setFromObject(obj);if(b.isEmpty())return;const c=b.getCenter(new THREE.Vector3()),s=b.getSize(new THREE.Vector3());const r=Math.max(s.x,s.y,s.z,.1);camera.position.copy(c).add(new THREE.Vector3(-1,.52,.9).normalize().multiplyScalar(r*1.6));camera.near=Math.max(.005,r/10000);camera.far=Math.max(400,r*10);camera.updateProjectionMatrix();controls.target.copy(c);controls.update();draw();}
function doorView(){if(poses.length||!asset.value.startsWith('variants/')&&!asset.value.startsWith('references/')&&asset.value!=='original-runtime')return;camera.position.set(-59.5,-.8,0);controls.target.set(8,1,0);camera.near=.03;camera.far=400;camera.updateProjectionMatrix();controls.update();draw();}
function syncDome(){if(shell)shell.visible=dome.checked&&!poses.length&&(asset.value.startsWith('variants/')||asset.value.startsWith('references/')||asset.value==='original-runtime');draw();}
function stop(){playing=false;if(timer!==undefined)window.clearInterval(timer);timer=undefined;play.textContent='Lecture';}
function showFrame(i:number){if(!poses.length)return;current=(i+poses.length)%poses.length;poses.forEach((p,j)=>p.visible=j===current);frame.value=String(current);byId('frameout').textContent=(current+1)+' / '+poses.length;draw();}
function start(){if(!poses.length||document.hidden)return;stop();playing=true;play.textContent='Pause';timer=window.setInterval(()=>showFrame(current+1),1000/Number(fps.value));}
function dropPoses(){frameGeneration++;stop();for(const p of poses){root.remove(p);dispose(p);}poses=[];frame.disabled=play.disabled=clear.disabled=true;frame.max='0';frame.value='0';files.value='';byId('frameout').textContent='—';if(model)model.visible=true;syncDome();}
async function loadAsset(){const id=++generation;dropPoses();status.textContent='Chargement…';try{const url=asset.value==='original-runtime'?import.meta.env.BASE_URL+'assets/models/garden/garden-no-sky-gpu-instanced.glb':urls[prefix+asset.value];if(!url)throw Error('Asset absent');const next=(await loader.loadAsync(url)).scene;if(id!==generation){dispose(next);return;}if(model){root.remove(model);dispose(model);}model=next;root.add(model);setFlat();syncDome();if(asset.value.startsWith('variants/')||asset.value.startsWith('references/')||asset.value==='original-runtime')doorView();else fit(model);status.textContent='Prêt · glisser pour tourner, molette pour zoomer';}catch(e){if(id===generation)status.textContent=String(e);}}
asset.addEventListener('change',()=>void loadAsset());dome.addEventListener('change',syncDome);flat.addEventListener('change',setFlat);byId('door').onclick=doorView;byId('fit').onclick=()=>{if(poses.length)fit(poses[current]);else if(model)fit(model);};
frame.oninput=()=>{stop();showFrame(Number(frame.value));};
fps.oninput=()=>{byId('fpsout').textContent=fps.value;if(playing)start();};
play.onclick=()=>playing?stop():start();clear.onclick=()=>{dropPoses();if(model)fit(model);status.textContent='Prêt';};
files.onchange=async()=>{const selected=Array.from(files.files??[]).sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}));if(!selected.length)return;dropPoses();const id=++frameGeneration;const loaded:THREE.Object3D[]=[];try{for(const f of selected){status.textContent='Chargement : '+f.name;const next=(await loader.parseAsync(await f.arrayBuffer(),'')).scene;if(id!==frameGeneration){dispose(next);loaded.forEach(dispose);return;}loaded.push(next);}poses=loaded;if(model)model.visible=false;for(const p of poses)root.add(p);frame.max=String(poses.length-1);frame.disabled=play.disabled=clear.disabled=false;setFlat();syncDome();showFrame(0);fit(poses[0]);status.textContent=poses.length+' poses chargées · même pivot requis';}catch(e){loaded.forEach(dispose);if(id===frameGeneration)status.textContent=String(e);}};
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();else draw();});
void loader.loadAsync(urls[prefix+'references/dome-simplified.glb']).then(g=>{shell=g.scene;root.add(shell);syncDome();setFlat();}).catch(e=>{status.textContent='Dôme : '+String(e);});
resize();void loadAsset();
