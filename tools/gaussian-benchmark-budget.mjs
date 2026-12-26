// Benchmark the actual Spark/Three.js renderer with local Mrsha illumination, at native mobile portrait pixels.
import {chromium} from 'playwright';
import fs from 'node:fs/promises';
import {spawn} from 'node:child_process';
import path from 'node:path';
const dir=path.resolve(process.argv[2]);
const root=process.cwd(),build=path.join(root,'.gaussian-work','build'),target=path.join(build,'gaussian-generated'),base=path.join(dir,'..','candidates');
const old=JSON.parse(await fs.readFile(path.join(root,'.gaussian-work','mobile-checkpoints','variants.json'),'utf8'));
const previous=JSON.parse(await fs.readFile(path.join(base,'quality-variants.json'),'utf8'));
const fresh=JSON.parse(await fs.readFile(path.join(dir,'quality-variants.json'),'utf8'));
for(const [folder,variants] of [[base,previous],[dir,fresh]])for(const v of variants)await fs.copyFile(path.join(folder,v.file),path.join(target,v.file));
await fs.writeFile(path.join(target,'variants.json'),JSON.stringify([...old,...previous,...fresh],null,2));
const port=5196,server=spawn('python',['-m','http.server',String(port),'--bind','127.0.0.1'],{cwd:build,stdio:'ignore',windowsHide:true});
let b;
try{
 for(let i=0;i<30;i++){try{if((await fetch('http://127.0.0.1:'+port+'/gaussian-lab.html')).ok)break;}catch{}await new Promise(r=>setTimeout(r,500));}
 b=await chromium.launch({headless:true,args:['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11']});
 const p=await b.newPage({viewport:{width:360,height:800},deviceScaleFactor:3,isMobile:true,hasTouch:true});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto('http://127.0.0.1:'+port+'/gaussian-lab.html?analytic-aa=1&variant=opt-350k-to-180k',{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>window.gaussianGarden?.loadedVariant==='opt-350k-to-180k'&&gaussianGarden.profile.activeSplats>0,{},{timeout:200000});
 const rows=[],ids=['opt-350k-to-180k',...fresh.map(v=>v.id),'quality-v2-260k','baked','opt-350k-to-180k'];
 for(const [idx,id] of ids.entries()){
  if(idx)await p.evaluate(id=>gaussianGarden.loadVariant(id),id);
  await p.waitForFunction(id=>id==='baked'?gaussianGarden.selected==='baked':gaussianGarden.loadedVariant===id&&gaussianGarden.profile.activeSplats>0&&!gaussianGarden.profile.sorting,id,{timeout:120000});
  await p.evaluate(()=>{const e=document.getElementById('mrshaVisible');e.checked=true;e.dispatchEvent(new Event('change',{bubbles:true}));grassLab.mrsha.setPose(2);});
  await p.waitForTimeout(1000);
  const samples=[];for(let i=0;i<3;i++){samples.push(await p.evaluate(()=>gaussianGarden.measure(1600)));await p.waitForTimeout(200);}
  const row=await p.evaluate(()=>({gpu:grassLab.getGPU(),resolution:gaussianGarden.resolution,profile:gaussianGarden.profile,errors:grassLab.errors}));
  if(row.errors.length||errors.length||row.resolution.pixelRatio!==3)throw Error(JSON.stringify({id,row,errors}));
  rows.push({id,samples,...row});console.log(id,JSON.stringify(samples),JSON.stringify(row.resolution));
  await fs.writeFile(path.join(dir,'benchmark-budget-native.json'),JSON.stringify({rows,errors},null,2));
 }
}finally{await b?.close();server.kill();}
