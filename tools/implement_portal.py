from pathlib import Path
p=Path(__file__).resolve().parents[1]
src=p/"src"/"createScene.ts"
s=src.read_text(encoding="utf-8")
s=s.replace('import { makePlacementRoom, makeARPlacement } from "./placement";','import { makePlacementRoom, makeARPlacement } from "./placement";\nimport { makePortal } from "./portal";')
s=s.replace('    const placementAR = makeARPlacement(assets.door,xrScene);','    const placementAR = makeARPlacement(assets.door,xrScene);\n    const screenPortal = makePortal(assets, room.door);\n    const arPortal = makePortal(assets, placementAR.door);\n    const drawPreview = () => {\n      if(renderer.xr.isPresenting)return;\n      room.draw();\n      screenPortal.render(renderer,camera,performance.now());\n      if(screenPortal.isOpening) requestAnimationFrame(drawPreview);\n    };\n    const startScreen = () => {screenPortal.close();room.reset();room.place();drawPreview();};\n    const resetScreen = () => {screenPortal.close();room.reset();room.place();drawPreview();};\n    const openScreenDoor = () => {const started=screenPortal.open();if(started)drawPreview();return started;};\n    // Touching the displayed door opens it; the button remains an accessible alternative.\n    renderer.domElement.addEventListener("pointerup",e=>{\n      if(renderer.xr.isPresenting||!room.placed)return;\n      const rect=renderer.domElement.getBoundingClientRect();\n      const pointer=new THREE.Vector2((e.clientX-rect.left)/rect.width*2-1,-((e.clientY-rect.top)/rect.height)*2+1);\n      const ray=new THREE.Raycaster();ray.setFromCamera(pointer,camera);\n      room.door.updateMatrixWorld(true);\n      const inverse=room.door.matrixWorld.clone().invert();\n      const origin=ray.ray.origin.clone().applyMatrix4(inverse);\n      const direction=ray.ray.direction.clone().transformDirection(inverse);\n      if(Math.abs(direction.z)<1e-5)return;\n      const t=-origin.z/direction.z;\n      const hit=origin.addScaledVector(direction,t);\n      if(t>0&&Math.abs(hit.x)<.56&&hit.y>0&&hit.y<2.12)openScreenDoor();\n    });')
s=s.replace('    room.door.visible=true;\n    await renderer.compileAsync(room.scene,camera);\n    room.door.visible=false;\n    room.draw();','    room.door.visible=true;\n    await renderer.compileAsync(room.scene,camera);\n    room.door.visible=false;\n    drawPreview();')
s=s.replace('      room.draw();','      drawPreview();',1) if False else s
s=s.replace('      room.draw();\n    });','      drawPreview();\n    });')
s=s.replace('        const select = () => { if(session===granted)placementAR.place(); };','        const select = () => {\n          if(session!==granted)return;\n          if(placementAR.isPlaced){arPortal.open();return;}\n          placementAR.place();\n        };')
s=s.replace('          renderer.render(xrScene,xrCamera);','          renderer.render(xrScene,xrCamera);\n          arPortal.render(renderer,xrCamera,_time);')
s=s.replace('          placementAR.dispose();','          arPortal.close();\n          placementAR.dispose();')
s=s.replace('    return {renderer, scene:room.scene, camera, assets, drawPreview:room.draw,\n      startScreenPlacement:room.reset, suspendScreenPlacement:room.suspend,\n      placeScreenDoor:room.place, resetScreenDoor:room.reset,\n      enterAR, activateARPlacement:placementAR.activate, placeARDoor:placementAR.place,\n      resetARDoor:placementAR.reset, exitAR: () => session?.end()};','    return {renderer, scene:room.scene, camera, assets, drawPreview,\n      startScreenPlacement:startScreen, suspendScreenPlacement:room.suspend,\n      placeScreenDoor:room.place, resetScreenDoor:resetScreen, openScreenDoor,\n      enterAR, activateARPlacement:placementAR.activate, placeARDoor:placementAR.place,\n      openARDoor:arPortal.open, resetARDoor:() => {arPortal.close();placementAR.reset();},\n      exitAR: () => session?.end()};')
src.write_text(s,encoding="utf-8")
src=p/"src"/"placement.ts";s=src.read_text(encoding="utf-8")
s=s.replace('  return {init,activate,update,place,reset,dispose,hint,door};','  return {init,activate,update,place,reset,dispose,hint,door,get isPlaced(){return placed;}};')
src.write_text(s,encoding="utf-8")
src=p/"src"/"main.ts";s=src.read_text(encoding="utf-8")
s=s.replace('state==="placed"?"Door placed.":"Choose a spot on the wall."','state==="placed"?"A doorway awaits.":"Choose a spot on the wall."')
s=s.replace('state==="placed"?"Reposition the door if needed.":"Click or tap the wall to move the golden outline."','state==="placed"?"Tap the door to open it.":"Choose a spot for the doorway."')
s=s.replace('state==="placed"?"Reposition":"Place door"','state==="placed"?"Open door":"Place door"')
s=s.replace('placed:["Door placed.","Reposition the door if needed."],','placed:["A doorway awaits.","Tap the door to open it."],')
s=s.replace('if(screenState==="placed")garden?.resetScreenDoor();else garden?.placeScreenDoor();','if(screenState==="placed")garden?.openScreenDoor();else garden?.placeScreenDoor();')
s=s.replace('if(xrState==="placed")garden?.resetARDoor();else garden?.placeARDoor();','if(xrState==="placed")garden?.openARDoor();else garden?.placeARDoor();')
s += '''
window.addEventListener("garden:door-opening",()=>{
  byId("ready-title").textContent="The garden is opening…";
  byId("entry-status").textContent="A window into another world.";
  button("place-screen").hidden=true;
  button("place-ar").hidden=true;
});
window.addEventListener("garden:door-opened",()=>{
  byId("ready-title").textContent="Garden of Sanctuary";
  byId("entry-status").textContent="Look through the doorway.";
});
'''
s=s.replace('  garden?.startScreenPlacement();\n  drawVisibleRoom();','  garden?.startScreenPlacement();\n  button("place-screen").hidden=false;\n  button("place-ar").hidden=false;\n  drawVisibleRoom();')
s=s.replace('  garden.startScreenPlacement();drawVisibleRoom();','  garden.startScreenPlacement();button("place-screen").hidden=false;drawVisibleRoom();')
src.write_text(s,encoding="utf-8")
print("patched",src)
