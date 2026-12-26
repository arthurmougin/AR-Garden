// Real browser smoke test of Auto v5 (not a physical S22 performance result).
import {chromium} from 'playwright';
import fs from 'node:fs/promises';
import {spawn} from 'node:child_process';
import path from 'node:path';
const root=process.cwd(),work=path.join(root,'.gaussian-work'),build=path.join(work,'build-auto-v5');
const target=path.join(build,'gaussian-generated'),source=path.join(work,'build','gaussian-generated');
await fs.mkdir(target,{recursive:true});
const variants=JSON.parse(await fs.readFile(path.join(source,'variants.json'),'utf8'));
const reco={'quality-v2-125k-budget-42':'fast','quality-v2-138k-budget-50':'low','quality-v2-154k-budget-60':'detail'};
for(const v of variants){delete v.recommended;if(reco[v.id])v.recommended=reco[v.id];await fs.copyFile(path.join(source,v.file),path.join(target,v.file));}
await fs.writeFile(path.join(target,'variants.json'),JSON.stringify(variants,null,2));
const port=5197,server=spawn('python',['-m','http.server',String(port),'--bind','127.0.0.1'],{cwd:build,stdio:'ignore',windowsHide:true});
let b;
try{
 for(let i=0;i<30;i++){try{if((await fetch('http://127.0.0.1:'+port+'/gaussian-lab.html')).ok)break;}catch{}await new Promise(r=>setTimeout(r,500));}
 b=await chromium.launch({headless:true,args:['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11']});
 let output={};
 for(const [name,opts] of [['portrait',{viewport:{width:360,height:800},deviceScaleFactor:3,isMobile:true,hasTouch:true}],['desktop',{viewport:{width:1280,height:800},deviceScaleFactor:1,isMobile:false,hasTouch:false}]]){
  const context=await b.newContext(opts),p=await context.newPage(),errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  const url='http://127.0.0.1:'+port+'/gaussian-lab.html?analytic-aa=1';
  await p.goto(url,{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>window.gaussianGarden?.autoReport?.choice&&!document.getElementById('gaussianQuick').disabled,{},{timeout:240000});
  const first=await p.evaluate(()=>({report:gaussianGarden.autoReport,profile:gaussianGarden.profile,resolution:gaussianGarden.resolution,errors:grassLab.errors}));
  if(errors.length||first.errors.length||first.report.tests.length>3||first.resolution.pixelRatio!==opts.deviceScaleFactor)throw Error(JSON.stringify({name,errors,first}));
  if(name==='portrait'&&first.report.tests[0]?.id!=='quality-v2-138k-budget-50')throw Error('wrong mobile tier '+JSON.stringify(first));
  if(name==='desktop'&&first.report.tests[0]?.id!=='baked')throw Error('wrong desktop tier '+JSON.stringify(first));
  console.log('AUTO',name,JSON.stringify(first.report),JSON.stringify(first.resolution));
  await p.reload({waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>window.gaussianGarden?.autoReport?.choice&&!document.getElementById('gaussianQuick').disabled,{},{timeout:240000});
  const cached=await p.evaluate(()=>gaussianGarden.autoReport);
  if(!cached.cached||cached.choice!==first.report.choice||errors.length)throw Error('cache failed '+JSON.stringify(cached));
  output[name]={first,cached};console.log('CACHE',name,cached.choice);
  await context.close();
 }
 await fs.writeFile(path.join(work,'auto-v5-smoke.json'),JSON.stringify(output,null,2));
}finally{await b?.close();server.kill();}
