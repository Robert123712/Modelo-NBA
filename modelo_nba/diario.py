"""Corrida del dia: ajusta, proyecta el slate, simula y publica.

Corre varias veces al dia. Cada corrida publica lo mas fresco y deja constancia
de todo lo que proyecto. La prediccion que se califica es la OFICIAL: la ultima
generada con al menos 60 minutos de anticipacion al inicio del partido. Asi la
regla no depende de a que hora corrio el cron ni de quien apreto un boton, y
usa el reporte de bajas mas reciente que se tenia a esa hora.
"""

from __future__ import annotations

import datetime as dt
import json
from pathlib import Path

import pandas as pd

from . import VERSION, alineaciones, datos, emitir, espn, historico, props, record, reporte_nba, seguimiento, tendencias
from . import minutos as mn
from .mercados import mercados
from .motores import elo, equipos, factores
from .parametros import cargar_arbitro, cargar_parametros
from .proyeccion import esperar
from .ratings import ajustar
from .simulador import simular

ET = "America/New_York"
ANTICIPACION_OFICIAL = dt.timedelta(minutes=60)
VENTANA_PREGAME = dt.timedelta(minutes=15)
DATA = Path("data")
BAJA_RECIENTE = pd.Timedelta(days=15)
# Sin historial y sin draft (two-way, contrato de 10 dias): casi no juegan.
MINUTOS_SIN_NADA = 2.0


def temporada_de(fecha: dt.date) -> int:
    """ESPN nombra la temporada por el ano en que termina."""
    return fecha.year + 1 if fecha.month >= 8 else fecha.year


def _b2b(calendario: pd.DataFrame, team_id: int, fecha: dt.date) -> bool:
    ayer = fecha - dt.timedelta(days=1)
    c = calendario[calendario.dia == ayer]
    return bool(((c.home_id.astype(int) == team_id) | (c.away_id.astype(int) == team_id)).any())


def _corregida(roster, base, rasgos, partidos, team_id, corte, b2b, recientes, alineacion=None):
    """Base de los del roster corregida por contexto (minutos.corregir): si fue
    titular, si regresa de lesion o de un traspaso, arranque, faltas, veterano
    en back-to-back y los minutos de los companeros que faltan hoy. Con la
    alineacion de hoy, "titular" es titular hoy y van sus coeficientes."""
    bajas = sum(base.get(r["athlete_id"], 0.0) * (1 - r["prob_juega"]) for r in roster
                if r["athlete_id"] in recientes and base.get(r["athlete_id"]) == base.get(r["athlete_id"]))
    hoy = {}
    for r in roster:
        a = r["athlete_id"]
        if a not in rasgos.index or base.get(a) is None:
            continue
        x = rasgos.loc[a]
        traspaso = int(x.equipo_prev) != int(team_id)
        fuera = 0 if traspaso else mn.juegos_fuera(partidos, team_id, x.fecha_prev, corte)
        edad = _edad(r.get("nacimiento"), corte)
        titular = a in alineacion["titulares"] if alineacion else bool(x.titular_prev)
        hoy[a] = {"titular_prev": titular, "fuera": fuera, "traspaso": traspaso,
                  "k_temp": int(x.k_temp), "faltas36": float(x.faltas36),
                  "veterano": edad is not None and edad >= mn.EDAD_VETERANO}
    ids = [r["athlete_id"] for r in roster if r["athlete_id"] in base]
    coef = mn.CORRECCION_ALINEACION if alineacion else mn.CORRECCION
    corr = mn.corregir({a: base[a] for a in ids}, hoy, b2b, bajas, coef)
    return {**base, **corr}


def _edad(nacimiento, corte) -> float | None:
    try:
        return (corte - pd.Timestamp(nacimiento).tz_convert("UTC")).days / 365.25
    except (TypeError, ValueError):
        return None


def _rotacion(roster, base, novatos_pick, nombres):
    """Base de minutos esperada (ya ponderada por probabilidad de jugar).

    Devuelve tambien los minutos habituales que se esperan perdidos por bajas,
    que es una de las dos cosas que mira el arbitro.
    """
    esperada, completa, avisos, fuera = {}, {}, [], []
    perdidos = 0.0
    for r in roster:
        a = r["athlete_id"]
        b = base.get(a)
        if b is None or b != b:
            pick = novatos_pick.get(datos.clave_nombre(r["nombre"]))
            b = datos.minutos_novato(pick) if pick is not None else MINUTOS_SIN_NADA
        nombres[a] = r["nombre"]
        completa[a] = b
        perdidos += b * (1 - r["prob_juega"])
        if r["prob_juega"] <= 0:
            if b >= 10:
                fuera.append(r["nombre"])
            continue
        esperada[a] = b * r["prob_juega"]
        if r["prob_juega"] < 1 and b >= 15:
            avisos.append(f"{r['nombre']} está en duda ({r['estado']})")
        if not r["estado_conocido"]:
            avisos.append(f"Estado desconocido para {r['nombre']}: '{r['estado']}'")
    return esperada, completa, avisos, fuera, perdidos


def predecir(
    fecha: dt.date | None = None,
    ahora: pd.Timestamp | None = None,
    salida: Path = DATA,
    registrar_oficial: bool = True,
) -> dict:
    """Proyecta el slate y publica.

    `registrar_oficial=False` publica sin tocar la prediccion oficial: es lo
    que usa el boton de Edgebook. Si un boton pudiera escribirla, la hora en que
    alguien lo apreto decidiria que prediccion se califica.
    """
    ahora = ahora or pd.Timestamp.now(tz="UTC")
    fecha = fecha or ahora.tz_convert(ET).date()
    temporada = temporada_de(fecha)
    params_r, params_s = cargar_parametros()

    cal = datos.calendario(temporada)
    regulares = cal[cal.season_type == 2]
    inicio = regulares.dia.min() if len(regulares) else None
    p, j = datos.historia(temporada, fecha, inicio)
    # Todo se ajusta al inicio del dia (hora del Este), no a la hora de la
    # corrida: los datos son los mismos todo el dia (hasta ayer) y asi las
    # corridas del mismo dia solo cambian por las bajas, no por decimales del
    # decaimiento temporal.
    corte = min(ahora, pd.Timestamp(fecha).tz_localize(ET).tz_convert("UTC"))
    R = ajustar(p, j, corte, params_r)
    # La revision de minutos es solo una alarma: si falla, se publica igual.
    try:
        referencia_min = mn.promedio_referencia(j, p, corte, temporada).to_dict()
    except Exception:  # noqa: BLE001
        referencia_min = {}
    # Marcador (spread, total, arbitro): memoria de 6. Props: memoria corta y
    # correcciones por contexto (docs/MINUTOS.md).
    bases = {
        False: mn.minutos_actuales(j, p, corte, temporada=temporada, vida=mn.VIDA_MEDIA_MARCADOR).to_dict(),
        True: mn.minutos_actuales(j, p, corte, playoffs=True, vida=mn.VIDA_MEDIA_MARCADOR).to_dict(),
    }
    bases_props = {
        False: mn.minutos_actuales(j, p, corte, temporada=temporada).to_dict(),
        True: mn.minutos_actuales(j, p, corte, playoffs=True).to_dict(),
    }
    rasgos = mn.rasgos_actuales(j, p, corte, temporada)
    # Los otros tres motores y el arbitro.
    estado_elo = elo.historial(p)[1]
    R_equipos = equipos.ajustar(p, corte)
    tabla_f = factores.tabla_equipos(p, j)
    mapeo_f = factores.ajustar_mapeo(tabla_f)
    equipos_f, liga_f = factores.estado_actual(tabla_f)
    arbitro = cargar_arbitro()
    actual = p[p.season == temporada]
    jugados = pd.concat([actual.home_id, actual.away_id]).value_counts().to_dict()
    # Props: tasas por posesion, lo que permite cada defensa y los promedios
    # recientes, todo con lo jugado antes del dia.
    try:
        tabla_props = props.tabla_jugador_partido(j, p)
        tasas_props = props.tasas(tabla_props, corte)
        prom_props = props.promedios(tabla_props, corte, temporada)
        # Para "companeros fuera" solo cuenta una baja reciente: la de toda la
        # temporada ya esta en las tasas y promedios de los que juegan.
        ultimo_juego = tabla_props[tabla_props.fecha < corte].groupby("athlete_id").fecha.max()
        recientes = set(ultimo_juego[ultimo_juego >= corte - BAJA_RECIENTE].index)
    except Exception:  # noqa: BLE001 -- sin props, el resto se publica igual
        tasas_props = prom_props = None
        recientes = set()
    # Tendencias de defensa contra posicion (descriptivas, como en redes).
    try:
        pos5 = tendencias.posiciones5(tabla_props, corte)
        rankings_dvp = tendencias.rankings(tabla_props, corte, temporada, pos5)
    except Exception:  # noqa: BLE001
        pos5, rankings_dvp = pd.Series(dtype=object), {}
    draft = datos.novatos(temporada)
    picks = dict(zip(draft.clave, draft.overall_pick.astype(int)))

    slate = [
        g for g in espn.scoreboard(fecha)
        if g["season_type"] in historico.TIPOS_VALIDOS
        and historico.es_franquicia(g["home_id"]) and historico.es_franquicia(g["away_id"])
    ]
    generado = ahora.isoformat().replace("+00:00", "Z")
    avisos_globales = []
    if not slate:
        avisos_globales.append("Sin partidos de temporada en el slate")
    # Reporte oficial de lesiones: el mas reciente antes de esta corrida. Si
    # la liga no responde, se sigue con lo de ESPN y se avisa.
    reporte, hora_reporte = None, None
    if slate:
        try:
            reporte, hora_reporte = reporte_nba.ultimo(ahora, fecha)
        except Exception as err:  # noqa: BLE001
            avisos_globales.append(f"Sin reporte oficial de lesiones ({type(err).__name__}); bajas de ESPN")

    # Alineaciones titulares de la NBA ("Expected" desde la manana, "Confirmed"
    # ~30 minutos antes). Si no responde, se sigue con el titular del partido
    # anterior.
    alin_dia: dict[str, dict] = {}
    if slate:
        try:
            alin_dia = alineaciones.del_dia(fecha)
        except Exception as err:  # noqa: BLE001
            avisos_globales.append(f"Sin alineaciones de la NBA ({type(err).__name__}); titular del partido anterior")

    rosters: dict[int, list] = {}
    salida_juegos, detalle, registro = [], [], []
    for g in slate:
        if g["estado"] != "pre":
            continue
        nombres: dict[int, str] = {}
        rot, rot_completa, rot_props, avisos, bajas, perdidos = {}, {}, {}, [], {}, {}
        ausente: dict[str, str | None] = {}
        sano_props: dict[str, dict[int, float]] = {}
        fuera_props: dict[str, list[int]] = {}
        alin: dict[str, dict | None] = {}
        b2b = {lado: _b2b(cal, g[f"{lado}_id"], fecha) for lado in ("home", "away")}
        for lado in ("home", "away"):
            tid = g[f"{lado}_id"]
            if tid not in rosters:
                rosters[tid] = reporte_nba.aplicar(espn.roster(tid), reporte, g[f"{lado}_nombre"])
            playoffs = g["season_type"] == 3
            esperada, completa, av, fuera, perdidos[lado] = _rotacion(rosters[tid], bases[playoffs], picks, nombres)
            rot[lado] = mn.repartir(esperada)
            rot_completa[lado] = mn.repartir(completa)
            # Para props, los minutos si juega: un prop se anula si no juega,
            # asi que el que esta en duda se proyecta con su rol completo.
            alin[lado] = alineaciones.del_equipo(alin_dia, rosters[tid]) if alin_dia else None
            base_p = bases_props[playoffs]
            if not playoffs:
                base_p = _corregida(rosters[tid], base_p, rasgos, p, tid, corte, b2b[lado], recientes, alin[lado])
            esperada_p, completa_p, *_ = _rotacion(rosters[tid], base_p, picks, nombres)
            rot_props[lado] = mn.repartir({a: completa_p[a] for a in esperada_p})
            fuera_ids = [r["athlete_id"] for r in rosters[tid]
                         if r["prob_juega"] <= 0 and r["athlete_id"] in recientes]
            fuera_props[lado] = fuera_ids
            sano_props[lado] = mn.repartir(
                {a: completa_p[a] for a in completa_p if a in esperada_p or a in fuera_ids}
            )
            avisos += av
            bajas[lado] = fuera
            # El ausente que mas minutos se lleva, para explicar los props.
            top = max(fuera_ids, key=lambda a: completa_p.get(a, 0.0), default=None)
            ausente[lado] = (nombres[top].split()[-1] if top is not None and completa_p.get(top, 0) >= 20
                             else None)
        args = (R, temporada, g["home_id"], g["away_id"])
        e = esperar(*args, rot["home"], rot["away"], g["neutral"], b2b["home"], b2b["away"])
        e_full = esperar(*args, rot_completa["home"], rot_completa["away"], g["neutral"], b2b["home"], b2b["away"])
        perdida = {
            # Lo que pierde cada equipo en margen por sus ausencias.
            "home": max(0.0, (e_full.puntos_casa - e_full.puntos_visita) - (e.puntos_casa - e.puntos_visita)),
            "away": max(0.0, (e.puntos_casa - e.puntos_visita) - (e_full.puntos_casa - e_full.puntos_visita)),
        }
        casa, visita, temp, neutral = g["home_id"], g["away_id"], temporada, g["neutral"]
        f_pred = factores.predecir(equipos_f, liga_f, mapeo_f, casa, visita, neutral)
        eq_c, eq_v = R_equipos.predecir(casa, visita, temp, neutral)
        margenes = {
            "jugadores": e.puntos_casa - e.puntos_visita,
            "elo": elo.predecir(estado_elo, casa, visita, temp, neutral),
            "equipos": eq_c - eq_v,
            "factores": f_pred[0] - f_pred[1] if f_pred else float("nan"),
        }
        total_j = e.puntos_casa + e.puntos_visita
        decision = arbitro.combinar(
            margenes, {"jugadores": total_j},
            min(jugados.get(casa, 0), jugados.get(visita, 0)),
            max(perdidos.values()) / 240,
        )
        pts_casa = (decision["total"] + decision["margen"]) / 2
        pts_visita = (decision["total"] - decision["margen"]) / 2
        sim = simular(pts_casa, pts_visita, params_s, semilla=g["game_id"])
        m = mercados(sim)
        # Los props son un extra: si fallan, el partido se publica sin ellos.
        try:
            sims_props = props.simular_props(
                tasas_props, rot_props, {"home": casa, "away": visita},
                {"home": sim.casa, "away": sim.visita}, sim.casa - sim.visita, e.pace,
                semilla=g["game_id"] + 1, prom=prom_props, minutos_completos=sano_props, fuera=fuera_props,
            )
            en_duda = {r["athlete_id"] for tid in (casa, visita) for r in rosters[tid] if 0 < r["prob_juega"] < 1}
            rival_abbr = {"home": g["away_abbr"], "away": g["home_abbr"]}

            def _prop(a, lado):
                x = sims_props[a]
                res = props.resumir(x)
                medias = {s: float(x[s].mean()) for s in props.STATS}
                clave = props.insight(x["info"], medias, rival_abbr[lado], ausente[lado], a in en_duda)
                titular = a in alin[lado]["titulares"] if alin.get(lado) else None
                return dict(jugador=nombres[a], athlete_id=a, en_duda=a in en_duda, titular=titular,
                            insight=clave, **res)

            props_juego = {
                lado: [
                    _prop(a, lado)
                    for a in sorted(rot_props[lado], key=lambda a: -rot_props[lado][a])
                    if a in sims_props
                ]
                for lado in ("home", "away")
            }
        except Exception as err:  # noqa: BLE001
            props_juego = {"error": f"{type(err).__name__}: {err}"}
        try:
            # Novatos sin historial: su G/F/C del roster de ESPN, como SG/SF/C.
            novatos = {r["athlete_id"]: {"G": "SG", "F": "SF", "C": "C"}.get(
                           historico.posicion_simple(pd.Series([r.get("posicion")])).iloc[0])
                       for tid in (casa, visita) for r in rosters[tid]}

            def _rot(lado):
                return [(a, pos5.get(a, novatos.get(a)))
                        for a in sorted(rot_props[lado], key=lambda a: -rot_props[lado][a])[:props.ROTACION]]
            tend = tendencias.del_partido(
                rankings_dvp,
                {"abbr": g["home_abbr"], "team_id": casa, "rotacion": _rot("home")},
                {"abbr": g["away_abbr"], "team_id": visita, "rotacion": _rot("away")},
            )
            # Cada jugador de los props lleva las suyas, debajo de su nombre.
            if "error" not in props_juego:
                for lado in ("home", "away"):
                    for x in props_juego[lado]:
                        x["tendencias"] = tend.get(x["athlete_id"], [])
        except Exception:  # noqa: BLE001 -- sin tendencias, el partido sale igual
            pass
        proy = emitir.proyeccion(
            g, m, e, {k: (perdida[k], bajas[k]) for k in perdida}, avisos, margenes
        )
        salida_juegos.append(proy)
        inicio_juego = pd.Timestamp(g["starts_at"])
        detalle.append({
            "game_id": g["game_id"],
            "starts_at": g["starts_at"],
            "home": g["home_abbr"],
            "away": g["away_abbr"],
            "esperado": {
                "puntos_casa": round(e.puntos_casa, 2),
                "puntos_visita": round(e.puntos_visita, 2),
                "pace": round(e.pace, 2),
                "desglose": {k: round(v, 2) for k, v in e.desglose.items()},
            },
            "rotacion": {
                lado: sorted(
                    ({"jugador": nombres[a], "minutos": round(mm, 1)} for a, mm in rot[lado].items() if mm >= 1),
                    key=lambda x: -x["minutos"],
                )
                for lado in ("home", "away")
            },
            "b2b": b2b,
            "alineacion": {lado: (alin[lado]["estado"] if alin.get(lado) else None) for lado in ("home", "away")},
            # Proyecciones de minutos lejos del promedio sin bajas que lo
            # expliquen: para revisar, no se muestran en Edgebook.
            "revision_minutos": [
                {"jugador": nombres[a], "proyectado": m_, "promedio": r_}
                for lado in ("home", "away")
                for a, m_, r_ in mn.revisar(
                    rot_props[lado], referencia_min, perdidos[lado],
                    en_duda={r["athlete_id"] for r in rosters[g[f"{lado}_id"]] if r["prob_juega"] < 1})
            ],
            "modelos": {
                "margen_casa": {k: round(v, 2) for k, v in margenes.items() if v == v},
                "arbitro": {
                    "grupo": decision["grupo"],
                    "pesos": {k: round(v, 3) for k, v in decision["pesos_margen"].items()},
                    "margen_casa": round(decision["margen"], 2),
                },
            },
            "mercados": m,
            "props": props_juego,
        })
        registro.append({
            "generated_at": generado,
            "model_version": VERSION,
            "game_id": g["game_id"],
            "starts_at": g["starts_at"],
            "minutos_antes": round((inicio_juego - ahora).total_seconds() / 60, 1),
            "proyeccion": proy,
            "mercados": m,
            # Lo proyectado por jugador, para calificarlo contra su box score.
            **({"props": seguimiento.compacto(
                props_juego, prom_props, {a: x["info"] for a, x in sims_props.items()})} if "error" not in props_juego else {}),
        })

    fecha_s = fecha.isoformat()
    if registrar_oficial:
        registrar_pregame(salida, fecha_s, detalle, ahora, hora_reporte)
    if registrar_oficial:
        oficiales = registrar(salida, fecha_s, registro, ahora)
    # Seguimiento de props: las oficiales de dias pasados contra su box score.
    try:
        emitir.escribir_si_cambia(salida / "props-record.json",
                                  seguimiento.calificar(salida / "oficiales", j, p), compacto=True)
    except Exception:  # noqa: BLE001 -- el seguimiento nunca tumba la corrida
        pass
    # Record para Edgebook: las oficiales contra el marcador final y el cierre.
    try:
        try:
            cierre = historico.lineas_de_cierre()
        except Exception:  # noqa: BLE001 -- sin cierre se califica igual
            cierre = None
        emitir.escribir_si_cambia(salida / "edgebook-metrics.json",
                                  record.construir(salida / "oficiales", p, cierre, generado))
    except Exception:  # noqa: BLE001
        pass
    else:
        ruta = salida / "oficiales" / f"{fecha_s}.json"
        oficiales = json.loads(ruta.read_text()) if ruta.exists() else {}
    # Los partidos que ya empezaron siguen en el snapshot con su prediccion
    # oficial congelada, para que no desaparezcan de Edgebook al arrancar.
    vivos = {x["league_game_id"] for x in salida_juegos}
    for gid, o in oficiales.items():
        if gid not in vivos:
            salida_juegos.append(o["proyeccion"])

    emitir.escribir_si_cambia(salida / "edgebook-latest.json",
                    emitir.envelope(fecha_s, generado, VERSION, salida_juegos, avisos_globales))
    # Sin sangria: con escaleras y props, indentado pasaba de 1 MB por dia.
    emitir.escribir_si_cambia(salida / "latest.json", {
        "model_version": VERSION, "generated_at": generado, "date_local": fecha_s,
        "reporte_lesiones": hora_reporte,
        "ratings": {"mu": R.mu_actual(temporada), "localia": R.localia,
                    "contexto": R.contexto, "pace": R.pace_actual(temporada)},
        "games": detalle,
    }, compacto=True)
    return {"juegos": len(salida_juegos), "proyectados": len(detalle), "oficiales": len(oficiales)}


def registrar(salida: Path, fecha: str, registro: list[dict], ahora: pd.Timestamp) -> dict:
    """Actualiza la prediccion oficial de cada partido con esta corrida.

    Oficial = la ultima con `minutos_antes >= 60`. Una vez que un partido entra
    a su ultima hora ninguna corrida posterior califica, asi que queda fija.
    Si el cron fallo y ninguna corrida llego con 60 minutos, se guarda la
    primera que hubo y se marca `tardia`: es preferible calificar una
    prediccion tardia, dicha como tal, que no calificar nada.

    Solo se guarda la candidata, no cada corrida: con ~24 corridas al dia la
    bitacora completa pesaria cientos de MB por temporada en git.
    """
    ruta = salida / "oficiales" / f"{fecha}.json"
    oficiales = json.loads(ruta.read_text()) if ruta.exists() else {}
    limite = ANTICIPACION_OFICIAL.total_seconds() / 60
    for r in registro:
        gid = str(r["game_id"])
        if r["minutos_antes"] >= limite:
            oficiales[gid] = dict(r, tardia=False)
        elif gid not in oficiales:
            oficiales[gid] = dict(r, tardia=True)
    emitir.escribir_si_cambia(ruta, oficiales)
    return oficiales


def registrar_pregame(salida: Path, fecha: str, detalle: list[dict], ahora: pd.Timestamp, hora_reporte=None, *, reloj=None) -> dict:
    """Registro independiente: primera simulacion completa dentro de T-15, nunca en vivo.

    No modifica las oficiales historicas de T-60. Si no hay una corrida elegible,
    no se fabrica una prediccion ni se reutiliza una corrida vieja.
    """
    ruta = salida / "pregame" / f"{fecha}.json"
    guardado = json.loads(ruta.read_text()) if ruta.exists() else {}
    for juego in detalle:
        gid = str(juego["game_id"])
        inicio = pd.Timestamp(juego["starts_at"])
        restante = inicio - ahora
        if gid in guardado or not dt.timedelta(0) < restante <= VENTANA_PREGAME:
            continue
        if not all(juego.get("alineacion", {}).get(lado) == "Confirmed" for lado in ("home", "away")):
            continue
        if not all(juego.get("props", {}).get(lado) for lado in ("home", "away")):
            continue
        finalizado = reloj() if reloj is not None else pd.Timestamp.now(tz="UTC")
        if finalizado >= inicio:
            continue
        guardado[gid] = {"model_version": VERSION, "generated_at": ahora.isoformat(),
                          "locked_at": finalizado.isoformat(), "reporte_lesiones": hora_reporte,
                          "game": juego}
    if guardado:
        emitir.escribir_si_cambia(ruta, guardado, compacto=True)
    return guardado
