"""Sede de un partido de ESPN. La ciudad que da ESPN está mal en bastantes estadios (Barcelona de Guayaquil en «Quito», Sucre en «Cochabamba», Santa Fe en «Rosario»…): se corrige por estadio."""
import re
CAMPO=[(r'Jos[eé] Mar[ií]a Minella','Mar del Plata',-38.018,-57.582),(r'Ofelia Rosenzu','Carlos Casares',-35.62,-61.36),(r'Gigante de Villa Fox','Zárate',-34.10,-59.03),(r'Villa D[aá]lmine','Campana',-34.16,-58.96),(r'Brigadier Gral|15 de Abril','Santa Fe',-31.65,-60.72),
(r'Banco Pichinch|George Capwell|Christian Ben','Guayaquil',-2.19,-79.90),(r'Centenario de Armenia','Armenia',4.52,-75.70),(r'Sparebanken Sor|Sparebanken Sør','Kristiansand',58.16,8.03),(r'Brinco de Ouro|Mois[eé]s Lucarelli','Campinas',-22.91,-47.05),(r'Luis Valenzuel','Copiapó',-27.37,-70.34),
(r'Ciudad de Cuman','Ayacucho',-13.16,-74.22),(r'Municipal de B[eé]?r?nal','Bernal',-5.46,-80.75),(r'Ol[ií]mpico Patria','Sucre',-19.04,-65.26),(r'Bicentenario de Villa','Villa Tunari',-16.97,-65.42),(r'Carlos Vil','Entre Ríos',-17.20,-64.40),(r'10 de Diciembr','Cruz Azul Hidalgo',20.02,-99.33),(r'^Nagai|Yanmar','Osaka',34.61,135.52)]
TECHO=re.compile(r"Mercedes-Benz|BC Place|3Arena|Tele2|Friends Arena|Strawberry Arena|Daiwa House|Sapporo Dome|Premist|Parken|Baixada|M[aá]rio Celso|Allianz Field Dome|AT&T Stadium|NRG Stadium|State Farm Stadium|Noevir|Kobe Wing|Misaki|Bernab|Banorte Dome|Snowdon",re.I)
def clave(p):
    s=p.get('sede') or {}; a=s.get('address') or {}; n=s.get('fullName') or ''; h=((p.get('eq') or {}).get('home') or {}).get('nom') or ''
    if h=='Ayacucho FC' and a.get('city')=='Huánuco': return 'Ayacucho*',(-13.16,-74.22)
    for r,c,la,lo in CAMPO:
        if re.search(r,n): return c+'*',(la,lo)
    return f"{a.get('city')}|{a.get('country')}",None
def techo(p): return bool(TECHO.search((p.get('sede') or {}).get('fullName') or ''))
