import json,cv2,numpy as np,torch,random,time,sys
from torch import nn
torch.set_num_threads(3);cv2.setNumThreads(1)
L=[(i,t if not i.startswith('en_swsh') else '/'.join(x.zfill(3) for x in t.split('/'))) for i,t in json.load(open('strips.json'))];random.Random(5).shuffle(L);val,tr=L[:300],L[300:]
IM={i:cv2.imread(f'strips/{i}.jpg',0) for i,_ in L}
W,H=256,72;AB='0123456789/'
def modern(i):return i.startswith('ja_') or i.split('_')[1].startswith(('sv','swsh','sm','me'))
def crop(i,side,r,e=1):
    a=IM[i];x0,y0=(110,81) if side==0 else (698,85)
    j=lambda s:r.uniform(-s,s)*(.3+.7*e);sc=1+j(.05);ang=j(1.6)
    M=cv2.getRotationMatrix2D((x0+W/2,y0+36),ang,sc);M[0,2]+=-x0+j(13);M[1,2]+=-y0+j(11);M[0,1]+=j(.05)
    c=cv2.warpAffine(a,M,(W,H),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
    f=r.uniform(.42,1.1) if r.random()<.85*e else 1
    if f<1:c=cv2.resize(cv2.resize(c,None,fx=f,fy=f,interpolation=cv2.INTER_AREA),(W,H),interpolation=cv2.INTER_LINEAR)
    if r.random()<.7*e:c=cv2.GaussianBlur(c,(0,0),r.uniform(.4,2.2))
    if r.random()<.2*e:
        n=r.choice([3,5,7]);k=np.zeros((n,n),np.float32);k[n//2]=1/n
        c=cv2.filter2D(c,-1,k if r.random()<.5 else k.T)
    c=c.astype(np.float32)
    if r.random()<.35*e:
        g=np.zeros((H,W),np.float32);cv2.ellipse(g,(r.randrange(W),r.randrange(H)),(r.randrange(20,160),r.randrange(8,60)),r.randrange(180),0,360,1,-1);g=cv2.GaussianBlur(g,(0,0),18);c+=(250-c)*g*r.uniform(.1,.6)
    c=c*r.uniform(.45,1.15)+r.uniform(-10,35);c+=np.random.default_rng(r.randrange(1<<30)).normal(0,r.uniform(0,9)*e,c.shape)
    c=np.clip(c,0,255)
    return ((c-c.mean())/(c.std()+8)).astype(np.float32)
class DS(torch.utils.data.Dataset):
    def __init__(s,l,n):s.l=l;s.n=n
    def __len__(s):return s.n
    def __getitem__(s,k):
        r=random.Random(k*7919+5);i,t=s.l[r.randrange(len(s.l))];right=0 if modern(i) else 1
        side=right if r.random()<.85 else 1-right
        return torch.from_numpy(crop(i,side,r,min(1,k/s.n*3)))[None],[AB.index(c)+1 for c in t] if side==right else []
def col(b):
    x=torch.stack([a for a,_ in b]);y=[c for _,t in b for c in t];return x,torch.tensor(y),torch.tensor([len(t) for _,t in b])
def cb(i,o,k=3,s=1,p=1):return nn.Sequential(nn.Conv2d(i,o,k,s,p,bias=False),nn.BatchNorm2d(o),nn.ReLU())
net=nn.Sequential(cb(1,16,3,2),cb(16,32),nn.MaxPool2d(2,2),cb(32,64),cb(64,64),nn.MaxPool2d((2,1),(2,1)),cb(64,96),nn.MaxPool2d((2,1),(2,1)),cb(96,128,(4,5),1,(0,2)),nn.Dropout(.1),cb(128,96,(1,3),1,(0,1)),nn.Conv2d(96,12,1))
def dec(o):
    r=[];
    for s in o.argmax(1).squeeze(1).numpy():
        p=0;t=''
        for c in s:
            if c!=p and c:t+=AB[c-1]
            p=c
        r.append(t)
    return r
if __name__=='__main__':
    N=int(sys.argv[1]);B=48;opt=torch.optim.AdamW(net.parameters(),2e-3,weight_decay=1e-3);sch=torch.optim.lr_scheduler.OneCycleLR(opt,4e-3,N,pct_start=.15);ctc=nn.CTCLoss(zero_infinity=True)
    dl=torch.utils.data.DataLoader(DS(tr,N*B),B,shuffle=False,num_workers=3,collate_fn=col);t0=time.time()
    R=random.Random(1);V=[(torch.from_numpy(crop(i,0 if modern(i) else 1,R))[None],t) for i,t in val]
    for n,(x,y,l) in enumerate(dl,1):
        o=net(x).squeeze(2).permute(2,0,1).log_softmax(2);loss=ctc(o,y,torch.full((len(x),),o.shape[0]),l);opt.zero_grad();loss.backward();nn.utils.clip_grad_norm_(net.parameters(),2);opt.step();sch.step()
        if n%250==0 or n==N:
            net.eval()
            with torch.no_grad():p=dec(net(torch.stack([a for a,_ in V])))
            net.train();print(n,round(loss.item(),3),'val exact',sum(a==t for a,(_,t) in zip(p,V)),'/300',int(time.time()-t0),'s',flush=True);torch.save(net.state_dict(),'num.pt')
