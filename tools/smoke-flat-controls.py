"""Browser regression: prefetch on menu, touch, upright/reclined motion, threshold."""
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
from playwright.sync_api import sync_playwright
import json,os,math
root=Path(__file__).resolve().parents[1]
out=root/'.release-work/flat-controls';out.mkdir(parents=True,exist_ok=True)
url=os.environ.get('FINAL_URL')
server=None
if not url:
 class Quiet(SimpleHTTPRequestHandler):
  def log_message(self,*_):pass
 server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(root/'.release-work/final')))
 Thread(target=server.serve_forever,daemon=True).start()
 url=f'http://127.0.0.1:{server.server_port}/'
url+= ('&' if '?' in url else '?')+'debug=1'
try:
 with sync_playwright() as p:
  chrome=Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')
  browser=p.chromium.launch(executable_path=str(chrome) if chrome.exists() else None,headless=True,args=['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11','--disable-background-networking'])
  page=browser.new_page(viewport={'width':360,'height':800},device_scale_factor=3,has_touch=True,is_mobile=True,reduced_motion='no-preference')
  errors=[];requests=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.on('console',lambda m:errors.append(m.text) if m.type=='error' and ('Shader Error' in m.text or 'Garden preparation failed' in m.text) else None)
  page.on('request',lambda r:requests.append(r.url))
  # Exercise the permission-gated browser path with a deterministic grant.
  page.add_init_script("""window.motionPermissionCalls=[];if(window.DeviceOrientationEvent)Object.defineProperty(DeviceOrientationEvent,"requestPermission",{configurable:true,value:()=>{motionPermissionCalls.push(navigator.userActivation.isActive);return Promise.resolve("granted")}});""")
  page.goto(url,wait_until='domcontentloaded',timeout=45000)
  page.wait_for_function("performance.getEntriesByType('resource').some(r=>r.name.includes('door-lite.glb'))",timeout=60000)
  assert page.locator('#warning').is_visible()
  assert page.evaluate('motionPermissionCalls.length')==0
  assert any('hybrid-' in r for r in requests)
  print('PREFETCH before consent',flush=True)
  page.locator('#accept').click();page.locator('#setup-motion').click()
  assert page.evaluate('motionPermissionCalls.length===1 && motionPermissionCalls[0]===true')
  page.locator('#begin').click()
  page.evaluate('document.fonts.ready')
  before_story=page.locator('.dream-lines').bounding_box()
  page.locator('#skip').click();page.locator('#wake').wait_for(timeout=120000)
  after_story=page.locator('.dream-lines').bounding_box()
  assert abs(before_story['y']-after_story['y'])<.5,(before_story,after_story)
  page.screenshot(path=str(out/'prologue-complete.png'))
  page.locator('#wake').click()
  page.locator('#ready').wait_for(timeout=15000)
  page.wait_for_function("!document.querySelector('#place-screen').disabled && !document.querySelector('#place-screen').hidden",timeout=25000)
  assert page.evaluate('motionPermissionCalls.length===1 && motionPermissionCalls[0]===true')
  def pose(a,b,g=0):
   page.evaluate("v=>window.dispatchEvent(new DeviceOrientationEvent('deviceorientation',{alpha:v[0],beta:v[1],gamma:v[2]}))",[a,b,g])
   page.wait_for_timeout(120)
  def diag():return page.evaluate('gardenFinal.diagnostics')
  pose(0,90)
  assert diag()['flatCamera']['posture']=='upright'
  # Physical roll about the camera's optical axis, with yaw and pitch fixed.
  upright=diag()['flatCamera']
  pose(90,67.081688,-90)
  rolled=diag()['flatCamera']
  assert abs(rolled['roll']-.4)<.035 and abs(rolled['yaw'])<.035 and abs(rolled['pitch'])<.035,rolled
  assert any(abs(a-b)>.1 for a,b in zip(upright['quaternion'],rolled['quaternion']))
  pose(0,90);assert abs(diag()['flatCamera']['roll'])<.035
  pose(18,103)
  before=diag();assert abs(before['flatCamera']['yaw'])>.15 and abs(before['flatCamera']['pitch'])>.15,before
  assert before['screen']['openness']==0
  page.get_by_role('button',name='Recenter orientation').click();pose(0,180)
  d=diag();assert d['flatCamera']['posture']=='reclined' and abs(d['flatCamera']['pitch'])<.03,d
  pose(22.918,180)
  d=diag();assert abs(d['flatCamera']['roll']+.4)<.035 and abs(d['flatCamera']['yaw'])<.035 and abs(d['flatCamera']['pitch'])<.035,d
  pose(0,180);assert abs(diag()['flatCamera']['roll'])<.035
  pose(0,165);d=diag();assert abs(d['flatCamera']['pitch'])>.15,d
  page.get_by_role('button',name='Recenter orientation').click();pose(0,180)
  pose(0,165)
  before=diag()
  page.mouse.move(180,390);page.mouse.down();page.mouse.move(240,390,steps=6);page.mouse.up()
  page.wait_for_timeout(250)
  after=diag();assert after['flatCamera']['yaw']-before['flatCamera']['yaw']>.12 and after['screen']['openness']==0,after
  assert abs(after['flatCamera']['pitch']-before['flatCamera']['pitch'])<.03,after
  page.mouse.move(180,390);page.mouse.down();page.mouse.move(180,430,steps=6);page.mouse.up()
  page.wait_for_timeout(150)
  assert diag()['flatCamera']['pitch']-after['flatCamera']['pitch']>.08
  # Open with touch + motion still active, then rotate during the approach.
  page.locator('#place-screen').click()
  page.wait_for_function("gardenFinal.diagnostics.phase==='approach'",timeout=35000)
  d=diag();initialYaw=d['flatCamera']['yaw'];initialPitch=d['flatCamera']['pitch'];assert abs(initialYaw)>.12,d
  pose(0,175)
  assert abs(diag()['flatCamera']['pitch']-initialPitch)>.10
  expectedPitch=diag()['flatCamera']['pitch']
  page.wait_for_function("gardenFinal.diagnostics.phase==='inside'",timeout=20000)
  d=diag();cam=d['flatCamera']
  assert cam['doorLocal'][2]>=cam['apertureZ']+.062,d
  assert 79.9<=cam['verticalFov']<=80.01 and cam['horizontalFov']<45,cam
  assert abs(cam['doorLocal'][0])>.025,d
  assert abs(cam['yaw']-initialYaw)<.05 and abs(cam['pitch']-expectedPitch)<.05,d
  assert cam['motionStatus']=='active' and cam['posture']=='reclined',d
  page.screenshot(path=str(out/'threshold-turned.png'))
  page.get_by_role('button',name='Recenter orientation').click();pose(0,180)
  d=diag();assert abs(d['flatCamera']['yaw'])<.03 and abs(d['flatCamera']['pitch'])<.03,d
  assert abs(d['flatCamera']['doorLocal'][2]-(d['flatCamera']['apertureZ']+.065))<.004,d
  # Turning the phone around the optical axis at the threshold rotates only
  # the view, not the physical camera origin or its direction.
  before_roll=d['flatCamera']
  pose(22.918,180);rolled=diag()['flatCamera']
  assert abs(rolled['roll']+.4)<.035 and abs(rolled['yaw'])<.035 and abs(rolled['pitch'])<.035,rolled
  assert all(abs(a-b)<.005 for a,b in zip(before_roll['position'],rolled['position'])),rolled
  page.screenshot(path=str(out/'threshold-rolled.png'))
  page.get_by_role('button',name='Recenter orientation').click();pose(22.918,180)
  assert abs(diag()['flatCamera']['roll'])<.035
  motion=page.get_by_role('button',name='Motion controls');assert motion.get_attribute('aria-pressed')=='true'
  motion.click();assert motion.get_attribute('aria-pressed')=='false'
  page.screenshot(path=str(out/'threshold-centered.png'))
  page.locator('#leave-tour').click();page.wait_for_function("gardenFinal.diagnostics.phase==='door'")
  assert not errors,errors
  (out/'report.json').write_text(json.dumps({'pass':True,'prefetch':True,'permissionInGesture':True,'threshold':cam,'errors':errors},indent=2))
  print('FLAT CONTROLS PASS',json.dumps(cam),flush=True)
  browser.close()
finally:
 if server:server.shutdown()
