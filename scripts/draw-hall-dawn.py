"""Draws frontend/src/hallScreen/dawn.webp, the 집회장 큰 화면's first background (DEC-186). Ours: no photo, no stock.

Needs numpy and Pillow: python3 scripts/draw-hall-dawn.py frontend/src/hallScreen/dawn.webp
"""
import sys
import numpy as np
from PIL import Image, ImageFilter
W,H=1920,1080
rng=np.random.default_rng(1231)
y,x=np.mgrid[0:H,0:W].astype(np.float32); u=x/W; v=y/H
def hexc(h): return np.array([int(h[i:i+2],16)/255 for i in (1,3,5)],np.float32)**2.2
def ramp(t,stops):
    ts=[s[0] for s in stops]; cs=np.array([hexc(s[1]) for s in stops])
    return np.stack([np.interp(t,ts,cs[:,k]) for k in range(3)],-1).astype(np.float32)
def smooth(t): t=np.clip(t,0,1); return t*t*(3-2*t)
def noise2(fx,fy,seed):
    r=np.random.default_rng(seed); g=r.random((fy+3,fx+3)).astype(np.float32)
    gx=u*fx; gy=v*fy; ix=gx.astype(int); iy=gy.astype(int); tx=smooth(gx-ix); ty=smooth(gy-iy)
    a=g[iy,ix]*(1-tx)+g[iy,ix+1]*tx; b=g[iy+1,ix]*(1-tx)+g[iy+1,ix+1]*tx
    return a*(1-ty)+b*ty
def fbm2(fx,fy,seed,o=6): return sum(noise2(fx*2**i,fy*2**i,seed+i)*.5**i for i in range(o))/sum(.5**i for i in range(o))
def fbm1(f,seed,o=8,rough=.5):
    t=np.arange(W)/W; out=np.zeros(W); 
    for i in range(o):
        r=np.random.default_rng(seed+i); g=r.random(int(f*2**i)+3); p=t*f*2**i; k=p.astype(int); s=smooth(p-k)
        out+=(g[k]*(1-s)+g[k+1]*s)*rough**i
    return out/sum(rough**i for i in range(o))
HZ=.865; SX=.5
# sky
sky=ramp(v/HZ,[(0,'#050a18'),(.32,'#0a142e'),(.56,'#182046'),(.72,'#372c57'),(.83,'#7d4562'),(.915,'#d8765a'),(.97,'#f8ad6c'),(1.0,'#ffdf9f')])
side=np.exp(-((u-SX)/.42)**2)[...,None]
cold=ramp(v/HZ,[(0,'#040814'),(.35,'#081127'),(.6,'#121b3b'),(.8,'#2b2a50'),(.93,'#6a4560'),(1.0,'#a5646a')])
img=cold*(1-side)+sky*side
# sun bloom
d=np.sqrt(((u-SX)*W/H)**2+(v-HZ+.012)**2)
img+=np.exp(-(d/.13)**1.3)[...,None]*hexc('#ffb066')*.75+np.exp(-(d/.035)**1.5)[...,None]*hexc('#fff0cf')*1.2
# rays
ang=np.arctan2(u-SX,(HZ+.02-v)+1e-4)
r1=np.random.default_rng(5); ray=np.zeros_like(u)
for a,w,s in zip(r1.uniform(-1.25,1.25,18),r1.uniform(.02,.09,18),r1.uniform(.3,1,18)): ray+=s*np.exp(-((ang-a)/w)**2)
img+=(ray*np.exp(-d/.30)*smooth(d/.08)*.062)[...,None]*hexc('#ffb988')*(v<HZ)[...,None]
# streaky clouds lit from below
c=fbm2(4,26,40); c=smooth((c-.52)/.2)
band=np.exp(-((v/HZ-.80)/.13)**2)
lit=ramp(v/HZ,[(0,'#1a2142'),(.5,'#3a3260'),(.7,'#b4627a'),(.86,'#ffab78'),(1,'#ffd59b')])
a=(c*band*.62*(.35+.65*np.exp(-((u-SX)/.36)**2)))[...,None]
img=img*(1-a)+lit*a
# stars
st=np.zeros((H,W),np.float32)
n=620; sx=rng.integers(2,W-2,n); sy=(rng.random(n)**1.6*H*.55).astype(int)+2; b=rng.random(n)**7
for X,Y,B in zip(sx,sy,b):
    st[Y,X]+=.12+B*1.0
    if B>.35:
        for dx,dy in((1,0),(-1,0),(0,1),(0,-1)): st[Y+dy,X+dx]+=B*.22
S=Image.fromarray((np.clip(st,0,1)*255).astype(np.uint8)); glow=np.asarray(S.filter(ImageFilter.GaussianBlur(3.2)),np.float32)/255
fade=np.clip(1-v/(HZ*.68),0,1)
img+=((st+glow*1.6)*fade)[...,None]*hexc('#dbe6ff')*.9
# ridges, far to near
def ridge(base,amp,f,seed,top,bot,mist,rim,vee=.0):
    global img
    h=base-amp*(fbm1(f,seed)-.5)*2-vee*np.abs(np.arange(W)/W-SX)**1.25
    dep=v-h[None,:]
    m=np.clip(dep*H,0,1)[...,None]
    t=np.clip(dep/.16,0,1)[...,None]
    near=np.exp(-((u-SX)/.30)**2)[...,None]
    top_c=hexc(top[0])*(1-near)+hexc(top[1])*near
    col=top_c*(1-smooth(t))+hexc(bot)*smooth(t)
    rm=np.exp(-np.clip(dep*H,0,None)/2.2)[...,None]*near*rim
    col=col+hexc('#ffc48a')*rm
    fog=fbm2(5,9,seed+90)[...,None]*mist*np.exp(-((dep-.10)/.055)**2)[...,None]*(.35+.65*near)
    col=col+hexc('#f0a487')*fog
    img=img*(1-m)+col*m
ridge(.862,.026,5,101,('#5b4164','#d98068'),'#a35f6a',.35,.30,.04)
ridge(.882,.036,4,205,('#36304f','#8a4d5e'),'#6a4159',.30,.22,.10)
ridge(.915,.042,3.4,318,('#1c2039','#47304a'),'#33283f',.20,.13,.17)
ridge(.958,.040,3,422,('#0d1426','#1d1c31'),'#0c1120',.07,.06,.20)
ridge(1.0,.034,3,530,('#050912','#0a0d1a'),'#04070e',.0,.02,.22)
# vignette + centre calm for text
vg=1-.42*np.clip(((u-.5)/.62)**2+((v-.48)/.75)**2,0,1.2); img*=vg[...,None]
img=np.clip(img,0,None); img=img/(1+img*.18)*1.12
out=np.clip(img,0,1)**(1/2.2)
g=rng.normal(0,1,(H,W)).astype(np.float32); out+= (g*.0085)[...,None]
Image.fromarray((np.clip(out,0,1)*255+.5).astype(np.uint8)).save(sys.argv[1], quality=90, method=6)
