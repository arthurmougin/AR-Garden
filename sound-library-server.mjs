import {createReadStream} from "node:fs";
import {createHash} from "node:crypto";
import {access,mkdir,readdir,readFile,realpath,stat,writeFile} from "node:fs/promises";
import {basename,dirname,extname,isAbsolute,join,relative,resolve,sep} from "node:path";
const categories=["inbox","menu","music","prologue","door","garden","mrsha","writing"];
const mime={".wav":"audio/wav",".mp3":"audio/mpeg",".ogg":"audio/ogg",".oga":"audio/ogg",".opus":"audio/ogg",".m4a":"audio/mp4",".aac":"audio/aac",".flac":"audio/flac",".aif":"audio/aiff",".aiff":"audio/aiff",".webm":"audio/webm"};
const audioExt=name=>Object.hasOwn(mime,extname(name).toLowerCase());
async function existing(p){try{await access(p);return true;}catch{return false;}}
function inside(base,target){const rel=relative(base,target);return rel!==""&&!rel.startsWith(".."+sep)&&rel!==".."&&!isAbsolute(rel);}
function json(res,value,status=200){res.statusCode=status;res.setHeader("Content-Type","application/json; charset=utf-8");res.setHeader("Cache-Control","no-store");res.end(JSON.stringify(value));}
export function soundLibraryPlugin(){
 // Keep source sounds in the original project, not the experimental worktree.
 const project=basename(dirname(import.meta.dirname))===".worktrees"?resolve(import.meta.dirname,"..","..","AR-Garden"):import.meta.dirname;
 const root=resolve(process.env.AR_GARDEN_SOUND_LIBRARY||join(project,"assets","sound-library"));
 async function prepare(){await mkdir(root,{recursive:true});for(const c of categories)await mkdir(join(root,c),{recursive:true});return realpath(root);}
 async function scan(base,dir=base){const result=[];for(const ent of await readdir(dir,{withFileTypes:true})){if(ent.isSymbolicLink()||ent.name.startsWith("."))continue;const full=join(dir,ent.name);if(ent.isDirectory()){result.push(...await scan(base,full));continue;}if(!ent.isFile()||!audioExt(ent.name))continue;const st=await stat(full);const path=relative(base,full).split(sep).join("/");result.push({path,name:ent.name,category:path.includes("/")?path.split("/")[0]:"inbox",size:st.size,id:"library:"+path+":"+st.size+":"+Math.trunc(st.mtimeMs)});}return result;}
 async function safeFile(base,path){if(typeof path!=="string"||path.includes("\0")||!audioExt(path))throw Error("Invalid audio path");const target=resolve(base,path);if(!inside(base,target))throw Error("Invalid audio path");const actual=await realpath(target);if(!inside(base,actual)||(await stat(actual)).isDirectory())throw Error("Invalid audio path");return actual;}
 return {name:"garden-local-sound-library",async configureServer(server){
 const base=await prepare();
 // Local dev needs the same checked texture assembly as the final release.
 const portal=join(import.meta.dirname,"public","assets","portal-25d"),parts=join(portal,"hybrid-texture-parts"),texture=join(portal,"hybrid-foundation.ktx2");
 const entry=JSON.parse((await readFile(join(parts,"manifest.json"),"utf8")).replace(/^\uFEFF/,""))["hybrid-foundation.ktx2"];
 const valid=async()=>{try{const data=await readFile(texture);return data.length===entry.bytes&&createHash("sha256").update(data).digest("hex")===entry.sha256;}catch{return false;}};
 if(!await valid()){const data=Buffer.concat(await Promise.all(entry.parts.map(f=>readFile(join(parts,f)))));if(data.length!==entry.bytes||createHash("sha256").update(data).digest("hex")!==entry.sha256)throw Error("Foundation texture parts did not match the approved manifest.");await writeFile(texture,data);}
 server.middlewares.use(async(req,res,next)=>{
 const url=new URL(req.url||"/","http://127.0.0.1");if(!url.pathname.startsWith("/__sound-library"))return next();
 try{
 if(req.headers.origin&&req.headers.origin!=="http://"+req.headers.host)return json(res,{error:"Only the local Sound Lab can access the library."},403);
 if(req.method==="GET"&&url.pathname==="/__sound-library"){const items=await scan(base);items.sort((a,b)=>a.path.localeCompare(b.path));return json(res,{folder:base,categories,items});}
 if(req.method==="GET"&&url.pathname==="/__sound-library/file"){const path=await safeFile(base,url.searchParams.get("path"));const st=await stat(path);res.setHeader("Content-Type",mime[extname(path).toLowerCase()]);res.setHeader("Content-Length",st.size);res.setHeader("Cache-Control","no-store");return createReadStream(path).pipe(res);}
 if(req.method==="POST"&&url.pathname==="/__sound-library/upload"){
 // Local-only write operation. Browser must originate from this exact lab.
 const expected="http://"+req.headers.host;
 if(req.headers.origin!==expected||req.headers["x-sound-lab"]!=="1")return json(res,{error:"Only the local Sound Lab can import files."},403);
 const cat=url.searchParams.get("category")||"inbox";if(!categories.includes(cat))return json(res,{error:"Invalid folder."},400);
 const original=basename(url.searchParams.get("name")||"").replace(/[<>:"/\\|?*\x00-\x1f]/g,"_").slice(0,160);
 if(!audioExt(original))return json(res,{error:"Choose an audio file."},400);
 const dir=await realpath(join(base,cat));if(!inside(base,dir))return json(res,{error:"Invalid folder."},400);
 const limit=80*1024*1024;let bytes=0;const chunks=[];for await(const chunk of req){bytes+=chunk.length;if(bytes>limit)return json(res,{error:"Max 80 MB per file."},413);chunks.push(chunk);}if(!bytes)return json(res,{error:"Empty file."},400);
 const extension=extname(original),stem=original.slice(0,-extension.length);let name=original,i=1;
 while(await existing(join(dir,name)))name=stem+" ("+(i++)+")"+extension;
 await writeFile(join(dir,name),Buffer.concat(chunks),{flag:"wx"});return json(res,{path:cat+"/"+name});
 }
 return json(res,{error:"Not found"},404);
 }catch(e){if(!res.headersSent)json(res,{error:e.message||"Unable to read sound library"},400);else res.end();}
 });
 }};
}
