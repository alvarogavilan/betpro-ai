"""evento de Kalshi ↔ partido de ESPN, con el emparejador de basket_vivo/fotos.py sin tocar (solo su primera parte)"""
import sys,pickle; src=open('/home/user/betpro-ai/scripts/comite/basket_vivo/fotos.py').read().split('MIN = [4')[0]; O=sys.argv[3]; exec(src); pickle.dump(UN,open(O,'wb'))
