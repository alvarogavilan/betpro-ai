import io,requests,pyarrow.parquet as pq
S=requests.Session()
class R(io.RawIOBase):
    def __init__(s,u):
        s.u=u; r=S.head(u,allow_redirects=True,timeout=60); r.raise_for_status(); s.n=int(r.headers['Content-Length']); s.p=0; s.b=0; s.f=r.url
    def seekable(s): return True
    def readable(s): return True
    def seek(s,o,w=0): s.p={0:o,1:s.p+o,2:s.n+o}[w]; return s.p
    def tell(s): return s.p
    def read(s,k=-1):
        if k<0:k=s.n-s.p
        if k==0: return b''
        for i in range(4):
            r=S.get(s.f,headers={'Range':f'bytes={s.p}-{s.p+k-1}'},timeout=90)
            if r.status_code==206: break
            r2=S.head(s.u,allow_redirects=True,timeout=60); s.f=r2.url
        assert r.status_code==206,r.status_code
        s.p+=len(r.content); s.b+=len(r.content); return r.content
    def readinto(s,b):
        d=s.read(len(b)); b[:len(d)]=d; return len(d)
def abre(u):
    r=R(u); return r,pq.ParquetFile(r,pre_buffer=False)
