from pathlib import Path
import shutil
root=Path(__file__).resolve().parents[2];lab=root/'experiments/grass-lab'
backup=lab/'generated/before-mrsha-visibility-test';backup.mkdir(exist_ok=True)
for p in [lab/'mrsha.js',lab/'main.js',root/'grass-lab.html']:
 if not (backup/p.name).exists():shutil.copy2(p,backup/p.name)
p=lab/'mrsha.js';s=p.read_text(encoding='utf-8')
def rep(a,b):
 global s
 assert a in s,a
 s=s.replace(a,b,1)
rep(" root.name='Mrsha hand-painted frame preview';"," root.name='Mrsha hand-painted frame preview';\n const glow={value:0};")
rep("m.material=attachMist(m.material,'mrsha');","""m.material=attachMist(m.material,'mrsha');
     // Add only self-emission, retaining the brush alpha mask, vertex colours,
     // existing lighting and the garden fog. No point lights or bloom pass.
     const original=m.material.onBeforeCompile;
     m.material.onBeforeCompile=function(shader,renderer){
       original.call(this,shader,renderer);
       shader.uniforms.uMrshaGlow=glow;
       shader.fragmentShader='uniform float uMrshaGlow;\\n'+shader.fragmentShader;
       shader.fragmentShader=shader.fragmentShader.replace(
         'diffuseColor.rgb*mushroomLight(vGardenWorld)',
         'diffuseColor.rgb*(mushroomLight(vGardenWorld)+uMrshaGlow)');
     };
     m.material.customProgramCacheKey=()=> 'garden-lab-mrsha-emission-v1';
     m.material.needsUpdate=true;""")
rep("let time=0,frame=0,playing=false;","""let time=0,frame=0,playing=false,distance=0,inGrass=false;
 const offsets=points.map(p=>p.y-(surface.sample(p.x,p.z)?.y??p.y));
 function place(){
   if(!distance){root.position.copy(points[frame]);return;}
   // A stationary test marker along the existing path. Do not edit the
   // original anchors, terrain, or any of the user's three meshes.
   const x=-59.5+distance, z=surface.path.section(x).center+(inGrass?1.35:0);
   const y=surface.sample(x,z)?.y??points[frame].y;
   root.position.set(x,y+offsets[frame],z);
 }""")
rep('   root.position.copy(points[frame]);\n };','   place();\n };')
rep("get playing(){return playing},","get playing(){return playing},get distance(){return distance},get glow(){return glow.value},\n   setDistance(v){distance=Number(v);playing=false;place()},\n   setGrassTest(v){inGrass=Boolean(v);playing=false;place()},\n   setGlow(v){glow.value=Number(v)},")
# No replay from relocated test positions unless user restores authored mode.
rep('setPlaying(v){if(v&&!playing','setPlaying(v){if(distance&&v)return;if(v&&!playing')
p.write_text(s,encoding='utf-8')
p=lab/'main.js';s=p.read_text(encoding='utf-8')
rep(" $('mrshaFrame').oninput=e=>{mrsha.setPose(Number(e.target.value)-1);$('mrshaPlay').textContent='Play';};",""" $('mrshaFrame').oninput=e=>{mrsha.setPose(Number(e.target.value)-1);$('mrshaPlay').textContent='Play';};
 const distanceTest=v=>{
    mrsha.setDistance(v);
    $('mrshaPlay').disabled=Boolean(mrsha.distance);$('mrshaRestart').disabled=Boolean(mrsha.distance);
    $('mrshaGrassTest').disabled=!mrsha.distance;
    $('mrshaDistanceNote').textContent=mrsha.distance?'Stationary comparison; original positions preserved.':'Original authored positions.';
 };
 $('mrshaDistance').onchange=e=>distanceTest(e.target.value);
 $('mrshaGrassTest').onchange=e=>mrsha.setGrassTest(e.target.checked);
 $('mrshaGlow').oninput=e=>{const v=Number(e.target.value);mrsha.setGlow(v);$('mrshaGlowOut').textContent=v.toFixed(2);};
 $('mrshaPortal').onclick=()=>setView('portal');
 if(new URLSearchParams(location.search).has('mrsha-test')){
    $('mrshaDistance').value='15';distanceTest(15);
    $('mrshaGlow').value='.60';mrsha.setGlow(.60);$('mrshaGlowOut').textContent='0.60';
 }else distanceTest(0);""")
rep("setView(new URLSearchParams(location.search).has('mrsha')?'mrsha':'entrance');","setView(new URLSearchParams(location.search).has('mrsha-test')?'portal':new URLSearchParams(location.search).has('mrsha')?'mrsha':'entrance');")
rep("setPose:i=>mrsha.setPose(i),get frame()","setPose:i=>mrsha.setPose(i),get distance(){return mrsha.distance},get glow(){return mrsha.glow},get frame()")
p.write_text(s,encoding='utf-8')
p=root/'grass-lab.html';s=p.read_text(encoding='utf-8')
rep('<p>Only the three saved poses, in order, at their original positions. No interpolation. Close-up pauses playback.</p>','''<label class="line">Distance test<select id="mrshaDistance"><option value="0">Original positions</option><option value="30">30 m</option><option value="15">15 m</option><option value="8">8 m</option></select></label>
    <label class="check"><input id="mrshaGrassTest" type="checkbox" disabled> Test beside path (in grass)</label>
    <label class="line">Self-emission <output id="mrshaGlowOut">0.00</output></label><input id="mrshaGlow" type="range" min="0" max="2" step=".05" value="0">
    <button id="mrshaPortal">View through door</button>
    <p id="mrshaDistanceNote">Original authored positions.</p>''')
p.write_text(s,encoding='utf-8')
print('Non-destructive visibility test added')
