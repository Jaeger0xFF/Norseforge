# The four companions as part lists. Each row: name, parent, shape, args, position, rotation (XYZ), scale, colour key.
# Shapes: g group (an animation pivot), s sphere, c capsule (along Y), k cone (tip up), y cylinder, b box, t torus, p flat polygon.
# The animals face +Z, stand on y=0, and are sized against the KayKit hero (about 2.5 tall).
import json,math
PI=math.pi
class A:
  def __init__(s,col): s.parts=[];s.col=col;s.n=0
  def add(s,par,sh,args,p=(0,0,0),r=(0,0,0),sc=(1,1,1),col='a',name=None):
    s.n+=1;nm=name or f'_{s.n}';s.parts.append([nm,par,sh,list(args),[round(x,4) for x in p],[round(x,4) for x in r],[round(x,4) for x in sc],col]);return nm
  def g(s,par,name,p=(0,0,0),r=(0,0,0)): return s.add(par,'g',[],p,r,name=name)
  def lr(s,par,sh,args,p,r=(0,0,0),sc=(1,1,1),col='a'):
    for sd in(1,-1): s.add(par,sh,args,(sd*p[0],p[1],p[2]),(r[0],sd*r[1],sd*r[2]),sc,col)
  def eye(s,par,x,y,z,r,iris):
    for sd in(1,-1):
      s.add(par,'s',[r],(sd*x,y,z),col='eye')
      s.add(par,'s',[r*.62],(sd*x,y+r*.05,z+r*.5),col=iris)
      s.add(par,'s',[r*.24],(sd*x+r*.22,y+r*.32,z+r*.82),col='w')
  def out(s): return {'col':s.col,'parts':s.parts}

def wolf():
  a=A({'th':'#f4f1e6','a':'#7a8597','b':'#eef1f5','d':'#565f70','n':'#1d1d24','pk':'#e8a2ab','eye':'#15141a','ir':'#ffb230','w':'#ffffff','lt':'#6b3c22','au':'#e3b23c'})
  b=a.g('root','body',(0,.78,0))
  a.add(b,'c',[.23,.56],(0,.03,-.02),r=(PI/2,0,0),sc=(.88,1,1))       # torso, slim at the waist
  a.add(b,'s',[.26],(0,.18,-.05),sc=(.9,.55,1.6),col='d')             # darker back
  a.add(b,'s',[.33],(0,.06,.36),sc=(1.05,1.08,.95))                   # shoulders
  a.add(b,'s',[.28],(0,-.06,.5),sc=(.95,1.05,.75),col='b')            # chest fluff
  a.add(b,'s',[.27],(0,.02,-.36),sc=(.92,.95,.9))                     # haunch
  # collar with a gold rune stud
  a.add(b,'t',[.27,.055],(0,.24,.56),r=(-.75,0,0),col='lt')
  a.add(b,'s',[.065],(0,.1,.78),col='au')
  nk=a.g(b,'neck',(0,.25,.5))
  h=a.g(nk,'head',(0,.23,.2))
  a.add(h,'s',[.37],sc=(1,.9,.95))
  a.add(h,'s',[.25],(0,.18,-.08),sc=(1,.6,1.1),col='d')               # dark crown
  a.add(h,'s',[.17],(0,-.11,.3),sc=(.95,.72,1.35),col='b')            # muzzle
  a.add(h,'s',[.072],(0,-.03,.53),sc=(1.35,.9,1),col='n')             # nose
  j=a.g(h,'jaw',(0,-.17,.14))
  a.add(j,'s',[.13],(0,0,.17),sc=(.85,.45,1.3),col='b')
  for sd in(1,-1):
    a.add(h,'k',[.016,.06],(sd*.085,-.205,.4),r=(PI,0,0),col='th')   # upper fangs
    a.add(j,'k',[.012,.045],(sd*.07,.05,.27),col='th')               # lower fangs
  a.eye(h,.14,.07,.3,.058,'ir')
  a.lr(h,'s',[.09],(.15,.14,.28),sc=(1,.35,.7),col='d')               # brows
  a.lr(h,'k',[.15,.38],(.2,.35,-.06),r=(-.05,0,-.22))                # ears
  a.lr(h,'k',[.085,.25],(.195,.33,-.01),r=(-.05,0,-.22),col='pk')
  a.lr(h,'k',[.11,.26],(.32,-.1,.02),r=(0,0,-PI/2+.3),col='b')       # cheek tufts
  for i,(x,z) in enumerate([(1,1),(-1,1),(1,-1),(-1,-1)]):
    l=a.g(b,f'leg{i}',(x*.2,-.14,z*.34))
    if z<0: a.add(l,'s',[.2],(0,-.04,0),sc=(.8,1.15,1.15))
    a.add(l,'c',[.105,.14],(0,-.13,0))
    kn=a.g(l,f'knee{i}',(0,-.28,0))
    a.add(kn,'s',[.1],col='a')
    a.add(kn,'c',[.09,.12],(0,-.12,0))
    a.add(kn,'s',[.135],(0,-.29,.05),sc=(1,.6,1.3),col='b')
    for dx in(-.06,0,.06): a.add(kn,'k',[.018,.07],(dx,-.31,.22),r=(PI/2,0,0),col='n')   # claws
  t=a.g(b,'tail',(0,.14,-.56),(-.75,0,0))
  a.add(t,'s',[.14],(0,0,-.12),sc=(1,1,1.4))
  t2=a.g(t,'tail2',(0,.01,-.22));a.add(t2,'s',[.17],(0,.01,-.11),sc=(1,1,1.4))
  t3=a.g(t2,'tail3',(0,.01,-.22));a.add(t3,'s',[.13],(0,0,-.09),sc=(1,1,1.3),col='b')
  return a.out()

def raven():
  a=A({'a':'#1f1d2e','b':'#34314a','bk':'#3e3d48','eye':'#15141a','ir':'#ffc23a','w':'#ffffff','au':'#e3b23c','ft':'#4a4650'})
  b=a.g('root','body',(0,0,0))
  a.add(b,'s',[.3],sc=(.9,.85,1.25))
  a.add(b,'s',[.24],(0,-.08,.08),sc=(.85,.8,1.2),col='b')
  h=a.g(b,'head',(0,.26,.3))
  a.add(h,'s',[.27])
  a.add(h,'k',[.1,.36],(0,-.03,.33),r=(PI/2,0,0),sc=(1,1,.8),col='bk')   # beak
  a.add(h,'k',[.06,.14],(0,.2,-.16),r=(-1.1,0,0),col='a')                # tuft
  a.eye(h,.13,.06,.18,.062,'ir')
  for sd,nm in((1,'wingL'),(-1,'wingR')):
    w=a.g(b,nm,(sd*.22,.1,.02))
    a.add(w,'s',[.3],(sd*.3,0,-.04),sc=(1.4,.2,.85))
    el=a.g(w,'elbow'+nm[-1],(sd*.45,0,-.04))
    a.add(el,'s',[.16],(sd*.06,0,-.02),sc=(1.3,.2,.8))
    for i in range(4):
      a.add(el,'s',[.13],(sd*(.05+.09*i),-.01,-.1-.07*i),r=(0,sd*(.35+.18*i),0),sc=(2.4,.18,.6),col='b' if i%2 else 'a')
  t=a.g(b,'tail',(0,-.02,-.3))
  for ang in(-.35,0,.35): a.add(t,'s',[.1],(math.sin(ang)*.08,0,-.18),r=(0,ang,0),sc=(.85,.22,2.6),col='a')
  a.lr(b,'y',[.025,.025,.18],(.09,-.3,-.05),col='ft')                      # tucked legs
  a.lr(b,'t',[.035,.012],(.09,-.33,-.05),r=(PI/2,0,0),col='au')            # gold leg rings
  return a.out()

def stag():
  a=A({'a':'#9a6a3e','b':'#efdcba','d':'#6e4a2a','n':'#2a1d16','pk':'#e0a49a','eye':'#15141a','ir':'#4a2c16','w':'#ffffff','an':'#dcc8a0','hf':'#3a2a20','fr':'#9fe4ff'})
  b=a.g('root','body',(0,1.0,0))
  a.add(b,'c',[.33,.66],r=(PI/2,0,0))
  a.add(b,'s',[.3],(0,-.15,0),sc=(.9,.55,1.75),col='b')            # belly
  a.add(b,'s',[.24],(0,.04,-.52),sc=(1,1.05,.55),col='b')          # rump patch
  a.add(b,'s',[.3],(0,.08,.42),sc=(1,1.1,.95))                     # chest
  a.add(b,'s',[.26],(0,.12,.5),sc=(1.05,1,.8),col='d')             # neck ruff
  nk=a.g(b,'neck',(0,.3,.5))
  a.add(nk,'c',[.17,.4],(0,.15,.08),r=(.5,0,0))                    # neck
  h=a.g(nk,'head',(0,.52,.28))
  a.add(h,'s',[.3],sc=(.92,.9,1))
  a.add(h,'s',[.175],(0,-.11,.3),sc=(.85,.75,1.35),col='b')
  a.add(h,'s',[.07],(0,-.07,.52),sc=(1.3,.9,1),col='n')
  a.eye(h,.15,.05,.21,.062,'ir')
  a.lr(h,'k',[.11,.28],(.29,.1,-.05),r=(0,0,-1.05))
  a.lr(h,'k',[.065,.18],(.29,.1,-.02),r=(0,0,-1.05),col='pk')
  an=a.g(h,'antlers',(0,.22,-.04))
  for sd in(1,-1):
    seg=lambda p,r,args,col='an':a.add(an,'y',args,(sd*p[0],p[1],p[2]),(r[0],sd*r[1],sd*r[2]),col=col)
    seg((.13,.03,0),(0,0,-.2),[.055,.065,.14])                     # burr
    seg((.24,.25,-.05),(-.25,0,-.5),[.045,.055,.45])               # beam 1
    seg((.4,.6,-.14),(-.3,0,-.25),[.038,.045,.38])                 # beam 2
    seg((.5,.9,-.24),(-.2,0,-.5),[.03,.038,.28])                   # beam tip
    seg((.27,.36,.1),(.95,0,-.2),[.03,.04,.26])                    # brow tine
    seg((.43,.68,.03),(.8,0,-.15),[.028,.036,.24])                 # mid tine
    seg((.37,.92,-.25),(-.1,0,.25),[.025,.032,.22])                # top tine
    for p in((.58,1.02,-.3),(.28,.47,.2),(.45,.8,.12),(.35,1.03,-.27)): a.add(an,'s',[.04],(sd*p[0],p[1],p[2]),col='fr')
  for i,(x,z) in enumerate([(1,1),(-1,1),(1,-1),(-1,-1)]):
    l=a.g(b,f'leg{i}',(x*.19,-.16,z*.4))
    if z<0: a.add(l,'s',[.19],(0,-.05,0),sc=(.75,1.2,1.1))
    a.add(l,'c',[.095,.24],(0,-.2,0))
    kn=a.g(l,f'knee{i}',(0,-.4,0))
    a.add(kn,'s',[.088])
    a.add(kn,'c',[.08,.26],(0,-.17,0))
    a.add(kn,'y',[.08,.095,.12],(0,-.4,.01),col='hf')
  tl=a.g(b,'tail',(0,.12,-.6))
  a.add(tl,'s',[.1],(0,0,-.06),sc=(1,1.2,.8),col='b')              # tail
  return a.out()

def dragon():
  a=A({'th':'#f6efdc','mo':'#4a0e0e','a':'#c23b2a','b':'#f2c26b','d':'#7a2219','hn':'#f3ead8','m':'#e8713c','eye':'#15141a','ir':'#ffe14a','w':'#ffffff','n':'#3a1410'})
  b=a.g('root','body',(0,0,0))
  a.add(b,'s',[.31],(0,.06,.16),sc=(.92,1,1.05))                     # chest
  a.add(b,'c',[.19,.36],(0,.02,-.12),r=(PI/2,0,0),sc=(.9,1,1))         # slim waist
  a.add(b,'s',[.23],(0,0,-.34),sc=(.9,.95,1))                          # hips
  a.add(b,'s',[.25],(0,-.06,.15),sc=(.8,.8,1.05),col='b')              # belly
  nk=a.g(b,'neck',(0,.2,.25))
  a.add(nk,'c',[.17,.22],(0,.1,.11),r=(.65,0,0))
  for i,z in enumerate((.18,-.04,-.26,-.46)): a.add(b,'k',[.07-.008*i,.17],(0,.34-.04*i*i*.3,z),r=(-.45,0,0),col='d')
  h=a.g(nk,'head',(0,.38,.33))
  a.add(h,'s',[.32],sc=(1,.9,1.05))
  a.add(h,'s',[.2],(0,-.08,.3),sc=(.92,.7,1.2))
  a.lr(h,'s',[.04],(.07,-.02,.52),col='n')
  a.lr(h,'s',[.1],(.15,.15,.22),sc=(1,.4,.8),col='d')               # brow ridges
  j=a.g(h,'jaw',(0,-.16,.12))
  a.add(j,'s',[.15],(0,0,.19),sc=(.85,.4,1.3),col='b')
  # teeth: small and many, set into the gum line along the snout and jaw so only their tips show; a dark mouth behind them
  a.add(j,'s',[.13],(0,.035,.19),sc=(.78,.25,1.15),col='mo')
  for sd in(1,-1):
    for i,z in enumerate((.47,.41,.35,.29,.23,.17)):
      ex=.184*math.sqrt(max(0,1-((z-.3)/.24)**2)); a.add(h,'k',[.013 if i else .017,.05 if i else .07],(sd*ex*.8,-.205,z),r=(PI,0,0),col='th')
    for z in(.33,.27,.21,.15):
      ex=.1275*math.sqrt(max(0,1-((z-.19)/.195)**2)); a.add(j,'k',[.011,.04],(sd*ex*.78,.055,z),col='th')
  a.eye(h,.15,.07,.23,.072,'ir')
  a.lr(h,'k',[.075,.38],(.16,.25,-.16),r=(-1.0,0,-.25),col='hn')    # horns
  a.lr(h,'k',[.05,.2],(.3,.02,-.05),r=(0,0,-1.4),col='m')           # ear frills
  t=a.g(b,'tail',(0,0,-.5),(-.25,0,0))
  a.add(t,'s',[.16]);a.add(t,'y',[.11,.16,.34],(0,0,-.17),r=(-PI/2,0,0))
  a.add(t,'k',[.04,.13],(0,.13,-.12),r=(-.5,0,0),col='d')
  t2=a.g(t,'tail2',(0,0,-.34),(.12,0,0))
  a.add(t2,'s',[.11]);a.add(t2,'y',[.07,.11,.34],(0,0,-.17),r=(-PI/2,0,0))
  a.add(t2,'k',[.032,.1],(0,.09,-.12),r=(-.5,0,0),col='d')
  t3=a.g(t2,'tail3',(0,0,-.34),(.15,0,0))
  a.add(t3,'s',[.07]);a.add(t3,'y',[.02,.07,.34],(0,0,-.17),r=(-PI/2,0,0))
  a.add(t3,'k',[.025,.08],(0,.06,-.1),r=(-.5,0,0),col='d')
  a.add(t3,'p',[[0,-.02],[.15,.1],[.05,.14],[0,.34],[-.05,.14],[-.15,.1]],(0,0,-.32),r=(-PI/2,0,0),col='d')   # spade
  for i,(x,z) in enumerate([(1,1),(-1,1),(1,-1),(-1,-1)]):
    l=a.g(b,f'leg{i}',(x*.19,-.22,.2 if z>0 else -.3))
    if z<0: a.add(l,'s',[.17],(0,0,0),sc=(.8,1,1.1))
    a.add(l,'c',[.09,.12],(0,-.12,0))
    a.add(l,'s',[.11],(0,-.24,.04),sc=(1,.6,1.25),col='b')
    for dx in(-.055,0,.055): a.add(l,'k',[.024,.1],(dx,-.26,.17),r=(PI/2+.4,0,0),col='hn')   # claws
  return a.out()

SPEC={'wolf':wolf(),'raven':raven(),'stag':stag(),'dragon':dragon()}
for k,v in {'raven':1.4,'dragon':1.15,'stag':.88}.items(): SPEC[k]['sc']=v
json.dump(SPEC,open('spec.json','w'),separators=(',',':'))
print({k:len(v['parts']) for k,v in SPEC.items()}, len(json.dumps(SPEC,separators=(',',':'))))
