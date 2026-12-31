"""Planos de los campos que faltaban: los de nombre (estado.json) más los emparejados a mano por etiqueta de OSM (nombre antiguo, operador o estadio contiguo)"""
import json,numpy as np
D='/home/user/ag_datos/'; S=json.load(open(D+'ola3_campos67/estado.json')); O={w['id']:w for w in json.load(open(D+'vuni/osm.json'))['campos']}; E={x[0]:x for x in json.load(open('../viento_uni/estadios.json'))}
MANO={'123':45845312,'146':48704642,'136':898543993,'110':977585157,'102':309295991,'147':134193255,'274':55660948,'447':318567520,'185':51103841,'140':145432259,'119':159890354,'187':74635439,'90':166499566,'197':510033506}
F={k:(s['way'],s['g']) for k,s in S.items() if not s['ok'] and s['g']}; F.update({k:(w,O[w]['g']) for k,w in MANO.items()})
