"""Smoke test for the AR Garden entry V2. Run with Vite serving port 5192."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import json

root = Path(__file__).resolve().parents[1]
out = root / 'docs' / 'entry-preview'
out.mkdir(parents=True, exist_ok=True)
chrome = Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')
url = 'http://127.0.0.1:5192/'
results = {}
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=str(chrome) if chrome.exists() else None, headless=True,
                                args=['--enable-unsafe-swiftshader', '--disable-background-networking'])
    desktop = browser.new_page(viewport={'width': 1380, 'height': 820}, device_scale_factor=1)
    errors, assets = [], []
    desktop.on('pageerror', lambda e: errors.append(str(e)))
    desktop.on('request', lambda r: assets.append(r.url) if '.glb' in r.url else None)
    desktop.add_init_script("""window.addEventListener('garden:assets-ready',e=>window.preparedGarden=e.detail);
      window.addEventListener('garden:door-placed',e=>window.placementEvent=e.detail);""")
    desktop.goto(url, wait_until='domcontentloaded')
    desktop.locator('#accept').wait_for()
    assert len(assets) == 0
    assert desktop.locator('#dream').is_hidden()
    desktop.screenshot(path=str(out/'01-warning-desktop.png'))
    desktop.locator('#accept').click()
    desktop.locator('#setup').wait_for()
    assert not assets
    desktop.screenshot(path=str(out/'02-setup-desktop.png'))
    desktop.locator('#begin').click()
    desktop.locator('.line.revealed').first.wait_for()
    desktop.wait_for_timeout(3100)
    desktop.screenshot(path=str(out/'03-prologue-desktop.png'))
    desktop.locator('#wake').wait_for(timeout=90000)
    assert len(set(assets)) == 3, assets
    lines = desktop.locator('.dream-lines .line').all_text_contents()
    assert all(v.startswith('[') and v.endswith(']') for v in lines)
    assert desktop.evaluate('window.preparedGarden.assets.garden.parent === null')
    # Synthetic poses confirm Y surface-normal classification, physical floor anchoring and camera-facing normal.
    assert desktop.evaluate("""async () => {
      const {wallPose,DOOR} = await import('/src/placement.ts');
      const viewer = preparedGarden.camera.position.clone().set(0,1.6,3);
      const wall = wallPose([1,0,0,0,0,0,1,0,0,-1,0,0,0,1,0,1],viewer,0);
      const floor = wallPose([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],viewer,0);
      return DOOR.width===.9 && DOOR.height===2 && wall!==null && wall.position.y===0 && wall.position.z>.03 && floor===null;
    }""")
    desktop.locator('#wake').click()
    desktop.wait_for_timeout(1750)
    desktop.screenshot(path=str(out/'04-waking-desktop.png'))
    desktop.locator('#ready').wait_for()
    desktop.screenshot(path=str(out/'05-ready-desktop.png'))
    assert desktop.locator('#ar-garden-canvas').is_visible()
    desktop.mouse.click(877,390)
    desktop.locator('#place-screen').click()
    assert desktop.locator('#ready-title').inner_text() == 'Door placed.'
    assert desktop.evaluate('placementEvent.mode === "screen" && placementEvent.transform.elements[12] > .2 && placementEvent.opening.width === .9')
    desktop.screenshot(path=str(out/'11-door-placed-desktop.png'))
    desktop.locator('#place-screen').click()
    assert desktop.locator('#place-screen').inner_text() == 'Place door'
    desktop.locator('#restart').click()
    desktop.locator('#skip').click()
    desktop.locator('#wake').wait_for()
    assert len(assets) == 3
    assert not errors, errors
    results['desktop'] = {'asset_requests': len(assets), 'page_errors': errors, 'replay_reuses_assets': True, 'door_placement_and_reposition':True,'wall_pose_unit':True,'brackets':True}
    desktop.close()

    mobile = browser.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=1, is_mobile=True,
                              has_touch=True, reduced_motion='reduce')
    mobile.goto(url, wait_until='domcontentloaded')
    mobile.screenshot(path=str(out/'06-warning-mobile.png'))
    mobile.locator('#accept').click()
    mobile.screenshot(path=str(out/'07-setup-mobile.png'))
    mobile.locator('#sound').click()
    assert mobile.locator('#sound').get_attribute('aria-pressed') == 'true'
    mobile.locator('#sound').click()
    failed = [False]
    def fail_one(route):
        if not failed[0]:
            failed[0] = True
            route.abort()
        else:
            route.continue_()
    mobile.route('**/*.glb', fail_one)
    mobile.locator('#begin').click()
    mobile.locator('#retry').wait_for(timeout=90000)
    assert mobile.locator('#wake').is_hidden()
    mobile.screenshot(path=str(out/'08-retry-mobile.png'))
    mobile.unroute('**/*.glb')
    mobile.locator('#retry').click()
    mobile.locator('#wake').wait_for(timeout=90000)
    mobile.screenshot(path=str(out/'09-loaded-mobile.png'))
    mobile.locator('#wake').click()
    mobile.locator('#ready').wait_for()
    mobile.wait_for_timeout(250)
    mobile.screenshot(path=str(out/'10-ready-mobile.png'))
    mobile.touchscreen.tap(232,380)
    mobile.locator('#place-screen').click()
    assert mobile.locator('#place-screen').inner_text() == 'Reposition'
    mobile.screenshot(path=str(out/'12-door-placed-mobile.png'))
    assert mobile.evaluate('document.documentElement.scrollWidth <= innerWidth')
    assert mobile.locator('#enter-ar').is_hidden()
    results['mobile'] = {'retry': True, 'reduced_motion': True, 'screen_fallback': True,'touch_placement':True}
    mobile.close()
    # Gesture gating and refusal with a simulated WebXR permission prompt, not physical hardware.
    xr = browser.new_page(viewport={'width': 390, 'height': 844}, reduced_motion='reduce')
    xr.add_init_script("""Object.defineProperty(navigator,'xr',{value:{
      isSessionSupported: async()=>true,
      requestSession: async()=>{window.xrRequests=(window.xrRequests||0)+1;
        throw new DOMException('Denied','NotAllowedError');}
    },configurable:true})""")
    xr.goto(url, wait_until='domcontentloaded')
    xr.locator('#accept').click()
    xr.locator('#xr-indicator.available').wait_for()
    xr.locator('#begin').click()
    xr.locator('#enter-ar').wait_for(timeout=90000)
    assert xr.evaluate('window.xrRequests || 0') == 0
    assert xr.locator('#ready').is_hidden()
    xr.screenshot(path=str(out/'13-ar-choice.png'))
    xr.locator('#enter-ar').click()
    xr.wait_for_function("document.getElementById('wake-status').textContent.includes('did not start')")
    assert xr.evaluate('window.xrRequests')==1
    assert xr.locator('#dream').is_visible()
    assert xr.locator('#ready').is_hidden()
    xr.locator('#wake').click()
    xr.locator('#ready').wait_for()
    results['xr_denial_before_waking_simulation']=True
    xr.close()
    slow=browser.new_page(viewport={'width':390,'height':844},reduced_motion='reduce')
    cdp=slow.context.new_cdp_session(slow)
    cdp.send('Network.enable')
    slow.goto(url,wait_until='domcontentloaded')
    cdp.send('Network.emulateNetworkConditions',{'offline':False,'latency':80,'downloadThroughput':500000,'uploadThroughput':1000000})
    slow.locator('#accept').click()
    slow.locator('#begin').click()
    slow.wait_for_function("document.getElementById('load-status').textContent.includes('Loading')")
    assert slow.locator('#wake').is_hidden()
    slow.locator('#wake').wait_for(timeout=90000)
    results['slow_download_gates_wake']=True
    slow.close()
    browser.close()
print(json.dumps(results),flush=True)
