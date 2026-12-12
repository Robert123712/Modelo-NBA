"""Voz y tiempos: del guion al audio y a la linea de tiempo que mueve el video.

Cada escena se sintetiza por separado con una voz neural en espanol de Mexico
(edge-tts, sin llave). El servicio regresa cuando empieza cada palabra; con eso
se arman los subtitulos palabra por palabra y los `cue` de las animaciones.

    python voz.py guion.json salida/   ->  salida/voz.wav, salida/tiempos.json
"""

from __future__ import annotations

import asyncio
import json
import os
import re
import subprocess
import sys
import time
import unicodedata
from pathlib import Path

import edge_tts

VOZ = os.environ.get("VIDEO_VOZ", "es-US-AlonsoNeural")
RITMO = os.environ.get("VIDEO_RITMO", "+36%")
COLA = 0.16  # silencio despues de la ultima palabra de cada escena
FPS = 30
# Pausas: la voz deja hasta ~0.7 s en cada "?" o "..." y medio segundo al
# arrancar cada escena. Con VIDEO_APRETAR=1 se recortan a PAUSA.
APRETAR = os.environ.get("VIDEO_APRETAR", "0") == "1"
PAUSA = 0.14
ARRANQUE = 0.04


def _norm(s: str) -> str:
    s = unicodedata.normalize("NFD", s.lower())
    return re.sub(r"[^a-z0-9]", "", "".join(c for c in s if unicodedata.category(c) != "Mn"))


async def _sintetizar(texto: str, mp3: Path) -> list[dict]:
    com = edge_tts.Communicate(texto, VOZ, rate=RITMO, boundary="WordBoundary",
                               proxy=os.environ.get("HTTPS_PROXY"))
    eventos = []
    with open(mp3, "wb") as f:
        async for ch in com.stream():
            if ch["type"] == "audio":
                f.write(ch["data"])
            elif ch["type"] == "WordBoundary":
                eventos.append({"ini": ch["offset"] / 1e7, "fin": (ch["offset"] + ch["duration"]) / 1e7,
                                "texto": ch["text"]})
    return eventos


# ---- Voz de Rob (2026-12-11) -------------------------------------------------
# Si existe TOMAS/escenaNN.wav (grabada en el Estudio Edgebook) se usa esa toma
# en lugar de la voz sintetica. No hay marcas de palabra: se detectan los tramos
# con voz y las palabras del guion se reparten ahi segun su largo.
TOMAS = os.environ.get("VIDEO_TOMAS")
PAUSA_HUMANA = 0.25


def _tramos(wav: Path) -> list[tuple[float, float]]:
    """Tramos con voz (silencedetect a -38 dB)."""
    dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0",
                                str(wav)], capture_output=True, text=True).stdout)
    log = subprocess.run(["ffmpeg", "-v", "info", "-nostdin", "-i", str(wav), "-af",
                          "silencedetect=noise=-38dB:d=0.18", "-f", "null", "-"], capture_output=True, text=True).stderr
    ini = [float(x) for x in re.findall(r"silence_start: ([\d.]+)", log)]
    fin = [float(x) for x in re.findall(r"silence_end: ([\d.]+)", log)]
    tramos, t = [], 0.0
    for a, b in zip(ini, fin + [dur] * (len(ini) - len(fin))):
        if a - t > 0.08:
            tramos.append((t, a))
        t = b
    if dur - t > 0.08:
        tramos.append((t, dur))
    return tramos


def _desde_toma(toma: Path, texto: str, limpio: Path) -> list[dict]:
    # Quitar ruido como CapCut: red neuronal de voz (RNNoise, modelo en
    # modelos/voz.rnnn, trabaja a 48 kHz), un repaso suave por FFT, compresion
    # ligera para que la voz se oiga pareja y volumen estandar de TikTok.
    modelo = (Path(__file__).parent / "modelos" / "voz.rnnn").as_posix()
    filtro = (f"aresample=48000,highpass=f=80,arnndn=m='{modelo}':mix=0.95,afftdn=nf=-30:nr=8,"
              "acompressor=threshold=-20dB:ratio=3:attack=10:release=120:makeup=2,"
              "loudnorm=I=-15:TP=-1.5:LRA=9")
    crudo = limpio.with_name(limpio.stem + "-limpio.wav")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(toma), "-af", filtro,
                    "-ar", "44100", "-ac", "1", str(crudo)], check=True)
    tramos = _tramos(crudo)
    # Rob 2026-12-12: nada de aire muerto en TikTok. Se pegan los tramos con voz
    # dejando a lo mas PAUSA_HUMANA entre ellos; respiraciones y ruiditos sueltos
    # (tramos muy cortos y aislados) se tiran.
    buenos = []
    for i, (a, b) in enumerate(tramos):
        cerca = (i > 0 and a - tramos[i - 1][1] < 0.25) or (i + 1 < len(tramos) and tramos[i + 1][0] - b < 0.25)
        if b - a >= 0.15 or cerca:
            buenos.append((a, b))
    if not buenos:
        raise ValueError(f"La toma {toma} no tiene voz")
    medio = PAUSA_HUMANA / 2
    cortes = [(max(0.0, buenos[0][0] - 0.03), buenos[0][1])]
    for a, b in buenos[1:]:
        if a - cortes[-1][1] <= PAUSA_HUMANA:
            cortes[-1] = (cortes[-1][0], b)
        else:
            cortes[-1] = (cortes[-1][0], cortes[-1][1] + medio)
            cortes.append((a - medio, b))
    cortes[-1] = (cortes[-1][0], cortes[-1][1] + 0.06)
    filtros = "".join(f"[0:a]atrim={x:.3f}:{y:.3f},asetpts=PTS-STARTPTS[t{i}];" for i, (x, y) in enumerate(cortes))
    filtros += "".join(f"[t{i}]" for i in range(len(cortes))) + f"concat=n={len(cortes)}:v=0:a=1[s]"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(crudo), "-filter_complex", filtros, "-map", "[s]",
                    "-ar", "44100", "-ac", "1", str(limpio)], check=True)
    dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0",
                                str(limpio)], capture_output=True, text=True).stdout)
    log = subprocess.run(["ffmpeg", "-v", "info", "-nostdin", "-i", str(limpio), "-af",
                          "silencedetect=noise=-38dB:d=0.18", "-f", "null", "-"], capture_output=True, text=True).stderr
    ini = [float(x) for x in re.findall(r"silence_start: ([\d.]+)", log)]
    fin = [float(x) for x in re.findall(r"silence_end: ([\d.]+)", log)]
    tramos, t = [], 0.0
    for a, b in zip(ini, fin + [dur] * (len(ini) - len(fin))):
        if a - t > 0.08:
            tramos.append((t, a))
        t = b
    if dur - t > 0.08:
        tramos.append((t, dur))
    if not tramos:
        raise ValueError(f"La toma {toma} no tiene voz")
    palabras = texto.split()
    pesos = [len(_norm(w)) + 1 for w in palabras]
    total_voz, total_peso = sum(b - a for a, b in tramos), sum(pesos)

    def real(x: float) -> float:
        """Segundos de voz acumulada -> instante en la toma."""
        for a, b in tramos:
            if x <= b - a:
                return a + x
            x -= b - a
        return tramos[-1][1]
    eventos, acum = [], 0.0
    for w, p in zip(palabras, pesos):
        x0 = acum / total_peso * total_voz
        acum += p
        x1 = acum / total_peso * total_voz
        eventos.append({"ini": round(real(x0 + 1e-4), 3), "fin": round(real(x1 - 1e-4), 3), "texto": w})
    return eventos


def _palabras(narracion: list[dict], eventos: list[dict]) -> tuple[list[dict], dict]:
    """Reparte los tiempos de lo dicho entre las palabras que se ven."""
    # Cada palabra en pantalla ocupa un tramo de letras de lo que se dice.
    fichas, pos = [], 0
    for trozo in narracion:
        vistas, dichas = trozo["texto"].split(), trozo["voz"].split()
        largos = [len(_norm(w)) for w in dichas]
        if len(vistas) == len(dichas):
            grupos = [[k] for k in range(len(dichas))]
        elif len(vistas) == 1:
            grupos = [list(range(len(dichas)))]
        else:  # reparto parejo: no deberia pasar con el guion actual
            grupos = [[] for _ in vistas]
            for k in range(len(dichas)):
                grupos[min(k * len(vistas) // len(dichas), len(vistas) - 1)].append(k)
        for i, (w, g) in enumerate(zip(vistas, grupos)):
            n = sum(largos[k] for k in g)
            fichas.append({"texto": w, "a": pos, "b": pos + n, "cue": trozo["cue"] if i == 0 else None})
            pos += n
    # Cada evento de la voz cae en una posicion de ese mismo hilo de letras.
    total = "".join(_norm(t["voz"]) for t in narracion)
    cursor = 0
    for ev in eventos:
        n = _norm(ev["texto"])
        if not n:
            ev["pos"] = cursor
            continue
        k = total.find(n, cursor)
        if k < 0 or k - cursor > 12:
            k = cursor
        ev["pos"] = k
        cursor = k + len(n)
    palabras, cues, previo = [], {}, 0.0
    for f in fichas:
        dentro = [ev for ev in eventos if f["a"] <= ev["pos"] < max(f["b"], f["a"] + 1)]
        ini = dentro[0]["ini"] if dentro else previo
        fin = dentro[-1]["fin"] if dentro else previo + 0.05
        palabras.append({"texto": f["texto"], "ini": round(ini, 3), "fin": round(fin, 3)})
        if f["cue"]:
            cues[f["cue"]] = round(ini, 3)
        previo = fin
    return palabras, cues


def _apretar(mp3: Path, eventos: list[dict], wav: Path, pausa: float = PAUSA) -> list[dict]:
    """Quita el silencio inicial y deja cada pausa entre palabras en PAUSA como
    maximo. Regresa los eventos con los tiempos del audio recortado."""
    tramos, ini = [], max(0.0, eventos[0]["ini"] - ARRANQUE)
    for a, b in zip(eventos, eventos[1:]):
        if b["ini"] - a["fin"] > pausa:
            tramos.append((ini, a["fin"] + pausa / 2))
            ini = b["ini"] - pausa / 2
    tramos.append((ini, eventos[-1]["fin"] + 0.05))
    def mover(t: float) -> float:
        """Instante del audio original -> instante del recortado."""
        dentro = 0.0
        for x, y in tramos:
            if t < x:
                return dentro  # cae en una pausa quitada: se pega al siguiente tramo
            if t <= y:
                return dentro + t - x
            dentro += y - x
        return dentro
    filtros = "".join(f"[0:a]atrim={x:.3f}:{y:.3f},asetpts=PTS-STARTPTS[t{i}];" for i, (x, y) in enumerate(tramos))
    filtros += "".join(f"[t{i}]" for i in range(len(tramos))) + f"concat=n={len(tramos)}:v=0:a=1[s]"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(mp3), "-filter_complex", filtros, "-map", "[s]",
                    "-ar", "44100", "-ac", "2", str(wav)], check=True)
    return [{**ev, "ini": round(mover(ev["ini"]), 3), "fin": round(mover(ev["fin"]), 3)} for ev in eventos]


def construir(guion: dict, salida: Path) -> dict:
    salida.mkdir(parents=True, exist_ok=True)
    partes, escenas, t0 = [], [], 0.0
    for i, esc in enumerate(guion["escenas"]):
        mp3 = salida / f"escena{i:02d}.mp3"
        texto = " ".join(t["voz"] for t in esc["narracion"])
        # El servicio a veces contesta vacio: se reintenta antes de rendirse.
        toma = Path(TOMAS) / f"escena{i:02d}.wav" if TOMAS else None
        humana = bool(toma and toma.exists())
        if humana:
            mp3 = salida / f"escena{i:02d}-toma.wav"
            eventos = _desde_toma(toma, texto, mp3)
        for intento in range(0 if humana else 4):
            try:
                eventos = asyncio.run(_sintetizar(texto, mp3))
                break
            except edge_tts.exceptions.NoAudioReceived:
                if intento == 3:
                    raise
                time.sleep(1.5 * (intento + 1))
        wav = salida / f"escena{i:02d}.wav"
        fuente = mp3
        if APRETAR:
            corto = salida / f"escena{i:02d}-corto.wav"
            eventos = _apretar(mp3, eventos, corto, PAUSA_HUMANA if humana else PAUSA)
            fuente = corto
        palabras, cues = _palabras(esc["narracion"], eventos)
        dur = eventos[-1]["fin"] + COLA
        # A cuadros enteros, para que audio y video no se despeguen.
        dur = round(dur * FPS) / FPS
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(fuente), "-af", f"apad,atrim=0:{dur}",
                        "-ar", "44100", "-ac", "2", str(wav)], check=True)
        partes.append(wav)
        escenas.append({
            **esc, "ini": round(t0, 4), "dur": round(dur, 4),
            "palabras": [{**p, "ini": round(p["ini"] + t0, 3), "fin": round(p["fin"] + t0, 3)} for p in palabras],
            "cues": {k: round(v + t0, 3) for k, v in cues.items()},
        })
        t0 += dur
    lista = salida / "partes.txt"
    lista.write_text("".join(f"file '{p.name}'\n" for p in partes))
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(lista),
                    "-c", "copy", str(salida / "voz.wav")], check=True)
    out = {**guion, "fps": FPS, "duracion": round(t0, 4), "escenas": escenas}
    (salida / "tiempos.json").write_text(json.dumps(out, ensure_ascii=False, indent=1))
    return out


if __name__ == "__main__":
    r = construir(json.load(open(sys.argv[1])), Path(sys.argv[2]))
    print("duracion", r["duracion"], "s")
    for e in r["escenas"]:
        print(f"{e['ini']:6.2f} {e['dur']:5.2f} {e['tipo']:9s} {e['cues']}")
