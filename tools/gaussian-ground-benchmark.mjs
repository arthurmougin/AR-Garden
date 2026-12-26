import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';
const root=process.cwd(),work=path.join(root,'.gaussian-work','ground-v3'),build=path.join(root,'.gaussian-work','build-ground-v3');
const variants=JSON.parse(await fs.readFile(path.join(build,'gaussian-generated','variants.json'),'utf8'));
const ids=['opt-350k-to-180k','quality-v2-125k-budget-42','quality-v3-ground-125-near12','quality-v3-ground-138-near12','quality-v3-procedural-125-near6','quality-v3-procedural-138-near6'];
const port=5197,server=spawn('python',['-m','http.server',String(port),'--bind','127.0.0.1'],{cwd:build,stdio:'ignore',windowsHide:true});
let browser;
try{
 for(let i=0;i<30;i++){try{if((await fetch('http://127.0.0.1:'+port+'/gaussian-lab.html')).ok)break;}catch{}await new Promise(r=>setTimeout(r,500));}
 browser=await chromium.launch({headless:true,args:['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11']});
 const p=await browser.newPage({viewport:{width:360,height:800},deviceScaleFactor:3,isMobile:true,hasTouch:true});
 const errors=[],report=[];
 p.on('pageerror',e=>errors.push(e.message));
 p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,600));});
 await p.goto('http://127.0.0.1:'+port+'/gaussian-lab.html?analytic-aa=1&variant='+ids[0],{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>window.gaussianGarden?.loadedVariant&&gaussianGarden.selected==='envelope-hybrid',{},{timeout:240000});
 await p.addStyleTag({content:'#metrics,.viewbar,.hint{visibility:hidden!important}'});
 console.log('GPU',await p.evaluate(()=>grassLab.getGPU()));
 for(const id of ids){
   if(id!==ids[0]){const ok=await p.evaluate(id=>gaussianGarden.loadVariant(id),id);if(!ok)throw Error('load failed '+id);}
   const v=variants.find(v=>v.id===id);
   await p.waitForFunction(({id,count})=>gaussianGarden.loadedVariant===id&&gaussianGarden.selected==='envelope-hybrid'&&gaussianGarden.profile.activeSplats===count&&!gaussianGarden.profile.sorting,{id,count:v.count},{timeout:90000});
   await p.evaluate(()=>{grassLab.setView('first-person');const e=document.getElementById('mrshaVisible');e.checked=false;e.dispatchEvent(new Event('change',{bubbles:true}));});
   await p.waitForTimeout(800);
   await p.locator('#stage canvas').screenshot({path:path.join(work,id+'.png'),scale:'device',timeout:45000});
   const diag=await p.evaluate(()=>({profile:gaussianGarden.profile,resolution:gaussianGarden.resolution,errors:grassLab.errors,generatorError:gaussianGarden.generatorError}));
   if(diag.errors.length||diag.generatorError||errors.length||diag.resolution.pixelRatio!==3)throw Error('Render error '+JSON.stringify({id,diag,errors}));
   if(v.proceduralNear&&!(diag.profile.nearPatch?.instances>0&&diag.profile.nearPatch.instances<25000))throw Error('Near grass not generated '+JSON.stringify(diag));
   const perf=await p.evaluate(()=>grassLab.measureFrameCost(2500));
   let lit=null;
   if(v.proceduralNear){
     await p.evaluate(()=>{const e=document.getElementById('gaussianSpill');e.value=e.max; e.dispatchEvent(new Event('input',{bubbles:true}));});
     await p.waitForTimeout(400);
     await p.locator('#stage canvas').screenshot({path:path.join(work,id+'-door-lit.png'),scale:'device',timeout:45000});
     lit=await p.evaluate(()=>grassLab.measureFrameCost(1800));
     await p.evaluate(()=>{const e=document.getElementById('gaussianSpill');e.value='0';e.dispatchEvent(new Event('input',{bubbles:true}));});
   }
   report.push({id,...diag,perf,lit});
   console.log(id,JSON.stringify({perf,near:diag.profile.nearPatch,resolution:diag.resolution,lit}));
   await fs.writeFile(path.join(work,'native-ground-review.json'),JSON.stringify({report,errors},null,2));
 }
 console.log('RENDER VERIFIED',report.length);
}finally{await browser?.close();server.kill();}
