import json,sys;sys.path.insert(0,'/home/claude/pets');sys.path.insert(0,'/tmp/kk5/r')
from mesh import Rx,Ry,Rz,draw,ico,np,plt
import view
def skin(S,pose=None):
  pose=pose or {};B=S['bones'];names=[b[0] for b in B];bw={b[0]:np.array(b[2]) for b in B};W={}
  for nm,par,p in B:
    loc=np.eye(4);loc[:3,3]=bw[nm]-(bw[par] if par else 0);r=pose.get(nm,[0,0,0]);loc[:3,:3]=Rx(r[0])@Ry(r[1])@Rz(r[2])
    W[nm]=(W[par] if par else np.eye(4))@loc
  M=[]
  for nm in names:
    inv=np.eye(4);inv[:3,3]=-bw[nm];M.append(W[nm]@inv)
  V=np.array(S['v']).reshape(-1,3);VB=np.array(S['vb']).reshape(-1,3);Vh=np.c_[V,np.ones(len(V))]
  P=np.array([((1-w)*(M[int(b1)]@v)+w*(M[int(b2)]@v))[:3] for v,(b1,b2,w) in zip(Vh,VB)])
  cols=[np.array([int(c[i:i+2],16)/255 for i in(1,3,5)]) for c in S['col']];ck=S['ck']
  F=np.array(S['f']).reshape(-1,3);T=[(P[f]*S['sc'],cols[c]) for f,c in zip(F,S['fc'])]
  for bone,sh,args,p,col in S['x']:
    c=cols[ck.index(col)];m=W[bone];lp=np.r_[np.array(p)-bw[bone],1];cen=(m@lp)[:3]
    T+=[(np.array([cen+v for v in t])*S['sc'],c) for t in ico(args[0],1)]
  return T
if __name__=='__main__':
  S=json.load(open('/home/claude/pets/loft.json'));K=view.tris('/tmp/knight.glb')
  poses=json.load(open('/home/claude/pets/poses.json')) if len(sys.argv)>2 else {}
  ks=list(S);fig,axs=plt.subplots(2,len(ks),figsize=(7*len(ks),12),squeeze=False)
  for i,k in enumerate(ks):
    T=skin(S[k]);T=[(q+np.array([0,{'raven':2.4,'dragon':1.3}.get(k,0),0]),c) for q,c in T];sh=lambda T,dx:[(q+np.array([dx,0,0]),np.array(c)) for q,c in T]
    draw(axs[0][i],sh(K,-1.3)+[(q@Ry(-np.pi/2).T+np.array([1.1,0,0]),c) for q,c in T],k,yaw=0,pitch=.05,lim=(-2.6,2.8,-.1,3.4))
    T2=skin(S[k],poses.get(k))
    draw(axs[1][i],T2,k+' 3/4'+(' posed' if poses else ''),yaw=-.8,pitch=.2,lim=(-1.7,1.7,-.1,3.4))
  plt.tight_layout();plt.savefig(sys.argv[1] if len(sys.argv)>1 else '/home/claude/pets/loft.png',dpi=60)
