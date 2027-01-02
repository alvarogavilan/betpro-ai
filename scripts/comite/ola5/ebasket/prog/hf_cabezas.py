# primer mercado de cada trozo del archivo público de operaciones de Kalshi (Hugging Face), para saber dónde están los de baloncesto esport
import requests,json,time,re
D='/home/user/ag_datos/ola5/ebasket/'; S=requests.Session(); F=json.load(open(D+'hf_lista.json')); o=open(D+'hf_cabezas.txt','w')
for p,n in F:
    L=[]
    for off in ([0,n//2] if n>3e8 else [0]):
        try:
            r=S.get('https://huggingface.co/datasets/RooseveltHonaker/kalshi-trades-data/resolve/main/'+p,headers={'Range':f'bytes={off}-{off+(300 if off==0 else 200000)}'},timeout=60)
            if r.status_code==429: print('429, paro'); raise SystemExit
            t=r.text; m=re.search(r'"window":\s*"([^"]+)","ticker":\s*"([^"]+)"',t); k=re.findall(r'"ticker":"([^"]+)"',t)
            L.append((m.group(1)[:16],m.group(2)) if m else ('-',k[0] if k else '-'))
        except SystemExit: raise
        except Exception as e: L.append(('err',str(e)[:40]))
    o.write(f'{p}\t{n}\t{L}\n'); o.flush(); time.sleep(.1)
