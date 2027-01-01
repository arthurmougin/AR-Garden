"""Build only the approved final WebXR experience, never include the training assets."""
from pathlib import Path
import hashlib, json, shutil, subprocess as sp
root=Path(__file__).resolve().parents[1]
stage=root/'.release-work'
src=stage/'source'
out=stage/'final'
for directory in (src,out):
    if directory.exists(): shutil.rmtree(directory)
src.mkdir(parents=True)
shutil.copy2(root/'index.html',src/'index.html')
shutil.copytree(root/'src',src/'src')
portal='assets/portal-25d/'
avatar='assets/gaussian-experience/'
files=[portal+x for x in ('door-lite.glb','metadata.json','hybrid.json','hybrid-foundation.ktx2','hybrid-appearance.ktx2','hybrid-terrain.bin','hybrid-dome.bin','hybrid-objects.bin','hybrid-grass.bin','hybrid-final-grass-mask.ktx2','hybrid-final-flower-relief.json','hybrid-final-flower-relief.ktx2','hybrid-final-flower-relief.bin')]
files += [avatar+'envelope.json',avatar+'mrsha/manifest.json']+[avatar+f'mrsha/finale-{i:02}.glb' for i in range(1,7)]
files += ['basis/basis_transcoder.js','basis/basis_transcoder.wasm']
mix=json.loads((root/'src/sound/production-mix.json').read_text(encoding='utf-8'))
assert mix['schema']=='garden-production-audio-v1'
audio=mix['assets']
used={q['asset'] for q in mix['settings']['cues'].values() if q.get('asset')}
assert used==set(audio), 'Production mix and asset inventory disagree'
for rel,meta in audio.items():
    assert rel.startswith('assets/sound/') and len(Path(rel).parts)==3 and '..' not in Path(rel).parts
    data=(root/'public'/rel).read_bytes()
    assert len(data)==meta['bytes'] and hashlib.sha256(data).hexdigest()==meta['sha256'], f'Audio integrity failure: {rel}'
files += list(audio)
audio_bytes=sum(meta['bytes'] for meta in audio.values())
assert audio_bytes<16*1024*1024, 'Audio exceeds 16 MiB'

parts=root/'public'/portal/'hybrid-texture-parts'
manifest=json.loads((parts/'manifest.json').read_text(encoding='utf-8-sig'))
for rel in files:
    dest=src/'public'/rel;dest.parent.mkdir(parents=True,exist_ok=True)
    if rel==portal+'hybrid-foundation.ktx2':
        entry=manifest['hybrid-foundation.ktx2']
        data=b''.join((parts/x).read_bytes() for x in entry['parts'])
        assert len(data)==entry['bytes'] and hashlib.sha256(data).hexdigest()==entry['sha256']
        dest.write_bytes(data)
    else:
        shutil.copy2(root/'public'/rel,dest)
    assert not dest.read_bytes().startswith(b'version https://git-lfs.github.com/spec/v1'), f'LFS pointer in {rel}'
inventory={rel:{'bytes':(src/'public'/rel).stat().st_size,'sha256':hashlib.sha256((src/'public'/rel).read_bytes()).hexdigest()} for rel in files}
(src/'public/assets/final-release.json').write_text(json.dumps({'schema':'garden-final-v1','sourceCommit':sp.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip(),'assets':inventory},indent=2),encoding='utf-8')
sp.run(['node',str(root/'node_modules/typescript/bin/tsc'),'--noEmit'],cwd=root,check=True)
sp.run(['node',str(root/'node_modules/vite/bin/vite.js'),'build',str(src),'--base','./','--outDir',str(out),'--emptyOutDir'],cwd=root,check=True)
# Alternate HTML entry points share exactly the production bundles/assets.
for name in ('ios-door.html','ios-garden.html'):
    shutil.copy2(out/'index.html',out/name)
paths=[p for p in out.rglob('*') if p.is_file()]
total=sum(p.stat().st_size for p in paths)
assert (out/'index.html').exists() and all((out/rel).exists() for rel in files)
assert not any(p.suffix=='.spz' or 'models' in p.relative_to(out).parts for p in paths)
assert total-audio_bytes<15*1024*1024, f'Visual release exceeds 15 MiB: {total-audio_bytes}'
assert total<31*1024*1024, f'Total release exceeds 31 MiB: {total}'
print(f'FINAL BUILD: {len(paths)} files, {total:,} bytes at {out}',flush=True)
