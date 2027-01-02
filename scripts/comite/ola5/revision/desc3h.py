def sana(k):
    x=sorted((l,(y+1-n)/2) for l,y,n in k if y and n and 0<y<1 and 0<n<1 and .97<y+n<1.10)
    return len(x)>=3 and all(b[1]<a[1] for a,b in zip(x,x[1:]))
