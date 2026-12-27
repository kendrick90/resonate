# Our own chord model. Stage 1 copies the two-model blend on unlabelled music; stage 2 learns real guitar labels.
# python train.py <scratch> pre <minutes> [folder]     python train.py <scratch> guitar <steps>
import sys,glob,json,os,time,math,re,warnings; warnings.filterwarnings("ignore")
import numpy as np,torch,torch.nn as nn,torch.nn.functional as F
torch.backends.cudnn.benchmark=True
S,mode,amount=sys.argv[1],sys.argv[2],float(sys.argv[3]); dev="cuda:0"; torch.manual_seed(0); rng=np.random.default_rng(0)
C=json.load(open(S+"/train/classes.json")); PC={n:i for i,n in enumerate(C["notes"])}
def lab(l):
    if l=="N": return 24
    m=re.fullmatch(r"([A-G]#?)(m?)",l); return PC[m[1]]*2+(m[2]=="m") if m else -1
G=torch.tensor([-1 if k==168 else 24 if k==169 else lab(C["names"][k]) for k in range(170)])
M=torch.zeros(25,170); 
for k,g in enumerate(G): 
    if g>=0: M[g,k]=1
M=M.to(dev)
def roll(s): return torch.tensor([((k//14-s)%12)*14+k%14 if k<168 else k for k in range(170)],device=dev) # new[k]=old[roll[k]]
ROLL=[roll(s) for s in range(-6,7)]
class Net(nn.Module):
    def __init__(s,w=256):
        super().__init__(); c=lambda a,b,k,**q:nn.Sequential(nn.Conv2d(a,b,k,padding=tuple(x//2 for x in (k if isinstance(k,tuple) else (k,k))),bias=False,**q),nn.BatchNorm2d(b),nn.GELU())
        s.a=nn.Sequential(c(1,32,5),c(32,32,3),nn.Conv2d(32,48,(1,3),stride=(1,3)),nn.GELU(),c(48,64,3),c(64,64,(3,13)),c(64,64,(3,13)))   # -> 84 semitones
        s.o=nn.Sequential(nn.Conv2d(64,96,(1,12),stride=(1,12)),nn.GELU())   # octaves kept apart, so bass and treble differ
        s.p=nn.Sequential(nn.Linear(96*7+84,w),nn.LayerNorm(w),nn.GELU(),nn.Dropout(.2)); s.thin=nn.Conv2d(64,1,1)
        s.r=nn.GRU(w,w,2,batch_first=True,bidirectional=True,dropout=.2); s.out=nn.Sequential(nn.Dropout(.2),nn.Linear(2*w,170))
    def forward(s,x):
        x=(x-x.mean((1,2),keepdim=True))/(x.std((1,2),keepdim=True)+1e-3); h=s.a(x[:,None]); 
        z=torch.cat([s.o(h).permute(0,2,1,3).flatten(2),s.thin(h)[:,0]],2); return s.out(s.r(s.p(z))[0]).float()
def rd(p,t):
    f=f"{p}.{t}.f16"; return (np.fromfile(f,np.float16).astype(np.float32) if os.path.exists(f) else np.fromfile(f[:-3]+"f32",np.float32)).reshape(-1,170)
def load(p,teach=None,ref=False):
    x=np.fromfile(p+".x.u8",np.uint8).reshape(-1,252); d={"p":p}
    if teach:
        a,b=[np.maximum(-12,rd(p,t)) for t in teach]; n=min(len(a),len(b),len(x)); q=torch.tensor(.4*a[:n]+.6*b[:n]).softmax(1); d["q"]=q.half().to(dev); x=x[:n]
    if ref:
        y=np.full(len(x),-1)
        for a,b,l in json.load(open(p+".json"))["chords"]:
            t=(np.arange(len(x))*2048/22050); y[(t>=a)&(t<b)]=lab(l)
        d["y"]=torch.tensor(y,device=dev)
    d["x"]=torch.tensor(x,device=dev); return d
PACK={}
RT=torch.stack(ROLL)
def pack(D,kind):
    k=(id(D),kind)
    if k not in PACK:
        n=torch.tensor([len(d["x"]) for d in D],device=dev); PACK[k]=(torch.cat([d["x"] for d in D]),torch.cat([d[kind] for d in D]),n,torch.cumsum(n,0)-n)
    return PACK[k]
def batch(D,B,T,kind):
    x,y,n,at=pack(D,kind); r=lambda *z:torch.rand(*z,device=dev); j=torch.multinomial(n.float(),B,replacement=True); m=n[j]
    o=(r(B)*(m-T+1).clamp(min=1)).long(); t=o[:,None]+torch.arange(T,device=dev); W=(t<m[:,None]).float(); i=at[j][:,None]+torch.minimum(t,m[:,None]-1)
    s=torch.randint(-5,7,(B,),device=dev); f=torch.arange(252,device=dev)[None]-3*s[:,None]; edge=((f<0)|(f>251)).float()
    X=x[i].float()/255; X=X.gather(2,f.clamp(0,251)[:,None].expand(B,T,252))*(1-.2*edge[:,None])
    k=torch.linspace(-1,1,252,device=dev); X=X+.05*torch.randn(B,1,1,device=dev)*k+.05*torch.randn(B,1,1,device=dev)*k*k+.03*r(B,1,1)*torch.randn_like(X)
    X=torch.maximum(X,.35*r(B,1,1)*(r(B,1,1)<.5))*W[...,None]; v=y[i]
    if kind=="y": Y=torch.where((v>=0)&(v<24),(v+2*s[:,None])%24,v)
    else: Y=v.float().gather(2,RT[s+6][:,None].expand(B,T,170))
    return X,Y,W
def lossof(net,D,B,T,kind):
    X,Y,W=batch(D,B,T,kind)
    with torch.autocast("cuda",torch.bfloat16): o=net(X)
    l=o.log_softmax(2)
    if kind=="q": return -(Y*l).sum(2).mul(W).sum()/W.sum()
    k=torch.logsumexp(l[...,None,:]+torch.log(M+1e-9),3); ok=(Y>=0)&(W>0); return F.nll_loss(k[ok],Y[ok],label_smoothing=0) if False else -(k.gather(2,Y.clamp(min=0)[...,None])[...,0][ok]).mean()
@torch.no_grad()
def guess(net,d):
    net.eval(); x=d["x"].float()[None]/255; r=0
    for s in (0,):
        r=net(x).log_softmax(2)[0]
    net.train(); return r.cpu().numpy().astype(np.float32)
def fit(net,steps,lr,parts,seconds=None):
    opt=torch.optim.AdamW(net.parameters(),lr=lr,weight_decay=.02); t0=time.time(); i=0; run=[]
    while True:
        f=(time.time()-t0)/seconds if seconds else i/steps
        if f>=1: break
        for g in opt.param_groups: g["lr"]=lr*min(1,(i+1)/(200 if seconds else 25))*(.5+.5*math.cos(math.pi*f))
        l=sum(w*lossof(net,D,B,T,k) for w,D,B,T,k in parts); opt.zero_grad(set_to_none=True); l.backward(); nn.utils.clip_grad_norm_(net.parameters(),1); opt.step(); i+=1
        if i%50==0: run.append(l.item())
        if seconds and i%500==0: print(f"{time.time()-t0:.0f}s step {i} loss {np.mean(run[-10:]):.3f}",flush=True)
    return i
if __name__=="__main__":
    un=[p[:-5] for p in sorted(glob.glob(S+"/fmak/audio/*.x.u8")+glob.glob(S+"/fmak/all/*/*.x.u8"),key=lambda p:os.path.basename(p)) if os.path.exists(p[:-5]+".g2.f32") or os.path.exists(p[:-5]+".g2.f16")]
    if mode!="pre": un=un[::5]   # plenty to keep it from forgetting, and three runs fit on the card at once
    U=[load(p,("g1","g2")) for p in un]; H=[int(os.path.basename(p))%25==0 for p in un]; val=[d for d,h in zip(U,H) if h]; tr=[d for d,h in zip(U,H) if not h]
    print(len(tr),"songs to learn from,",round(sum(len(d["x"]) for d in tr)*2048/22050/3600,1),"hours;",len(val),"held back")
    OTHER=sorted(p[:-5] for s in ("rwc_tune","rwc_check","lied_2006","lied_1933","jazz") for p in glob.glob(f"{S}/ev2/{s}/*.x.u8"))   # only ever tested on
    GS=sorted(p[:-5] for s in ("gset_tune","gset_check") for p in glob.glob(f"{S}/ev2/{s}/*.x.u8"))
    if mode=="pre":
        net=Net().to(dev); print(round(sum(p.numel() for p in net.parameters())/1e6,2),"M weights"); n=fit(net,0,1.5e-3,[(1,tr,32,256,"q")],amount*60)
        a=[(guess(net,d).argmax(1)==d["q"].cpu().numpy().argmax(1)).mean() for d in val]; print("agrees with the two-model blend on held-back songs:",round(100*float(np.mean(a)),1),"%"); torch.save(net.state_dict(),S+"/train/pre.pt")
        for p in GS+OTHER: guess(net,load(p)).tofile(p+".s0.f32")
    elif mode=="final":
        # All the guitar clips at once: the version that would go in the app, judged on music that isn't solo guitar.
        D=[load(p,("lap","app"),True) for p in GS]; net=Net().to(dev); net.load_state_dict(torch.load(S+"/train/pre.pt")); fit(net,int(amount),3e-4,[(1,D,16,160,"y"),(.5,tr,8,160,"q"),(.3,D,6,160,"q")])
        torch.save(net.state_dict(),S+"/train/final.pt")
        for p in OTHER: guess(net,load(p)).tofile(p+".s2.f32")
    else:
        D=[load(p,("lap","app"),True) for p in GS]; who=lambda d:os.path.basename(d["p"])[:2]; prog=lambda d:re.match(r"\d+_[A-Za-z]+(\d)",os.path.basename(d["p"]))[1]
        t0=time.time()
        for w in sorted({who(d) for d in D}):
            for q in (sys.argv[4] if len(sys.argv)>4 else "123"):
                # Tested only on a player it never heard, playing chord progressions it never saw.
                test=[d for d in D if who(d)==w and prog(d)==q]; train=[d for d in D if who(d)!=w and prog(d)!=q]
                net=Net().to(dev); net.load_state_dict(torch.load(S+"/train/pre.pt")); fit(net,int(amount),3e-4,[(1,train,16,160,"y"),(.5,tr,8,160,"q"),(.3,train,6,160,"q")])
                for d in test: guess(net,d).tofile(d["p"]+".s1.f32")
                print(w,q,len(train),"train",len(test),"test",round(time.time()-t0),"s",flush=True)
        if len(sys.argv)<5 or sys.argv[4]=="1":
          for d in D: (d["q"].float()+1e-9).log().cpu().numpy().astype(np.float32).tofile(d["p"]+".tt.f32")
