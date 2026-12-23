import re, unicodedata


def norm(s):
    s = unicodedata.normalize('NFKD', (s or '').replace('ł', 'l').replace('Ł', 'L').replace('ø', 'o').replace('đ', 'd').replace('ı', 'i')).encode('ascii', 'ignore').decode().lower()
    return ' '.join(w for w in re.sub(r'[^a-z ]', ' ', s.replace("'", '').replace('.', '')).split() if w not in ('jr', 'sr', 'iii', 'ii'))
