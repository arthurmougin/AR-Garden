// Local analytical mist and a finite sunlight shaft; no fullscreen raymarch.
import {lightingGLSL} from './lighting.js';
export const fogGLSL=`
${lightingGLSL}
uniform float uTime;
uniform float uFog;
vec2 circleInterval(vec2 o,vec2 d,float r){
 float a=dot(d,d),b=dot(o,d),c=dot(o,o)-r*r;
 if(a<1e-8)return c<=0.?vec2(0.,1.):vec2(1.,0.);
 float delta=b*b-a*c;if(delta<=0.)return vec2(1.,0.);
 float s=sqrt(delta);return vec2(max(0.,(-b-s)/a),min(1.,(-b+s)/a));
}
float fungusSector(vec2 p){
 // The mushroom forest occupies the southern/eastern quadrant of this model.
 return smoothstep(-8.,8.,p.x)*(1.-smoothstep(-29.,-19.,p.y));
}
vec3 fogLight(vec3 q,vec3 ray){
 float sun=apertureLight(q);
 if(sun>.008)sun*=mix(.78,1.,gardenShadow(q));
 float forward=pow(max(0.,dot(normalize(ray),uSunDirection)),4.);
 return mix(uFogShade*gardenShade(q),uFogLit,sun*(.65+.24*forward));
}
void accumulateFog(vec3 p, vec3 center, vec3 radii,float extinction,inout float total,inout vec3 light) {
 vec3 o=(cameraPosition-center)/radii,ray=p-cameraPosition,d=ray/radii;
 float a=dot(d,d);if(a<.0000001)return;
 float b=dot(o,d),c=dot(o,o)-1.,delta=b*b-a*c;if(delta<=0.)return;
 float s=sqrt(delta),lo=max(0.,(-b-s)/a),hi=min(1.,(-b+s)/a);if(hi<=lo)return;
 vec3 mid=o+d*(lo+hi)*.5;
 vec3 q=cameraPosition+ray*(lo+hi)*.5;
 float ripple=.87+.10*sin(q.x*.48+q.z*.29-uTime*.22)+.09*cos(q.z*.35-q.y*.7+uTime*.13);
 float tau=length(ray)*(hi-lo)*clamp(1.-dot(mid,mid),0.,1.)*max(.3,ripple)*extinction*(1.-fungusSector(q.xz));
 if(tau<.0002)return;
 light+=fogLight(q,ray)*tau;total+=tau;
}
void wallSample(vec3 q,vec3 ray,float weight,inout float total,inout vec3 light){
 float radial=length(q.xz);
 float h=q.y-gardenGround(q.xz);
 // Mist follows terrain height, including the back of the raised memorial hill.
 if(h<-.5||h>8.5)return;
 float edge=smoothstep(42.,54.,radial)*(1.-smoothstep(59.,62.,radial));
 float crawl=smoothstep(-.5,.1,h)*(1.-smoothstep(1.0,7.2,h));
 float shift=.78+.15*sin(q.x*.27+q.z*.19-uTime*.15)+.07*sin(q.z*.43-q.x*.11+uTime*.23);
 float entrance=1.-.94*(1.-smoothstep(2.0,10.0,abs(q.z)))*(1.-smoothstep(-57.,-48.,q.x));
 // Keep the dry region faint and peripheral; the mushroom sector is dry/clear.
 float dry=1.-.65*(1.-smoothstep(-15.,-5.,q.x))*smoothstep(15.,30.,q.z);
 float tau=edge*crawl*shift*entrance*dry*(1.-fungusSector(q.xz))*weight*.138;
 if(tau<.0002)return;
 light+=fogLight(q,ray)*tau;total+=tau;
}
void wallSegment(vec3 ray,float lo,float hi,inout float total,inout vec3 light){
 if(hi<=lo)return;
 float w=length(ray)*(hi-lo)*.5;
 wallSample(cameraPosition+ray*mix(lo,hi,.25),ray,w,total,light);
 wallSample(cameraPosition+ray*mix(lo,hi,.75),ray,w,total,light);
}
void wallMist(vec3 p,inout float total,inout vec3 light){
 if(min(p.y,cameraPosition.y)>22.)return;
 if(max(length(p.xz),length(cameraPosition.xz))<42.)return;
 vec3 ray=p-cameraPosition;
 vec2 outer=circleInterval(cameraPosition.xz,ray.xz,62.);
 if(outer.y<=outer.x)return;
 vec2 inner=circleInterval(cameraPosition.xz,ray.xz,42.);
 // At a tangent to the inner circle, the two shell segments meet at
 // the closest point of the ray. Keep the same quadrature on both
 // sides of that tangent: one unsplit interval would change the
 // sample locations abruptly and create a visible vertical seam.
 if(inner.y<=inner.x){
   float t=clamp(-dot(cameraPosition.xz,ray.xz)/max(dot(ray.xz,ray.xz),1e-8),outer.x,outer.y);
   inner=vec2(t);
 }
 wallSegment(ray,outer.x,min(outer.y,inner.x),total,light);
 wallSegment(ray,max(outer.x,inner.y),outer.y,total,light);
}
void beamSample(vec3 q,float len,vec3 ray,inout float tau,inout vec3 light){
 if(q.y>uAperture.x||q.y< -8.)return;
 float a=apertureLight(q);
 if(a<.001)return;
 float v=mix(.86,1.,gardenShadow(q));
 float phase=.66+.30*pow(max(0.,dot(normalize(ray),uSunDirection)),3.);
 float d=a*v*len*.0070*uBeam*uLightingMode;
 tau+=d;light+=uSunTint*(.85*phase)*d;
}
// Intersection of the view ray with an opening-based, expanding cone.
// Clip vertically first; the radius is linear in y over that finite interval.
vec2 coneInterval(vec3 p){
 vec3 ray=p-cameraPosition;
 float lo=0.,hi=1.;
 if(abs(ray.y)<1e-6){
   if(cameraPosition.y>uAperture.x||cameraPosition.y< -8.)return vec2(1.,0.);
 }else{
   float a=(-8.-cameraPosition.y)/ray.y,b=(uAperture.x-cameraPosition.y)/ray.y;
   lo=max(lo,min(a,b));hi=min(hi,max(a,b));if(hi<=lo)return vec2(1.,0.);
 }
 vec3 p0=cameraPosition+ray*lo,p1=cameraPosition+ray*hi;
 vec2 o=apertureProjection(p0),d=apertureProjection(p1)-o;
 float r=beamRadius(p0)+3.,dr=beamRadius(p1)-beamRadius(p0);
 float a=dot(d,d)-dr*dr,b=dot(o,d)-r*dr,c=dot(o,o)-r*r;
 float e=a+2.*b+c;
 vec2 t=vec2(0.,1.);
 if(abs(a)<1e-6){
   if(abs(b)<1e-6){if(c>0.)return vec2(1.,0.);}
   else {float root=-c/(2.*b);if(b>0.)t.y=min(t.y,root);else t.x=max(t.x,root);}
 }else{
   float delta=b*b-a*c;
   if(delta<=0.){if(c>0.)return vec2(1.,0.);}
   else{
     float s=sqrt(delta),t0=(-b-s)/a,t1=(-b+s)/a;
     float mn=min(t0,t1),mx=max(t0,t1);
     if(a>0.)t=vec2(max(0.,mn),min(1.,mx));
     else if(c<=0.&&e<=0.)t=vec2(0.,1.);
     else if(c>0.&&e>0.)return vec2(1.,0.);
     else if(c<=0.)t.y=clamp(mn,0.,1.);
     else t.x=clamp(mx,0.,1.);
   }
 }
 if(t.y<=t.x)return vec2(1.,0.);
 return vec2(mix(lo,hi,t.x),mix(lo,hi,t.y));
}
vec3 sunlightShaft(vec3 col,vec3 p){
 if(uBeam<.001)return col;
 vec3 ray=p-cameraPosition;
 vec2 seg=coneInterval(p);
 if(seg.y<=seg.x)return col;
 float len=length(ray)*(seg.y-seg.x)*.5;
 float tau=0.;vec3 light=vec3(0.);
 beamSample(cameraPosition+ray*mix(seg.x,seg.y,.25),len,ray,tau,light);
 beamSample(cameraPosition+ray*mix(seg.x,seg.y,.75),len,ray,tau,light);
 return mix(col,light/max(tau,.00001),1.-exp(-tau));
}
vec3 gardenMist(vec3 col,vec3 p) {
 float tau=0.;vec3 light=vec3(0.);
 if(uFog>.001){
   wallMist(p,tau,light);
   vec3 rayLo=min(cameraPosition,p),rayHi=max(cameraPosition,p);
   if(!(rayHi.x<0.||rayHi.z< -1.||rayHi.y< -8.||rayLo.x>61.||rayLo.z>61.||rayLo.y>12.)){
     float t=uTime*.10;vec3 drift=vec3(sin(t)*2.5,sin(t*.6)*.6,cos(t*.83)*2.2);
     accumulateFog(p,vec3(34.,1.1,36.)+drift,vec3(23.,7.,19.),.085,tau,light);
     accumulateFog(p,vec3(23.,-.2,23.)+drift*.75,vec3(17.,4.7,14.),.045,tau,light);
     accumulateFog(p,vec3(38.,5.8,13.)+drift*.42,vec3(13.,3.7,10.),.026,tau,light);
   }
   col=mix(col,light/max(tau,.00001),clamp(1.-exp(-tau*uFog),0.,.94));
 }
 return sunlightShaft(col,p);
}`;
