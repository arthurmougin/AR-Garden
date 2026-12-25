from pathlib import Path
src=Path(__file__).resolve().parents[1]/"src"/"createScene.ts"
s=src.read_text(encoding="utf-8")
start=s.index('    const drawPreview = () => {')
end=s.index('    function rayHitsDoor(',start)
s=s[:start]+'''    // Flat-screen experience: approach, cross the doorway, and look around.
    // This state never runs in immersive AR, where the actual camera remains tracked.
    type ScreenTourPhase="door"|"approach"|"inside";
    let screenPhase:ScreenTourPhase="door";
    let approachStart=0;
    let approachFrom=new THREE.Vector3();
    let approachTo=new THREE.Vector3();
    let approachQuaternion=new THREE.Quaternion();
    const approachDuration=2800;
    let cameraYaw=0,cameraPitch=0;
    const drag={active:false,id:-1,x:0,y:0};
    const canvas=renderer.domElement;
    const drawPreview = (time=performance.now()) => {
      if(renderer.xr.isPresenting)return;
      if(screenPhase==="door"){
        room.draw();
        screenPortal.render(renderer,camera,time);
        if(screenPortal.isOpening){
          requestAnimationFrame(drawPreview);
          return;
        }
        if(screenPortal.isOpen){
          screenPhase="approach";
          approachStart=time;
          approachFrom.copy(camera.position);
          room.door.updateWorldMatrix(true,false);
          approachTo.copy(room.door.localToWorld(new THREE.Vector3(0,1.58,-1.15)));
          approachQuaternion.setFromEuler(new THREE.Euler(0,0,0,"YXZ"));
          window.dispatchEvent(new Event("garden:screen-approaching"));
          requestAnimationFrame(drawPreview);
        }
        return;
      }
      if(screenPhase==="approach"){
        const t=Math.max(0,Math.min(1,(time-approachStart)/approachDuration));
        const eased=t*t*(3-2*t);
        camera.position.copy(approachFrom).lerp(approachTo,eased);
        camera.quaternion.slerp(approachQuaternion,eased);
        // Keep the doorway mask until the eye has crossed the threshold.
        const positionInDoor=room.door.worldToLocal(camera.position.clone());
        if(positionInDoor.z>0){
          room.draw();
          screenPortal.render(renderer,camera,time);
        } else {
          screenPortal.renderInside(renderer,camera);
        }
        if(t<1){
          requestAnimationFrame(drawPreview);
        } else {
          screenPhase="inside";
          cameraYaw=0;cameraPitch=0;
          camera.rotation.set(0,0,0,"YXZ");
          window.dispatchEvent(new Event("garden:screen-exploring"));
          screenPortal.renderInside(renderer,camera);
        }
        return;
      }
      screenPortal.renderInside(renderer,camera);
    };
    const resetScreenCamera=()=>{
      drag.active=false;
      screenPhase="door";
      camera.position.set(0,1.47,4.5);
      camera.lookAt(0,1.18,0);
      camera.fov=43;camera.updateProjectionMatrix();
      window.dispatchEvent(new Event("garden:screen-tour-ended"));
    };
    const startScreen = () => {
      resetScreenCamera();
      screenPortal.close();room.reset();room.place();
      drawPreview();
    };
    const resetScreen = startScreen;
    const openScreenDoor = () => {
      if(screenPhase!=="door")return false;
      const started=screenPortal.open();
      if(started)drawPreview();
      return started;
    };
    const exitScreenTour=()=>{startScreen();};
    function turnCamera(dx:number,dy:number){
      cameraYaw-=dx*.0032;
      cameraPitch=THREE.MathUtils.clamp(cameraPitch-dy*.0032,-Math.PI/2+.04,Math.PI/2-.04);
      camera.rotation.set(cameraPitch,cameraYaw,0,"YXZ");
      drawPreview();
    }
    canvas.addEventListener("pointerdown",e=>{
      if(screenPhase!=="inside"||renderer.xr.isPresenting)return;
      drag.active=true;drag.id=e.pointerId;drag.x=e.clientX;drag.y=e.clientY;
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener("pointermove",e=>{
      if(!drag.active||drag.id!==e.pointerId||screenPhase!=="inside")return;
      const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
      drag.x=e.clientX;drag.y=e.clientY;
      turnCamera(dx,dy);
    });
    const finishDrag=(e:PointerEvent)=>{
      if(drag.id!==e.pointerId)return;
      drag.active=false;drag.id=-1;
      if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);
    };
    canvas.addEventListener("pointerup",finishDrag);
    canvas.addEventListener("pointercancel",finishDrag);
    canvas.addEventListener("lostpointercapture",()=>{drag.active=false;drag.id=-1;});
    window.addEventListener("keydown",e=>{
      if(screenPhase!=="inside"||renderer.xr.isPresenting||e.altKey||e.ctrlKey||e.metaKey)return;
      if(e.key==="ArrowLeft")turnCamera(-24,0);
      else if(e.key==="ArrowRight")turnCamera(24,0);
      else if(e.key==="ArrowUp")turnCamera(0,-24);
      else if(e.key==="ArrowDown")turnCamera(0,24);
      else return;
      e.preventDefault();
    });
''' + s[end:]
s=s.replace('      if(renderer.xr.isPresenting||!room.placed)return;','      if(renderer.xr.isPresenting||!room.placed||screenPhase!=="door")return;')
s=s.replace('      placeScreenDoor:room.place, resetScreenDoor:resetScreen, openScreenDoor,','      placeScreenDoor:room.place, resetScreenDoor:resetScreen, openScreenDoor,exitScreenTour,')
src.write_text(s,encoding="utf-8")
print("updated",src)
