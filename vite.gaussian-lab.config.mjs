import {defineConfig} from 'vite';
import {fileURLToPath} from 'node:url';
import {readdirSync} from 'node:fs';
const directory=new URL('./experiments/grass-lab/generated/',import.meta.url);
function staticMap(relative,filter){
 const files=readdirSync(new URL(relative,directory)).filter(filter);
 return '{'+files.map(k=>JSON.stringify(k)+':new URL('+JSON.stringify('./generated/'+relative+k)+',import.meta.url).href').join(',')+'}';
}
const runtimeAssets={name:'gaussian-static-runtime-assets',enforce:'pre',transform(code,id){
 const p=id.replace(/\\/g,'/');
 if(p.endsWith('/experiments/grass-lab/main.js'))return code.replace("const asset=name=>new URL('./generated/'+name+'.glb',import.meta.url).href;","const assetMap="+staticMap('',k=>k.endsWith('.glb'))+";const asset=name=>assetMap[name+'.glb'];");
 if(p.endsWith('/experiments/grass-lab/painted.js'))return code.replace("const url=n=>new URL('./generated/painted/'+n,import.meta.url).href;","const assetMap="+staticMap('painted/',k=>/\.(glb|json)$/.test(k))+";const url=n=>assetMap[n];");
 if(p.endsWith('/experiments/grass-lab/mrsha.js'))return code.replace("const url=n=>new URL('./generated/mrsha-variants-dec23/'+n,import.meta.url).href;","const assetMap="+staticMap('mrsha-variants-dec23/',k=>/\.(glb|json)$/.test(k))+";const url=n=>assetMap[n];");
}};
export default defineConfig({base:'./',plugins:[runtimeAssets],publicDir:false,build:{outDir:'.gaussian-work/build',emptyOutDir:true,rollupOptions:{input:fileURLToPath(new URL('./gaussian-lab.html',import.meta.url))}}});
