"""Tomas grabadas en el Estudio Edgebook -> escenaNN.wav para voz.py.

El estudio guarda cada toma como WAV en base64, partida en documentos
`audio/<bloque>-<i>` y con su indice en `tomas/<bloque>`. Se bajan con
db_list(as_file) de las colecciones `audio` y `tomas` y se arman aqui:

    python tomas.py --audio audio.jsonl --tomas tomas.jsonl --orden b1,b2,... --salida dir/

Luego: VIDEO_TOMAS=dir/ python hacer.py ... (la escena i usa la toma del bloque i).
"""

from __future__ import annotations

import argparse
import base64
import json
from pathlib import Path


def _docs(ruta: Path) -> dict[str, dict]:
    out = {}
    for linea in ruta.read_text().splitlines():
        linea = linea.strip()
        if not linea.startswith("{"):
            k = linea.find("{")
            if k < 0:
                continue
            linea = linea[k:]
        try:
            o = json.loads(linea)
        except json.JSONDecodeError:
            continue
        if "id" in o and isinstance(o.get("data"), dict):
            out[o["id"]] = o["data"]
    return out


def partir(wav: Path, n: int, salida: Path) -> None:
    """Una grabacion de corrido -> n bloques, cortando en las n-1 pausas mas largas."""
    import re
    import subprocess
    log = subprocess.run(["ffmpeg", "-v", "info", "-nostdin", "-i", str(wav), "-af",
                          "highpass=f=80,silencedetect=noise=-35dB:d=0.6", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    ini = [float(x) for x in re.findall(r"silence_start: ([\d.]+)", log)]
    fin = [float(x) for x in re.findall(r"silence_end: ([\d.]+)", log)]
    pausas = sorted(zip(ini, fin), key=lambda p: p[0] - p[1])[: n - 1]  # las mas largas
    if len(pausas) < n - 1:
        raise SystemExit(f"Solo encontre {len(pausas)} pausas para {n} bloques")
    cortes = [0.0] + sorted((a + b) / 2 for a, b in pausas) + [None]
    for i in range(n):
        orden = ["ffmpeg", "-v", "error", "-y", "-i", str(wav), "-ss", f"{cortes[i]:.3f}"]
        if cortes[i + 1] is not None:
            orden += ["-to", f"{cortes[i + 1]:.3f}"]
        subprocess.run(orden + [str(salida / f"escena{i:02d}.wav")], check=True)
        print(f"escena{i:02d}: {cortes[i]:.2f} - {cortes[i + 1] if cortes[i + 1] is not None else 'fin'}")


def armar(audio: Path, tomas: Path, orden: list[str], salida: Path) -> None:
    salida.mkdir(parents=True, exist_ok=True)
    trozos, indice = _docs(audio), _docs(tomas)
    completa = [k for k in indice if k.startswith("completa-")]
    if completa:  # grabacion de corrido (Notas de voz): se parte por pausas
        t = indice[completa[-1]]
        partes = [trozos.get(f"{completa[-1]}-{k}") for k in range(t["partes"])]
        if any(p is None or p.get("toma") != t["asset"] for p in partes):
            raise SystemExit(f"Faltan trozos de la toma {t['asset']}")
        wav = salida / "completa.wav"
        wav.write_bytes(base64.b64decode("".join(p["b64"] for p in partes)))
        partir(wav, len(orden), salida)
        return
    for i, bloque in enumerate(orden):
        t = indice.get(bloque)
        if not t:
            print(f"escena{i:02d}: sin toma para {bloque} (usa voz sintetica)")
            continue
        partes = [trozos.get(f"{bloque}-{k}") for k in range(t["partes"])]
        if any(p is None or p.get("toma") != t["asset"] for p in partes):
            raise SystemExit(f"Faltan trozos de la toma {t['asset']}")
        wav = base64.b64decode("".join(p["b64"] for p in partes))
        (salida / f"escena{i:02d}.wav").write_bytes(wav)
        print(f"escena{i:02d}: {bloque} {t['dur']:.1f} s")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--audio", type=Path, required=True)
    ap.add_argument("--tomas", type=Path, required=True)
    ap.add_argument("--orden", required=True)
    ap.add_argument("--salida", type=Path, required=True)
    a = ap.parse_args()
    armar(a.audio, a.tomas, a.orden.split(","), a.salida)
