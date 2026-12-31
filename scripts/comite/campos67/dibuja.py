"""Hoja con los planos (norte arriba, 1 px = 0,75 m) para mirarlos a ojo. Uso: dibuja.py [mlb]"""
import sys,numpy as np
from PIL import Image,ImageDraw
from lista import *
def hoja(L,f,n=6,s=235):
    I=Image.new('RGB',(n*s,-(-len(L)//n)*s),'white'); d=ImageDraw.Draw(I)
    for i,(t,g) in enumerate(L):
        g=np.array(g); la,lo=g.mean(0); x=(g[:,1]-lo)*111320*np.cos(np.radians(la)); y=(g[:,0]-la)*110540; x=x-(x.max()+x.min())/2; y=y-(y.max()+y.min())/2; X=i%n*s+s/2; Y=i//n*s+s/2+8; p=[(X+a/.75,Y-b/.75) for a,b in zip(x,y)]; d.line(p,fill='black',width=2); [d.ellipse((a-2,b-2,a+2,b+2),fill='red') for a,b in p]; d.text((i%n*s+4,i//n*s+2),t,fill='blue'); d.rectangle((i%n*s,i//n*s,i%n*s+s-1,i//n*s+s-1),outline='gray')
    I.save(f)
if __name__=='__main__':
    if len(sys.argv)>1:
        sys.path.insert(0,'../viento_uni'); from calib import L as M; import random; random.seed(4); K=[('MLB',n,g,az) for n,la,lo,az,g in M]; random.shuffle(K); hoja([(str(i),q[2]) for i,q in enumerate(K)],D+'ola3_campos67/m.png'); json.dump([(q[1],q[3]) for q in K],open(D+'ola3_campos67/m.json','w'))
    else: hoja([(k+' '+E[k][2][:28],g) for k,(w,g) in F.items()],D+'ola3_campos67/a.png'); print(len(F),sum(E[k][7] for k in F))
