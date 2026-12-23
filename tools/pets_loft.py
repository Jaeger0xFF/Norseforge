# One-piece low-poly animals: tubes lofted through rings along the spine, neck, head, legs and tail,
# with every vertex tied to a bone, so the body bends at its joints like one skin.
# The animals face +Z and stand on y=0; sizes are in hero units (the KayKit hero is about 2.5 tall).
import json,math,random
import numpy as np

class Animal:
  def __init__(s,cols,seed=1):
    s.V=[];s.VB=[];s.F=[];s.FC=[];s.bones=[];s.bw={};s.cols=cols;s.extras=[];s.rng=random.Random(seed);s.mouth=[0,0,.3]
  def bone(s,name,parent,p):
    s.bones.append([name,parent,[round(x,4) for x in p]]);s.bw[name]=np.array(p,float)
  def _v(s,p,b):  # b: (bone, bone2, w2)
    s.V.append([round(float(x),4) for x in p]);s.VB.append(b);return len(s.V)-1
  def _f(s,a,b,c,col,center):
    P=[np.array(s.V[i]) for i in(a,b,c)];n=np.cross(P[1]-P[0],P[2]-P[0])
    if np.dot(n,(P[0]+P[1]+P[2])/3-center)<0: b,c=c,b
    s.F.append([a,b,c]);s.FC.append(col)
  def tube(s,nodes,sides=7,sub=2,col='a',caps=(True,True),jit=.07,colf=None,twist=0):
    # nodes: (pos, (rx,ry), bone, bone2, w2); rings are interpolated (Catmull-Rom) between nodes
    P=[np.array(n[0],float) for n in nodes];R=[np.array(n[1],float) for n in nodes]
    def cr(i,t,A):
      p0=A[max(0,i-1)];p1=A[i];p2=A[min(len(A)-1,i+1)];p3=A[min(len(A)-1,i+2)]
      return .5*((2*p1)+(-p0+p2)*t+(2*p0-5*p1+4*p2-p3)*t*t+(-p0+3*p1-3*p2+p3)*t*t*t)
    rings=[]
    for i in range(len(nodes)-1):
      for k in range(sub):
        t=k/sub;rings.append((cr(i,t,P),cr(i,t,R),nodes[i] if t<.5 else nodes[i+1],t,i))
    rings.append((P[-1],R[-1],nodes[-1],0,len(nodes)-1))
    idx=[];prev_up=None
    for j,(c,r,nd,t,i) in enumerate(rings):
      a=rings[max(0,j-1)][0];b=rings[min(len(rings)-1,j+1)][0];tg=b-a;tg/=np.linalg.norm(tg)+1e-9
      up=np.array([0,1,0.]) if abs(tg[1])<.85 else np.array([0,0,1.])
      sd=np.cross(up,tg);sd/=np.linalg.norm(sd);up2=np.cross(tg,sd)
      # bone weights: blend toward the next node's bone near joints
      n0=nodes[i];n1=nodes[min(len(nodes)-1,i+1)]
      if n0[3] and t==0: bw=(n0[2],n0[3],n0[4])
      elif t>0 and n0[2]!=n1[2]: bw=(n0[2],n1[2],t)
      else: bw=(nd[2],nd[3],nd[4]) if nd[3] else (nd[2],None,0)
      ring=[]
      for q in range(sides):
        ang=2*math.pi*q/sides+twist+(.5*math.pi/sides if j%2 else 0)
        f=1+s.rng.uniform(-jit,jit)
        ring.append(s._v(c+sd*math.cos(ang)*r[0]*f+up2*math.sin(ang)*r[1]*f,bw))
      idx.append((ring,c,tg,bw))
    for j in range(len(idx)-1):
      A,ca,_,_=idx[j];B,cb,_,_=idx[j+1];cen=(ca+cb)/2
      for q in range(sides):
        a,b,c_,d=A[q],A[(q+1)%sides],B[(q+1)%sides],B[q]
        for tri in((a,b,c_),(a,c_,d)):
          cl=colf(np.mean([s.V[v] for v in tri],0),j/(len(idx)-1),tri) if colf else col
          s._f(*tri,cl,cen)
    for e,(on) in enumerate(caps):
      if not on: continue
      ring,c,tg,bw=idx[0] if e==0 else idx[-1];tip=c-tg*np.mean(R[0 if e==0 else -1])*.6 if e==0 else c+tg*np.mean(R[-1])*.6
      ti=s._v(tip,bw)
      for q in range(sides):
        tri=(ring[q],ring[(q+1)%sides],ti)
        cl=colf(np.mean([s.V[v] for v in tri],0),0 if e==0 else 1,tri) if colf else col
        s._f(*tri,cl,c)
  def flat(s,pts,bone,col,two=True):  # a flat polygon (wing membrane), fan from its first point
    ids=[s._v(p,(bone,None,0)) for p in pts]
    for q in range(1,len(pts)-1):
      s.F.append([ids[0],ids[q],ids[q+1]]);s.FC.append(col)
      if two: s.F.append([ids[0],ids[q+1],ids[q]]);s.FC.append(col)
  def extra(s,bone,shape,args,p,col): s.extras.append([bone,shape,args,[round(x,4) for x in p],col])
  def out(s,sc=1):
    names=[b[0] for b in s.bones];ci={c:i for i,c in enumerate(s.cols)}
    vb=[[names.index(b[0]),names.index(b[1]) if b[1] else 0,round(b[2] if b[1] else 0,3)] for b in s.VB]
    return {'sc':sc,'col':list(s.cols.values()),'ck':list(s.cols.keys()),'bones':s.bones,'v':sum(s.V,[]),'vb':sum(vb,[]),'f':sum(s.F,[]),'fc':[ci[c] for c in s.FC],'x':s.extras,'mouth':s.mouth}

def N(p,r,b,b2=None,w=0): return (p,r,b,b2,w)

def legs(a,front,back,col,hoof,lr=1):
  # front: shoulder x,z ; each leg: thigh/shoulder ring inside the body, knee, ankle, foot
  for i,(x,z,top,kn,kz,r0,r1,r2,isback) in enumerate([(front[0],front[1],front[2],front[3],front[4],front[5],front[6],front[7],0),(-front[0],front[1],front[2],front[3],front[4],front[5],front[6],front[7],0),
                                                    (back[0],back[1],back[2],back[3],back[4],back[5],back[6],back[7],1),(-back[0],back[1],back[2],back[3],back[4],back[5],back[6],back[7],1)]):
    L=f'leg{i}';K=f'knee{i}'
    a.bone(L,'body',(x,top-.08,z));a.bone(K,L,(x,kn,kz))
    zt=z-(.06 if isback else 0)
    nodes=[N((x,top+.06,z),r0,L),N((x,(top+kn)/2,(z+kz)/2+(-.04 if isback else .0)),(r0[0]*.75,r0[1]*.8),L),
           N((x,kn,kz),r1,K,L,.5),N((x,kn*.5,(kz+z)/2+(.03 if isback else 0)),(r2[0],r2[1]),K),N((x,.09,z+(.02 if isback else .03)),(r2[0]*1.1,r2[1]*1.1),K),N((x,0.,z+(.04 if isback else .05)),(r2[0]*1.25,r2[1]*1.35),K)]
    a.tube(nodes,sides=6,sub=2,colf=lambda p,t,tri:hoof if p[1]<.1 else col,caps=(False,True))

def stag():
  a=Animal({'a':'#9a6a3e','b':'#efdcba','d':'#6e4a2a','n':'#2a1d16','hf':'#3a2a20','an':'#dcc8a0','fr':'#9fe4ff','eye':'#15141a','pk':'#d89a8e'},seed=3)
  a.bone('body',None,(0,1.25,0));a.bone('neck','body',(0,1.42,.5));a.bone('head','neck',(0,1.86,.78));a.bone('tail','body',(0,1.3,-.8))
  belly=lambda p,t,tri:'b' if p[1]<1.08 or (p[2]<-.7) else 'a'
  a.tube([N((0,1.3,-.84),(.08,.08),'body'),N((0,1.3,-.74),(.24,.26),'body'),N((0,1.27,-.45),(.3,.33),'body'),N((0,1.22,-.08),(.31,.35),'body'),
          N((0,1.26,.26),(.3,.36),'body'),N((0,1.33,.52),(.24,.32),'body')],sides=9,sub=2,colf=belly)
  a.tube([N((0,1.28,.38),(.24,.3),'body'),N((0,1.4,.52),(.2,.26),'neck','body',.5),N((0,1.62,.66),(.15,.19),'neck'),N((0,1.82,.75),(.12,.14),'neck','head',.5),N((0,1.93,.76),(.1,.11),'head')],sides=8,sub=2,
         col='a',caps=(False,False))
  a.tube([N((0,1.92,.7),(.12,.13),'head'),N((0,1.94,.8),(.14,.14),'head'),N((0,1.88,.96),(.1,.1),'head'),N((0,1.81,1.09),(.065,.07),'head')],sides=8,sub=2,
         colf=lambda p,t,tri:'n' if p[2]>1.08 else ('b' if p[1]<1.83 else 'a'))
  for sd in(1,-1):
    a.tube([N((sd*.1,1.98,.8),(.05,.025),'head'),N((sd*.22,2.03,.76),(.065,.03),'head'),N((sd*.34,2.05,.72),(.02,.01),'head')],sides=5,sub=1,colf=lambda p,t,tri:'a',caps=(False,True),jit=.04)
    # antlers: a beam with three tines on each side
    beam=[(sd*.08,2.0,.8),(sd*.18,2.28,.73),(sd*.3,2.52,.63),(sd*.4,2.74,.52),(sd*.46,2.9,.42)]
    a.tube([N(p,(.035-.005*i,.035-.005*i),'head') for i,p in enumerate(beam)],sides=5,sub=1,col='an',caps=(True,True),jit=.05)
    for b0,tip in(((sd*.18,2.28,.73),(sd*.22,2.42,.95)),((sd*.32,2.55,.62),(sd*.38,2.75,.8)),((sd*.4,2.74,.52),(sd*.58,2.95,.5))):
      a.tube([N(b0,(.025,.025),'head'),N(tip,(.012,.012),'head')],sides=4,sub=1,col='an',caps=(False,True),jit=.03)
      a.extra('head','s',[.03],tip,'fr')
    a.extra('head','s',[.035],(sd*.46,2.9,.42),'fr')
    a.extra('head','s',[.028],(sd*.1,1.94,.93),'eye')
  legs(a,(.16,.42,1.25,.72,.44,(.13,.16),(.065,.07),(.048,.054)),(.17,-.55,1.28,.72,-.7,(.17,.22),(.07,.075),(.048,.054)),'a','hf')
  a.tube([N((0,1.32,-.8),(.06,.04),'tail'),N((0,1.22,-.9),(.055,.035),'tail'),N((0,1.12,-.92),(.02,.02),'tail')],sides=5,sub=1,col='b',caps=(False,True))
  a.mouth=[0,-.05,.3]
  return a.out(.95)

def wolf():
  a=Animal({'a':'#7d8798','b':'#e9edf2','d':'#525b6b','n':'#1d1d24','ir':'#ffb230','eye':'#15141a'},seed=5)
  a.bone('body',None,(0,.82,0));a.bone('neck','body',(0,1.0,.5));a.bone('head','neck',(0,1.15,.8));a.bone('jaw','head',(0,1.07,.9))
  a.bone('tail','body',(0,.86,-.62));a.bone('tail2','tail',(0,.75,-.86));a.bone('tail3','tail2',(0,.62,-.99))
  a.tube([N((0,.86,-.68),(.07,.07),'body'),N((0,.87,-.58),(.2,.22),'body'),N((0,.85,-.3),(.22,.25),'body'),N((0,.84,0),(.23,.28),'body'),
          N((0,.88,.3),(.26,.33),'body'),N((0,.93,.46),(.22,.3),'body')],sides=9,sub=2,colf=lambda p,t,tri:'b' if p[1]<.64 or (p[2]>.38 and p[1]<.86) else ('d' if p[1]>1.02 else 'a'))
  a.tube([N((0,.9,.36),(.23,.29),'body'),N((0,1.0,.54),(.2,.25),'neck','body',.5),N((0,1.1,.67),(.17,.2),'neck'),N((0,1.16,.76),(.15,.17),'neck','head',.5),N((0,1.18,.84),(.13,.14),'head')],
         sides=8,sub=2,colf=lambda p,t,tri:'b' if p[1]<1.0 and p[2]>.5 else ('d' if p[1]>1.2 else 'a'),caps=(False,False))
  a.tube([N((0,1.21,.72),(.15,.15),'head'),N((0,1.21,.85),(.16,.15),'head'),N((0,1.14,1.0),(.09,.08),'head'),N((0,1.11,1.13),(.05,.045),'head')],sides=8,sub=2,
         colf=lambda p,t,tri:'n' if p[2]>1.12 else ('b' if p[1]<1.13 else ('d' if p[1]>1.3 else 'a')))
  a.tube([N((0,1.08,.86),(.07,.04),'jaw'),N((0,1.06,.98),(.055,.03),'jaw'),N((0,1.05,1.08),(.03,.02),'jaw')],sides=6,sub=1,col='b')
  for sd in(1,-1):
    a.tube([N((sd*.08,1.3,.79),(.065,.03),'head'),N((sd*.1,1.4,.77),(.045,.02),'head'),N((sd*.11,1.5,.76),(.008,.005),'head')],sides=4,sub=1,col='d',caps=(False,True),jit=.03)
    a.extra('head','s',[.026],(sd*.085,1.25,.93),'ir')
  legs(a,(.14,.4,.84,.45,.42,(.1,.13),(.05,.055),(.04,.045)),(.14,-.48,.88,.45,-.6,(.13,.18),(.055,.06),(.04,.045)),'a','b')
  a.tube([N((0,.89,-.6),(.07,.07),'tail'),N((0,.8,-.78),(.1,.1),'tail','tail2',.5),N((0,.68,-.93),(.11,.11),'tail2','tail3',.5),N((0,.56,-1.03),(.08,.08),'tail3'),N((0,.47,-1.08),(.02,.02),'tail3')],
         sides=6,sub=2,colf=lambda p,t,tri:'b' if p[1]<.55 else 'a',caps=(False,True))
  a.mouth=[0,-.05,.3]
  return a.out(1)

def raven():
  a=Animal({'a':'#1f1d2e','b':'#35324c','bk':'#3e3d48','ir':'#ffc23a','au':'#e3b23c'},seed=7)
  a.bone('body',None,(0,0,0));a.bone('head','body',(0,.2,.3));a.bone('tail','body',(0,.03,-.28))
  a.tube([N((0,.02,-.3),(.06,.05),'body'),N((0,.03,-.2),(.14,.13),'body'),N((0,.04,0),(.18,.18),'body'),N((0,.09,.18),(.16,.17),'body'),N((0,.18,.3),(.13,.13),'head','body',.5),
          N((0,.22,.38),(.12,.12),'head'),N((0,.21,.46),(.07,.06),'head')],sides=8,sub=2,colf=lambda p,t,tri:'b' if p[1]<-.06 else 'a',caps=(True,False))
  a.tube([N((0,.21,.45),(.06,.05),'head'),N((0,.18,.58),(.03,.025),'head'),N((0,.16,.68),(.004,.004),'head')],sides=6,sub=1,col='bk',caps=(False,True),jit=.02)
  for sd,nm in((1,'L'),(-1,'R')):
    a.bone('wing'+nm,'body',(sd*.12,.08,.02));a.bone('elbow'+nm,'wing'+nm,(sd*.45,.08,-.04))
    W,E='wing'+nm,'elbow'+nm
    a.tube([N((sd*.08,.08,0),(.11,.04),W),N((sd*.28,.08,-.03),(.16,.025),W),N((sd*.45,.08,-.06),(.15,.02),E,W,.5),N((sd*.65,.08,-.12),(.12,.016),E),N((sd*.85,.08,-.2),(.07,.01),E),N((sd*.96,.08,-.25),(.01,.005),E)],
           sides=6,sub=2,colf=lambda p,t,tri:'b' if p[2]<-.18 else 'a',caps=(False,True),jit=.04)
    for q in range(4): a.flat([(sd*(.5+.12*q),.075,-.12-.03*q),(sd*(.62+.12*q),.075,-.16-.03*q),(sd*(.58+.1*q),.075,-.38-.03*q)],E,'a')
    a.extra('head','s',[.024],(sd*.075,.25,.43),'ir')
    a.tube([N((sd*.07,-.12,-.02),(.02,.02),'body'),N((sd*.07,-.26,-.06),(.015,.015),'body')],sides=4,sub=1,col='bk',caps=(False,True),jit=.02)
  a.tube([N((0,.03,-.24),(.08,.02),'tail'),N((0,.0,-.48),(.13,.015),'tail'),N((0,-.01,-.56),(.12,.008),'tail')],sides=6,sub=1,col='a',caps=(False,True),jit=.03)
  return a.out(1.4)

def dragon():
  a=Animal({'a':'#c23b2a','b':'#f2c26b','d':'#7a2219','hn':'#f3ead8','m':'#e8713c','ir':'#ffe14a','n':'#3a1410'},seed=9)
  a.bone('body',None,(0,0,0));a.bone('neck','body',(0,.2,.38));a.bone('head','neck',(0,.55,.6));a.bone('jaw','head',(0,.46,.68))
  a.bone('tail','body',(0,0,-.42));a.bone('tail2','tail',(0,-.05,-.75));a.bone('tail3','tail2',(0,-.12,-1.05))
  a.tube([N((0,0,-.48),(.1,.1),'body'),N((0,.02,-.36),(.22,.22),'body'),N((0,.04,-.06),(.28,.3),'body'),N((0,.08,.2),(.26,.3),'body'),N((0,.14,.36),(.2,.24),'body')],
         sides=9,sub=2,colf=lambda p,t,tri:'b' if p[1]<-.06 else 'a',caps=(True,False))
  a.tube([N((0,.1,.3),(.2,.23),'body'),N((0,.25,.45),(.15,.16),'neck','body',.5),N((0,.42,.55),(.12,.13),'neck'),N((0,.52,.6),(.12,.12),'neck','head',.5),N((0,.58,.62),(.13,.12),'head')],
         sides=8,sub=2,colf=lambda p,t,tri:'b' if p[2]-p[1]*.5>.37 and p[1]<.45 else 'a',caps=(False,False))
  a.tube([N((0,.6,.55),(.15,.14),'head'),N((0,.62,.68),(.17,.15),'head'),N((0,.56,.85),(.11,.09),'head'),N((0,.52,.98),(.07,.06),'head')],sides=8,sub=2,col='a')
  a.tube([N((0,.48,.66),(.09,.04),'jaw'),N((0,.46,.8),(.07,.03),'jaw'),N((0,.44,.93),(.04,.02),'jaw')],sides=6,sub=1,col='b')
  for sd in(1,-1):
    a.tube([N((sd*.08,.7,.58),(.04,.04),'head'),N((sd*.14,.8,.42),(.025,.025),'head'),N((sd*.16,.84,.3),(.004,.004),'head')],sides=4,sub=1,col='hn',caps=(False,True),jit=.02)
    a.extra('head','s',[.032],(sd*.1,.65,.77),'ir')
    a.extra('head','s',[.018],(sd*.04,.55,.99),'n')
  for z,top in((.18,.36),(-.05,.36),(-.28,.28),(-.5,.18)):
    a.tube([N((0,top-.04,z),(.045,.045),'body' if z>-.4 else 'tail'),N((0,top+.1,z-.08),(.004,.004),'body' if z>-.4 else 'tail')],sides=4,sub=1,col='d',caps=(False,True),jit=.02)
  for sd,nm in((1,'L'),(-1,'R')):
    a.bone('wing'+nm,'body',(sd*.16,.18,.05));a.bone('elbow'+nm,'wing'+nm,(sd*.55,.34,.1))
    W,E='wing'+nm,'elbow'+nm
    a.tube([N((sd*.12,.17,.05),(.04,.04),W),N((sd*.55,.34,.1),(.035,.035),E,W,.5),N((sd*1.05,.44,-.05),(.012,.012),E)],sides=5,sub=2,col='a',caps=(False,True),jit=.02)
    a.flat([(sd*.12,.17,.05),(sd*.55,.34,.1),(sd*.6,.24,-.45),(sd*.35,.18,-.32),(sd*.2,.16,-.42),(sd*.1,.14,-.2)],W,'m')
    a.flat([(sd*.55,.34,.1),(sd*1.05,.44,-.05),(sd*.9,.34,-.35),(sd*.75,.3,-.3),(sd*.6,.24,-.45)],E,'m')
  a.tube([N((0,0,-.38),(.13,.13),'tail'),N((0,-.03,-.6),(.09,.09),'tail','tail2',.5),N((0,-.07,-.85),(.06,.06),'tail2','tail3',.5),N((0,-.12,-1.05),(.04,.04),'tail3'),N((0,-.15,-1.15),(.01,.01),'tail3')],
         sides=7,sub=2,colf=lambda p,t,tri:'b' if p[1]<-.1 and p[2]>-.7 else 'a',caps=(False,True))
  a.flat([(0,-.15,-1.1),(.1,-.15,-1.2),(0,-.16,-1.36),(-.1,-.15,-1.2)],'tail3','d')
  for i,(x,z,isb) in enumerate([(.14,.25,0),(-.14,.25,0),(.17,-.25,1),(-.17,-.25,1)]):
    L,K=f'leg{i}',f'knee{i}';a.bone(L,'body',(x,-.06,z));a.bone(K,L,(x*1.05,-.22,z+(.05 if not isb else .05)))
    r0=(.12,.14) if isb else (.08,.09)
    a.tube([N((x,0,z),r0,L),N((x*1.05,-.22,z+.05),(.065,.065),K,L,.5),N((x*1.05,-.32,z+.12),(.055,.035),K)],sides=6,sub=2,colf=lambda p,t,tri:'b' if p[1]<-.3 else 'a',caps=(False,True))
  a.mouth=[0,-.06,.42]
  return a.out(1.15)

if __name__=='__main__':
  S={'wolf':wolf(),'raven':raven(),'stag':stag(),'dragon':dragon()}
  json.dump(S,open('/home/claude/pets/loft.json','w'),separators=(',',':'))
  print({k:(len(v['v'])//3,len(v['f'])//3) for k,v in S.items()},len(json.dumps(S,separators=(',',':'))))
