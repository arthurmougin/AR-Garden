import assert from "node:assert/strict";
import {XRShareFocus} from "../src/xrShareFocus.ts";
import {shareQuarterTurns} from "../src/shareOrientation.ts";
import {XRTrackingRecovery} from "../src/xrTrackingRecovery.ts";
import * as THREE from "three";
const f=new XRShareFocus(),r=new XRTrackingRecovery();
assert.equal(f.obscured(0,"hidden"),false);
f.begin();r.update(100,true,true,true);
for(const t of [200,900,4500])assert.equal(r.update(t,f.obscured(t,"visible-blurred"),true,false).state,"tracking");
f.finish(4600,"hidden");assert.equal(f.obscured(16000,"hidden"),true);
assert.equal(f.obscured(16100,"visible"),false);
assert.equal(r.update(16100,true,true,true).state,"tracking");
assert.equal(f.obscured(16200,"hidden"),false);
assert.equal(r.update(16200,false,true,false).state,"tracking");
assert.equal(r.update(16700,false,true,false).state,"lost");
f.reset();f.begin();f.finish(50,"visible");
assert.equal(f.obscured(100,"hidden"),true);
assert.equal(f.obscured(3000,"visible"),false);
assert.equal(f.obscured(3010,"hidden"),false);
assert.equal(f.obscured(4000,"hidden"),false);
const matrix=rad=>new THREE.Matrix4().makeRotationZ(rad).elements;
assert.equal(Math.abs(shareQuarterTurns(matrix(0))),0);
assert.equal(shareQuarterTurns(matrix(Math.PI/2)),-1);
assert.equal(shareQuarterTurns(matrix(-Math.PI/2)),1);
assert.equal(Math.abs(shareQuarterTurns(matrix(Math.PI))),2);
assert.equal(Math.abs(shareQuarterTurns(matrix(.4))),0);
assert.equal(shareQuarterTurns(new THREE.Matrix4().makeRotationX(Math.PI/2).elements),0);
console.log("PASS: native share focus, delayed return, genuine tracking loss, portrait/landscape/upside-down camera orientation.");

import {XRPortalCompositor} from "../src/xrPortalCompositor.ts";
const lens=new THREE.PerspectiveCamera(60,1080/1920,.025,400);
const view={projectionMatrix:lens.projectionMatrix.elements,transform:{matrix:new THREE.Matrix4().makeTranslation(1,2,3).elements}};
const fakeFrame={getViewerPose:()=>({views:[view]}),session:{renderState:{baseLayer:{getViewport:()=>({width:1080,height:1920})}}}};
let active=null,alpha=.25,clear=new THREE.Color(0x123456),copies=0;
const mock={
 xr:{enabled:true},autoClear:false,
 getDrawingBufferSize:v=>v.set(1080,1920),getRenderTarget:()=>active,setRenderTarget:t=>{active=t},
 getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,getClearAlpha:()=>alpha,getClearColor:v=>v.copy(clear),
 setClearColor:(c,a)=>{clear.set(c);alpha=a},getViewport:v=>v.set(0,0,1080,1920),getScissor:v=>v.set(0,0,1080,1920),
 getScissorTest:()=>false,setViewport:()=>{},setScissor:()=>{},setScissorTest:()=>{},
 getContext:()=>({STENCIL_BITS:0x0d57,getParameter:()=>8}),
 render(){assert.equal(active,null);assert.equal(this.xr.enabled,true);assert.equal(alpha,0);copies++;}
};
const compositor=new XRPortalCompositor(mock);
assert.equal(compositor.render(fakeFrame,{},lens,cam=>{
 assert.equal(mock.xr.enabled,false);assert.equal(active.stencilBuffer,true);assert.equal(alpha,0);
 assert.deepEqual(cam.position.toArray(),[1,2,3]);assert.equal(active.width,576);assert.equal(active.height,1024);
 assert.deepEqual(cam.projectionMatrix.elements,lens.projectionMatrix.elements);
}),true);
assert.equal(copies,1);assert.equal(mock.autoClear,false);assert.equal(alpha,.25);assert.equal(mock.xr.enabled,true);assert.equal(active,null);
assert.equal(compositor.stats.stencilBits,8);
assert.throws(()=>compositor.render(fakeFrame,{},lens,()=>{throw Error("test");}),/test/);
assert.equal(mock.xr.enabled,true);assert.equal(active,null);assert.equal(alpha,.25);assert.equal(copies,1);
assert.equal(compositor.render({getViewerPose:()=>({views:[]})},{},lens,()=>assert.fail()),false);
compositor.release();assert.equal(compositor.stats.width,0);
console.log("PASS: isolated monoscopic portal target, stencil attachment, transparent copy, and renderer restoration.");
