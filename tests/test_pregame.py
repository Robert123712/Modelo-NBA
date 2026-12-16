import pandas as pd
from modelo_nba.diario import registrar_pregame

def juego(estado="Confirmed"):
    return {"game_id": 1, "starts_at": "2026-12-16T23:00Z",
            "alineacion": {"home": "Confirmed", "away": estado},
            "props": {"home": [{"jugador": "A"}], "away": [{"jugador": "B"}]}}

def guardar(tmp_path, t, g, fin=None):
    return registrar_pregame(tmp_path, "2026-12-16", [g], pd.Timestamp(t),
                             reloj=lambda: pd.Timestamp(fin or t))

def test_ventana_y_confirmacion(tmp_path):
    assert not guardar(tmp_path, "2026-12-16T22:44Z", juego())
    assert not guardar(tmp_path, "2026-12-16T22:45Z", juego("Expected"))
    assert not guardar(tmp_path, "2026-12-16T23:00Z", juego())
    assert not guardar(tmp_path, "2026-12-16T22:59Z", juego(), "2026-12-16T23:00Z")
    primero = guardar(tmp_path, "2026-12-16T22:45Z", juego())
    assert primero["1"]["generated_at"] == "2026-12-16T22:45:00+00:00"
    cambiado = juego()
    cambiado["props"]["home"][0]["jugador"] = "C"
    assert guardar(tmp_path, "2026-12-16T22:55Z", cambiado) == primero

def test_sin_props(tmp_path):
    g = juego()
    g["props"]["away"] = []
    assert not guardar(tmp_path, "2026-12-16T22:45Z", g)
