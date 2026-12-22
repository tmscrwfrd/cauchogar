/* =========================================================
   CauchoHogar — Datos del modelo
   Expone window.CAUCHO: modelo de sensibilidad multi-driver
   (dashboard) + catálogo de casos de uso (scroll infinito).

   Fuente: tabs "DRIVERS (1) v2", "PROPUESTA AL INVERSOR v2" y
   "OUTPUT v2" de la sheet PdN CAUCHOGAR (leídas el 22/12/2026).
   VAN/TIR por driver = puntos reales del flujo del PROYECTO a 10
   años (interpolados linealmente entre los escenarios de la sheet).
   CMU y Resultado operativo se derivan analíticamente.
   ========================================================= */
(function () {
  "use strict";

  /* ---- Valores base (Año 7 estabilizado / proyecto 10 años) ---- */
  var BASE = {
    precio:    59857,            // $/m² PPP
    cvu:       34374,            // $/m² costo variable unitario
    mp:        4874,             // $/m² gránulo SBR (anexo 5: $718M año 7 / m² año 7)
    volMensual:12276,            // m²/mes
    volAnual:  147310,           // m²/año
    cfMensual: 175314220,        // $/mes costos fijos
    cfAnual:   2103770637,       // $/año
    cmu:       25483,            // $/m² contribución marginal unitaria
    van:       5857,             // M$  VAN base del proyecto
    tir:       60.2,             // %   TIR base del proyecto
    tasaInv:   10.88,            // %   tasa de descuento
    corte:     10.88,            // %   tasa de corte
    dol:       2.3               // x   apalancamiento operativo
  };
  BASE.resultadoOp = (BASE.cmu * BASE.volAnual - BASE.cfAnual) / 1e6; // M$/año

  /* Interpolación lineal entre las anclas pcts -> pts. Devuelve null si la
     sheet no tiene TIR (n/a) en alguno de los extremos del tramo. */
  function lerp(pcts, pts, pct) {
    if (pct <= pcts[0]) return pts[0];
    for (var i = 1; i < pcts.length; i++) {
      if (pct === pcts[i]) return pts[i];
      if (pct < pcts[i]) {
        var a = pts[i - 1], b = pts[i];
        if (pct === pcts[i - 1]) return a;
        if (a === null || b === null) return null;
        return a + (b - a) * (pct - pcts[i - 1]) / (pcts[i] - pcts[i - 1]);
      }
    }
    return pts[pts.length - 1];
  }

  /* ---- Drivers (VAN/TIR se completan desde SCENARIOS) ---- */
  var DRIVERS = [
    {
      key: "precio", label: "Precio", sliderLabel: "Variación de Precio",
      unidad: "$/m²", crit: 1,
      value: function (d) { return BASE.precio * (1 + d); },
      cmu:   function (d) { return BASE.precio * (1 + d) - BASE.cvu; },
      ro:    function (d) { return ((BASE.precio * (1 + d) - BASE.cvu) * BASE.volAnual - BASE.cfAnual) / 1e6; }
    },
    {
      key: "volumen", label: "Volumen", sliderLabel: "Variación de Volumen",
      unidad: "m²/mes", crit: 2,
      value: function (d) { return BASE.volMensual * (1 + d); },
      cmu:   function ()  { return BASE.cmu; },
      ro:    function (d) { return (BASE.cmu * BASE.volAnual * (1 + d) - BASE.cfAnual) / 1e6; }
    },
    {
      key: "cvu", label: "Costo variable", sliderLabel: "Variación de Costo Variable (CVU)",
      unidad: "$/m²", crit: 3, adverseUp: true,
      value: function (d) { return BASE.cvu * (1 + d); },
      cmu:   function (d) { return BASE.precio - BASE.cvu * (1 + d); },
      ro:    function (d) { return ((BASE.precio - BASE.cvu * (1 + d)) * BASE.volAnual - BASE.cfAnual) / 1e6; }
    },
    {
      key: "cf", label: "Costos fijos", sliderLabel: "Variación de Costos Fijos",
      unidad: "$/mes", crit: 4, adverseUp: true,
      value: function (d) { return BASE.cfMensual * (1 + d); },
      cmu:   function ()  { return BASE.cmu; },
      ro:    function (d) { return (BASE.cmu * BASE.volAnual - BASE.cfAnual * (1 + d)) / 1e6; }
    },
    {
      key: "mp", label: "Materia prima", sliderLabel: "Variación de Materia Prima (SBR)",
      unidad: "$/m²", crit: 5, adverseUp: true,
      value: function (d) { return BASE.mp * (1 + d); },
      cmu:   function (d) { return BASE.cmu - BASE.mp * d; },
      ro:    function (d) { return ((BASE.cmu - BASE.mp * d) * BASE.volAnual - BASE.cfAnual) / 1e6; }
    }
  ];

  function driverByKey(key) {
    for (var i = 0; i < DRIVERS.length; i++) if (DRIVERS[i].key === key) return DRIVERS[i];
    return DRIVERS[0];
  }

  /* Outputs de un driver para una variación dada (pct -25..25) */
  function computeDriver(key, pct) {
    var dr = driverByKey(key), d = pct / 100;
    return {
      deltaPct: pct,
      value: dr.value(d),
      cmu: dr.cmu(d),
      resultadoOp: dr.ro(d),     // M$
      van: lerp(dr.pcts, dr.van, pct),    // M$
      tir: lerp(dr.pcts, dr.tir, pct)     // %
    };
  }

  /* Serie -25..+25 (paso 1) para las mini-gráficas */
  function seriesDriver(key) {
    var out = [];
    for (var v = -25; v <= 25; v++) out.push(computeDriver(key, v));
    return out;
  }

  /* Banda donde el VAN cruza de positivo a negativo (o nota) */
  function breakeven(key) {
    var s = seriesDriver(key);
    for (var i = 1; i < s.length; i++) {
      var a = s[i - 1].van, b = s[i].van;
      if (a === null || b === null) continue;
      if ((a >= 0 && b < 0) || (a < 0 && b >= 0)) {
        var lo = Math.min(s[i - 1].deltaPct, s[i].deltaPct);
        var hi = Math.max(s[i - 1].deltaPct, s[i].deltaPct);
        return "Entre " + lo + "% y " + hi + "%";
      }
    }
    return s[0].van >= 0 && s[s.length - 1].van >= 0
      ? "VAN positivo en todo el rango"
      : "VAN negativo en todo el rango";
  }

  /* ============================================================
     Escenario COMBINADO (todos los drivers a la vez)
     Superposición de primer orden: combinado = base + Σ (driver_i − base).
     Cada driver aporta su impacto individual (su curva/analítica real).
     Exacto cuando hay un solo driver ≠ 0; aproxima interacciones cuando
     hay varios. CVU y MP se solapan parcialmente (MP es parte del CVU),
     así que moverlos juntos suma ambos impactos.
     ============================================================ */
  var METRIC_BASE = { cmu: BASE.cmu, resultadoOp: BASE.resultadoOp, van: BASE.van, tir: BASE.tir };

  function deltaOf(deltas, key) { return (deltas && deltas[key]) ? deltas[key] : 0; }

  /* Resultados combinados para un mapa de variaciones { key: pct, ... } */
  function computeCombined(deltas) {
    var out = {
      cmu: METRIC_BASE.cmu, resultadoOp: METRIC_BASE.resultadoOp,
      van: METRIC_BASE.van, tir: METRIC_BASE.tir
    };
    for (var i = 0; i < DRIVERS.length; i++) {
      var key = DRIVERS[i].key, pct = deltaOf(deltas, key);
      if (!pct) continue;
      var r = computeDriver(key, pct);
      out.cmu         += r.cmu - METRIC_BASE.cmu;
      out.resultadoOp += r.resultadoOp - METRIC_BASE.resultadoOp;
      out.van         += r.van - METRIC_BASE.van;
      out.tir          = (out.tir === null || r.tir === null) ? null : out.tir + r.tir - METRIC_BASE.tir;
    }
    return out;
  }

  /* Serie -25..+25 del driver activo con los demás fijos en sus valores guardados.
     Por superposición, equivale a la curva del driver activo desplazada por el
     offset constante de los demás. */
  function seriesCombined(activeKey, deltas) {
    var off = { cmu: 0, resultadoOp: 0, van: 0, tir: 0 };
    for (var i = 0; i < DRIVERS.length; i++) {
      var key = DRIVERS[i].key;
      if (key === activeKey) continue;
      var pct = deltaOf(deltas, key);
      if (!pct) continue;
      var r = computeDriver(key, pct);
      off.cmu += r.cmu - METRIC_BASE.cmu;
      off.resultadoOp += r.resultadoOp - METRIC_BASE.resultadoOp;
      off.van += r.van - METRIC_BASE.van;
      off.tir = (off.tir === null || r.tir === null) ? null : off.tir + r.tir - METRIC_BASE.tir;
    }
    var arr = [];
    for (var v = -25; v <= 25; v++) {
      var c = computeDriver(activeKey, v);
      arr.push({
        deltaPct: v,
        cmu: c.cmu + off.cmu,
        resultadoOp: c.resultadoOp + off.resultadoOp,
        van: c.van + off.van,
        tir: (c.tir === null || off.tir === null) ? null : c.tir + off.tir
      });
    }
    return arr;
  }

  /* Punto de quiebre (VAN < 0) del driver activo dentro del escenario combinado */
  function breakevenCombined(activeKey, deltas) {
    var s = seriesCombined(activeKey, deltas);
    for (var i = 1; i < s.length; i++) {
      var a = s[i - 1].van, b = s[i].van;
      if (a === null || b === null) continue;
      if ((a >= 0 && b < 0) || (a < 0 && b >= 0)) {
        var lo = Math.min(s[i - 1].deltaPct, s[i].deltaPct);
        var hi = Math.max(s[i - 1].deltaPct, s[i].deltaPct);
        return "Entre " + lo + "% y " + hi + "%";
      }
    }
    return s[0].van >= 0 && s[s.length - 1].van >= 0
      ? "VAN positivo en todo el rango"
      : "VAN negativo en todo el rango";
  }

  /* Lista liviana de drivers para construir las tabs */
  var DRIVER_LIST = DRIVERS.map(function (dr) {
    return { key: dr.key, label: dr.label, sliderLabel: dr.sliderLabel, unidad: dr.unidad, crit: dr.crit };
  });

  /* ---- Catálogo de casos de aplicación ---- */
  var CASES = [
    /* Primero las que tienen foto */
    { titulo: "Hogares con niños",   tag: "Familia",     desc: "Cuartos y áreas de juego protegidas sin renunciar al diseño.",                              metrica: "Premium asequible", img: "assets/img/lifestyle.webp", alt: "Adulto mayor con bastón y un niño jugando sobre piso de caucho CaucHogar en un patio" },
    { titulo: "Geriátricos",        tag: "Salud",        desc: "Pasillos y habitaciones con amortiguación de impacto para residencias de adultos mayores.", metrica: "Caídas −68%", img: "assets/img/rubber-tile-hero.webp", alt: "Patio de estar con sillones sobre piso de caucho CaucHogar en una residencia" },
    { titulo: "Colegios",            tag: "Educación",    desc: "Patios, gimnasios y zonas de recreo con superficie anti-impacto.",                          metrica: "Norma seguridad", img: "assets/img/playground.webp", alt: "Baldosas de caucho rojas y verdes en un patio de juegos con tobogán" },
    { titulo: "Patios y Decks",        tag: "Hogar",        desc: "Espacios exteriores.",                                 metrica: "Lavable", img: "assets/img/walkway.webp", alt: "Sendero de baldosas de caucho gris en un patio con jardín" },
    { titulo: "Espacios creativos",  tag: "Cultura",      desc: "Para tu Taller o invernadero.",                        metrica: "Modular", img: "assets/img/invernadero.webp", alt: "Invernadero con macetas y banco de trabajo sobre piso de caucho CaucHogar" },
    { titulo: "Terrazas verdes",     tag: "Exterior",     desc: "Pisos sostenibles para balcones y terrazas urbanas.",                                       metrica: "100% reciclado", img: "assets/img/outdoorlounge.webp", alt: "Lounge exterior con sofá y brasero sobre piso de caucho CaucHogar" },
    /* Después las que no tienen foto */
    { titulo: "Guarderías",          tag: "Educación",    desc: "Salas de juego seguras donde los más chicos pueden moverse libremente.",                    metrica: "Lesiones −70%" },
    { titulo: "Gimnasios",           tag: "Deporte",      desc: "Zonas de peso libre y funcional con absorción de vibración y ruido.",                       metrica: "Ruido −40%" },
    { titulo: "Bordes de pileta",    tag: "Hogar",        desc: "Superficie antideslizante para zonas húmedas y solárium.",                                  metrica: "Antideslizante" },
    { titulo: "Centros de rehab.",   tag: "Salud",        desc: "Pisos seguros para terapia y movilidad asistida.",                                          metrica: "Accesible" },
    { titulo: "Coworkings",          tag: "Oficinas",     desc: "Áreas de descanso y break con confort acústico y térmico.",                                 metrica: "ESG ready" },
    { titulo: "Retail construcción", tag: "B2B · Distribución", desc: "Línea premium para corralones y retailers de materiales.",                                  metrica: "Margen alto" }
  ];

  /* ---- Escenarios completos por driver (sheet DRIVERS (1) v2, anexos 1-5) ----
     ff = flujo de fondos del PROYECTO por año 0..10 en M$; van en M$; tir en %
     (null = n/a en la sheet). Los cinco anexos comparten la misma base. */
  var SCENARIOS = [
    { key: "precio", label: "Precio", rows: [
      { d: -25, ff: [-354, -1106, -715, -541, -538, -541, -471, -515, -475, -363, -385], van: -4001, tir: null },
      { d: -20, ff: [-354, -1086, -490, -263, -174, -124, 0, -42, 16, 145, 116], van: -2029, tir: -26.3 },
      { d: -15, ff: [-354, -1066, -266, 15, 191, 293, 472, 431, 507, 653, 616], van: -58, tir: 10.2 },
      { d: -10, ff: [-354, -1046, -41, 293, 556, 710, 944, 903, 998, 1161, 1116], van: 1914, tir: 29.8 },
      { d: -5, ff: [-354, -1027, 184, 572, 921, 1127, 1415, 1376, 1489, 1668, 1617], van: 3886, tir: 45.8 },
      { d: 0, ff: [-354, -1007, 408, 850, 1285, 1544, 1887, 1849, 1980, 2176, 2117], van: 5857, tir: 60.2 },
      { d: 5, ff: [-354, -987, 633, 1128, 1650, 1961, 2359, 2321, 2471, 2684, 2618], van: 7829, tir: 73.8 },
      { d: 10, ff: [-354, -967, 857, 1406, 2015, 2378, 2830, 2794, 2962, 3192, 3118], van: 9800, tir: 86.7 },
      { d: 15, ff: [-354, -948, 1082, 1684, 2379, 2795, 3302, 3267, 3453, 3699, 3618], van: 11772, tir: 99.2 },
      { d: 20, ff: [-354, -928, 1307, 1963, 2744, 3212, 3774, 3739, 3944, 4207, 4119], van: 13743, tir: 111.4 },
      { d: 25, ff: [-354, -908, 1531, 2241, 3109, 3629, 4245, 4212, 4435, 4715, 4619], van: 15715, tir: 123.2 }
    ] },
    { key: "cvu", label: "Costo variable", rows: [
      { d: -25, ff: [-354, -896, 965, 1501, 2105, 2466, 2913, 2882, 3063, 3271, 3197], van: 10325, tir: 93.6 },
      { d: -15, ff: [-354, -940, 742, 1240, 1777, 2097, 2502, 2469, 2630, 2833, 2765], van: 8538, tir: 80.3 },
      { d: -5, ff: [-354, -985, 520, 980, 1449, 1728, 2092, 2055, 2196, 2395, 2333], van: 6751, tir: 67.0 },
      { d: 0, ff: [-354, -1007, 408, 850, 1285, 1544, 1887, 1849, 1980, 2176, 2117], van: 5857, tir: 60.2 },
      { d: 5, ff: [-354, -1029, 297, 720, 1121, 1359, 1682, 1642, 1763, 1957, 1901], van: 4964, tir: 53.4 },
      { d: 15, ff: [-354, -1074, 74, 459, 793, 990, 1272, 1229, 1330, 1519, 1469], van: 3176, tir: 39.3 },
      { d: 25, ff: [-354, -1118, -149, 199, 465, 622, 861, 816, 897, 1081, 1037], van: 1389, tir: 24.3 }
    ] },
    { key: "volumen", label: "Volumen", rows: [
      { d: -25, ff: [-354, -997, -177, 79, 242, 330, 494, 455, 546, 670, 637], van: 235, tir: 13.7 },
      { d: -15, ff: [-354, -1001, 57, 387, 659, 815, 1051, 1013, 1120, 1272, 1229], van: 2484, tir: 35.5 },
      { d: -5, ff: [-354, -1005, 291, 696, 1077, 1301, 1608, 1570, 1693, 1875, 1821], van: 4733, tir: 52.6 },
      { d: 0, ff: [-354, -1007, 408, 850, 1285, 1544, 1887, 1849, 1980, 2176, 2117], van: 5857, tir: 60.2 },
      { d: 5, ff: [-354, -1009, 525, 1004, 1494, 1787, 2166, 2127, 2267, 2477, 2413], van: 6982, tir: 67.5 },
      { d: 15, ff: [-354, -1013, 759, 1312, 1911, 2272, 2723, 2685, 2840, 3080, 3005], van: 9231, tir: 81.1 },
      { d: 25, ff: [-354, -1017, 994, 1621, 2329, 2758, 3280, 3242, 3414, 3682, 3597], van: 11480, tir: 93.7 }
    ] },
    { key: "cf", label: "Costos fijos", rows: [
      { d: -25, ff: [-354, -774, 794, 1254, 1723, 2044, 2412, 2375, 2510, 2708, 2650], van: 8436, tir: 86.9 },
      { d: -15, ff: [-354, -867, 640, 1092, 1548, 1844, 2202, 2164, 2298, 2495, 2437], van: 7404, tir: 75.7 },
      { d: -5, ff: [-354, -960, 485, 931, 1373, 1644, 1992, 1954, 2086, 2282, 2224], van: 6373, tir: 65.2 },
      { d: 0, ff: [-354, -1007, 408, 850, 1285, 1544, 1887, 1849, 1980, 2176, 2117], van: 5857, tir: 60.2 },
      { d: 5, ff: [-354, -1054, 331, 769, 1198, 1444, 1782, 1743, 1874, 2070, 2011], van: 5341, tir: 55.4 },
      { d: 15, ff: [-354, -1147, 177, 607, 1022, 1243, 1572, 1533, 1661, 1857, 1798], van: 4310, tir: 46.1 },
      { d: 25, ff: [-354, -1240, 22, 445, 847, 1043, 1362, 1323, 1449, 1644, 1585], van: 3278, tir: 37.3 }
    ] },
    { key: "mp", label: "Materia prima", rows: [
      { d: -25, ff: [-354, -995, 504, 962, 1427, 1701, 2064, 2028, 2167, 2370, 2311], van: 6626, tir: 65.8 },
      { d: -15, ff: [-354, -1000, 466, 917, 1370, 1638, 1993, 1956, 2092, 2292, 2234], van: 6318, tir: 63.6 },
      { d: -5, ff: [-354, -1005, 427, 872, 1314, 1575, 1922, 1885, 2017, 2215, 2156], van: 6011, tir: 61.3 },
      { d: 0, ff: [-354, -1007, 408, 850, 1285, 1544, 1887, 1849, 1980, 2176, 2117], van: 5857, tir: 60.2 },
      { d: 5, ff: [-354, -1009, 389, 827, 1257, 1512, 1852, 1813, 1942, 2137, 2078], van: 5703, tir: 59.1 },
      { d: 15, ff: [-354, -1014, 351, 782, 1200, 1449, 1781, 1741, 1867, 2060, 2001], van: 5396, tir: 56.8 },
      { d: 25, ff: [-354, -1019, 312, 738, 1144, 1387, 1710, 1669, 1792, 1982, 1923], van: 5088, tir: 54.5 }
    ] }
  ];

  /* Cada driver toma sus anclas de % y VAN/TIR de sus escenarios */
  DRIVERS.forEach(function (dr) {
    SCENARIOS.forEach(function (g) {
      if (g.key !== dr.key) return;
      dr.pcts = g.rows.map(function (r) { return r.d; });
      dr.van  = g.rows.map(function (r) { return r.van; });
      dr.tir  = g.rows.map(function (r) { return r.tir; });
    });
  });

  /* Tornado: amplitud de VAN (favorable vs adverso) por driver */
  var TORNADO = DRIVERS.map(function (dr) {
    var hi = Math.max.apply(null, dr.van);
    var lo = Math.min.apply(null, dr.van);
    return {
      key: dr.key, label: dr.label, rank: dr.crit,
      vanFav: hi, vanAdv: lo, vanBase: BASE.van, amplitud: hi - lo
    };
  }).sort(function (a, b) { return a.rank - b.rank; });

  /* ---- Escenarios en base INVERSOR (PROPUESTA AL INVERSOR v2) ----
     El inversor recibe el 100% del flujo en los años 0-3 y el 45% en los
     años 4-10. VAN/TIR se recalculan del flujo resultante. */
  var INVESTOR_SHARE = [1, 1, 1, 1, 0.45, 0.45, 0.45, 0.45, 0.45, 0.45, 0.45];

  function npvOf(ff, ratePct) {
    var r = 1 + ratePct / 100, s = 0;
    for (var i = 0; i < ff.length; i++) s += ff[i] / Math.pow(r, i);
    return s;
  }
  /* TIR en %: primer cruce de signo del VPN barriendo -90..500%, afinado por bisección */
  function irrOf(ff) {
    var lo = null, hi = null, prev = npvOf(ff, -95);
    for (var r = -90; r <= 500; r += 5) {
      var v = npvOf(ff, r);
      if ((prev > 0) !== (v > 0)) { lo = r - 5; hi = r; break; }
      prev = v;
    }
    if (lo === null) return null;
    for (var k = 0; k < 60; k++) {
      var m = (lo + hi) / 2;
      if ((npvOf(ff, lo) > 0) !== (npvOf(ff, m) > 0)) hi = m; else lo = m;
    }
    return (lo + hi) / 2;
  }

  var SCENARIOS_INV = SCENARIOS.map(function (g) {
    return { key: g.key, label: g.label, rows: g.rows.map(function (r) {
      var ff = r.ff.map(function (v, i) { return v * INVESTOR_SHARE[i]; });
      var tir = irrOf(ff);
      return {
        d: r.d, ff: ff,
        van: Math.round(npvOf(ff, BASE.tasaInv)),
        tir: (tir === null) ? null : Math.round(tir * 10) / 10
      };
    }) };
  });

  /* ---- VAN y TIR año a año de cada trayectoria ----
     Para el año n se corta el flujo en ese año y se recalcula:
       vanY[n] = VPN del flujo 0..n a la tasa del inversor (10,9%)
       tirY[n] = TIR de ese mismo flujo cortado — "si el proyecto
                 terminara en el año n". Queda null mientras el flujo no
                 cambia de signo (todavía no recuperó la inversión).
     El año 10 se ancla al VAN/TIR declarado de la sheet: los ff vienen
     redondeados a M$ y el recálculo desviaría unos pocos millones de los
     números que muestra el resto del dashboard. */
  function addYearly(groups) {
    groups.forEach(function (g) {
      g.rows.forEach(function (r) {
        var vanY = [], tirY = [], last = r.ff.length - 1, i, cut, t;
        for (i = 0; i <= last; i++) {
          cut = r.ff.slice(0, i + 1);
          vanY.push(Math.round(npvOf(cut, BASE.tasaInv)));
          t = irrOf(cut);
          tirY.push(t === null ? null : Math.round(t * 10) / 10);
        }
        vanY[last] = r.van;
        tirY[last] = r.tir;
        r.vanY = vanY;
        r.tirY = tirY;
      });
    });
  }
  addYearly(SCENARIOS);
  addYearly(SCENARIOS_INV);

  window.CAUCHO = {
    BASE: BASE,
    drivers: DRIVER_LIST,
    computeDriver: computeDriver,
    seriesDriver: seriesDriver,
    breakeven: breakeven,
    computeCombined: computeCombined,
    seriesCombined: seriesCombined,
    breakevenCombined: breakevenCombined,
    tornado: TORNADO,
    cases: CASES,
    scenarios: SCENARIOS,
    scenariosInvestor: SCENARIOS_INV
  };
})();
