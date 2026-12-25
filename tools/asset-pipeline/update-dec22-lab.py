from pathlib import Path
import shutil
root=Path(__file__).resolve().parents[2]; lab=root/'experiments/grass-lab'
backup=lab/'generated/before-dec22-decor-update';backup.mkdir(exist_ok=True)
for name in ['painted.js','atmosphere.js']:
 if not (backup/name).exists():shutil.copy2(lab/name,backup/name)
p=lab/'painted.js';s=p.read_text(encoding='utf-8')
def rep(a,b):
 global s
 assert a in s,a
 s=s.replace(a,b,1)
rep("'flower-blue','acacia-detail'];","'flower-blue','acacia-detail','mushroom-painted-cream','mushroom-painted-violet'];")
rep("const stems=[],caps=[],colors=[],glows=[[],[],[]],glowLights=[];","const stems=[],caps=[],colors=[],glows=[[],[],[]],glowLights=[],newMushrooms=[[],[]];let opaqueIndex=0;")
rep("    stems.push(mat4(a.x,y,a.z,h*stemW,h,h*stemW,yaw));\n    caps.push(mat4(a.x,y,a.z,h*w,h,h*w*r(.8,1.2),yaw));","    const depth=r(.8,1.2),variant=opaqueIndex++%5;\n    if(variant===1||variant===3){\n     const i=variant===1?0:1,baseOffset=i===0?.077018:.066341;\n     newMushrooms[i].push(mat4(a.x,y+h*baseOffset,a.z,h*w,h,h*w*depth,yaw));\n    }else{stems.push(mat4(a.x,y,a.z,h*stemW,h,h*stemW,yaw));caps.push(mat4(a.x,y,a.z,h*w,h,h*w*depth,yaw));}")
rep("colors.push(new THREE.Color().setRGB(...rgb.map(c=>c/255)));","if(variant!==1&&variant!==3)colors.push(new THREE.Color().setRGB(...rgb.map(c=>c/255)));")
rep(" for(let i=0;i<3;i++)if(glows[i].length)"," for(let i=0;i<2;i++)if(newMushrooms[i].length)place(['mushroom-painted-cream','mushroom-painted-violet'][i],newMushrooms[i],root,'mushroom');\n numbers.mushroomCream=newMushrooms[0].length;numbers.mushroomViolet=newMushrooms[1].length;\n for(let i=0;i<3;i++)if(glows[i].length)")
rep("if(Math.abs(Math.abs(a)-Math.PI)<.52)continue; // leave a broad clear doorway sector","if(Math.abs(a)>1.65)continue; // avoid near-side walls outside the portal view")
rep("if(Math.abs(Math.abs(a)-Math.PI)<.52)continue;","if(Math.abs(a)>1.65)continue;")
rep("for(const a of [-.70,-1.10,-1.49])","for(const a of [-.70,-1.10,-1.49,-.40,.08,.42])")
rep("const top=roll<.28?tr(10,18):roll<.62?tr(19,28):tr(29,38);","const top=Math.abs(a)<.62?tr(34,48):roll<.28?tr(10,18):roll<.62?tr(19,28):tr(29,38);")
rep("Math.min(top+tr(-1,4),41)","Math.min(top+tr(-1,4),49)")
rep("   const bin=Math.min(7,Math.floor((a+Math.PI)/(2*Math.PI)*8));","   if(Math.abs(a)>1.90)continue; // cull the far side of the door's blind sectors\n   const bin=Math.min(7,Math.floor((a+Math.PI)/(2*Math.PI)*8));")
p.write_text(s,encoding='utf-8')
p=lab/'atmosphere.js';s=p.read_text(encoding='utf-8')
a=s.index(' vec2 uv=vec2(latitude*18.,theta*11.);');b=s.index(' // Contact darkening',a)
s=s[:a]+''' // Fine aligned courses, but sample a different part of the photograph in each
 // structural bay. Group adjacent courses to suggest timber cut from one log.
 float course=latitude*175.;
 float row=floor(course), f=fract(course);
 float bayID=floor(bay+.5), logID=floor(row/5.);
 float seed=gardenHash(vec2(bayID,logID));
 float rowSeed=gardenHash(vec2(bayID+17.,row));
 float plank=floor(rowSeed*7.);
 float u=(plank+.13+.74*f)/7.;
 float along=theta*2.7;
 float v=along*mix(.72,1.34,seed)+rowSeed*7.31;
 vec3 photo=texture2D(uRoofWood,vec2(u,v)).rgb;
 vec3 secondary=texture2D(uRoofWood,vec2(u,along*.39+seed*3.1)).rgb;
 // Lower contrast of repeated photographic grain, while keeping continuous
 // horizontal direction and very thin dark joints rather than large tile blocks.
 vec3 wood=mix(photo,secondary,.36);
 wood=mix(vec3(.39,.30,.23),wood,.62)*vec3(.275,.213,.160);
 float seam=smoothstep(.018,.075,min(f,1.-f));
 wood*=mix(.91,1.,seam)*mix(.91,1.09,seed)*mix(.98,1.02,rowSeed);
'''+s[b:]
p.write_text(s,encoding='utf-8')
print('updated vegetation and timber')
