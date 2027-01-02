import numpy as np
def dec(a):
    try: a=float(str(a).replace('+',''))
    except: return np.nan
    return 1+a/100 if a>=100 else 1-100/a if a<=-100 else np.nan
