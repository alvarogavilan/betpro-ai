"""Cortes fijados con el clima (salida_clima.txt), antes de mirar resultados."""
def reglas(A):
    fu,af,nr=A.src!='au',A.liga=='AFL',A.liga=='NRL'
    vi=A.dV>=8; ca=(A.dT>=8)&(A['T']>=22); fr=(A.dT<=-6)&(A.anual>=20); ll=(A.L>=2)&(A.f2<=.05)
    return {'F1 viento → Menos':(fu&vi,'menos'),'F2 calor → Menos':(fu&ca,'menos'),'F3 calor+visit. templado → local':(fu&ca&(A.nTvis<=A['T']-10),'loc'),
     'F4a frío → Menos':(fu&fr,'menos'),'F4b frío → Más':(fu&fr,'mas'),'F5a lluvia → Menos':(fu&ll,'menos'),'F5b lluvia → Más':(fu&ll,'mas'),
     'A1 AFL viento → Menos':(af&vi,'menos'),'A2 NRL viento → Menos':(nr&vi,'menos'),'A3 AFL lluvia → Menos':(af&ll,'menos'),'A4 NRL lluvia → Menos':(nr&ll,'menos')}
