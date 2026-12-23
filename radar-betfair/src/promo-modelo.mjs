// Compartido con la calculadora de la app (scripts/comite/app/plan_app.html): si cambia aquí, cambia allí (lo comprueba el test).
export function promoModelo(){
  // P(va 2 goles arriba y no gana) de un equipo, partido a partido. Entrenado con 2005-may 2024: scripts/comite/pago_anticipado/partido_a_partido.py
  var C = {"b0": -4.1172088, "b": [0.1119995, -0.11323567, -0.013579217, 0.016324144, 0.02280318], "mu": [-4.2752561, 18.348227, 0.5, 0.96285897, -0.61530218], "sd": [0.26535337, 2.309733, 0.5, 0.11009525, 0.76118044]},
      C2 = {"b0": -4.0881405, "b": [0.11540795, -0.10770986, -0.020341068, -0.068426876, 0.023357658], "mu": [-4.5667118, 20.94435, 0.5, 0.85148928, -0.6096743], "sd": [0.29915312, 2.8121528, 0.5, 0.13856516, 0.77445638]},   // solo con el 1X2, si no hay más/menos: ligas_mundo.py
      NG = 14, G = [], W = [], O = [], L = [], Z = [], I = [], J = [], F = [1], k, i, j;
  for (k = 1; k < 40; k++) F[k] = F[k - 1] * k;
  function poi(n, a){ return Math.exp(-a) * Math.pow(a, n) / F[n]; }
  function dos(q){                                   // por n.º de goles: ha ido +2 y al final no gana
    var D = {'0_0': 1}, out = [0];
    for (var n = 0; n < NG; n++){
      var E = {}, s = 0;
      for (var c in D){ var x = c.split('_'), d = +x[0], h = +x[1];
        [[1, q], [-1, 1 - q]].forEach(function(g){ var e = d + g[0], key = e + '_' + (h || e >= 2 ? 1 : 0); E[key] = (E[key] || 0) + D[c] * g[1]; }); }
      D = E; for (var y in D){ var z = y.split('_'); if (+z[1] && +z[0] <= 0) s += D[y]; } out.push(s);
    }
    return out;
  }
  var U = []; for (k = 0; k <= 200; k++) U.push(dos(k / 200));
  for (i = 0; i < 90; i++) G.push((15 + 5 * i) / 100);
  for (i = 0; i < 90; i++) for (j = 0; j < 90; j++){
    var a = G[i], b = G[j], w = 0, l = 0, z = 0, m = a + b, u = U[Math.round(200 * a / m)], cb = 0, ca = 0;
    for (k = 0; k < 16; k++){ var pa = poi(k, a), pb = poi(k, b); w += pa * cb; l += pb * ca; cb += pb; ca += pa; }
    for (k = 0; k <= NG; k++) z += poi(k, m) * u[k];
    W.push(w); L.push(l); O.push(1 - poi(0, m) - poi(1, m) - poi(2, m)); Z.push(z); I.push(a); J.push(b);
  }
  return function(gana, empate, pierde, mas, menos, local){       // cuotas 1X2 vistas desde el equipo, más y menos de 2,5
    var t = 1 / gana + 1 / empate + 1 / pierde, pw = 1 / gana / t, pl = 1 / pierde / t, con = mas > 1 ? 1 : 0, po = menos > 1 ? (1 / mas) / (1 / mas + 1 / menos) : 1 / mas / 1.055, K = con ? C : C2, B = [], q;
    for (q = 0; q < W.length; q++){ var d = Math.pow(pw - W[q], 2) + (con && Math.pow(po - O[q], 2)) + Math.pow(pl - L[q], 2);
      if (B.length < 4 || d < B[3][0]){ B.push([d, q]); B.sort(function(x, y){ return x[0] - y[0]; }); if (B.length > 4) B.pop(); } }
    var s = 0, an = 0, g = 0; B.forEach(function(x){ var v = 1 / (x[0] + 1e-6); s += v; an += v * Z[x[1]]; g += v * (I[x[1]] + J[x[1]]); }); an /= s; g /= s;
    var lg = Math.log(an / (1 - an)), X = [lg, lg * lg, local ? 1 : 0, Math.log(g), Math.log(pw / (1 - pw))], r = K.b0;
    X.forEach(function(v, n){ r += K.b[n] * (v - K.mu[n]) / K.sd[n]; });
    return 1 / (1 + Math.exp(-r));
  };
}
