'''Keep the far mushroom projection cards clear of the baked wooden shell.

The approved RGB/mask capture is unchanged. The card generator fits optical
depths, but some fitted cards cross the inner dome. That shows the clean dome
through the luminous caps as a dark triangle at different viewpoints.

Correct only the mushroom biome's angular rectangle, by uniformly scaling a
card about the approved projection anchor. This preserves its angular UV
mapping, all topology, capture resolution, and render call count.
'''
from pathlib import Path
import argparse
import hashlib
import json
import struct
import numpy as np

ROOT=Path(__file__).resolve().parents[1]
ASSETS=ROOT/'public/assets/portal-25d'
# Coordinates in the original 5120 x 5120 hemispherical capture; the left
# mushroom meadow is isolated from the central flowers, tree and dry biome.
REGION=(1330,2350,2050,2660)
CLEARANCE=.60
EPSILON=.005
ANCHOR=np.array(json.loads((ASSETS/'hybrid.json').read_text())['anchor'])
CLIP_X=json.loads((ASSETS/'metadata.json').read_text())['entrance'][0]+.505
VIEWS=[(0,0,0),(.185,-.07,0),(-.7,0,0),(-.7,0,.5),(-.7,0,-.5),
       (-1,.35,.6),(-1,-.35,-.6),(-1.5,.75,1.),(-1.5,-.75,-1.)]


def read_geometry(name):
    data=(ASSETS/name).read_bytes()
    nv,ni=struct.unpack_from('<II',data)
    assert len(data)==8+nv*12+ni*4
    vertices=np.frombuffer(data,dtype='<f4',count=nv*3,offset=8).reshape(-1,3)
    indices=np.frombuffer(data,dtype='<u4',count=ni,offset=8+nv*12).reshape(-1,3)
    return data,vertices,indices


def project(points):
    d=points-ANCHOR
    r=np.linalg.norm(d,axis=-1)
    return np.stack(((np.arctan2(d[...,2],d[...,0])/np.pi+.5)*5120,
                    (.5-np.arcsin(d[...,1]/r)/np.pi)*5120),axis=-1)


def sample_card(corners,n=12):
    # Sample both actual triangles including their edges. Never fit a new
    # curved surface, which could change the projected textures.
    return np.vstack([(1-u-v)*corners[0]+u*corners[i]+v*corners[i+1]
                      for i in [1,2] for u in np.linspace(0,1,n+1)
                      for v in np.linspace(0,1,n+1) if u+v<=1.00000001])


def nearest_dome(tris,origin,rays):
    out=np.full(len(rays),np.inf)
    for tri in tris:
        e1=tri[1]-tri[0];e2=tri[2]-tri[0]
        h=np.cross(rays,e2);det=h@e1
        inv=np.divide(1.,det,out=np.zeros_like(det),where=abs(det)>1e-10)
        s=origin-tri[0];u=(h@s)*inv;q=np.cross(s,e1)
        v=(rays@q)*inv;d=(e2@q)*inv
        # The real shader clips the shell on the viewer's side of the door.
        good=(abs(det)>1e-10)&(u>=-1e-7)&(v>=-1e-7)&(u+v<=1.0000001)&(d>0)&(d<out)
        good &= (origin[0]+rays[:,0]*d>=CLIP_X)
        out[good]=d[good]
    return out


def run(write=False):
    data,vertices,indices=read_geometry('hybrid-objects.bin')
    _,dome_vertices,dome_indices=read_geometry('hybrid-dome.bin')
    assert len(vertices)%4==0 and len(indices)==len(vertices)//2
    cards=vertices.astype('f8').reshape(-1,4,3)
    # Verify the original four-vertex/two-triangle card layout.
    expected=np.arange(len(cards))[:,None]*4+np.array([0,1,2,0,2,3])
    assert np.array_equal(indices.reshape(-1,6),expected)
    # The luminous cap straddles fitted cards 996/997 at capture x=1728.
    # Their different depths can expose a one-pixel seam off the anchor.
    # Extend card 997's left edge by two source texels along its own plane,
    # retaining the original angular color sampling and silhouette mask.
    seam_card=997
    uv=project(cards)
    seam_changed=False
    if uv[seam_card,:,0].min()>1726.05:
        assert 1727.9<uv[seam_card,:,0].min()<1728.1
        assert write,'Luminous cap lacks its two-texel seam overlap'
        c=cards[seam_card]
        normal=np.cross(c[1]-c[0],c[2]-c[0])
        distance=normal@(c[0]-ANCHOR)
        for k in (0,3):
            lon=(1726/5120-.5)*np.pi
            lat=(.5-uv[seam_card,k,1]/5120)*np.pi
            ray=np.array([np.cos(lat)*np.cos(lon),np.sin(lat),np.cos(lat)*np.sin(lon)])
            c[k]=ANCHOR+ray*(distance/(normal@ray))
        seam_changed=True
        print('CAP SEAM: two-source-texel overlap',flush=True)
    uv=project(cards);lo=uv.min(1);hi=uv.max(1)
    x0,y0,x1,y1=REGION
    ids=np.where((lo[:,0]<x1)&(hi[:,0]>x0)&(lo[:,1]<y1)&(hi[:,1]>y0))[0]
    dome=dome_vertices[dome_indices].astype('f8')
    dome_uv=project(dome);dl=dome_uv.min(1);dh=dome_uv.max(1)
    corrections=[]
    def candidates(i):
        low,high=lo[i],hi[i]
        # Include adjacent shell triangles for the doorway viewpoint range.
        sel=(dl[:,0]<=high[0]+24)&(dh[:,0]>=low[0]-24)&(dl[:,1]<=high[1]+24)&(dh[:,1]>=low[1]-24)
        return dome[sel]
    for i in ids:
        points=sample_card(cards[i]);delta=points-ANCHOR
        distance=np.linalg.norm(delta,axis=1)
        hit=nearest_dome(candidates(i),ANCHOR,delta/distance[:,None])
        clearance=float(np.min(hit-distance))
        if clearance<CLEARANCE-.003:
            scale=float(min(1.,np.min((hit-CLEARANCE-EPSILON)/distance)))
            assert .97<scale<=1.,(i,scale)
            corrections.append((int(i),clearance,float(np.max(distance)*(1-scale))))
            if write:
                cards[i]=ANCHOR+(cards[i]-ANCHOR)*scale
    print('MUSHROOM CARDS',len(ids),'unsafe',len(corrections),flush=True)
    print('CARDS NEEDING CORRECTION',json.dumps(corrections),flush=True)
    if write and (corrections or seam_changed):
        updated=cards.reshape(-1,3).astype('<f4')
        new_uv=project(updated.reshape(-1,4,3))
        assert np.max(np.abs(new_uv-uv))<.002
        # Preserve every byte except the selected vertex positions.
        keep=np.ones(len(cards),bool);keep[[i for i,*_ in corrections]+([seam_card] if seam_changed else [])]=False
        assert np.array_equal(updated.reshape(-1,4,3)[keep],vertices.reshape(-1,4,3)[keep])
        new_data=data[:8]+updated.tobytes()+data[8+len(vertices)*12:]
        assert len(new_data)==len(data)
        assert new_data[-len(indices)*12:]==data[-len(indices)*12:]
        (ASSETS/'hybrid-objects.bin').write_bytes(new_data)
        print('SHA256 before',hashlib.sha256(data).hexdigest(),'after',hashlib.sha256(new_data).hexdigest(),flush=True)
        cards=updated.astype('f8').reshape(-1,4,3)
    if not write:
        assert not corrections,'Mushroom card/dome clearance regression'
    # Test against the actual clipped dome from flat and off-axis AR viewpoints.
    worst=float('inf')
    for offset in VIEWS:
        minimum=float('inf')
        origin=ANCHOR+offset
        for i in ids:
            points=sample_card(cards[i],n=8);delta=points-origin
            distance=np.linalg.norm(delta,axis=1)
            hit=nearest_dome(candidates(i),origin,delta/distance[:,None])
            minimum=min(minimum,float(np.min(hit-distance)))
        print('VIEW',offset,'clearance',round(minimum,4),flush=True)
        worst=min(worst,minimum)
    assert worst>.40,('Insufficient clearance under viewpoint change',worst)
    print('MUSHROOM DOME CLEARANCE PASS',round(worst,4),'m; unchanged topology and projected texture',flush=True)

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--write',action='store_true',help='Repair and verify; default verifies without writing')
    run(parser.parse_args().write)
