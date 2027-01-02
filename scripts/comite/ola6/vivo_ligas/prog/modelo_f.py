import numpy as np
NA=['tier','am','am3','am6','am10','am15','am20','am25','asp','fvm','adm']
CA=['rit','s3','s2','sL','d_tpa','d_fta','d_tov','d_ore','d_pf','d_q','bon','d_upos','tf','tu']
def ridge(d,F,y,w,l=30.):
    X=d[F].values.astype(float); mu,sd=X.mean(0),X.std(0)+1e-9; X=(X-mu)/sd; m=np.average(y,weights=w); xm=np.average(X,axis=0,weights=w); Xc=X-xm; b=np.linalg.solve((Xc*w[:,None]).T@Xc+l*np.eye(len(F)),(Xc*w[:,None]).T@(y-m)); return dict(F=F,mu=mu,sd=sd,xm=xm,b=b,m=m)
pr=lambda M,d:M['m']+((d[M['F']].values.astype(float)-M['mu'])/M['sd']-M['xm'])@M['b']
