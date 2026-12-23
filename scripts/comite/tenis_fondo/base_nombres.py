"""Casa el orden de los jugadores entre dos mercados del mismo partido (a veces uno trae solo el apellido)."""
import re, unicodedata
def n(s): return re.sub(r'[^a-z ]', ' ', unicodedata.normalize('NFKD', str(s)).encode('ascii', 'ignore').decode().lower()).split()
def casa(a, b):
    """devuelve [i0, i1]: índice en b de cada lado de a; None si es ambiguo"""
    A, Bb = [set(n(x)) for x in a], [set(n(x)) for x in b]
    s = [[len(x & y) for y in Bb] for x in A]
    if s[0][0] + s[1][1] > s[0][1] + s[1][0] and (s[0][0] and s[1][1]): return [0, 1]
    if s[0][1] + s[1][0] > s[0][0] + s[1][1] and (s[0][1] and s[1][0]): return [1, 0]
    return None
