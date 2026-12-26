import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const output=path.resolve(process.argv[2]||path.join(root,'.gaussian-work','dataset'));
const pilot=false;const excludeEnvelope=!process.argv.includes('--full-scene');
const port=Number(process.env.GAUSSIAN_PORT||5187);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const dir=path.join(output,'images');await fs.mkdir(dir,{recursive:true});
const server=spawn(process.execPath,[path.join(root,'node_modules/vite/bin/vite.js'),'--config',path.join(root,'tools/gaussian-capture.vite.config.mjs'),'--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:root,stdio:'inherit'});
let browser;
async function atomicJson(name,data){const f=path.join(output,name);await fs.writeFile(f+'.tmp',JSON.stringify(data,null,2));await fs.rename(f+'.tmp',f);}
try{
 for(let i=0;i<60;i++){try{if((await fetch('http://127.0.0.1:'+port+'/gaussian-lab.html')).ok)break;}catch{}await sleep(1000);if(i===59)throw Error('Vite unavailable');}
 const candidates=[process.env.GAUSSIAN_BROWSER,path.join(process.env.LOCALAPPDATA||'','Vivaldi/Application/vivaldi.exe'),path.join(process.env.ProgramFiles||'','Vivaldi/Application/vivaldi.exe'),path.join(process.env['ProgramFiles(x86)']||'','Microsoft/Edge/Application/msedge.exe'),path.join(process.env.ProgramFiles||'','Google/Chrome/Application/chrome.exe')].filter(Boolean);
 let executablePath;if(process.env.GAUSSIAN_BROWSER!=='playwright')for(const p of candidates){try{await fs.access(p);executablePath=p;break;}catch{}}
 console.log('Browser',executablePath||'Playwright Chromium');
 browser=await chromium.launch({...(executablePath?{executablePath}:{}),headless:true,args:['--enable-webgl','--enable-gpu']});
 const page=await browser.newPage({viewport:{width:1280,height:960},deviceScaleFactor:1});
 page.on('pageerror',e=>console.error('PAGE',e.message));
 page.on('console',m=>{if(m.type()==='error')console.error('CONSOLE',m.text());});
 await page.goto('http://127.0.0.1:'+port+'/gaussian-lab.html?capture=1',{waitUntil:'domcontentloaded',timeout:120000});
 await page.waitForFunction(()=>window.gaussianGarden?.ready===true||window.grassLab?.errors?.length>0,{},{timeout:300000});const init=await page.evaluate(()=>({ready:window.gaussianGarden?.ready,errors:window.grassLab?.errors}));if(!init.ready)throw Error('Lab init: '+JSON.stringify(init));
 const gpu=await page.evaluate(()=>window.grassLab.getGPU());console.log('GPU',gpu);
 await page.evaluate(excludeEnvelope=>window.gaussianGarden.beginCapture({excludeEnvelope}),excludeEnvelope);
 const seed=await page.evaluate(()=>window.gaussianGarden.seedPLY(300000,true));await fs.writeFile(path.join(output,'init.ply'),seed);console.log('SEED',seed.length,'bytes');
 const poses=[];
 // 180 calibrated physical aperture views; avoid nearly singular grazing views.
 for(const radius of [.25,.5,1,1.6,2.4,3])for(const angle of [-78,-58,-36,-18,0,18,36,58,78])for(const eye of [.45,1.15,1.85])poses.push({radius,angle,eye});
 // Portrait flat views at the doorway, supplemented with interior multiview coverage.
 for(const eye of [.8,1.65])for(let yaw=0;yaw<360;yaw+=20)for(const pitch of [-30,0,32])poses.push({flat:true,eye,yaw,pitch,fov:92});
 for(const [x,z] of [[-42,0],[-28,-16],[-28,16],[-8,-18],[-8,18],[15,-14],[15,14],[32,0]])for(let yaw=0;yaw<360;yaw+=45)for(const pitch of [-20,12])poses.push({flat:true,x,z,eye:1.75,yaw,pitch,fov:85});
 if(process.argv.includes('--flowers-v2'))poses.push(...await page.evaluate(()=>window.gaussianGarden.flowerTrainingViews()));
 const w=768,h=1536;
 let frames=[];try{frames=JSON.parse(await fs.readFile(path.join(output,'transforms.json'),'utf8')).frames;}catch{}
 if(frames.length>poses.length)throw Error('Existing dataset has incompatible size');
 for(let i=frames.length;i<poses.length;i++){
   const p=poses[i],size=[w,h];
   const r=await page.evaluate(({p,w,h})=>window.gaussianGarden.grab(p,w,h),{p,w:size[0],h:size[1]});
   const file='images/frame_'+String(i).padStart(4,'0')+'.png';
   const image=Buffer.from(r.png.split(',')[1],'base64');if(image.length<2500)throw Error('Suspiciously tiny capture at '+i);
   await fs.writeFile(path.join(output,file),image);frames.push({...r.frame,file_path:file});
   await atomicJson('transforms.json',{camera_model:'OPENCV',ply_file_path:'init.ply',frames});
   await atomicJson('capture-progress.json',{stage:'capture',done:frames.length,total:poses.length,gpu,time:new Date().toISOString(),lastPose:p});
   console.log('CAPTURE',frames.length,'/',poses.length,file,image.length);
 }
 // Dedicated held-out poses. Never included in training transforms.
 const checks=[{radius:.27,angle:-68,eye:.55},{radius:2.8,angle:47,eye:1.75},{radius:.6,angle:12,eye:1.1},{flat:true,eye:1.55,yaw:45,pitch:25},{flat:true,eye:1.65,yaw:0,pitch:68,fov:85}];
 await fs.mkdir(path.join(output,'validation'),{recursive:true});const validation=[];
 for(let i=0;i<checks.length;i++){const p=checks[i],r=await page.evaluate(({p,w,h})=>window.gaussianGarden.grab(p,w,h),{p,w,h});const file='validation/view_'+i+'.png';await fs.writeFile(path.join(output,file),Buffer.from(r.png.split(',')[1],'base64'));validation.push({...r.frame,file_path:file,pose:p});}
 await atomicJson('transforms_val.json',{camera_model:'OPENCV',frames:validation});
 await atomicJson('capture-progress.json',{stage:'captured',done:frames.length,total:poses.length,gpu,time:new Date().toISOString()});
 console.log('DATASET READY',output,frames.length);
}catch(e){console.error(e);await atomicJson('capture-error.json',{error:String(e),time:new Date().toISOString()});process.exitCode=1;}
finally{await browser?.close();server.kill();}
