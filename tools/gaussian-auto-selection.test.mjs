import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const file=readFileSync(new URL('../experiments/grass-lab/gaussian-lab.js',import.meta.url),'utf8');
const source=file.slice(file.indexOf(' let autoSelecting='),file.indexOf(' function budgetUpdate'));
assert.ok(source.includes('garden-auto-v5'));
function make({mobile=true,fps={},gpu={},hidden=false,detail=true,cached=null,fast=true,low=true,fail=[]}={}){
 const calls=[],cache=new Map(),storage={getItem:k=>cached?JSON.stringify(cached):(cache.get(k)||null),setItem:(k,v)=>cache.set(k,v)};
 const program=new Function('calls','localStorage','fps','gpu','mobile','hidden','detail','fast','low','fail',`const document={hidden};const navigator={userAgentData:{mobile}};const matchMedia=()=>({matches:mobile});const renderer={domElement:{width:1080,height:1728},getPixelRatio:()=>3,getContext:()=>({getContextAttributes:()=>({antialias:false})})};const variants=[{id:'opt-350k-to-180k',label:'old 180k'},...(low?[{id:'low',label:'138k',recommended:'low'}]:[]),...(fast?[{id:'fast',label:'125k',recommended:'fast'}]:[]),...(detail?[{id:'detail',label:'154k',recommended:'detail'}]:[])];const quickStatus={};const quick={};let busy=false,selected='original',loadedVariant=null,spark={activeSplats:180000,sorting:false};const loadVariant=async(id)=>{calls.push(id);if(fail.includes(id))return false;selected=id==='baked'?'baked':'envelope-hybrid';loadedVariant={id};return true};const measureFrameCost=async()=>({fps:fps[loadedVariant.id]??60,gpuMs:gpu[loadedVariant.id]??null,calls:6});\n`+source.replace('const sleep=ms=>new Promise(r=>setTimeout(r,ms));','const sleep=async()=>{};')+`\nreturn {run:runAutoSelection,report:()=>autoReport,disabled:()=>quick.disabled};`);
 return {calls,cache,...program(calls,storage,fps,gpu,mobile,hidden,detail,fast,low,fail)};
}
for(const [name,opts,choice,loads] of [
 ['strong phone baked success',{fps:{low:60,baked:55}},'baked',['low','baked']],
 ['strong phone baked fails detail success',{fps:{low:60,baked:25,detail:48}},'detail',['low','baked','detail']],
 ['both upgrades fail',{fps:{low:60,baked:25,detail:27}},'low',['low','baked','detail','low']],
 ['intermediate detail',{fps:{low:53,detail:48}},'detail',['low','detail']],
 ['weak phone fast succeeds',{fps:{low:31,fast:48}},'fast',['low','fast']],
 ['weak phone both fail old succeeds',{fps:{low:31,fast:38,'opt-350k-to-180k':57}},'opt-350k-to-180k',['low','fast','opt-350k-to-180k']],
 ['all slow choose best',{fps:{low:31,fast:38,'opt-350k-to-180k':30}},'fast',['low','fast','opt-350k-to-180k','fast']],
 ['desktop high',{mobile:false,fps:{baked:60}},'baked',['baked']],
 ['desktop fallback',{mobile:false,fps:{baked:25,low:55}},'low',['baked','low']],
 ['desktop fast fallback',{mobile:false,fps:{baked:25,low:30,fast:48}},'fast',['baked','low','fast']],
 ['absent detail',{detail:false,fps:{low:60,baked:25}},'low',['low','baked','low']],
 ['failed load fast',{fail:['low'],fps:{fast:60}},'fast',['low','fast']],
 ['background',{hidden:true},'low',['low']],
 ['legacy old catalogue',{low:false,fast:false,detail:false,fps:{'opt-350k-to-180k':60,baked:25}},'opt-350k-to-180k',['opt-350k-to-180k','baked','opt-350k-to-180k']]
]){let t=make(opts);await t.run();assert.equal(t.report().choice,choice,name);assert.deepEqual(t.calls,loads,name);assert.equal(t.disabled(),false,name);assert.ok(t.report().tests.length<=3,name);if(opts.hidden)assert.equal(t.cache.size,0,name);console.log('PASS',name);}
let t=make({cached:{id:'detail',time:Date.now()}});await t.run();assert.equal(t.report().cached,true);assert.deepEqual(t.calls,['detail']);console.log('PASS cache');
