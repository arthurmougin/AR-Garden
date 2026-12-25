from pathlib import Path
import shutil
root=Path(__file__).resolve().parents[2];lab=root/'experiments/grass-lab'
backup=lab/'generated/before-mrsha-preview';backup.mkdir(exist_ok=True)
for p in [lab/'main.js',root/'grass-lab.html']:
 if not (backup/p.name).exists():shutil.copy2(p,backup/p.name)
p=lab/'main.js';s=p.read_text(encoding='utf-8')
def rep(a,b):
 global s
 assert a in s,a
 s=s.replace(a,b,1)
rep("import {makePaintedGarden} from './painted.js';","import {makePaintedGarden} from './painted.js';\nimport {makeMrshaPreview} from './mrsha.js';")
rep('let artwork, legacyProps,','let mrsha;\nlet artwork, legacyProps,')
rep('function setView(view){','''function mrshaCamera(){
 if(!mrsha)return;
 const p=mrsha.root.position;
 camera.position.set(p.x-3.4,p.y+1.32,p.z+.05);
 camera.lookAt(p.x+.10,p.y+.63,p.z);
}
function setView(view){''')
rep("  case 'portal':portalCamera();break;","  case 'portal':portalCamera();break;\n  case 'mrsha':baseCamera(30,-3,1.65,[35,7,-3]);controls.enabled=false;camera.fov=45;camera.updateProjectionMatrix();mrshaCamera();break;")
rep(" if(controls.enabled)controls.update();\n drawFrame();"," if(mrsha){mrsha.tick(dt);if(params.view==='mrsha')mrshaCamera();const f=String(mrsha.frame+1);if($('mrshaFrame').value!==f)$('mrshaFrame').value=f;$('mrshaPoseOut').textContent=f+' / 3';}\n if(controls.enabled)controls.update();\n drawFrame();")
rep(" $('view').onchange=e=>setView(e.target.value);",""" $('view').onchange=e=>setView(e.target.value);
 $('mrshaVisible').onchange=e=>mrsha.root.visible=e.target.checked;
 $('mrshaPlay').onclick=()=>{mrsha.setPlaying(!mrsha.playing);$('mrshaPlay').textContent=mrsha.playing?'Pause':'Play';};
 $('mrshaRestart').onclick=()=>{mrsha.restart();mrsha.setPlaying(true);$('mrshaPlay').textContent='Pause';};
 $('mrshaMode').onchange=e=>mrsha.setMode(e.target.value);
 $('mrshaFrame').oninput=e=>{mrsha.setPose(Number(e.target.value)-1);$('mrshaPlay').textContent='Play';};
 $('mrshaClose').onclick=()=>{mrsha.root.visible=true;$('mrshaVisible').checked=true;setView('mrsha');};
""")
rep("  bind();qualityRender();setView('entrance');updateFog();","""  mrsha=await makeMrshaPreview(loader,surface,attachMist);scene.add(mrsha.root);
  diagnostics.mrsha={manifest:mrsha.manifest,anchors:mrsha.points.map(p=>p.toArray()),setPose:i=>mrsha.setPose(i),get frame(){return mrsha.frame},get position(){return mrsha.root.position.toArray()}};
  bind();qualityRender();setView(new URLSearchParams(location.search).has('mrsha')?'mrsha':'entrance');updateFog();""")
p.write_text(s,encoding='utf-8')
p=root/'grass-lab.html';s=p.read_text(encoding='utf-8')
rep('<option value="portal">Through the door</option>','<option value="portal">Through the door</option><option value="mrsha">Mrsha - tracking close-up</option>')
rep('<aside>','''<aside>
  <div class="section"><h2>Mrsha - animation preview</h2>
    <label class="check"><input id="mrshaVisible" type="checkbox" checked> Show painted Mrsha</label>
    <label class="line">Playback<select id="mrshaMode"><option value="motion">Run preview (5 poses/s)</option><option value="poses">Authored positions</option></select></label>
    <div style="display:flex;gap:6px;margin-top:8px"><button id="mrshaPlay">Pause</button><button id="mrshaRestart">Restart</button><button id="mrshaClose">Close-up</button></div>
    <label class="line">Pose <output id="mrshaPoseOut">1 / 3</output></label><input id="mrshaFrame" type="range" min="1" max="3" step="1" value="1">
    <p>Three original brush poses. Run preview adds translation on the slope; authored mode shows the exact saved positions.</p>
  </div>''')
p.write_text(s,encoding='utf-8')
print('Mrsha preview wired.')
