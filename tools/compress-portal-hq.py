from pathlib import Path
from PIL import Image
import subprocess,shutil,sys,tempfile
root=Path('public/assets/portal-25d')
work=Path('.gaussian-work/portal-hq')
exe=Path('C:/Program Files/KTX-Software/bin/toktx.exe')
files={'center':'full-hq','left':'view-left-hq','right':'view-right-hq','ground':'ground-hq'}
for k in (sys.argv[1:] or list(files)):
 src=work/(k+'.png');out=root/(files[k]+'.ktx2')
 if out.exists() and out.stat().st_mtime>src.stat().st_mtime:continue
 with tempfile.TemporaryDirectory() as td:
  rgb=Path(td)/'rgb.png';im=Image.open(src).convert('RGB');print('COMPRESS',k,im.size,flush=True);im.save(rgb)
  subprocess.run([str(exe),'--t2','--genmipmap','--filter','lanczos3','--target_type','RGB','--assign_oetf','srgb','--assign_primaries','bt709','--encode','uastc','--uastc_quality','2','--uastc_rdo_l','.75','--zcmp','5','--threads','8',str(out),str(rgb)],check=True,capture_output=True)
  print('KTX HQ',out.name,out.stat().st_size,flush=True)
for k,name in [('near','ground-near-hq'),('threshold','threshold-hq'),('occlusion','ground-occlusion-hq')]:
 shutil.copy2(work/(k+'.bin'),root/(name+'.bin'))
