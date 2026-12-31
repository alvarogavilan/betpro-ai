"""Umbral de amarillas por liga y temporada (año de inicio) y días hasta que se cumple. Comprobado con ausencias reales."""
T=lambda a,b,n,k=None:[a+i*(k or b-a) for i in range(n)]
def regla(c,s):
    """-> (umbrales, días mínimos hasta el partido que se pierde, jornada límite del primer ciclo)"""
    if c=='NL1': return ([5,7,9,11],0,99) if s<2014 else ([5,10],0,99)
    if c in('TR1','RU1','UKR1','C1','PL1','SA1','SER1','TS1','NO1','JAP1'): return [4,8,12],0,99
    if c=='FR1': return ([5,10],10,99) if s>=2025 else ([3],10,99)
    if c=='SC1': return [6,12],14 if s<2022 else 7,99 if s<2018 else 19
    if c in('A1','RSK1','ARG1','MEX1'): return [5,10],0,99
    if c=='RO1': return [4,7],0,99
    if c=='SE1': return [3,6],0,99
    if c=='BRA1': return [3,6,9,12],0,99
    if c=='KR1': return ([3,6,9] if s<2025 else [4,8]),0,99
    if c=='IT1': return ([4,8,12] if s<2015 else [5,10,14,17]),0,99
    if c=='PO1': return [5,9,12,14],0,99
    if c in('ES1','L1','BE1'): return [5,10,15],0,99
    if c=='GB1': return [5,10],0,19
    if c=='DK1': return ([3] if s<2016 else [4]),0,99
    if c=='GR1': return ([3,6,9] if s>=2023 else [4,7]),0,99
