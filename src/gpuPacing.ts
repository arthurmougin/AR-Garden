// Opt-in sparse GPU timer samples; no GPU query is issued in normal mode.
type TimerExt={TIME_ELAPSED_EXT:number;GPU_DISJOINT_EXT:number};
export class GpuPacing {
 private ext:TimerExt|null;
 private pending:{query:WebGLQuery;at:number}[]=[];
 private index=0;
 private active:WebGLQuery|null=null;
 private values=new Float64Array(32);
 private count=0;
 private cursor=0;
 private gl:WebGL2RenderingContext;
 constructor(gl:WebGL2RenderingContext,enabled:boolean){
  this.gl=gl;
  this.ext=enabled?gl.getExtension("EXT_disjoint_timer_query_webgl2") as TimerExt|null:null;
 }
 get available(){return !!this.ext;}
 begin(){
  if(!this.ext)return;
  const gl=this.gl,ext=this.ext;this.index++;
  if(this.index%5===0&&this.pending.length&&this.index-this.pending[0].at>=8){
   const next=this.pending[0];
   if(gl.getQueryParameter(next.query,gl.QUERY_RESULT_AVAILABLE)){
    if(!gl.getParameter(ext.GPU_DISJOINT_EXT)){
     const ms=Number(gl.getQueryParameter(next.query,gl.QUERY_RESULT))/1e6;
     if(Number.isFinite(ms)&&ms>=0){this.values[this.cursor]=ms;this.cursor=(this.cursor+1)%this.values.length;this.count=Math.min(this.count+1,this.values.length);}
    }else{this.count=0;this.cursor=0;}
    gl.deleteQuery(next.query);this.pending.shift();
   }
  }
  if(this.index%12===0&&this.pending.length<2){
   this.active=gl.createQuery();
   if(this.active)gl.beginQuery(ext.TIME_ELAPSED_EXT,this.active);
  }
 }
 end(){
  if(!this.active||!this.ext)return;
  this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
  this.pending.push({query:this.active,at:this.index});this.active=null;
 }
 reset(){
  if(this.active&&this.ext){this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);this.gl.deleteQuery(this.active);this.active=null;}
  for(const entry of this.pending)this.gl.deleteQuery(entry.query);
  this.pending.length=0;this.index=0;this.count=0;this.cursor=0;
 }
 get stats(){
  const sorted=this.values.slice(0,this.count).sort();
  return {available:this.available,samples:this.count,median:sorted[Math.floor((sorted.length-1)*.5)]??0,p95:sorted[Math.floor((sorted.length-1)*.95)]??0};
 }
}
