"""Convert portal image assets to GPU-compressed Basis KTX2 with mip maps."""
from pathlib import Path
from PIL import Image
import tempfile, subprocess, sys
root=Path('public/assets/portal-25d')
exe=Path('C:/Program Files/KTX-Software/bin/toktx.exe')
files=[root/n for n in sys.argv[1:]] or list(root.glob('*.jpg'))+list(root.glob('*.png'))
with tempfile.TemporaryDirectory() as work:
 for p in files:
  if not p.exists():continue
  out=p.with_suffix('.ktx2')
  if out.exists() and out.stat().st_mtime>p.stat().st_mtime:continue
  im=Image.open(p);alpha='A' in im.getbands();im=im.convert('RGBA' if alpha else 'RGB')
  temp=Path(work)/'input.png';im.save(temp)
  args=[str(exe),'--t2','--genmipmap','--target_type','RGBA' if alpha else 'RGB','--assign_oetf','srgb','--assign_primaries','bt709','--encode','etc1s','--clevel','3','--qlevel','245',str(out),str(temp)]
  subprocess.run(args,check=True,capture_output=True)
  print('KTX',p.name,p.stat().st_size,out.stat().st_size,im.size,flush=True)

