"""Crop original HQ colors for object/flower impostors; no angular resolution reduction."""
from pathlib import Path
from PIL import Image,ImageChops
import math,json,subprocess
import os
root=Path(os.environ.get('PORTAL_ASSETS','public/assets/portal-25d'));work=Path(os.environ.get('PORTAL_WORK','.gaussian-work/portal-hq'))
m=ImageChops.lighter(Image.open(work/'hybrid-mask.png').convert('L'),Image.open(work/'flowers-mask.png').convert('L'))
N=m.width;box=m.getbbox()
x0=max(0,(box[0]-64)//4*4);y0=max(0,(box[1]-64)//4*4)
x1=min(N,math.ceil((box[2]+64)/4)*4);y1=min(N,math.ceil((box[3]+64)/4)*4)
image=Image.open(work/'center.png').convert('RGB').crop((x0,y0,x1,y1))
src=work/'hybrid-appearance.png';image.save(src)
out=root/'hybrid-appearance.ktx2'
exe=Path('C:/Program Files/KTX-Software/bin/toktx.exe')
subprocess.run([str(exe),'--t2','--genmipmap','--filter','lanczos3','--target_type','RGB','--assign_oetf','srgb','--assign_primaries','bt709','--encode','etc1s','--clevel','4','--qlevel','255','--threads','6',str(out),str(src)],check=True)
p=root/'hybrid.json';data=json.loads(p.read_text());data['appearanceUV']=[x0/N,y0/N,x1/N,y1/N];data['appearanceSize']=list(image.size);data['appearanceBytes']=out.stat().st_size;p.write_text(json.dumps(data,indent=2))
print('Appearance atlas',image.size,out.stat().st_size,'bytes',flush=True)
