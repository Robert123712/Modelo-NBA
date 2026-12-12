"""Video tier list: "Las sorpresas de la semana, rankeadas por la simulación".

Cada partido ya jugado entra a una fila (S, A, B, C, F) segun lo que la
simulacion le daba al ganador antes del partido. El guion va por bloques (uno por
fila) y se graba en el Estudio Edgebook; cada mencion de un partido lleva un cue
`g<id>` que hace caer su ficha en la tabla y lo enfoca en el mapa.

    VIDEO_TOMAS=dir/ python tier.py guiones/tier-2026-12-12.json --salida salida/

El archivo del guion trae: titulo, subtitulo, juegos (id -> home, away, hs, as,
p_gana, gana) y bloques [{tipo, fila, trozos: [[texto, cue|null], ...]}].
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import urllib.request
from pathlib import Path

import efectos
import narracion
import voz
from equipos import equipo

AQUI = Path(__file__).parent
REMOTION = AQUI / "remotion"
ESPN = "https://a.espncdn.com/i"


def _bajar(url: str, destino: Path) -> None:
    if destino.exists():
        return
    destino.parent.mkdir(parents=True, exist_ok=True)
    with urllib.request.urlopen(url, timeout=30) as r:
        destino.write_bytes(r.read())


def construir(g: dict) -> dict:
    liga = g.get("liga", "nba")
    escenas = []
    for b in g["bloques"]:
        trozos = []
        for texto, cue in b["trozos"]:
            if cue and cue[0] == "g" and cue[1:].isdigit() and cue[1:] not in g.get("juegos", {}):
                raise ValueError(f"cue {cue} no es un partido del guion")
            # Cada cifra en su propio trozo, como en narracion.aplicar.
            grupo: list[str] = []
            for w in texto.split() + [None]:
                if w is None or narracion._NUM.search(w):
                    if grupo:
                        trozos.append({"texto": " ".join(grupo), "voz": " ".join(grupo), "cue": cue})
                        grupo, cue = [], None
                    if w is not None:
                        trozos.append({"texto": w, "voz": narracion.voz(w), "cue": cue})
                        cue = None
                else:
                    grupo.append(w)
        escenas.append({"tipo": b["tipo"], "props": {"fila": b.get("fila")}, "narracion": trozos})
    partidos = list(g.get("juegos", {}).values()) + [h["juego"] for h in g.get("historias", [])]
    abbrs = sorted({j[l] for j in partidos for l in ("home", "away")})
    for h in g.get("historias", []):
        abbrs = sorted(set(abbrs) | {u["rival"] for u in h.get("ficha", {}).get("ultimos", [])} | ({h["equipo"]} if h.get("equipo") else set()))
    return {"game_id": g["id"], "liga": liga, "formato": g.get("formato", "tier"), "titulo": g["titulo"],
            "subtitulo": g["subtitulo"], "simulaciones": 0, "record": None, "fecha": "", "cinta": [],
            "equipos": {a: equipo(a, liga) for a in abbrs}, "juegos": g.get("juegos", {}),
            "historias": g.get("historias", []), "escenas": escenas,
            "gancho_titular": g.get("gancho_titular"), "cierre_titular": g.get("cierre_titular"),
            "teaser": g.get("teaser", False), "sin_mapa": g.get("sin_mapa", False)}


def sonidos(t: dict) -> list[tuple[str, float]]:
    """Pocos y suaves: aire entre bloques, un golpe al abrir la S y campana al final."""
    ev = []
    for i, e in enumerate(t["escenas"]):
        if i > 0:
            ev.append(("aire", max(0.0, e["ini"] - 0.3)))
        if "sello" in e["cues"]:  # sello de nivel (formato "raro")
            ev.append(("impacto", e["cues"]["sello"] + 0.12))
        if e["props"].get("fila") == "S":
            primeros = sorted(v for k, v in e["cues"].items() if k.startswith("g"))
            if primeros:
                ev.append(("impacto", primeros[0]))
        if e["tipo"] == "cierre" and "link" in e["cues"]:
            ev.append(("campana", e["cues"]["link"]))
    return ev


def mezclar(t: dict, voz_wav: Path, salida: Path) -> Path:
    sfx = efectos._sintetizar(salida.parent / "sfx")
    eventos = sonidos(t)
    entradas, filtros = ["-i", str(voz_wav)], []
    for k, (nombre, s) in enumerate(eventos, start=1):
        entradas += ["-i", str(sfx[nombre])]
        ms = int(round(s * 1000))
        filtros.append(f"[{k}:a]volume={efectos.VOLUMEN[nombre]},adelay={ms}|{ms}[e{k}]")
    mezcla = "[0:a]" + "".join(f"[e{k}]" for k in range(1, len(eventos) + 1))
    filtros.append(f"{mezcla}amix=inputs={len(eventos) + 1}:duration=first:normalize=0[s]")
    subprocess.run(["ffmpeg", "-v", "error", "-y", *entradas, "-filter_complex", ";".join(filtros),
                    "-map", "[s]", "-ar", "44100", "-ac", "2", str(salida)], check=True)
    return salida


def hacer(ruta: Path, salida: Path) -> Path:
    g = json.loads(ruta.read_text())
    guion = construir(g)
    trabajo = salida / g["id"]
    voz.APRETAR = True
    tiempos = voz.construir(guion, trabajo)
    publico = REMOTION / "public"
    for a in guion["equipos"]:
        _bajar(f"{ESPN}/teamlogos/{guion['liga']}/500/{a.lower()}.png", publico / "logos" / guion["liga"] / f"{a}.png")
    for h in guion["historias"]:
        if h.get("foto"):
            _bajar(f"{ESPN}/headshots/{guion['liga']}/players/full/{h['foto']}.png",
                   publico / "jugadores" / guion["liga"] / f"{h['foto']}.png")
    audio = mezclar(tiempos, trabajo / "voz.wav", trabajo / "audio.wav")
    shutil.copy(audio, publico / "voz.wav")
    (REMOTION / "src" / "datos.json").write_text(json.dumps(tiempos, ensure_ascii=False))
    mp4 = salida / f"{g['id']}.mp4"
    orden = ["npx", "remotion", "render", "src/index.ts", "Partido", str(mp4.resolve()), "--crf=20"]
    if os.environ.get("VIDEO_NAVEGADOR"):
        orden.append(f"--browser-executable={os.environ['VIDEO_NAVEGADOR']}")
    subprocess.run(orden, cwd=REMOTION, check=True)
    return mp4


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("guion", type=Path)
    ap.add_argument("--salida", type=Path, default=AQUI / "salida")
    a = ap.parse_args()
    print(hacer(a.guion, a.salida))
