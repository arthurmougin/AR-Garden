from pathlib import Path
import shutil
root=Path(__file__).resolve().parents[2];lab=root/'experiments/grass-lab'
backup=lab/'generated/before-mrsha-authored-only';backup.mkdir(exist_ok=True)
for p in [lab/'mrsha.js',lab/'main.js',root/'grass-lab.html']:
 if not (backup/p.name).exists():shutil.copy2(p,backup/p.name)
p=lab/'mrsha.js';s=p.read_text(encoding='utf-8')
a=s.index(' const offsets=');s=s[:a]+''' // The only valid states are the three exact authored frames.
 // No translation interpolation, repeated pose synthesis, or automatic reordering.
 const hold=1.1;
 let time=0,frame=0,playing=false;
 const choose=i=>{
   frame=Math.max(0,Math.min(frames.length-1,i));
   frames.forEach((f,j)=>f.visible=frame===j);
   root.position.copy(points[frame]);
 };
 choose(0);
 return {root,points,manifest,get frame(){return frame},get playing(){return playing},
   tick(dt){
     if(!playing||!root.visible)return;
     time+=dt;
     if(time>=frames.length*hold){choose(frames.length-1);playing=false;return;}
     choose(Math.floor(time/hold));
   },
   setPlaying(v){if(v&&!playing&&frame===frames.length-1){time=0;choose(0);}playing=v;},
   restart(){time=0;choose(0);},
   setPose(i){playing=false;choose(i);time=frame*hold;}
 };
}
'''
p.write_text(s,encoding='utf-8')
p=lab/'main.js';s=p.read_text(encoding='utf-8')
def rep(a,b):
 global s
 assert a in s,a
 s=s.replace(a,b,1)
rep("camera.lookAt(p.x+.10,p.y+.63,p.z);","controls.target.set(p.x+.10,p.y+.63,p.z);controls.update();")
rep("case 'mrsha':baseCamera(30,-3,1.65,[35,7,-3]);controls.enabled=false;camera.fov=45;camera.updateProjectionMatrix();mrshaCamera();break;","case 'mrsha':baseCamera(-4,-7,2.1,[25,3,-4]);camera.fov=45;camera.updateProjectionMatrix();break;")
rep("mrsha.tick(dt);if(params.view==='mrsha')mrshaCamera();","mrsha.tick(dt);$('mrshaPlay').textContent=mrsha.playing?'Pause':'Play';")
rep(" $('mrshaMode').onchange=e=>mrsha.setMode(e.target.value);\n","")
rep("$('mrshaClose').onclick=()=>{mrsha.root.visible=true;$('mrshaVisible').checked=true;setView('mrsha');};","$('mrshaClose').onclick=()=>{mrsha.root.visible=true;$('mrshaVisible').checked=true;mrsha.setPlaying(false);setView('mrsha');mrshaCamera();};")
p.write_text(s,encoding='utf-8')
p=root/'grass-lab.html';s=p.read_text(encoding='utf-8')
rep('Mrsha - tracking close-up','Mrsha - fixed sequence view')
rep('    <label class="line">Playback<select id="mrshaMode"><option value="motion">Run preview (5 poses/s)</option><option value="poses">Authored positions</option></select></label>\n','')
rep('<button id="mrshaPlay">Pause</button>','<button id="mrshaPlay">Play</button>')
rep('Three original brush poses. Run preview adds translation on the slope; authored mode shows the exact saved positions.','Only the three saved poses, in order, at their original positions. No interpolation. Close-up pauses playback.')
p.write_text(s,encoding='utf-8')
print('Authored-only playback; fixed camera; initial pose paused.')
