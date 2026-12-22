"""PROTOCOLO de nba_fondo, FIJADO EL 22/12/2026 ANTES DE MIRAR NINGÚN RESULTADO.

Fases por fecha (hora del Este del partido):
  · CIERRE  (líneas de cierre 2007-26 a −110 o cuota real): 50 / 25 / 25 % de los partidos con línea, por orden de fecha.
  · DINERO  (ganador del partido en Polymarket, operaciones reales desde oct-2024): ENTRENO < 2026-01-01 ≤ ELEGIR < 2026-04-01 ≤ CIEGO.
  · MERCADO (todo lo que solo existe desde oct-2025: hándicap, total, partes, equipo y jugador en Polymarket y Kalshi):
            ENTRENO < 2026-03-01 ≤ ELEGIR < 2026-07-01 ≤ CIEGO (= temporada 2026-27 hasta el 21/12/2026).
  · CUARTOS (añadido el 22/12 al ver que cuartos y mitades por equipo solo existen desde oct-2026, antes de mirar ningún resultado suyo):
            50/25/25 % de la temporada 2026-27: ENTRENO < 2026-11-20 ≤ ELEGIR < 2026-12-07 ≤ CIEGO. Poca potencia: solo detecta ventajas enormes.
Umbrales y elección de variantes: solo con ENTRENO+ELEGIR (z > 1 en las dos y ROI > 0). El CIEGO se mira una vez, solo para las que pasan.
APRUEBA: CIEGO con ROI > 0, z > 1,65 (error agrupado por PARTIDO), n ≥ 80 y además p < 0,05/K, con K = nº de variantes de ese bloque que llegan al ciego.
Precio: el que se podía coger DESPUÉS de la señal. Kalshi: ask de la vela (1 min) + comisión 0,07·p(1−p) (redondeo aparte). Polymarket: primera
compra real de un tomador tras la señal + retraso, + 0,01 de deslizamiento + 0,05·p(1−p). Cierre de casas: −110 si no hay cuota.
Nunca se filtra por volumen final (elige por resultado), ni se descartan partidos por lo que pasa después de la señal.

Familias pre-registradas (lo NO probado antes en el repositorio):
 C  cierre 2007-26: incentivos de final de temporada con la clasificación reconstruida (eliminados, puesto cerrado, luchan por el corte),
    eliminatorias por nº de partido (1, 5, 6, 7, eliminación) y total frente a lo anotado en la serie, revancha contra el mismo rival en ≤3 días,
    ciudades de ocio con noche libre, fiestas (Año Nuevo, Navidad, Acción de Gracias, Super Bowl), último día antes del All-Star,
    Copa NBA, cambio de hora, total según el tamaño del hándicap.
 D  directo con marcador y reloj reales: modelo de probabilidad de victoria y de puntos restantes ajustado con temporadas ANTERIORES sin precios;
    favorito que va perdiendo, ventajas grandes, parciales, faltas de la estrella, final con faltas (total), prórroga, garbage time.
 P  jugador antes del partido: sesgo Más/Menos por estadística, línea y precio; compañero de una estrella ausente (parte oficial con hora);
    vuelta de lesión; riesgo de paliza; veteranos en back-to-back; rival; proyección simple contra el precio.
 L  noticias de lesión: compra a los N minutos de publicarse el parte.
 M  (añadida el 22/12 antes de mirarla) ser el CREADOR del precio en Polymarket: orden límite 1 céntimo mejor que la que se llevó una compra real
    de tomador (nosotros compramos el otro lado a 1−p+0,01, sin comisión). Una por mercado e instante fijado de antemano.
 Q  1.ª parte, cuartos, 2.ª parte y total por equipo: sesgos y coherencia con el total del partido."""
import math
import numpy as np, pandas as pd

CORTES = {'dinero': ('2026-01-01', '2026-04-01'), 'mercado': ('2026-03-01', '2026-07-01'), 'cuartos': ('2026-11-20', '2026-12-07')}
AZAR_PASA, Z_CIEGO = 0.159 ** 2, 1.645


def fase(fecha, que):
    a, b = CORTES[que]; f = pd.to_datetime(fecha)
    return np.where(f < pd.Timestamp(a), 0, np.where(f < pd.Timestamp(b), 1, 2))


def fee_k(p): return 0.07 * p * (1 - p)                     # Kalshi, tomador
def fee_p(p): return 0.05 * p * (1 - p)                     # Polymarket deportes, tomador


def ganancia(p, gana, casa):
    """Beneficio por unidad ARRIESGADA (1 = stake) al comprar a precio p (0-1). gana: 1/0/0,5 (nulo)."""
    c = p + (fee_k(p) if casa == 'k' else fee_p(p) + 0.01); return gana / c - 1


def zg(y, g):
    """n, ROI %, z con error agrupado por partido."""
    y = np.asarray(y, float); ok = ~np.isnan(y); y = y[ok]; g = np.asarray(g)[ok]; n = len(y)
    if n < 20: return n, float('nan'), 0.0
    m = y.mean(); s = pd.Series(y - m).groupby(g).sum().values; G = len(s)
    ee = math.sqrt((s ** 2).sum() * G / max(G - 1, 1)) / n
    return n, 100 * m, m / ee if ee > 0 else 0.0


class Bloque:
    def __init__(s, nombre, minimo=30): s.nombre, s.R, s.min = nombre, [], minimo

    def var(s, fam, nom, y, g, et):
        y, g, et = np.asarray(y, float), np.asarray(g), np.asarray(et)
        s.R.append((fam, nom, [zg(y[et == e], g[et == e]) for e in (0, 1, 2)]))

    def resumen(s, ver=True, pr=print):
        f = lambda r: f'{r[1]:+6.1f}% n{r[0]:5d} z{r[2]:+5.2f}'
        ev = [r for r in s.R if r[2][0][0] >= s.min and r[2][1][0] >= s.min]
        pasa = [r for r in ev if r[2][0][2] > 1 and r[2][1][2] > 1]
        if ver:
            u = None
            for r in s.R:
                if r[0] != u: pr(f'\n[{r[0]}]'); u = r[0]
                c = f'CIEGO {f(r[2][2])}' if r in pasa else 'ciego no mirado'
                pr(f'   {r[1][:66]:66s} {f(r[2][0])} | {f(r[2][1])} | {c}')
        K = max(len(pasa), 1); ap = []
        for r in pasa:
            n, roi, z = r[2][2]; p = 0.5 * math.erfc(z / math.sqrt(2)); lim = roi > 0 and z > Z_CIEGO and n >= 80
            ap.append((r, 'APRUEBA' if lim and p < 0.05 / K else 'pasa z pero no la corrección' if lim else 'falla'))
        nf = len({r[0] for r in s.R})
        pr(f'\n=== {s.nombre}: {nf} familias, {len(s.R)} variantes ({len(ev)} evaluables) · pasan ENTRENO+ELEGIR {len(pasa)} (azar ~{len(ev) * AZAR_PASA:.1f}) · '
           f'aprueban {sum(a[1] == "APRUEBA" for a in ap)} (azar ~{len(ev) * AZAR_PASA * 0.05:.2f} sin corregir)')
        for r, v in ap: pr(f'   {v}: [{r[0]}] {r[1]}: {f(r[2][0])} | {f(r[2][1])} | CIEGO {f(r[2][2])}')
        return pasa
