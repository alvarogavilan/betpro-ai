"""Orientación leída a ojo en la hoja de planos (dibuja.py), norte arriba, sin ver partidos. None = no se distingue.
Criterio: el home es la esquina pequeña y redondeada (fondo) con dos lados rectos largos en ángulo ≤ 90°; enfrente, la valla larga y curva."""
OJO={'97':None,'166':None,'115':None,'161':321,'78':110,'77':55,'72':47,'120':64,'270':64,'65':215,'85':23,'64':181,'95':160,'308':43,'269':155,'122':168,'79':138,'99':111,'129':72,'62':45,'297':42,'203':42,'123':5,'146':124,'136':139,'110':47,'102':165,'147':0,'274':205,'447':304,'185':135,'140':53,'119':46,'187':194,'90':137,'197':46}
# misma lectura, a ciegas y barajada, en los campos de la MLB y de primavera con orientación conocida (antes de ver cuál era cuál)
CAL={'CACTI Park of the Palm Beaches':45,'JetBlue Park':40,'Scottsdale Stadium':45,'Truist Park':157,'Goodyear Ballpark':45,'Oracle Park':88,'Clover Park':225,'Sloan Park':38,'Lee Health Sports Complex':27,'Camelback Ranch':135,'Publix Field at Joker Marchant Stadium':42,'Surprise Stadium':42,'Nationals Park':32,'Peoria Stadium':50,'Petco Park':0,'Roger Dean Chevrolet Stadium':59,'BayCare Ballpark':42}
# 24 campos universitarios al azar de los 71 ya fiables, leídos a ciegas
CALU=[224,46,153,37,21,34,119,194,136,44,72,189,135,160,122,133,201,26,134,132,138,150,22,164]
