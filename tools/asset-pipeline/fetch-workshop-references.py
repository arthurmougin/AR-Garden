import pathlib,urllib.request,urllib.parse,hashlib,io,re,html,json,concurrent.futures
from PIL import Image
root=pathlib.Path(r'C:\Users\Arthur Mougin\Projects\AR-Garden')/'assets/open-brush/workshop-v2'; out=root/'reference-images';out.mkdir(parents=True,exist_ok=True)
pairs=[('meadow','Wildflower and grass meadow.jpg','Hyrule Field - BotW.png'),('hill','A hill covered with green grass.jpg','Hyrule Ridge BotW.jpg'),('jungle','Dense Forest Undergrowth.jpg','Faron-Woods.jpg'),('dry','Savanna Grasslands (199168845).jpeg','Illumeni Plateau BotW.jpg'),('pond','Wetland Pond with Reeds and Hills - Lake Hodges, California.jpg','Lanayru-Wetlands.jpeg'),('forest','MossForest.jpg','Forest-of-Spirits.png'),('mushrooms','Life Among the Moss.png','Lake Saria - BotW.png')]
def fetch(url):
 req=urllib.request.Request(url,headers={'User-Agent':'AR Garden personal art reference/1.0 (desktop research; contact via project owner)','Accept':'*/*'})
 return urllib.request.urlopen(req,timeout=12).read()
def one(t):
 region,kind,name=t;fn=name.replace(' ','_');q=urllib.parse.quote(fn);h=hashlib.md5(fn.encode()).hexdigest()
 base='https://commons.wikimedia.org/wiki/File:' if kind=='photo' else 'https://www.zeldadungeon.net/wiki/File:'
 page=base+q
 target=out/(region+'-'+kind+'.jpg')
 if target.exists():return dict(region=region,kind=kind,file=target.name,source=page)
 urls=[]
 if kind=='photo':
  urls=['https://upload.wikimedia.org/wikipedia/commons/'+h[0]+'/'+h[:2]+'/'+q]
 else:
  try:
   body=fetch(page).decode(errors='replace')
   for m in re.finditer(r'<a[^>]+href="([^"]+)"[^>]*>\s*<img',body,re.I):
    u=html.unescape(m.group(1))
    if re.search(r'\.(png|jpe?g)(\?|$)',u,re.I) and ('/images/' in u or '/wiki/images/' in u):urls.append(urllib.parse.urljoin(page,u))
  except Exception as e:print('PAGE',region,str(e),flush=True)
  urls+=['https://www.zeldadungeon.net/wiki/images/'+h[0]+'/'+h[:2]+'/'+q,'https://www.zeldadungeon.net/wiki/images/'+q]
 for url in dict.fromkeys(urls):
  try:
   im=Image.open(io.BytesIO(fetch(url))).convert('RGB');im.thumbnail((1200,900));im.save(target,quality=88)
   print('OK',region,kind,im.size,flush=True)
   return dict(region=region,kind=kind,file=target.name,source=page,image_url=url)
  except Exception as e:err=str(e)
 print('FAIL',region,kind,err if urls else 'no url',flush=True)
 return dict(region=region,kind=kind,source=page,error=err if urls else 'no url')
with concurrent.futures.ThreadPoolExecutor(max_workers=7) as ex: results=list(ex.map(one,[(r,k,n) for r,a,b in pairs for k,n in [('photo',a),('game',b)]]))
(root/'image-sources.json').write_text(json.dumps(results,indent=2),encoding='utf-8')
print('Downloaded',sum('file' in x for x in results),'of',len(results))
