"""Clip facts of Rynn's attacks and blocks: python clipfacts.py (reads the unpacked game files, writes pipeline/tmp/clips)."""
import sys,pathlib,math,json
sys.path[:0]=['pipeline/exporter','pipeline/validator']
import srsc, characters as C
from cab_extract import GameFiles
from gltf_writer import Glb
g=GameFiles('Drakan/DRAKAN.mdx','pipeline/tmp/game'); pool=srsc.DatabasePool(g)
hit=None
for n in g.names():
    if n.endswith('.db'):
        db=pool.get(n[:-3])
        try: cs=db.classes()
        except Exception: continue
        for c in cs.values():
            if c.rfl==9 and c.name=='Rynn' and 'OneHand RM1' in c.fields: hit=hit or (db,c)
db,cls=hit; print(db.path,cls.name)
names=[k for k in cls.fields if k.startswith(('OneHand','TwoHand','Strafe Attack','Roll L At','Roll R At','Special Attack')) or k in('Block','Crouched Block','Unsheathe','Sheathe','Combat Idle OneHand','Combat Idle TwoHand','Ready','180 Turn')]
mdb,mid=db.follow(cls.model); 
ch=[]; J=C.read_skeleton(mdb,mid,ch)
idx={j[0].lower():i for i,j in enumerate(J)}
def pose(clip,t):
    W=[]
    for i,(nm,parent,_,piv,_) in enumerate(J):
        tr=clip['tracks'][i]; k=max([x for x in range(len(tr)) if tr[x][0]<=t+1e-6] or [0]); a=tr[k]; b=tr[min(k+1,len(tr)-1)]
        f=0 if b[0]<=a[0] else min(1,(t-a[0])/(b[0]-a[0])); m=[a[1][q]*(1-f)+b[1][q]*f for q in range(12)]
        if parent>=0:
            p=W[parent]; R=[sum(m[r*3+q]*p[q*3+c] for q in range(3)) for r in range(3) for c in range(3)]
            T=[sum(m[9+q]*p[q*3+c] for q in range(3))+p[9+c] for c in range(3)]; m=R+T
        W.append(m)
    return W
def pt(W,i,v=None):
    v=v or J[i][3]; m=W[i]; return [sum(v[q]*m[q*3+c] for q in range(3))+m[9+c] for c in range(3)]
rw=cls.fields['Right Weapon Channel']; names_j=[j[0] for j in J]; print(names_j, 'weapon joint',rw)
hand=17
for n in names:
    ref=cls.fields[n]; clip=C.read_clip(*db.follow(ref)) if isinstance(ref,tuple) and ref!=(0,0) else None
    if not clip: print(n,'none'); continue
    d=clip['duration']; N=12; rows=[]
    for i in range(N+1):
        W=pose(clip,d*i/N); r=pt(W,0); h=pt(W,rw); lf=pt(W,30); rf=pt(W,24)
        rows.append((r,h,lf,rf))
    r0,r1=rows[0][0],rows[-1][0]; m=lambda v:round(v*4,2)
    print('%-22s %-16s %.2fs %s keys=%d root travel x%5.2f z%5.2f | feet L %.2f R %.2f | hand(x,y,z) %s'%(n,clip['name'],d,'loop' if clip['loop'] else 'once',max(len(t) for t in clip['tracks']),m(r1[0]-r0[0]),m(r1[2]-r0[2]),
      max(m(math.dist(a[2],rows[0][2])) for a in rows),max(m(math.dist(a[3],rows[0][3])) for a in rows),' '.join('%.1f,%.1f,%.1f'%tuple(4*c for c in a[1]) for a in rows[::2])))
