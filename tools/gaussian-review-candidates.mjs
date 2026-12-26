// After GPU training, load each actual checkpoint at native portrait resolution.
// Keep screenshots and diagnostics for visual review; never silently promote a candidate.
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';
const candidates=path.resolve(process.argv[2]);
const root=process.cwd();
const build=path.join(root,'.gaussian-work','build');
const target=path.join(build,'gaussian-generated');
const fresh=JSON.parse(await fs.readFile(path.join(candidates,'quality-variants.json'),'utf8'));
const original=JSON.parse(await fs.readFile(path.join(root,'.gaussian-work','mobile-checkpoints','variants.json'),'utf8'));
for(const v of fresh)await fs.copyFile(path.join(candidates,v.file),path.join(target,v.file));
await fs.writeFile(path.join(target,'variants.json'),JSON.stringify([...original,...fresh],null,2));
const port=5195,server=spawn('python',['-m','http.server',String(port),'--bind','127.0.0.1'],{cwd:build,stdio:'ignore',windowsHide:true});
let browser;
try{
 for(let i=0;i<30;i++){try{if((await fetch('http://127.0.0.1:'+port+'/gaussian-lab.html')).ok)break;}catch{}await new Promise(r=>setTimeout(r,500));}
 browser=await chromium.launch({headless:true,args:['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11']});
 const p=await browser.newPage({viewport:{width:360,height:800},deviceScaleFactor:3,isMobile:true,hasTouch:true});
 const errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,200));});
 await p.goto('http://127.0.0.1:'+port+'/gaussian-lab.html?analytic-aa=1&variant=opt-350k-to-180k',{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>window.gaussianGarden?.loadedVariant==='opt-350k-to-180k'&&gaussianGarden.profile.activeSplats>0,{},{timeout:240000});
 await p.evaluate(()=>{const e=document.getElementById('mrshaVisible');e.checked=false;e.dispatchEvent(new Event('change',{bubbles:true}));});
 await p.addStyleTag({content:'#metrics,.viewbar,.hint{visibility:hidden!important}'});
 const report=[];
 for(const id of ['opt-350k-to-180k','opt-1500k-to-350k',...fresh.map(v=>v.id)]){
   if(id!=='opt-350k-to-180k')await p.evaluate(id=>gaussianGarden.loadVariant(id),id);
   const v=[...original,...fresh].find(v=>v.id===id);
   await p.waitForFunction(({id,count})=>gaussianGarden.loadedVariant===id&&gaussianGarden.selected==='envelope-hybrid'&&gaussianGarden.profile.activeSplats===count&&!gaussianGarden.profile.sorting,{id,count:v.count},{timeout:240000});
   await p.waitForTimeout(600);
   await p.locator('#stage canvas').screenshot({path:path.join(candidates,id+'.png'),scale:'device',timeout:45000});
   const diag=await p.evaluate(()=>({profile:gaussianGarden.profile,resolution:gaussianGarden.resolution,errors:grassLab.errors,generatorError:gaussianGarden.generatorError}));
   if(diag.errors.length||diag.generatorError||errors.length||diag.resolution.pixelRatio!==3)throw Error('Candidate rendering error: '+JSON.stringify({id,diag,errors}));
   report.push({id,...diag});
   console.log('RENDER VERIFIED',id,diag.profile.activeSplats);
 }
 await p.evaluate(()=>gaussianGarden.choose('baked'));
 await p.waitForFunction(()=>gaussianGarden.selected==='baked');
 await p.waitForTimeout(700);
 await p.locator('#stage canvas').screenshot({path:path.join(candidates,'baked-reference.png'),scale:'device',timeout:45000});
 await fs.writeFile(path.join(candidates,'review.json'),JSON.stringify({status:'render-verified',report,errors},null,2));
}finally{await browser?.close();server.kill();}
