"""Pack only active, user-exported sounds into the portable final release.
Usage: python tools/prepare-production-audio.py path/to/AR-Garden-Sound-Project.json
The source backup remains private and untouched.
"""
import base64, hashlib, json, pathlib, re, shutil, subprocess as sp, sys, tempfile
ROOT=pathlib.Path(__file__).resolve().parents[1]
def sha(data):return hashlib.sha256(data).hexdigest()
def probe(path):
    d=json.loads(sp.check_output(['ffprobe','-v','error','-select_streams','a:0','-show_entries','stream=codec_name,channels,sample_rate,duration','-of','json',str(path)],text=True))['streams'][0]
    return d['codec_name'],int(d['channels']),int(d['sample_rate']),float(d['duration'])
def run(args):sp.run(['ffmpeg','-hide_banner','-loglevel','error','-nostdin','-y',*map(str,args)],check=True)
if len(sys.argv)!=2:raise SystemExit(__doc__)
backup=pathlib.Path(sys.argv[1])
raw=json.loads(backup.read_text(encoding='utf-8-sig'))
assert raw['format']=='ar-garden-sound-project-v1'
config=raw['settings']; sources=raw['files']
active=set(json.loads(sp.check_output(['node','--input-type=module','-e','import {CUES} from "./src/sound/sound-catalog.js"; console.log(JSON.stringify(CUES.map(c=>c.id)))'],cwd=ROOT,text=True)))
active.update(c['id'] for c in config.get('customCues',[]))
config['cues']={cid:q for cid,q in config['cues'].items() if cid in active}
groups={}
for cid,q in config['cues'].items():
    if q.get('mute'): q['asset']=q['name']=''
    if q.get('asset'):groups.setdefault(q['asset'],[]).append((cid,q))
assert groups and all(a in sources for a in groups), 'An assigned recording is absent from the export'
assert all(config['cues'][cid].get('asset') for cid in ('theme','mrsha.music','garden.wind','garden.pond','garden.leaves','write.1037','write.1053','write.1038','write.1052'))
assets={}
with tempfile.TemporaryDirectory(prefix='garden-prod-audio-') as temp:
    temp=pathlib.Path(temp); out=temp/'out';out.mkdir()
    for i,(aid,refs) in enumerate(groups.items()):
        source=sources[aid]; data=base64.b64decode(source['data'].split(',',1)[1],validate=True)
        suffix=pathlib.Path(source['name']).suffix.lower()
        inp=temp/('input'+str(i)+suffix);inp.write_bytes(data)
        codec,channels,rate,seconds=probe(inp)
        # Discard only a long unused prefix of a non-looping clip. Rebase source
        # coordinates, retaining the exact musical sample range and cue timing.
        crop=min(float(q.get('trim',0)) for _,q in refs)
        if crop<10 or any(q.get('loop') for _,q in refs):crop=0
        # Preserve small/transient and writing recordings sample-for-sample.
        writing=any(cid.startswith('write.') for cid,_ in refs)
        preserve=(codec=='mp3' and not crop) or (codec.startswith('pcm_') and (writing or len(data)<400000) and not crop)
        ext=('.mp3' if codec=='mp3' else '.wav') if preserve else '.m4a'
        result=temp/('encoded'+str(i)+ext)
        if preserve:
            # Remux without private tags; no audio re-encoding.
            run(['-i',inp,'-map','0:a:0','-map_metadata','-1','-c:a','copy',result])
        else:
            cmd=['-i',inp,'-map','0:a:0','-map_metadata','-1']
            if crop:cmd+=['-af',f'atrim=start={crop:.9f},asetpts=PTS-STARTPTS']
            bitrate='128k' if channels>1 else '80k'
            if seconds>=60 and not any(cid in ('theme','mrsha.music') for cid,_ in refs):bitrate='112k' if channels>1 else '64k'
            cmd+=['-c:a','aac','-b:a',bitrate,'-ar',str(min(rate,48000)),'-movflags','+faststart',result]
            run(cmd)
        _,ch2,sr2,sec2=probe(result)
        assert abs(sec2-(seconds-crop))<.15,(source['name'],seconds,crop,sec2)
        content=result.read_bytes(); digest=sha(content)
        stem=re.sub(r'[^a-zA-Z0-9._-]+','-',refs[0][0]).strip('-')
        filename=f'{stem}-{digest[:12]}{ext}'
        (out/filename).write_bytes(content)
        rel='assets/sound/'+filename
        assets[rel]={'bytes':len(content),'sha256':digest,'duration':round(sec2,6),'channels':ch2,'sampleRate':sr2}
        for cid,q in refs:
            q['asset']=rel
            if crop:
                q['trim']=round(q['trim']-crop,9)
                if q.get('clipEnd',0)>0:q['clipEnd']=round(q['clipEnd']-crop,9)
            assert q.get('trim',0)<sec2+.01 and (not q.get('clipEnd') or q['clipEnd']<=sec2+.02),(cid,q['trim'],q['clipEnd'],sec2)
        print(f'{stem}: {len(data):,} -> {len(content):,} bytes ({sec2:.2f} s)',flush=True)
    total=sum(x['bytes'] for x in assets.values())
    assert total<16*1024*1024,f'Audio budget exceeded: {total}'
    target=ROOT/'public/assets/sound'
    if target.exists():
        # This directory is exclusively generated; refuse to overwrite unrelated files.
        old=ROOT/'src/sound/production-mix.json'
        assert old.exists(),'Refusing to overwrite an unowned sound folder'
        prior=json.loads(old.read_text(encoding='utf-8'))['assets']
        assert all('assets/sound/'+f.name in prior for f in target.iterdir()),'Unrecognized file in generated directory'
        shutil.rmtree(target)
    shutil.copytree(out,target)
    mix={'schema':'garden-production-audio-v1','sourceSha256':sha(backup.read_bytes()),'assets':assets,'settings':config}
    (ROOT/'src/sound/production-mix.json').write_text(json.dumps(mix,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')
    print(f'PRODUCTION AUDIO: {len(assets)} assets, {sum(len(v) for v in groups.values())} assignments, {total:,} bytes',flush=True)

