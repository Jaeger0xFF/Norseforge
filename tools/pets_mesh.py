# Builds the companion part list into triangles (same rules as the game's builder) and renders previews
import json,sys,numpy as np
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
from matplotlib.collections import PolyCollection
def Rx(a):c,s=np.cos(a),np.sin(a);return np.array([[1,0,0],[0,c,-s],[0,s,c]])
def Ry(a):c,s=np.cos(a),np.sin(a);return np.array([[c,0,s],[0,1,0],[-s,0,c]])
def Rz(a):c,s=np.cos(a),np.sin(a);return np.array([[c,-s,0],[s,c,0],[0,0,1]])
def M4(p,r,s):
  m=np.eye(4);m[:3,:3]=Rx(r[0])@Ry(r[1])@Rz(r[2])@np.diag(s);m[:3,3]=p;return m
def grid(f,nu,nv):  # f(u,v)->xyz, u around, v along
  P=[[f(i/nu,j/nv) for i in range(nu+1)] for j in range(nv+1)];T=[]
  for j in range(nv):
    for i in range(nu):
      a,b,c,d=P[j][i],P[j][i+1],P[j+1][i+1],P[j+1][i];T+=[(a,c,b),(a,d,c)]
  return T
def sphere(r,nu=16,nv=12): return grid(lambda u,v:np.array([r*np.sin(np.pi*v)*np.cos(2*np.pi*u),-r*np.cos(np.pi*v),r*np.sin(np.pi*v)*-np.sin(2*np.pi*u)]),nu,nv)
def capsule(r,l,nu=12):
  def f(u,v):
    a=2*np.pi*u
    if v<.4: t=v/.4*np.pi/2; y=-l/2-r*np.cos(t); rr=r*np.sin(t)
    elif v<.6: y=-l/2+l*(v-.4)/.2; rr=r
    else: t=(1-v)/.4*np.pi/2; y=l/2+r*np.cos(t); rr=r*np.sin(t)
    return np.array([rr*np.cos(a),y,-rr*np.sin(a)])
  return grid(f,nu,10)
def cyl(rt,rb,h,nu=12):
  T=grid(lambda u,v:np.array([(rb+(rt-rb)*v)*np.cos(2*np.pi*u),-h/2+h*v,-(rb+(rt-rb)*v)*np.sin(2*np.pi*u)]),nu,1)
  for i in range(nu):
    a,b=2*np.pi*i/nu,2*np.pi*(i+1)/nu
    T.append((np.array([0,h/2,0]),np.array([rt*np.cos(a),h/2,-rt*np.sin(a)]),np.array([rt*np.cos(b),h/2,-rt*np.sin(b)])))
    T.append((np.array([0,-h/2,0]),np.array([rb*np.cos(b),-h/2,-rb*np.sin(b)]),np.array([rb*np.cos(a),-h/2,-rb*np.sin(a)])))
  return T
def box(w,h,d):
  T=[];V=lambda x,y,z:np.array([x*w/2,y*h/2,z*d/2])
  for ax in range(3):
    for sg in(1,-1):
      q=[]
      for a,b in((-1,-1),(1,-1),(1,1),(-1,1)):
        v=[0,0,0];v[ax]=sg;v[(ax+1)%3]=a*sg;v[(ax+2)%3]=b;q.append(V(*v))
      T+=[(q[0],q[1],q[2]),(q[0],q[2],q[3])]
  return T
def torus(R,t,nu=20,nv=8):
  return grid(lambda u,v:np.array([(R+t*np.cos(2*np.pi*v))*np.cos(2*np.pi*u),(R+t*np.cos(2*np.pi*v))*np.sin(2*np.pi*u),t*np.sin(2*np.pi*v)]),nu,nv)
def poly(pts):
  P=[np.array([x,y,0.]) for x,y in pts];idx=list(range(len(P)));T=[]
  area=sum(P[i][0]*P[(i+1)%len(P)][1]-P[(i+1)%len(P)][0]*P[i][1] for i in range(len(P)))
  if area<0: idx=idx[::-1]
  def inside(p,a,b,c):
    d=lambda p1,p2,p3:(p1[0]-p3[0])*(p2[1]-p3[1])-(p2[0]-p3[0])*(p1[1]-p3[1])
    s1,s2,s3=d(p,a,b),d(p,b,c),d(p,c,a);return (s1>0 and s2>0 and s3>0)
  guard=0
  while len(idx)>3 and guard<500:
    guard+=1
    for k in range(len(idx)):
      i0,i1,i2=idx[k-1],idx[k],idx[(k+1)%len(idx)];a,b,c=P[i0],P[i1],P[i2]
      if (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])<=0: continue
      if any(inside(P[j],a,b,c) for j in idx if j not in(i0,i1,i2)): continue
      T.append((a,b,c));idx.pop(k);break
  T.append(tuple(P[i] for i in idx))
  return T+[(a,c,b) for a,b,c in T]
SH={'s':lambda a:sphere(a[0]),'c':lambda a:capsule(a[0],a[1]),'k':lambda a:cyl(0.0001,a[0],a[1],int(a[2]) if len(a)>2 else 12),'y':lambda a:cyl(*a[:3]),'b':lambda a:box(*a),'t':lambda a:torus(*a),'p':lambda a:poly(a)}
def build(spec,pose=None):
  W={'root':np.eye(4)};out=[];C=spec['col']
  for row in spec['parts']:
    nm,par,sh,args,p,r,s,col=row
    if pose and nm in pose: r=[r[i]+pose[nm][i] for i in range(3)]
    m=W[par]@M4(p,r,s); W[nm]=m
    if sh=='g': continue
    c=np.array([int(C[col][i:i+2],16)/255 for i in(1,3,5)])
    for t in SH[sh](args):
      q=np.array([(m@np.r_[v,1])[:3] for v in t]);out.append((q,c))
  return out
def draw(ax,T,title,yaw=.5,pitch=.15,lim=(-1.6,1.6,-.1,3.0)):
  R=Rx(pitch)@Ry(yaw);P=[];Cs=[];Z=[]
  for q,col in T:
    q=q@R.T;n=np.cross(q[1]-q[0],q[2]-q[0]);nn=np.linalg.norm(n)
    if nn==0 or n[2]<0: continue
    sh=.42+.58*max(0,(n/nn)@np.array([.3,.6,.75]));P.append(q[:,:2]);Cs.append(np.clip(col*sh,0,1));Z.append(q[:,2].mean())
  o=np.argsort(Z);ax.add_collection(PolyCollection([P[i] for i in o],facecolors=[Cs[i] for i in o],edgecolors='none'))
  ax.set_xlim(lim[0],lim[1]);ax.set_ylim(lim[2],lim[3]);ax.set_aspect('equal');ax.axis('off');ax.set_title(title,fontsize=9)
def ico(r,det):
  t=(1+5**.5)/2;V=[np.array(v,float) for v in[(-1,t,0),(1,t,0),(-1,-t,0),(1,-t,0),(0,-1,t),(0,1,t),(0,-1,-t),(0,1,-t),(t,0,-1),(t,0,1),(-t,0,-1),(-t,0,1)]]
  F=[(0,11,5),(0,5,1),(0,1,7),(0,7,10),(0,10,11),(1,5,9),(5,11,4),(11,10,2),(10,7,6),(7,1,8),(3,9,4),(3,4,2),(3,2,6),(3,6,8),(3,8,9),(4,9,5),(2,4,11),(6,2,10),(8,6,7),(9,8,1)]
  T=[tuple(V[i] for i in f) for f in F]
  for _ in range(det):
    N=[]
    for a,b,c in T:
      ab,bc,ca=(a+b)/2,(b+c)/2,(c+a)/2;N+=[(a,ab,ca),(b,bc,ab),(c,ca,bc),(ab,bc,ca)]
    T=N
  return [tuple(v/np.linalg.norm(v)*r for v in t) for t in T]
EYE={'eye','ir','w'}
SH.update({'s':lambda a,c='a':sphere(a[0],14,10) if c in EYE else ico(a[0],1 if a[0]>.15 else 0),'c':lambda a,c='a':capsule(a[0],a[1],6),'k':lambda a,c='a':cyl(0.0001,a[0],a[1],int(a[2]) if len(a)>2 else 5),'y':lambda a,c='a':cyl(a[0],a[1],a[2],6),'t':lambda a,c='a':torus(a[0],a[1],10,4)})
for kk in('b','p'):
  f=SH[kk];SH[kk]=(lambda f:lambda a,c='a':f(a))(f)
_build=build
def build(spec,pose=None):
  W={'root':np.eye(4)};out=[];C=spec['col']
  for row in spec['parts']:
    nm,par,sh,args,p,r,s,col=row
    if pose and nm in pose: r=[r[i]+pose[nm][i] for i in range(3)]
    m=W[par]@M4(p,r,s); W[nm]=m
    if sh=='g': continue
    c=np.array([int(C[col][i:i+2],16)/255 for i in(1,3,5)])
    for t in SH[sh](args,col):
      q=np.array([(m@np.r_[v,1])[:3] for v in t]);out.append((q,c))
  return out
