from pathlib import Path
import math,json,zipfile,struct,io,hashlib,shutil
from PIL import Image,ImageDraw,ImageFont,ImageSequence
ROOT=Path(__file__).resolve().parents[2]
BASE=ROOT/'assets/open-brush/pico-backups/2026-12-22-front-refs'
srcscript=(ROOT/'tools/asset-pipeline/prepare-mrsha-front-reference.py').read_text(encoding='utf-8')
exec(srcscript[:srcscript.index('# Actual sequential frames')])
def make(name,title,sub,items,credit):
 im,d=board(title,sub)
 for pic,rect,label in items:
  x0,y0,x1,y1=rect;fit(im,pic,(x0,y0,x1,y1-35))
  d.text(((x0+x1)//2,y1-28),label,font=font(23,True),anchor='mt',fill=cream)
 footer(d,credit);glb(name+'-v2',im,width=1.14)
def img(name):return Image.open(BASE/name).convert('RGB')
wolf=[f.convert('RGBA').crop((515,12,1000,845)) for f in ImageSequence.Iterator(Image.open(BASE/'wolf-run.gif'))]
dog=img('dog-front-study.png');eevee=img('eevee-front.jpg');puppy=img('puppy-model.jpg')
psy=img('psyduck-roll.jpg');panels=[psy.crop((30,y,547,y+222)) for y in (85,315,546,776)]
bear=img('bear-roll-sequence.jpg');panda=img('panda-roll.jpg');ed=img('ed-roll.png')
def crop_fraction(im,box):return im.crop(tuple(round(v*(im.width if i%2==0 else im.height)) for i,v in enumerate(box)))
def run(name,title,indices):
 items=[(wolf[k],(30+j*290,150,310+j*290,580),label) for j,(k,label) in enumerate(zip(indices,('APPUI','EXTENSION','REPLI')))]
 items+=[(eevee,(910,155,1370,580),'EVOLI : RACCOURCI / 3-4'),(dog,(35,595,1365,855),'ETUDE CANINE FRONTALE : 5 POSES')]
 make(name,title,'Observer la silhouette, le chevauchement des pattes et le raccourci du corps.',items,'Chylk / EiraTheGuardian (2013) ; Running Dog (source Pinterest) ; Pokemon anime / FandomSpot.')
run('front-run-1','RUN 1 - CONTACT',[0,2,3]);run('front-run-2','RUN 2 - SUSPENSION',[6,8,9])
make('front-stumble','STUMBLE - FREINAGE','Patte avant qui freine, museau qui plonge, arriere-train qui monte.',[
 (crop_fraction(puppy,(.27,.14,.70,.65)),(25,150,675,820),'MODELE ANIME : CORPS VERS AVANT'),
 (panels[1],(695,160,1370,475),'PSYKOKWAK : ANTICIPATION FRONTALE'),
 (eevee,(710,490,1365,830),'EVOLI : PATTES EN AVANT / 3-4')
 ],'Hoero Bun Bun - feuille de production / Mandarake ; USGMEN (2021) ; Pokemon anime / FandomSpot.')
make('front-roll-1','ROLL 1 - BASCULE','Tete rentree, masse du dos en avant : lire les poses successives.',[
 (panels[1],(25,160,460,470),'FLEXION / FACE'),(panels[2],(480,160,915,470),'BASCULE / FACE'),(panels[3],(935,160,1370,470),'ENROULEMENT / FACE'),
 (crop_fraction(bear,(0,.09,.75,.93)),(30,490,1370,835),'SEQUENCE OURS : PROFIL / TROIS QUARTS')
 ],'USGMEN - Psyduck forward roll (2021) ; machicon JAPAN - sequence ours.')
make('front-roll-2','ROLL 2 - RETOUR','Regroupement puis depliage des pattes ; retrouver l appui.',[
 (panda,(30,150,730,845),'PANDA : PHASES SUCCESSIVES / ANGLES VARIES'),
 (crop_fraction(bear,(.52,.04,1,.96)),(750,155,1370,470),'OURS : SORTIE DE ROULADE / 3-4'),
 (crop_fraction(ed,(.46,.32,1,.83)),(750,480,1370,820),'EXCELLENT ED : RETOUR AU SOL / PROFIL')
 ],'Masahito Leo Takeuchi - Rolling Panda! (2014) ; machicon JAPAN ; Julia Sarcone-Roach - Excellent Ed.')
make('front-stop-crown-sneeze','STOP + CROWN + SNEEZE','Pause assise, anticipation de l eternuement et expression du visage.',[
 (crop_fraction(puppy,(.73,.62,.99,.99)),(30,150,680,820),'MODELE ANIME : ASSIS / 3-4 FRONTAL'),
 (img('pikachu-sneeze.jpg'),(700,150,1370,820),'PIKACHU : ETERNUEMENT / 3-4')
 ],'Hoero Bun Bun - feuille de production / Mandarake ; Pokemon anime, compte officiel @anipoke_PR (2024).')
# Retain the actual previous metadata and all original drawing data; use unique texture model names.
old=BASE/'AR-Garden-Mrsha-Garden-Frames.tilt';raw=old.read_bytes()
with zipfile.ZipFile(old) as z:fs={n:z.read(n) for n in z.namelist()}
m=json.loads(fs['metadata.json'])
for rec in m['ModelIndex']:
 if rec['FilePath'].startswith('AR-Garden-Production/front-'):
  rec['FilePath']=rec['FilePath'].replace('.glb','-v2.glb')
dest=BASE/'AR-Garden-Mrsha-Garden-Frames-v2.tilt'
with dest.open('wb') as f:
 f.write(raw[:16])
 with zipfile.ZipFile(f,'w',zipfile.ZIP_DEFLATED) as z:
  for n,b in fs.items():z.writestr(n,json.dumps(m,indent=2).encode() if n=='metadata.json' else b)
with zipfile.ZipFile(dest) as z:assert z.testzip() is None and z.read('data.sketch')==fs['data.sketch']
with (BASE/'sources.txt').open('a',encoding='utf-8') as f:f.write('\nAdditional sources:\nhttps://www.pinterest.com/pin/38984353012196592/ (Running Dog, artist unverified)\nhttps://www.fandomspot.com/cat-pokemon/ (Eevee anime still)\nhttps://k.mandarake.co.jp/auction/item/itemInfoJa.html?index=739900 (Hoero Bun Bun production sheet)\nhttps://www.behance.net/gallery/13780731/Rolling-Panda (Masahito Leo Takeuchi)\nhttps://www.jsarconeroach.com/home/excellent-ed (Julia Sarcone-Roach)\nhttps://x.com/machiconJAPAN (bear sequence)\n')
print(dest,hashlib.sha256(dest.read_bytes()).hexdigest())
