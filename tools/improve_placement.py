from pathlib import Path
p=Path(__file__).resolve().parents[1]
file=p/"src"/"portal.ts";s=file.read_text(encoding="utf-8").replace('new THREE.Vector3(-60, 0, 0)','new THREE.Vector3(-59.5, -1.809, 0)');file.write_text(s,encoding="utf-8")
file=p/"src"/"placement.ts";s=file.read_text(encoding="utf-8")
s=s.replace('  let source:XRHitTestSource|undefined;','  let source:XRHitTestSource|undefined;\n  let downSource:XRHitTestSource|undefined;\n  let downRaySpace:XRReferenceSpace|undefined;\n  let downSession:XRSession|undefined;\n  let rayPending=false, lastRayTime=0;\n  const lastRayPoint=new THREE.Vector3(1e6,1e6,1e6);')
s=s.replace('    const space=await session.requestReferenceSpace("viewer");','    downSession=session;\n    downRaySpace=await session.requestReferenceSpace(localFloor?"local-floor":"local");\n    const space=await session.requestReferenceSpace("viewer");')
s=s.replace('    const hit=frame.getHitTestResults(source)[0]?.getPose(reference);','''    // If the device supports arbitrary rays, sample the floor 10 cm in front of
    // the wall. This avoids requiring the user to aim at the exact intersection.
    const downHit=downSource && frame.getHitTestResults(downSource)[0]?.getPose(reference);
    if(downHit) {
      const downMatrix=new THREE.Matrix4().fromArray(Array.from(downHit.transform.matrix));
      const n=new THREE.Vector3().setFromMatrixColumn(downMatrix,1).normalize();
      const p=new THREE.Vector3().setFromMatrixPosition(downMatrix);
      if(n.dot(up)>.85 && p.y<viewer.y-.45 && p.y>viewer.y-3.5) {
        floorY=fromFloorSpace && Math.abs(p.y)<.22 ? 0 : p.y;
      }
    }
    const hit=frame.getHitTestResults(source)[0]?.getPose(reference);''')
s=s.replace('      hitPoint.setFromMatrixPosition(hitMatrix);','''      hitPoint.setFromMatrixPosition(hitMatrix);
      if(floorY===undefined && Math.abs(hitNormal.y)<.25 && downSession && downRaySpace
        && !rayPending && (performance.now()-lastRayTime>450)
        && lastRayPoint.distanceTo(hitPoint)>.15){
        const normal=hitNormal.clone(); normal.y=0;normal.normalize();
        const toViewer=viewer.clone().sub(hitPoint);toViewer.y=0;
        if(normal.dot(toViewer)<0)normal.negate();
        const origin=hitPoint.clone().addScaledVector(normal,.10);
        origin.y+=.10;
        lastRayPoint.copy(hitPoint);
        lastRayTime=performance.now();
        rayPending=true;
        const old=downSource;
        // An unsupported local-space ray is nonfatal: floor scan still works.
        void downSession.requestHitTestSource?.({
          space:downRaySpace,
          entityTypes:["plane"],
          offsetRay:new XRRay(
            {x:origin.x,y:origin.y,z:origin.z},
            {x:0,y:-1,z:0,w:0}
          ),
        }).then(next=>{
          if(downSession){downSource=next;old?.cancel();}
          else next.cancel();
        }).catch(()=>{}).finally(()=>{rayPending=false;});
      }''')
s=s.replace('    try {source?.cancel();} catch { /* session may already have ended */ }','''    try {source?.cancel();downSource?.cancel();} catch { /* session may already have ended */ }
    downSource=undefined;downRaySpace=undefined;downSession=undefined;
    rayPending=false;lastRayTime=0;lastRayPoint.set(1e6,1e6,1e6);''')
file.write_text(s,encoding="utf-8")
print("updated portal source entrance and arbitrary downward AR ray")
