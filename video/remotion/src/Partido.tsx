import React from 'react';
import {
  AbsoluteFill,
  Audio,
  Easing,
  Img,
  Sequence,
  interpolate,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import type {Datos, Equipo, Escena, Palabra} from './tipos';
import mapa from './mapa.json';

// Marca Edgebook: los mismos colores de la app (app/globals.css).
const FONDO = '#0d1419';
const TARJETA = '#182127';
const BORDE = '#2c3b42';
const APAGADO = '#223039';
const TINTA = '#e3ebef';
const GRIS = '#a2b3bc';
const MENTA = '#77c99a';
const MENTA_OSCURA = '#10251b';
const ROJO = '#e5606a';
const TITULAR = 'Sora, sans-serif';
const TEXTO = "'Space Grotesk', sans-serif";

const fuentes = `
@font-face { font-family: 'Sora'; font-weight: 800; src: url(${staticFile('fuentes/Sora-800.woff2')}) format('woff2'); }
@font-face { font-family: 'Anton'; font-weight: 400; src: url(${staticFile('fuentes/Anton.woff2')}) format('woff2'); }
@font-face { font-family: 'Space Grotesk'; font-weight: 300 700; src: url(${staticFile('fuentes/SpaceGrotesk.woff2')}) format('woff2'); }
`;

const miles = (n: number) => Math.round(n).toLocaleString('en-US');
// La liga decide de que carpeta salen fotos y logos; la fija `Partido` al empezar.
let LIGA = 'nba';
const foto = (id: number) => staticFile(`jugadores/${LIGA}/${id}.png`);
const logo = (abbr: string) => staticFile(`logos/${LIGA}/${abbr}.png`);

/** Sobre fondo oscuro, un azul marino o un vino de equipo se apagan: se les sube
 * la luz y la saturacion sin cambiarles el tono. */
const tono = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let l = (max + min) / 2;
  const d = max - min;
  let h = 0;
  let sat = 0;
  if (d > 0) {
    sat = d / (1 - Math.abs(2 * l - 1));
    h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  }
  if (sat > 0.15) sat = Math.min(1, sat * 1.1 + 0.12);
  l = Math.max(l, 0.56);
  return `hsl(${Math.round(h * 60)}, ${Math.round(sat * 100)}%, ${Math.round(l * 100)}%)`;
};

// Tiempo global en segundos: los `cue` del guion vienen en ese reloj.
const Reloj = React.createContext(0);
const useT = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  return React.useContext(Reloj) + frame / fps;
};

/** Avance de 0 a 1 desde `ini`, en `dur` segundos, con salida suave. */
const avance = (t: number, ini: number, dur = 0.45) =>
  interpolate(t, [ini, ini + dur], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.out(Easing.cubic),
  });

const entrada = (t: number, ini: number, dur = 0.35, dy = 40): React.CSSProperties => {
  const a = avance(t, ini, dur);
  return {opacity: a, transform: `translateY(${(1 - a) * dy}px)`};
};

/** Titulo de escena: letrero inclinado en verde que entra de golpe. */
const Titulo: React.FC<{children: React.ReactNode; top?: number}> = ({children, top = 200}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const k = interpolate(frame / fps, [0.05, 0.4], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.back(1.6))});
  const largo = typeof children === 'string' ? children.length : 14;
  return (
    <div style={{position: 'absolute', top, left: 0, right: 0, display: 'flex', justifyContent: 'center'}}>
      <div style={{position: 'relative', transform: `rotate(-2.5deg) scale(${0.6 + 0.4 * k})`, opacity: Math.min(1, k * 2)}}>
        <div style={{position: 'absolute', inset: 0, background: TINTA, borderRadius: 16, transform: 'translate(12px, 12px)', opacity: 0.16}} />
        <div
          style={{
            position: 'relative', fontFamily: TITULAR, fontWeight: 800, fontSize: largo > 16 ? 66 : largo > 12 ? 76 : 86,
            letterSpacing: -1, textTransform: 'uppercase', lineHeight: 1.1, whiteSpace: 'nowrap',
            color: MENTA_OSCURA, background: MENTA, padding: '10px 36px 12px', borderRadius: 16,
          }}
        >
          {children}
        </div>
      </div>
    </div>
  );
};

const Foto: React.FC<{id: number; color: string; size: number; brillo?: boolean}> = ({id, color, size, brillo}) => (
  <div
    style={{
      width: size, height: size, borderRadius: '50%', overflow: 'hidden', background: '#dfe7ea',
      border: `${Math.max(5, size / 40)}px solid ${tono(color)}`, flexShrink: 0, position: 'relative',
      boxShadow: brillo ? `0 0 ${size * 0.35}px ${tono(color)}` : 'none',
    }}
  >
    <Img src={foto(id)} style={{position: 'absolute', width: '138%', left: '-19%', top: '4%'}} />
  </div>
);

/** Logo sobre ficha blanca: asi ninguno se pierde contra el fondo oscuro. */
const Ficha: React.FC<{abbr: string; size: number; style?: React.CSSProperties}> = ({abbr, size, style}) => (
  <div
    style={{
      width: size, height: size, borderRadius: size * 0.24, background: '#ffffff', flexShrink: 0,
      display: 'flex', alignItems: 'center', justifyContent: 'center', ...style,
    }}
  >
    <Img src={logo(abbr)} style={{width: '80%'}} />
  </div>
);

const tarjeta: React.CSSProperties = {background: TARJETA, border: `2px solid ${BORDE}`, borderRadius: 30, boxShadow: '0 18px 50px rgba(0,0,0,0.35)'};

// ---- Escenas ---------------------------------------------------------------

const Heroe: React.FC<{e: Escena}> = ({e}) => {
  const t = useT();
  const p = e.props;
  const fin = e.cues.numero ?? e.ini + 1.5;
  // El contador llega a su numero justo cuando la voz lo dice.
  const k = interpolate(t, [Math.max(e.ini + 0.15, fin - 1.6), fin], [0, 1], {
    extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.quad),
  });
  const valor = Math.round(p.desde + (p.hasta - p.desde) * k);
  const golpe = 1 + 0.12 * (1 - avance(t, fin, 0.3)) * (t >= fin ? 1 : 0);
  const sello = e.cues.remate;
  const s = sello ? avance(t, sello, 0.22) : 0;
  return (
    <AbsoluteFill>
      {p.titulo ? <Titulo>{p.titulo}</Titulo> : null}
      <div style={{position: 'absolute', top: p.titulo ? 340 : 230, left: 0, right: 0, display: 'flex', flexDirection: 'column', alignItems: 'center'}}>
        <div style={{opacity: avance(t, e.ini, 0.3), transform: `scale(${0.7 + 0.3 * avance(t, e.ini, 0.4)})`}}>
          <Foto id={p.athlete_id} color={p.color} size={440} brillo />
        </div>
        <div style={{fontFamily: TITULAR, fontWeight: 800, fontSize: 290, lineHeight: 1, color: TINTA, marginTop: -40, transform: `scale(${golpe})`, WebkitTextStroke: `14px ${FONDO}`, paintOrder: 'stroke fill', letterSpacing: -6}}>
          {valor}
        </div>
        <div style={{fontFamily: TEXTO, fontWeight: 700, fontSize: 58, color: MENTA, letterSpacing: 3, marginTop: 4, ...entrada(t, fin - 0.2)}}>{p.etiqueta}</div>
        <div style={{fontFamily: TEXTO, fontWeight: 500, fontSize: 36, color: GRIS, marginTop: 12, textTransform: 'uppercase', letterSpacing: 1, ...entrada(t, fin)}}>{p.sub}</div>
        {p.pie ? (
          <div style={{fontFamily: TEXTO, fontWeight: 700, fontSize: 46, color: TINTA, marginTop: 34, padding: '20px 40px', borderRadius: 24, background: TARJETA, border: `3px solid ${MENTA}`, ...entrada(t, e.cues.promedio ?? fin + 0.6)}}>{p.pie}</div>
        ) : null}
      </div>
      {p.remate && sello ? (
        <div style={{position: 'absolute', top: 1200, left: 0, right: 0, display: 'flex', justifyContent: 'center', opacity: s, transform: `rotate(-5deg) scale(${2.2 - 1.2 * s})`}}>
          <div style={{fontFamily: TITULAR, fontWeight: 800, fontSize: 84, color: '#fff', background: ROJO, padding: '10px 40px', borderRadius: 18}}>{p.remate}</div>
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

/** La figura de un equipo: sus tres numeros, con el mejor en grande. */
const Figura: React.FC<{e: Escena}> = ({e}) => {
  const t = useT();
  const p = e.props;
  const entra = (e.cues.figura ?? e.ini) - 0.05;
  const cMejor = e.cues.mejor ?? e.ini + 1.5;
  const sube = interpolate(t, [entra + 0.3, cMejor], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.quad)});
  const golpe = interpolate(t, [cMejor - 0.05, cMejor + 0.3], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.back(2.5))});
  return (
    <AbsoluteFill>
      <Titulo>{p.titulo}</Titulo>
      <div style={{position: 'absolute', top: 345, left: 0, right: 0, display: 'flex', flexDirection: 'column', alignItems: 'center'}}>
        <div style={{position: 'relative', opacity: avance(t, entra, 0.3), transform: `scale(${0.7 + 0.3 * avance(t, entra, 0.4)})`}}>
          <Foto id={p.athlete_id} color={p.color} size={380} brillo />
          <Ficha abbr={p.abbr} size={130} style={{position: 'absolute', right: -40, bottom: -6, boxShadow: '0 10px 30px rgba(0,0,0,0.5)'}} />
        </div>
        <div style={{fontFamily: TITULAR, fontWeight: 800, fontSize: p.jugador.length > 18 ? 62 : 76, color: TINTA, letterSpacing: -2, marginTop: 14, lineHeight: 1.1, ...entrada(t, entra + 0.1)}}>{p.jugador}</div>
      </div>
      <div style={{position: 'absolute', top: 860, left: 40, right: 40, height: 310, display: 'flex', alignItems: 'flex-end', justifyContent: 'center', gap: 20}}>
        {p.stats.map((x: any, i: number) => {
          const m = x.mejor;
          const escala = m ? 0.82 + 0.18 * golpe : 1;
          return (
            <div key={i} style={{...tarjeta, width: m ? 420 : 250, padding: m ? '18px 10px 22px' : '16px 10px 18px', textAlign: 'center', border: m ? `5px solid ${MENTA}` : `2px solid ${BORDE}`, background: m ? MENTA_OSCURA : TARJETA, boxShadow: m ? `0 0 ${90 * golpe}px ${MENTA}66` : 'none', transform: `scale(${escala})`, transformOrigin: 'bottom center', ...(m ? {} : entrada(t, entra + 0.25 + i * 0.08))}}>
              <div style={{fontFamily: TITULAR, fontWeight: 800, fontSize: m ? 200 : 104, lineHeight: 1, letterSpacing: m ? -8 : -3, color: m ? MENTA : TINTA}}>{Math.round(x.valor * sube)}</div>
              <div style={{fontFamily: TEXTO, fontWeight: 700, fontSize: m ? 44 : 32, letterSpacing: 3, color: m ? TINTA : GRIS, marginTop: 4}}>{m ? x.etiqueta : x.corto}</div>
            </div>
          );
        })}
      </div>
      {p.extra ? (
        <div style={{position: 'absolute', top: 1215, left: 0, right: 0, display: 'flex', justifyContent: 'center', ...entrada(t, (e.cues.extra ?? cMejor + 1) - 0.1)}}>
          <div style={{display: 'flex', alignItems: 'center', gap: 22, padding: '14px 34px', borderRadius: 26, background: TARJETA, border: `3px solid ${tono(p.color)}`}}>
            <span style={{fontFamily: TITULAR, fontWeight: 800, fontSize: 84, color: TINTA, letterSpacing: -2}}>{p.extra.valor}</span>
            <span style={{fontFamily: TEXTO, fontWeight: 700, fontSize: 36, color: GRIS, letterSpacing: 1, maxWidth: 520, lineHeight: 1.15}}>{p.extra.etiqueta}</span>
          </div>
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

const TituloEscena: React.FC<{e: Escena; d: Datos}> = ({e, d}) => {
  const t = useT();
  const n = Math.round(d.simulaciones * avance(t, e.ini + 0.7, 1.6));
  const a = avance(t, e.ini + 0.1);
  return (
    <AbsoluteFill>
      <Titulo top={250}>{e.props.titulo}</Titulo>
      <div style={{position: 'absolute', top: 420, left: 0, right: 0, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 44}}>
        <Ficha abbr={d.equipos.away.abbr} size={330} style={{opacity: a, transform: `translateX(${(1 - a) * -200}px)`}} />
        <div style={{fontFamily: TITULAR, fontWeight: 800, fontSize: 80, color: MENTA}}>@</div>
        <Ficha abbr={d.equipos.home.abbr} size={330} style={{opacity: a, transform: `translateX(${(1 - a) * 200}px)`}} />
      </div>
      <div style={{position: 'absolute', top: 840, left: 0, right: 0, textAlign: 'center', fontFamily: TITULAR, fontWeight: 800, fontSize: 210, color: TINTA, lineHeight: 1, letterSpacing: -6}}>{miles(n)}</div>
      <div style={{position: 'absolute', top: 1070, left: 0, right: 0, textAlign: 'center', fontFamily: TEXTO, fontWeight: 700, fontSize: 76, color: MENTA, letterSpacing: 10}}>{e.props.unidad ?? 'VECES'}</div>
    </AbsoluteFill>
  );
};

/** Orden fijo y repartido de los fallos, para que no queden todos al final. */
const repartir = (total: number, fallos: number) => {
  const marca = new Array(total).fill(false);
  for (let k = 0; k < fallos; k++) marca[Math.min(total - 1, Math.floor(((k + 0.5) * total) / fallos))] = true;
  return marca as boolean[];
};

const Record: React.FC<{e: Escena; d: Datos}> = ({e, d}) => {
  const t = useT();
  const {aciertos, total, pct} = e.props;
  const fallos = total - aciertos;
  // Con pocos partidos, cuadros mas grandes.
  const cols = total > 110 ? 17 : total > 60 ? 12 : 10;
  const lado = Math.floor(940 / cols) - 10;
  const k = avance(t, e.ini + 0.4, 2.6);
  const cuenta = e.cues.numero ?? e.ini + 2;
  const puntos = React.useMemo(() => repartir(total, fallos), [total, fallos]);
  const filas = Math.ceil(total / cols);
  return (
    <AbsoluteFill>
      <Titulo>{e.props.titulo ?? `EL MODELO ${(d.liga ?? 'nba').toUpperCase()} DA LA CARA`}</Titulo>
      <div style={{position: 'absolute', top: 300, left: 0, right: 0, textAlign: 'center', fontFamily: TITULAR, fontWeight: 800, fontSize: 220, lineHeight: 1, color: TINTA, letterSpacing: -6}}>
        <span style={{color: MENTA}}>{Math.round(aciertos * avance(t, cuenta - 1.2, 1.2))}</span>
        <span style={{color: GRIS, margin: '0 10px'}}>-</span>
        {Math.round(fallos * avance(t, cuenta - 1.2, 1.2))}
      </div>
      <div style={{position: 'absolute', top: 580, left: (1080 - cols * (lado + 10)) / 2, width: cols * (lado + 10), display: 'flex', flexWrap: 'wrap', gap: 10}}>
        {puntos.map((f, i) => {
          const visto = i / total <= k;
          return (
            <div key={i} style={{width: lado, height: lado, borderRadius: lado * 0.24, background: visto ? (f ? ROJO : MENTA) : APAGADO, color: visto && !f ? MENTA_OSCURA : '#fff', fontFamily: TEXTO, fontWeight: 700, fontSize: lado * 0.62, display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
              {visto ? (f ? '✕' : '✓') : ''}
            </div>
          );
        })}
      </div>
      <div style={{position: 'absolute', top: 580 + filas * (lado + 10) + 34, left: 0, right: 0, textAlign: 'center', fontFamily: TEXTO, fontWeight: 700, fontSize: 56, color: TINTA, letterSpacing: 2, ...entrada(t, cuenta + 0.3)}}>
        <span style={{color: MENTA}}>{pct}%</span> DE ACIERTO AL GANADOR
      </div>
    </AbsoluteFill>
  );
};

const Resultado: React.FC<{e: Escena; d: Datos}> = ({e, d}) => {
  const t = useT();
  const p = e.props;
  const {home, away} = d.equipos;
  const cols = 50;
  const celda = 17;
  const ini = e.cues.cuenta ?? e.ini + 0.5;
  const k = interpolate(t, [e.ini + 0.3, ini + 1.6], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const n = Math.floor(k * p.muestra.length);
  const parte = {away: p.victorias.away / d.simulaciones, home: p.victorias.home / d.simulaciones};
  const ver = e.cues.veredicto ?? e.ini + e.dur - 1.5;
  const m = p.marcador as {home: number; away: number} | undefined;
  const s = interpolate(t, [ver - 0.15, ver + 0.25], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.back(2))});
  const sube = avance(t, ver, 0.7);
  const lado = (l: 'home' | 'away', izq: boolean) => (
    <div style={{display: 'flex', alignItems: 'center', gap: 22, flexDirection: izq ? 'row' : 'row-reverse'}}>
      <Ficha abbr={d.equipos[l].abbr} size={120} />
      <div style={{textAlign: izq ? 'left' : 'right'}}>
        <div style={{fontFamily: TITULAR, fontWeight: 800, fontSize: 112, color: tono(d.equipos[l].color), lineHeight: 1, letterSpacing: -3}}>{Math.round(parte[l] * 100 * k)}%</div>
        <div style={{fontFamily: TEXTO, fontWeight: 500, fontSize: 30, color: GRIS, letterSpacing: 1, marginTop: 2}}>{miles(p.victorias[l] * k)} VICTORIAS</div>
      </div>
    </div>
  );
  // Marcadores de tres cifras (NBA) llevan numero y logos mas chicos.
  const tres = !!m && Math.max(m.home, m.away) >= 100;
  const digito = (v: number, gana: boolean) => (
    <div style={{fontFamily: TITULAR, fontWeight: 800, fontSize: tres ? 168 : 210, lineHeight: 1.1, letterSpacing: tres ? -7 : -8, color: gana ? TINTA : GRIS, textShadow: gana ? `0 0 60px ${MENTA}88` : 'none', minWidth: tres ? 300 : 250, textAlign: 'center'}}>{Math.round(v * sube)}</div>
  );
  return (
    <AbsoluteFill>
      <Titulo>{p.titulo}</Titulo>
      <div style={{position: 'absolute', top: 335, left: (1080 - cols * (celda + 3)) / 2, width: cols * (celda + 3), display: 'flex', flexWrap: 'wrap', gap: 3}}>
        {p.muestra.split('').map((c: string, i: number) => (
          <div key={i} style={{width: celda, height: celda, borderRadius: 4, background: i < n ? (c === 'h' ? tono(home.color) : c === 'a' ? tono(away.color) : GRIS) : APAGADO}} />
        ))}
      </div>
      <div style={{position: 'absolute', top: 765, left: 50, right: 50, display: 'flex', justifyContent: 'space-between'}}>
        {lado('away', true)}
        {lado('home', false)}
      </div>
      <div style={{position: 'absolute', top: 925, left: 50, right: 50, height: 24, borderRadius: 12, overflow: 'hidden', background: APAGADO, display: 'flex'}}>
        <div style={{width: `${parte.away * 100 * k}%`, background: tono(away.color)}} />
        <div style={{flex: 1}} />
        <div style={{width: `${parte.home * 100 * k}%`, background: tono(home.color)}} />
      </div>
      {m ? (
        <div style={{position: 'absolute', top: 990, left: 40, right: 40, ...tarjeta, border: `4px solid ${MENTA}`, borderRadius: 40, padding: '22px 28px 30px', opacity: Math.min(1, s * 1.5), transform: `scale(${0.7 + 0.3 * s})`, boxShadow: `0 0 90px ${MENTA}44`}}>
          <div style={{textAlign: 'center', fontFamily: TEXTO, fontWeight: 700, fontSize: 40, letterSpacing: 8, color: MENTA}}>MARCADOR PROMEDIO</div>
          <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 8}}>
            <Ficha abbr={away.abbr} size={tres ? 110 : 150} />
            {digito(m.away, m.away > m.home)}
            <div style={{width: tres ? 28 : 40, height: 14, borderRadius: 7, background: MENTA, flexShrink: 0}} />
            {digito(m.home, m.home > m.away)}
            <Ficha abbr={home.abbr} size={tres ? 110 : 150} />
          </div>
        </div>
      ) : (
        <div style={{position: 'absolute', top: 1010, left: 0, right: 0, textAlign: 'center', fontFamily: TITULAR, fontWeight: 800, fontSize: 62, textTransform: 'uppercase', color: MENTA, ...entrada(t, ver - 0.1)}}>{p.veredicto}</div>
      )}
    </AbsoluteFill>
  );
};

const Dato: React.FC<{valor: string; etiqueta: string; estilo?: React.CSSProperties}> = ({valor, etiqueta, estilo}) => (
  <div style={{...tarjeta, padding: '22px 20px', textAlign: 'center', width: 465, ...estilo}}>
    <div style={{fontFamily: TITULAR, fontWeight: 800, fontSize: 110, color: MENTA, lineHeight: 1}}>{valor}</div>
    <div style={{fontFamily: TEXTO, fontWeight: 700, fontSize: 32, color: TINTA, marginTop: 8, letterSpacing: 1}}>{etiqueta}</div>
  </div>
);

const Cerrado: React.FC<{e: Escena; d: Datos}> = ({e, d}) => {
  const t = useT();
  const p = e.props;
  const {home, away} = d.equipos;
  const max = Math.max(...p.cuentas);
  const crece = avance(t, e.ini + 0.2, 1.0);
  const cMarc = e.cues.marcador ?? e.ini + 0.8;
  const cCerr = e.cues.cerrados ?? e.ini + 2.5;
  const cOt = e.cues.ot ?? e.ini + 5;
  const resalta = avance(t, cCerr, 0.4);
  const alto = 310;
  return (
    <AbsoluteFill>
      <Titulo>{p.titulo}</Titulo>
      <div style={{position: 'absolute', top: 310, left: 0, right: 0, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 34, ...entrada(t, cMarc - 0.2)}}>
        <Ficha abbr={away.abbr} size={130} />
        <div style={{fontFamily: TITULAR, fontWeight: 800, fontSize: 130, color: TINTA, lineHeight: 1}}>
          <span style={{color: tono(away.color)}}>{p.marcador.away}</span>
          <span style={{color: GRIS, margin: '0 22px'}}>-</span>
          <span style={{color: tono(home.color)}}>{p.marcador.home}</span>
        </div>
        <Ficha abbr={home.abbr} size={130} />
      </div>
      <div style={{position: 'absolute', top: 462, left: 0, right: 0, textAlign: 'center', fontFamily: TEXTO, fontWeight: 500, fontSize: 34, color: GRIS, letterSpacing: 3, ...entrada(t, cMarc)}}>MARCADOR PROMEDIO</div>
      <div style={{position: 'absolute', top: 560, left: 70, right: 70, height: alto, display: 'flex', alignItems: 'flex-end', gap: 6}}>
        {p.cuentas.map((c: number, i: number) => {
          const centro = p.desde + p.ancho * (i + 0.5);
          const cerrado = Math.abs(centro) <= (p.umbral_cerrado ?? 5);
          const color = centro < 0 ? tono(away.color) : centro > 0 ? tono(home.color) : GRIS;
          return (
            <div key={i} style={{flex: 1, height: `${(c / max) * 100 * crece}%`, background: color, borderRadius: '6px 6px 0 0', opacity: cerrado ? 1 : 1 - 0.6 * resalta}} />
          );
        })}
      </div>
      <div style={{position: 'absolute', top: 560 + alto + 14, left: 70, right: 70, display: 'flex', justifyContent: 'space-between', fontFamily: TEXTO, fontWeight: 700, fontSize: 32, letterSpacing: 1}}>
        <span style={{color: tono(away.color)}}>◀ GANA {away.apodo.toUpperCase()}</span>
        <span style={{color: tono(home.color)}}>GANA {home.apodo.toUpperCase()} ▶</span>
      </div>
      <div style={{position: 'absolute', top: 1000, left: 60, right: 60, display: 'flex', justifyContent: 'space-between'}}>
        <Dato valor={`${p.cerrados}%`} etiqueta={p.etiqueta_cerrados ?? 'POR 5 PUNTOS O MENOS'} estilo={entrada(t, cCerr)} />
        <Dato valor={`${p.ot}%`} etiqueta="A TIEMPO EXTRA" estilo={entrada(t, cOt)} />
      </div>
    </AbsoluteFill>
  );
};

const Tarjetas: React.FC<{e: Escena}> = ({e}) => {
  const t = useT();
  return (
    <AbsoluteFill>
      <Titulo>{e.props.titulo}</Titulo>
      <div style={{position: 'absolute', top: 320, left: 50, right: 50, display: 'flex', flexDirection: 'column', gap: 34}}>
        {e.props.tarjetas.map((c: any, i: number) => (
          <div key={i} style={{...tarjeta, borderLeft: `14px solid ${tono(c.color)}`, padding: '30px 30px', display: 'flex', alignItems: 'center', gap: 32, ...entrada(t, (e.cues[`tarjeta${i}`] ?? e.ini) - 0.15)}}>
            <Foto id={c.athlete_id} color={c.color} size={250} />
            <div>
              <div style={{fontFamily: TITULAR, fontWeight: 800, fontSize: c.jugador.length > 15 ? 44 : 52, color: TINTA, lineHeight: 1.1}}>{c.jugador}</div>
              {c.lineas.map((l: any, j: number) => (
                <div key={j} style={{marginTop: 12}}>
                  <div style={{fontFamily: TITULAR, fontWeight: 800, fontSize: l.valor.length > 8 ? 52 : 80, color: j === 0 ? MENTA : TINTA, lineHeight: 1}}>{l.valor}</div>
                  <div style={{fontFamily: TEXTO, fontWeight: 500, fontSize: 29, color: GRIS, letterSpacing: 1, marginTop: 2}}>{l.etiqueta}</div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </AbsoluteFill>
  );
};

const Medidor: React.FC<{pct: number; color: string; size?: number}> = ({pct, color, size = 300}) => {
  const r = size * 0.4;
  const largo = 2 * Math.PI * r;
  return (
    <div style={{position: 'relative', width: size, height: size}}>
      <svg width={size} height={size} style={{transform: 'rotate(-90deg)'}}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={APAGADO} strokeWidth={size * 0.113} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={size * 0.113} strokeLinecap="round" strokeDasharray={`${(pct / 100) * largo} ${largo}`} />
      </svg>
      <div style={{position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: TITULAR, fontWeight: 800, fontSize: size * 0.255, color: TINTA, letterSpacing: -2}}>{Math.round(pct)}%</div>
    </div>
  );
};

/** La llave con un solo jugador: el y su condicion arriba, el medidor grande abajo. */
const Llave: React.FC<{e: Escena}> = ({e}) => {
  const t = useT();
  const m = e.props.medidores[0];
  const entra = (e.cues.medidor0 ?? e.ini + 0.8) - 0.15;
  const sube = e.cues.sube0 ?? e.ini + 3;
  const k = avance(t, sube - 0.5, 0.9);
  const pct = m.base + (m.pct - m.base) * k;
  const salto = interpolate(t, [sube + 0.1, sube + 0.45], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.back(2.5))});
  return (
    <AbsoluteFill>
      <Titulo>{e.props.titulo}</Titulo>
      <div style={{position: 'absolute', top: 345, left: 50, right: 50, ...tarjeta, borderLeft: `14px solid ${tono(m.color)}`, padding: '26px 30px', display: 'flex', alignItems: 'center', gap: 34, ...entrada(t, entra)}}>
        <Foto id={m.athlete_id} color={m.color} size={270} brillo />
        <div>
          <div style={{fontFamily: TEXTO, fontWeight: 700, fontSize: 36, color: GRIS, letterSpacing: 3}}>SI</div>
          <div style={{fontFamily: TITULAR, fontWeight: 800, fontSize: m.jugador.length > 10 ? 68 : 84, color: TINTA, lineHeight: 1.05, letterSpacing: -2}}>{m.jugador}</div>
          <div style={{display: 'inline-block', fontFamily: TEXTO, fontWeight: 700, fontSize: 38, color: MENTA_OSCURA, background: MENTA, padding: '8px 22px', borderRadius: 14, marginTop: 14}}>{m.evento}</div>
        </div>
      </div>
      <div style={{position: 'absolute', top: 720, left: 0, right: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', ...entrada(t, entra + 0.25)}}>
        <div style={{fontFamily: TEXTO, fontWeight: 700, fontSize: 46, color: TINTA, letterSpacing: 5, marginBottom: 14}}>{m.equipo.toUpperCase()}</div>
        <div style={{position: 'relative'}}>
          <Medidor pct={pct} color={k > 0.5 ? MENTA : tono(m.color)} size={470} />
          <div style={{position: 'absolute', top: -10, right: -150, fontFamily: TITULAR, fontWeight: 800, fontSize: 76, color: MENTA_OSCURA, background: MENTA, padding: '6px 26px', borderRadius: 22, opacity: Math.min(1, salto * 2), transform: `rotate(8deg) scale(${salto})`}}>+{Math.round(m.pct - m.base)}</div>
        </div>
        <div style={{fontFamily: TEXTO, fontWeight: 500, fontSize: 38, color: GRIS, letterSpacing: 2, marginTop: 16, opacity: avance(t, sube, 0.3)}}>
          DE {Math.round(m.base)}% A <span style={{color: MENTA, fontWeight: 700}}>{Math.round(m.pct)}%</span>
        </div>
      </div>
    </AbsoluteFill>
  );
};

const Decide: React.FC<{e: Escena}> = ({e}) => {
  const t = useT();
  if (e.props.medidores.length === 1) return <Llave e={e} />;
  return (
    <AbsoluteFill>
      <Titulo>{e.props.titulo}</Titulo>
      <div style={{position: 'absolute', top: 350, left: 50, right: 50, display: 'flex', flexDirection: 'column', gap: 36}}>
        {e.props.medidores.map((m: any, i: number) => {
          const sube = e.cues[`sube${i}`] ?? e.ini + 3;
          const pct = m.base + (m.pct - m.base) * avance(t, sube - 0.5, 0.9);
          return (
            <div key={i} style={{...tarjeta, borderLeft: `14px solid ${tono(m.color)}`, padding: '28px 40px 28px 30px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', ...entrada(t, (e.cues[`medidor${i}`] ?? e.ini) - 0.15)}}>
              <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', width: 520}}>
                <Foto id={m.athlete_id} color={m.color} size={200} />
                <div style={{fontFamily: TITULAR, fontWeight: 800, fontSize: m.jugador.length > 12 ? 44 : 54, color: TINTA, marginTop: 10, lineHeight: 1.05, whiteSpace: 'nowrap'}}>{m.jugador}</div>
                <div style={{fontFamily: TEXTO, fontWeight: 700, fontSize: 34, color: MENTA, marginTop: 4, textAlign: 'center'}}>{m.evento}</div>
              </div>
              <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center'}}>
                <div style={{fontFamily: TEXTO, fontWeight: 700, fontSize: 32, color: GRIS, letterSpacing: 1, marginBottom: 8}}>{m.equipo.toUpperCase()}</div>
                <Medidor pct={pct} color={tono(m.color)} size={320} />
              </div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

/** Gancho: el partido a la vista desde el primer cuadro y el pick en grande. */
const Gancho: React.FC<{e: Escena; d: Datos}> = ({e, d}) => {
  const t = useT();
  const p = e.props;
  const fav = p.favorito as 'home' | 'away' | null;
  const pick = e.cues.pick ?? e.ini;
  const rem = e.cues.remate ?? e.ini + 1.6;
  const crece = 1 + 0.16 * avance(t, pick + 0.25, 0.5);
  const s = avance(t, rem, 0.25);
  const ficha = (lado: 'home' | 'away') => (
    <Ficha
      abbr={d.equipos[lado].abbr}
      size={360}
      style={{transform: `scale(${!fav ? 0.9 + 0.1 * avance(t, e.ini, 0.4) + 0.03 * Math.sin((t - e.ini) * 5 + (lado === 'home' ? 3.14 : 0)) : lado === fav ? crece : 2 - crece})`, opacity: !fav || lado === fav ? 1 : 1 - 0.45 * avance(t, pick + 0.25, 0.5), boxShadow: lado === fav ? `0 0 0 ${12 * avance(t, pick + 0.25, 0.5)}px ${MENTA}, 0 0 ${140 * avance(t, pick + 0.25, 0.5)}px ${MENTA}` : 'none'}}
    />
  );
  return (
    <AbsoluteFill>
      <div style={{position: 'absolute', top: 330, left: 0, right: 0, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 60}}>
        {ficha('away')}
        <div style={{fontFamily: TITULAR, fontWeight: 800, fontSize: 70, color: fav ? GRIS : MENTA}}>{fav ? '@' : 'VS'}</div>
        {ficha('home')}
      </div>
      <div style={{position: 'absolute', top: 820, left: 20, right: 20, textAlign: 'center', fontFamily: TITULAR, fontWeight: 800, fontSize: p.linea1.length > 16 ? 104 : 128, color: TINTA, lineHeight: 1.02, letterSpacing: -4, textTransform: 'uppercase', opacity: avance(t, pick - 0.05, 0.15), transform: `scale(${1.5 - 0.5 * avance(t, pick - 0.05, 0.28)})`}}>{p.linea1}</div>
      {p.linea2 ? (
        <div style={{position: 'absolute', top: 1120, left: 0, right: 0, display: 'flex', justifyContent: 'center', opacity: s, transform: `rotate(-2.5deg) scale(${1.6 - 0.6 * s})`}}>
          <div style={{fontFamily: TITULAR, fontWeight: 800, fontSize: p.linea2.length > 18 ? 60 : 78, color: MENTA_OSCURA, background: MENTA, padding: '12px 40px', borderRadius: 20, textTransform: 'uppercase', whiteSpace: 'nowrap'}}>{p.linea2}</div>
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

/** Como se hizo: dos ingredientes y el contador de partidos jugados. */
const Explica: React.FC<{e: Escena; d: Datos}> = ({e, d}) => {
  const t = useT();
  const p = e.props;
  const cuenta = e.cues.cuenta ?? e.ini + 2.5;
  const n = Math.round(d.simulaciones * avance(t, cuenta - 0.9, 1.5));
  const k = avance(t, cuenta - 0.9, 2.2);
  const cols = 25;
  return (
    <AbsoluteFill>
      <Titulo>{p.titulo}</Titulo>
      <div style={{position: 'absolute', top: 345, left: 60, right: 60, display: 'flex', flexDirection: 'column', gap: 26}}>
        {p.pasos.map((x: string, i: number) => (
          <div key={i} style={{...tarjeta, padding: '30px 40px', display: 'flex', alignItems: 'center', gap: 30, ...entrada(t, (e.cues[`paso${i}`] ?? e.ini + i * 1.1) - 0.1)}}>
            <div style={{width: 76, height: 76, borderRadius: 38, background: MENTA, color: MENTA_OSCURA, fontFamily: TITULAR, fontWeight: 800, fontSize: 44, display: 'flex', alignItems: 'center', justifyContent: 'center'}}>{i + 1}</div>
            <div style={{fontFamily: TEXTO, fontWeight: 700, fontSize: 50, color: TINTA, letterSpacing: 1}}>{x}</div>
          </div>
        ))}
      </div>
      <div style={{position: 'absolute', top: 715, left: 0, right: 0, textAlign: 'center', fontFamily: TITULAR, fontWeight: 800, fontSize: 230, color: MENTA, textShadow: `0 0 70px ${MENTA}55`, lineHeight: 1, letterSpacing: -6, opacity: avance(t, cuenta - 0.9, 0.3)}}>{miles(n)}</div>
      <div style={{position: 'absolute', top: 960, left: 0, right: 0, textAlign: 'center', fontFamily: TEXTO, fontWeight: 700, fontSize: 52, color: TINTA, letterSpacing: 6, opacity: avance(t, cuenta - 0.9, 0.3)}}>PARTIDOS SIMULADOS</div>
      <div style={{position: 'absolute', top: 1065, left: (1080 - cols * 36) / 2, width: cols * 36, display: 'flex', flexWrap: 'wrap', gap: 6}}>
        {Array.from({length: cols * 8}, (_, i) => (
          <div key={i} style={{width: 30, height: 30, borderRadius: 7, background: i / (cols * 8) < k ? MENTA : APAGADO, opacity: i / (cols * 8) < k ? 0.35 + 0.65 * ((i * 7919) % 10) / 10 : 1}} />
        ))}
      </div>
    </AbsoluteFill>
  );
};

const Marca: React.FC<{size: number}> = ({size}) => (
  <div style={{display: 'flex', alignItems: 'center', gap: size * 0.28}}>
    <div style={{width: size, height: size, borderRadius: size * 0.28, background: '#173e2a', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'Arial, sans-serif', fontWeight: 700, fontStyle: 'italic', fontSize: size * 0.82, color: '#c5efa9', lineHeight: 1, paddingBottom: size * 0.1}}>e</div>
    <div style={{fontFamily: TITULAR, fontWeight: 800, fontSize: size * 0.62, color: TINTA, letterSpacing: -1}}>edgebook</div>
  </div>
);

const Cierre: React.FC<{e: Escena; d: Datos}> = ({e, d}) => {
  const t = useT();
  const p = e.props;
  const late = 1 + 0.03 * Math.sin((t - e.ini) * 5);
  const com = (e.cues.comenta ?? e.ini + 2) - 0.1;
  const palabra: string | undefined = p.palabra;
  // La palabra se "teclea" en la caja de comentario mientras la voz la pide.
  const letras = palabra ? Math.round(palabra.length * avance(t, com + 0.15, 0.6)) : 0;
  const cursor = Math.floor((t - e.ini) * 3) % 2 === 0;
  const golpe = interpolate(t, [(e.cues.pick ?? e.ini) - 0.05, (e.cues.pick ?? e.ini) + 0.3], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.back(2))});
  return (
    <AbsoluteFill>
      {p.pick ? (
        <div style={{position: 'absolute', top: 150, left: 0, right: 0, display: 'flex', justifyContent: 'center', opacity: Math.min(1, golpe * 2), transform: `rotate(-2.5deg) scale(${0.6 + 0.4 * golpe})`}}>
          <div style={{fontFamily: TITULAR, fontWeight: 800, fontSize: p.pick.length > 20 ? 62 : 72, color: MENTA_OSCURA, background: MENTA, padding: '14px 40px', borderRadius: 20, textTransform: 'uppercase', whiteSpace: 'nowrap', boxShadow: `0 0 80px ${MENTA}55`}}>{p.pick}</div>
        </div>
      ) : null}
      <div style={{position: 'absolute', top: p.pick ? 300 : 230, left: 40, right: 40, textAlign: 'center', fontFamily: TITULAR, fontWeight: 800, fontSize: p.pick ? 92 : 112, color: TINTA, lineHeight: 1.05, whiteSpace: 'pre-line', letterSpacing: -3, opacity: p.pick ? avance(t, (e.cues.pregunta ?? e.ini) - 0.1, 0.3) : 1}}>{p.titulo}</div>
      <div style={{position: 'absolute', top: 530, left: 0, right: 0, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 44}}>
        <Ficha abbr={d.equipos.away.abbr} size={palabra ? 270 : 320} style={{transform: `scale(${late})`}} />
        <div style={{fontFamily: TITULAR, fontWeight: 800, fontSize: 70, color: MENTA}}>VS</div>
        <Ficha abbr={d.equipos.home.abbr} size={palabra ? 270 : 320} style={{transform: `scale(${2 - late})`}} />
      </div>
      {palabra ? (
        <div style={{position: 'absolute', top: 850, left: 60, right: 60, ...entrada(t, com)}}>
          <div style={{...tarjeta, border: `4px solid ${MENTA}`, borderRadius: 60, padding: '20px 30px', display: 'flex', alignItems: 'center', gap: 24, boxShadow: `0 0 70px ${MENTA}44`}}>
            <div style={{width: 84, height: 84, borderRadius: 42, background: APAGADO, color: GRIS, fontFamily: TEXTO, fontWeight: 700, fontSize: 34, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0}}>TÚ</div>
            <div style={{fontFamily: TITULAR, fontWeight: 800, fontSize: 76, color: TINTA, letterSpacing: 2, flex: 1}}>
              {palabra.slice(0, letras)}
              <span style={{color: MENTA, opacity: cursor ? 1 : 0}}>|</span>
            </div>
            <div style={{width: 84, height: 84, borderRadius: 42, background: MENTA, color: MENTA_OSCURA, fontFamily: TITULAR, fontWeight: 800, fontSize: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, transform: `scale(${1 + 0.08 * Math.sin((t - e.ini) * 9)})`}}>↑</div>
          </div>
          <div style={{textAlign: 'center', fontFamily: TITULAR, fontWeight: 800, fontSize: 60, color: MENTA, marginTop: 26, textTransform: 'uppercase'}}>{p.linea1}</div>
          <div style={{textAlign: 'center', fontFamily: TEXTO, fontWeight: 700, fontSize: 42, color: TINTA, letterSpacing: 2, marginTop: 6}}>{p.linea2}</div>
        </div>
      ) : (
        <div style={{position: 'absolute', top: 940, left: 0, right: 0, textAlign: 'center', ...entrada(t, com)}}>
          <div style={{fontFamily: TITULAR, fontWeight: 800, fontSize: 72, color: MENTA}}>{p.linea1}</div>
          <div style={{fontFamily: TEXTO, fontWeight: 500, fontSize: 44, color: GRIS, letterSpacing: 3, marginTop: 10}}>{p.linea2}</div>
        </div>
      )}
      <div style={{position: 'absolute', top: palabra ? 1235 : 1180, left: 0, right: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, ...entrada(t, e.ini + 0.4)}}>
        <Marca size={88} />
        <div style={{fontFamily: TEXTO, fontWeight: 500, fontSize: 34, color: GRIS, letterSpacing: 2}}>
          {d.record ? `Modelo ${(d.liga ?? 'nba').toUpperCase()}: ${d.record.aciertos}-${d.record.fallos} esta temporada` : p.lema ?? 'Research antes que ruido'}
        </div>
      </div>
    </AbsoluteFill>
  );
};

/** Fondo vivo: resplandor de cada equipo y una cuadricula tenue. */
const Fondo: React.FC<{d: Datos}> = ({d}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const dx = Math.sin((frame / fps) * 0.6) * 70;
  const luz = (color: string, pos: React.CSSProperties, op: number) => (
    <div style={{position: 'absolute', width: 1300, height: 1300, borderRadius: '50%', background: `radial-gradient(circle, ${color} 0%, transparent 62%)`, opacity: op, ...pos}} />
  );
  return (
    <AbsoluteFill style={{background: FONDO, overflow: 'hidden'}}>
      {luz(tono(d.equipos.away.color), {left: -700 + dx, top: -350}, 0.2)}
      {luz(tono(d.equipos.home.color), {right: -700 - dx, top: 250}, 0.2)}
      {luz(MENTA, {left: -110, top: 1250 + dx}, 0.1)}
      <AbsoluteFill style={{backgroundImage: `linear-gradient(${BORDE} 1px, transparent 1px), linear-gradient(90deg, ${BORDE} 1px, transparent 1px)`, backgroundSize: '90px 90px', opacity: 0.22}} />
    </AbsoluteFill>
  );
};

/** Cambio de bloque: una franja verde cruza la pantalla. */
const Barrido: React.FC<{ini: number}> = ({ini}) => {
  const t = useT();
  const k = interpolate(t, [ini - 0.14, ini + 0.26], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  if (k <= 0 || k >= 1) return null;
  return (
    <div style={{position: 'absolute', top: -200, bottom: -200, left: -900 + k * 2500, width: 420, transform: 'skewX(-16deg)', display: 'flex'}}>
      <div style={{width: 90, background: TINTA, opacity: 0.5}} />
      <div style={{flex: 1, background: MENTA}} />
    </div>
  );
};

// ---- Capas fijas -------------------------------------------------------------

/** Marca arriba todo el video; la cinta de simulaciones entra con el resultado. */
const Cabecera: React.FC<{d: Datos; cinta: number; fin: number}> = ({d, cinta, fin}) => {
  const t = useT();
  if (t >= fin) return null;
  const texto = d.cinta.map((c, i) => `SIM #${i + 1}  ${c.gana} +${c.por}`).join('   ·   ');
  return (
    <div style={{position: 'absolute', top: 0, left: 0, right: 0}}>
      <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '50px 44px 14px'}}>
        <Marca size={56} />
        <span style={{fontFamily: TEXTO, fontWeight: 500, fontSize: 30, color: GRIS, letterSpacing: 1, display: 'flex', alignItems: 'center', gap: 16}}>
          {d.record ? (
            <span style={{color: MENTA, fontWeight: 700, border: `2px solid ${MENTA}`, borderRadius: 999, padding: '4px 18px', background: MENTA_OSCURA}}>MODELO {d.record.aciertos}-{d.record.fallos}</span>
          ) : null}
          {miles(d.simulaciones)} SIMS · {d.fecha}
        </span>
      </div>
      {t >= cinta ? (
        <div style={{background: TARJETA, borderTop: `1px solid ${BORDE}`, borderBottom: `1px solid ${BORDE}`, padding: '7px 0', overflow: 'hidden', whiteSpace: 'nowrap', opacity: avance(t, cinta, 0.4)}}>
          <div style={{fontFamily: TEXTO, fontWeight: 500, fontSize: 27, color: MENTA, transform: `translateX(${1080 - (t - cinta) * 150}px)`}}>{texto}</div>
        </div>
      ) : null}
    </div>
  );
};

/** Subtitulos: frases cortas; la palabra que suena va en verde, la que falta espera en gris. */
const trozar = (palabras: Palabra[], maxPalabras = 3, maxLetras = 16) => {
  const grupos: Palabra[][] = [];
  let actual: Palabra[] = [];
  for (const p of palabras) {
    const letras = actual.reduce((s, x) => s + x.texto.length + 1, 0);
    if (actual.length && (actual.length >= maxPalabras || letras + p.texto.length > maxLetras)) {
      grupos.push(actual);
      actual = [];
    }
    actual.push(p);
    if (/[.,:?!…]$/.test(p.texto)) {
      grupos.push(actual);
      actual = [];
    }
  }
  if (actual.length) grupos.push(actual);
  return grupos;
};

/** v3: subtitulos grandes dentro de la zona segura de TikTok (lejos de los
 * botones de la derecha y del texto de abajo), maximo dos palabras. */
const SubtitulosGrandes: React.FC<{d: Datos}> = ({d}) => {
  const t = useT();
  const grupos = React.useMemo(() => d.escenas.flatMap((e) => trozar(e.palabras, 2, 13)), [d]);
  let g = grupos[0];
  for (const x of grupos) if (x[0].ini - 0.08 <= t) g = x;
  if (!g || t > g[g.length - 1].fin + 0.4) return null;
  const letras = g.reduce((s, x) => s + x.texto.length, 0) + g.length - 1;
  const size = Math.min(100, Math.floor(840 / (letras * 0.7)));
  const pop = interpolate(t, [g[0].ini - 0.08, g[0].ini + 0.07], [0.85, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  return (
    <div style={{position: 'absolute', top: 1385, left: 120, right: 120, height: 140, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: TITULAR, fontWeight: 800, fontSize: size, textTransform: 'uppercase', lineHeight: 1.05, letterSpacing: -1, transform: `scale(${pop})`}}>
      <div style={{whiteSpace: 'nowrap', WebkitTextStroke: `14px ${FONDO}`, paintOrder: 'stroke fill', filter: `drop-shadow(0 8px 0 ${FONDO})`}}>
        {g.map((p, i) => {
          const sonando = t >= p.ini - 0.04 && t <= p.fin + 0.05;
          return <span key={i} style={{color: sonando || t > p.fin ? (sonando ? MENTA : TINTA) : '#5d6f78', margin: '0 12px'}}>{p.texto}</span>;
        })}
      </div>
    </div>
  );
};

const Subtitulos: React.FC<{d: Datos}> = ({d}) => {
  const t = useT();
  const grupos = React.useMemo(() => d.escenas.flatMap((e) => trozar(e.palabras)), [d]);
  let g = grupos[0];
  for (const x of grupos) if (x[0].ini - 0.08 <= t) g = x;
  if (!g || t > g[g.length - 1].fin + 0.6) return null;
  return (
    <div style={{position: 'absolute', top: 1450, left: 30, right: 30, textAlign: 'center', fontFamily: TITULAR, fontWeight: 800, fontSize: 66, textTransform: 'uppercase', lineHeight: 1.15, letterSpacing: -1, textShadow: `0 6px 0 ${FONDO}, 0 0 30px ${FONDO}`}}>
      {g.map((p, i) => {
        const sonando = t >= p.ini - 0.04 && t <= p.fin + 0.05;
        return (
          <span key={i} style={{display: 'inline-block', color: sonando ? MENTA : TINTA, opacity: t >= p.ini - 0.04 ? 1 : 0.25, transform: `scale(${sonando ? 1.06 : 1})`, margin: '0 16px'}}>{p.texto}</span>
        );
      })}
    </div>
  );
};

/** Gancho v3: el resultado desde el primer segundo y una promesa en letrero. */
const Gancho3: React.FC<{e: Escena; d: Datos}> = ({e, d}) => {
  const t = useT();
  const p = e.props;
  const fav = p.favorito as 'home' | 'away';
  const otro = fav === 'home' ? 'away' : 'home';
  const cuenta = e.cues.cuenta ?? e.ini + 1;
  const rem = e.cues.remate ?? e.ini + 3;
  const k = avance(t, cuenta, 1.1);
  const golpe = interpolate(t, [cuenta + 0.9, cuenta + 1.25], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.back(2.5))});
  const s = avance(t, rem, 0.25);
  const ent = avance(t, e.ini, 0.35);
  const color = tono(d.equipos[fav].color);
  return (
    <AbsoluteFill>
      <div style={{position: 'absolute', top: 200, left: 0, right: 0, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 50}}>
        <Ficha abbr={d.equipos.away.abbr} size={300} style={{opacity: ent, transform: `translateX(${(1 - ent) * -160}px) scale(${'away' === fav ? 1 + 0.08 * k : 1 - 0.1 * k})`, boxShadow: 'away' === fav ? `0 0 ${90 * k}px ${color}` : 'none'}} />
        <div style={{fontFamily: TITULAR, fontWeight: 800, fontSize: 64, color: MENTA}}>VS</div>
        <Ficha abbr={d.equipos.home.abbr} size={300} style={{opacity: ent, transform: `translateX(${(1 - ent) * 160}px) scale(${'home' === fav ? 1 + 0.08 * k : 1 - 0.1 * k})`, boxShadow: 'home' === fav ? `0 0 ${90 * k}px ${color}` : 'none'}} />
      </div>
      <div style={{position: 'absolute', top: 540, left: 0, right: 0, textAlign: 'center', opacity: avance(t, cuenta - 0.1, 0.2)}}>
        <div style={{fontFamily: TEXTO, fontWeight: 700, fontSize: 46, color: GRIS, letterSpacing: 6}}>LA SIMULACIÓN DICE</div>
        <div style={{fontFamily: TITULAR, fontWeight: 800, fontSize: 360, lineHeight: 1, letterSpacing: -12, color, transform: `scale(${1 + 0.1 * golpe * (1 - avance(t, cuenta + 1.25, 0.4))})`, WebkitTextStroke: `12px ${FONDO}`, paintOrder: 'stroke fill', textShadow: `0 0 80px ${color}66`}}>
          {Math.round(p.pct[fav] * k)}%
        </div>
        <div style={{fontFamily: TITULAR, fontWeight: 800, fontSize: 70, color: TINTA, letterSpacing: -1, textTransform: 'uppercase', marginTop: -6}}>{d.equipos[fav].apodo} ganan</div>
      </div>
      <div style={{position: 'absolute', top: 1090, left: 50, right: 50, opacity: avance(t, cuenta + 0.2, 0.3)}}>
        <div style={{height: 30, borderRadius: 15, overflow: 'hidden', background: APAGADO, display: 'flex', flexDirection: fav === 'away' ? 'row' : 'row-reverse'}}>
          <div style={{width: `${p.pct[fav] * k}%`, background: color}} />
          <div style={{flex: 1}} />
          <div style={{width: `${p.pct[otro] * k}%`, background: tono(d.equipos[otro].color)}} />
        </div>
        <div style={{display: 'flex', justifyContent: 'space-between', flexDirection: fav === 'away' ? 'row' : 'row-reverse', marginTop: 10, fontFamily: TEXTO, fontWeight: 700, fontSize: 38, letterSpacing: 2}}>
          <span style={{color}}>{d.equipos[fav].apodo.toUpperCase()} {Math.round(p.pct[fav] * k)}%</span>
          <span style={{color: tono(d.equipos[otro].color)}}>{d.equipos[otro].apodo.toUpperCase()} {Math.round(p.pct[otro] * k)}%</span>
        </div>
      </div>
      <div style={{position: 'absolute', top: 1230, left: 0, right: 0, display: 'flex', justifyContent: 'center', opacity: s, transform: `rotate(-2.5deg) scale(${1.6 - 0.6 * s})`}}>
        <div style={{fontFamily: TITULAR, fontWeight: 800, fontSize: p.banner.length > 22 ? 58 : 70, color: MENTA_OSCURA, background: MENTA, padding: '12px 40px', borderRadius: 20, whiteSpace: 'nowrap', boxShadow: `0 0 80px ${MENTA}55`}}>{p.banner}</div>
      </div>
    </AbsoluteFill>
  );
};

/** Cierre v3: muestra de lo que hay en Edgebook y la palabra a comentar. */
const Cta: React.FC<{e: Escena; d: Datos}> = ({e, d}) => {
  const t = useT();
  const p = e.props;
  const ent = e.cues.tarjeta ?? e.ini;
  const com = (e.cues.comenta ?? e.ini + 1.6) - 0.1;
  const link = e.cues.link ?? e.ini + 2.6;
  const palabra: string = p.palabra;
  const letras = Math.round(palabra.length * avance(t, com + 0.15, 0.6));
  const cursor = Math.floor((t - e.ini) * 3) % 2 === 0;
  const l = avance(t, link - 0.05, 0.25);
  return (
    <AbsoluteFill>
      <Titulo>{p.titulo}</Titulo>
      <div style={{position: 'absolute', top: 330, left: 40, right: 40, ...tarjeta, borderRadius: 44, padding: '26px 34px 18px', ...entrada(t, ent, 0.35)}}>
        <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12}}>
          <Marca size={64} />
          <span style={{fontFamily: TEXTO, fontWeight: 700, fontSize: 34, color: MENTA, letterSpacing: 2}}>GRATIS</span>
        </div>
        {p.filas.map((f: any, i: number) => {
          const a = avance(t, ent + 0.25 + i * 0.22, 0.4);
          return (
            <div key={i} style={{display: 'flex', alignItems: 'center', gap: 26, padding: '16px 0', borderTop: `2px solid ${BORDE}`, opacity: a, transform: `translateX(${(1 - a) * 60}px)`}}>
              <Foto id={f.athlete_id} color={MENTA} size={132} />
              <div style={{flex: 1}}>
                <div style={{fontFamily: TITULAR, fontWeight: 800, fontSize: 58, color: TINTA, lineHeight: 1.1}}>{f.jugador}</div>
                <div style={{fontFamily: TEXTO, fontWeight: 700, fontSize: 36, color: GRIS, letterSpacing: 1}}>{f.linea}</div>
              </div>
              <div style={{fontFamily: TITULAR, fontWeight: 800, fontSize: 88, color: MENTA, letterSpacing: -2}}>{Math.round(f.pct * a)}%</div>
            </div>
          );
        })}
        <div style={{textAlign: 'center', fontFamily: TEXTO, fontWeight: 700, fontSize: 32, color: GRIS, letterSpacing: 2, paddingTop: 10, borderTop: `2px solid ${BORDE}`}}>+ TODOS LOS JUGADORES Y LÍNEAS</div>
      </div>
      <div style={{position: 'absolute', top: 1010, left: 50, right: 50, ...entrada(t, com)}}>
        <div style={{...tarjeta, border: `4px solid ${MENTA}`, borderRadius: 60, padding: '20px 30px', display: 'flex', alignItems: 'center', gap: 24, boxShadow: `0 0 70px ${MENTA}44`}}>
          <div style={{width: 90, height: 90, borderRadius: 45, background: APAGADO, color: GRIS, fontFamily: TEXTO, fontWeight: 700, fontSize: 36, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0}}>TÚ</div>
          <div style={{fontFamily: TITULAR, fontWeight: 800, fontSize: 84, color: TINTA, letterSpacing: 2, flex: 1}}>
            {palabra.slice(0, letras)}
            <span style={{color: MENTA, opacity: cursor ? 1 : 0}}>|</span>
          </div>
          <div style={{width: 90, height: 90, borderRadius: 45, background: MENTA, color: MENTA_OSCURA, fontFamily: TITULAR, fontWeight: 800, fontSize: 54, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, transform: `scale(${1 + 0.08 * Math.sin((t - e.ini) * 9)})`}}>↑</div>
        </div>
        <div style={{textAlign: 'center', fontFamily: TITULAR, fontWeight: 800, fontSize: 66, color: MENTA, marginTop: 24, textTransform: 'uppercase', opacity: l, transform: `scale(${0.8 + 0.2 * l})`}}>{p.linea2}</div>
      </div>
    </AbsoluteFill>
  );
};

const ESCENAS: Record<string, React.FC<{e: Escena; d: Datos}>> = {
  gancho: Gancho,
  explica: Explica,
  heroe: Heroe,
  figura: Figura,
  titulo: TituloEscena,
  record: Record,
  resultado: Resultado,
  cerrado: Cerrado,
  tarjetas: Tarjetas,
  decide: Decide,
  cierre: Cierre,
  gancho3: Gancho3,
  cta: Cta,
};


// ---- Tier list: "las sorpresas, rankeadas por la simulacion" (2026-12-12) ----

const FILAS: {id: string; color: string; rotulo: string}[] = [
  {id: 'S', color: '#ff5c6c', rotulo: 'S'},
  {id: 'A', color: '#ff9f43', rotulo: 'A'},
  {id: 'B', color: '#ffd166', rotulo: 'B'},
  {id: 'C', color: '#77c99a', rotulo: 'C'},
  {id: 'F', color: '#9b8cff', rotulo: 'F'},
];
const colorFila = (f: string) => (FILAS.find((x) => x.id === f) ?? FILAS[3]).color;

type Juego = {home: string; away: string; hs: number; as: number; gana: string; p_gana: number; fila: string; nota?: string};

const Tier: React.FC<{d: any}> = ({d}) => {
  const t = useT();
  const juegos: Record<string, Juego> = d.juegos;
  const puntos: Record<string, [number, number]> = (mapa as any)[d.liga ?? 'nba'];
  const cues: Record<string, number> = Object.assign({}, ...d.escenas.map((e: Escena) => e.cues));
  const llega = (id: string) => cues['g' + id] ?? Infinity;
  // Partido en foco: el ultimo mencionado.
  let foco: string | null = null;
  for (const id of Object.keys(juegos)) if (llega(id) <= t && (!foco || llega(id) > llega(foco))) foco = id;
  const escena = [...d.escenas].reverse().find((e: Escena) => e.ini <= t + 0.01) ?? d.escenas[0];
  const cierre = escena.tipo === 'cierre';
  const filaActiva = escena.props?.fila as string | undefined;
  const inicioFila: Record<string, number> = {};
  for (const e of d.escenas) if (e.props?.fila) inicioFila[e.props.fila] = e.cues.fila ?? e.ini;
  const wiz = cues.wizards ?? Infinity;

  // Mapa
  const MX = 0.84, ML = (1080 - 860 * MX) / 2, MT = 285;
  const xy = (a: string) => {
    const p = puntos[a] ?? [430, 270];
    return [ML + p[0] * MX, MT + p[1] * MX];
  };
  const g = foco ? juegos[foco] : null;
  const kf = foco ? avance(t, llega(foco), 0.6) : 0;
  const ent = avance(t, 0, 0.5);

  return (
    <AbsoluteFill style={{background: FONDO, overflow: 'hidden'}}>
      <AbsoluteFill style={{backgroundImage: `linear-gradient(${BORDE} 1px, transparent 1px), linear-gradient(90deg, ${BORDE} 1px, transparent 1px)`, backgroundSize: '90px 90px', opacity: 0.18}} />
      <div style={{position: 'absolute', width: 1300, height: 1300, left: -400, top: 500, borderRadius: '50%', background: `radial-gradient(circle, ${filaActiva ? colorFila(filaActiva) : MENTA}33 0%, transparent 62%)`}} />
      {/* Cabecera */}
      <div style={{position: 'absolute', top: 120, left: 110, right: 110, ...entrada(t, 0, 0.4)}}>
        <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between'}}>
          <Marca size={50} />
          <div style={{fontFamily: TEXTO, fontWeight: 700, fontSize: 26, color: GRIS, letterSpacing: 2}}>{d.subtitulo}</div>
        </div>
        <div style={{fontFamily: TITULAR, fontWeight: 800, fontSize: 62, color: TINTA, letterSpacing: -2, lineHeight: 1.05, marginTop: 18, textTransform: 'uppercase'}}>
          {d.titulo}<span style={{color: MENTA}}>, rankeadas</span>
        </div>
      </div>
      {/* Mapa */}
      <svg width={1080} height={1920} style={{position: 'absolute', inset: 0, opacity: ent}}>
        <g transform={`translate(${ML},${MT}) scale(${MX})`}>
          <path d={(mapa as any).nacion} fill="#16222a" stroke={BORDE} strokeWidth={2} />
          <path d={(mapa as any).bordes} fill="none" stroke="#24333c" strokeWidth={1.2} />
        </g>
        {Object.entries(juegos).map(([id, j]) => {
          const [x, y] = xy(j.home);
          const visto = llega(id) <= t;
          return <circle key={id} cx={x} cy={y} r={visto ? 9 : 6} fill={visto ? colorFila(j.fila) : '#3a4a53'} />;
        })}
        {g && foco ? (() => {
          const [x1, y1] = xy(g.away);
          const [x2, y2] = xy(g.home);
          const cx = (x1 + x2) / 2, cy = Math.min(y1, y2) - 60 - Math.abs(x2 - x1) * 0.18;
          const largo = Math.hypot(x2 - x1, y2 - y1) * 1.3 + 40;
          return (
            <path d={`M${x1},${y1} Q${cx},${cy} ${x2},${y2}`} fill="none" stroke={colorFila(g.fila)} strokeWidth={5} strokeLinecap="round"
              strokeDasharray={largo} strokeDashoffset={largo * (1 - kf)} />
          );
        })() : null}
      </svg>
      {g && foco ? (['away', 'home'] as const).map((lado) => {
        const a = lado === 'home' ? g.home : g.away;
        const [x, y] = xy(a);
        const gano = g.gana === a;
        const k = avance(t, llega(foco!) + (lado === 'home' ? 0.35 : 0), 0.35);
        return (
          <div key={foco + lado} style={{position: 'absolute', left: x - 44, top: y - 44 - 10 * k, opacity: k * (gano ? 1 : 0.75), transform: `scale(${0.6 + 0.4 * k})`}}>
            <Ficha abbr={a} size={88} style={{boxShadow: gano ? `0 0 40px ${colorFila(g.fila)}` : 'none', border: gano ? `4px solid ${colorFila(g.fila)}` : 'none'}} />
          </div>
        );
      }) : null}
      {/* Tarjeta del partido en foco / gancho / cierre */}
      <div style={{position: 'absolute', top: 755, left: 110, right: 110, height: 150}}>
        {escena.tipo === 'gancho' && !g ? (
          <div style={{...tarjeta, height: 150, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 24, ...entrada(t, (escena.cues.cuenta ?? 0) - 0.1)}}>
            <div style={{fontFamily: TITULAR, fontWeight: 800, fontSize: 104, color: MENTA, letterSpacing: -4}}>{Math.round(29 * avance(t, escena.cues.cuenta ?? 0, 0.9))}</div>
            <div style={{fontFamily: TEXTO, fontWeight: 700, fontSize: 36, color: TINTA, lineHeight: 1.1}}>PARTIDOS<br /><span style={{color: GRIS}}>UNA SEMANA</span></div>
          </div>
        ) : cierre ? (
          <div style={{...tarjeta, height: 150, border: `4px solid ${MENTA}`, borderRadius: 75, display: 'flex', alignItems: 'center', gap: 22, padding: '0 34px', boxShadow: `0 0 70px ${MENTA}44`, ...entrada(t, (escena.cues.comenta ?? escena.ini + 1) - 0.1)}}>
            <div style={{width: 84, height: 84, borderRadius: 42, background: APAGADO, color: GRIS, fontFamily: TEXTO, fontWeight: 700, fontSize: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0}}>TÚ</div>
            <div style={{fontFamily: TITULAR, fontWeight: 800, fontSize: 70, color: TINTA, flex: 1}}>
              {'PREDICCIÓN'.slice(0, Math.round(10 * avance(t, (escena.cues.comenta ?? escena.ini + 1) + 0.15, 0.6)))}
              <span style={{color: MENTA, opacity: Math.floor(t * 3) % 2 ? 1 : 0}}>|</span>
            </div>
            <div style={{width: 84, height: 84, borderRadius: 42, background: MENTA, color: MENTA_OSCURA, fontFamily: TITULAR, fontWeight: 800, fontSize: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0}}>↑</div>
          </div>
        ) : g && foco ? (
          <div key={foco} style={{...tarjeta, height: 150, display: 'flex', alignItems: 'center', padding: '0 26px', gap: 18, borderLeft: `10px solid ${colorFila(g.fila)}`, ...entrada(t, llega(foco), 0.3, 30)}}>
            <Ficha abbr={g.away} size={70} style={{opacity: g.gana === g.away ? 1 : 0.55}} />
            <div style={{fontFamily: TITULAR, fontWeight: 800, fontSize: 52, color: TINTA, whiteSpace: 'nowrap', letterSpacing: -1}}>
              <span style={{color: g.gana === g.away ? TINTA : GRIS}}>{g.as}</span>
              <span style={{color: GRIS}}>-</span>
              <span style={{color: g.gana === g.home ? TINTA : GRIS}}>{g.hs}</span>
            </div>
            <Ficha abbr={g.home} size={70} style={{opacity: g.gana === g.home ? 1 : 0.55}} />
            <div style={{flex: 1}} />
            <div style={{textAlign: 'right'}}>
              <div style={{fontFamily: TEXTO, fontWeight: 700, fontSize: 21, color: GRIS, letterSpacing: 1, lineHeight: 1.15}}>LA SIMULACIÓN<br />LE DABA</div>
              <div style={{fontFamily: TITULAR, fontWeight: 800, fontSize: 70, color: colorFila(g.fila), lineHeight: 1, letterSpacing: -2}}>{Math.round(g.p_gana * 100 * avance(t, llega(foco) + 0.2, 0.6))}%</div>
            </div>
          </div>
        ) : null}
      </div>
      {/* Tabla S a F */}
      <div style={{position: 'absolute', top: 925, left: 110, right: 110, display: 'flex', flexDirection: 'column', gap: 8, opacity: avance(t, (d.escenas[0].cues.tabla ?? 1) - 0.1, 0.4)}}>
        {FILAS.map((f) => {
          const activa = filaActiva === f.id;
          const enFila = Object.entries(juegos).filter(([, j]) => j.fila === f.id);
          return (
            <div key={f.id} style={{display: 'flex', height: 84, borderRadius: 14, overflow: 'hidden', background: activa ? '#1e2c35' : TARJETA, border: `2px solid ${activa ? f.color : BORDE}`}}>
              <div style={{width: 90, background: f.color, color: FONDO, fontFamily: TITULAR, fontWeight: 800, fontSize: 52, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, opacity: (inicioFila[f.id] ?? Infinity) <= t || activa ? 1 : 0.45}}>{f.rotulo}</div>
              <div style={{flex: 1, display: 'flex', alignItems: 'center', gap: 10, padding: '0 12px'}}>
                {enFila.map(([id, j]) => {
                  const k = interpolate(t, [llega(id) + 0.5, llega(id) + 0.85], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.back(2))});
                  if (k <= 0) return <div key={id} style={{width: 176, height: 64, borderRadius: 12, border: `2px dashed ${BORDE}`}} />;
                  const brillo = j.gana === 'WSH' && t >= wiz ? 0.5 + 0.5 * Math.sin((t - wiz) * 8) : 0;
                  return (
                    <div key={id} style={{display: 'flex', alignItems: 'center', gap: 10, height: 66, padding: '0 14px 0 6px', borderRadius: 12, background: APAGADO, border: `2px solid ${brillo ? f.color : 'transparent'}`, boxShadow: brillo ? `0 0 ${30 * brillo}px ${f.color}` : 'none', transform: `scale(${k}) translateY(${(1 - k) * -40}px)`}}>
                      <Ficha abbr={j.gana} size={54} />
                      <span style={{fontFamily: TITULAR, fontWeight: 800, fontSize: 38, color: f.color}}>{Math.round(j.p_gana * 100)}%</span>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      {d.escenas.slice(1).map((e: Escena, i: number) => <Barrido key={i} ini={e.ini} />)}
      <SubtitulosGrandes d={d} />
    </AbsoluteFill>
  );
};

// ---- "La semana rara": look de periodico, pura narrativa (2026-12-12) -------
// Tabla S a D (de mas a menos raro), mapa grande con zoom a cada partido,
// sellos con golpe y titulares que entran palabra por palabra.

const PAPEL = '#ece6d8';
const PAPEL2 = '#ddd5c3';
const TINTA_P = '#171512';
const GRIS_P = '#6d675b';
const ROJO_P = '#d4241c';
const ANTON = "Anton, 'Sora', sans-serif";
const NIVELES: {id: string; fondo: string; texto: string}[] = [
  {id: 'S', fondo: ROJO_P, texto: '#fff'},
  {id: 'A', fondo: TINTA_P, texto: '#fff'},
  {id: 'B', fondo: '#4f4a40', texto: '#fff'},
  {id: 'C', fondo: '#8a8270', texto: '#fff'},
  {id: 'D', fondo: '#c3baa5', texto: TINTA_P},
];
const nivelDe = (n: string) => NIVELES.find((x) => x.id === n) ?? NIVELES[4];
const ENFASIS = /^(la\s)?(d…|s\.|s,|d:|c:|b:|a:|imposible\.|50\.)$/i;

const SubtitulosPapel: React.FC<{d: Datos}> = ({d}) => {
  const t = useT();
  const grupos = React.useMemo(() => d.escenas.flatMap((e) => trozar(e.palabras, 2, 13)), [d]);
  let g = grupos[0];
  for (const x of grupos) if (x[0].ini - 0.08 <= t) g = x;
  if (!g || t > g[g.length - 1].fin + 0.4) return null;
  const letras = g.reduce((s, x) => s + x.texto.length, 0) + g.length - 1;
  const size = Math.min(108, Math.floor(860 / (letras * 0.62)));
  const pop = interpolate(t, [g[0].ini - 0.08, g[0].ini + 0.08], [0.7, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.back(2.2))});
  const giro = interpolate(t, [g[0].ini - 0.08, g[0].ini + 0.1], [-4, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  return (
    <div style={{position: 'absolute', top: 1395, left: 110, right: 110, height: 140, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: ANTON, fontSize: size, textTransform: 'uppercase', lineHeight: 1.05, transform: `scale(${pop}) rotate(${giro}deg)`}}>
      <div style={{whiteSpace: 'nowrap', WebkitTextStroke: `12px ${PAPEL}`, paintOrder: 'stroke fill'}}>
        {g.map((p, i) => {
          const sonando = t >= p.ini - 0.04 && t <= p.fin + 0.05;
          const fuerte = ENFASIS.test(p.texto) || /^(D…|S\.|D:|C:|B:|A:|S,)$/.test(p.texto);
          const dicho = t >= p.ini - 0.04;
          return (
            <span key={i} style={{display: 'inline-block', color: fuerte ? (dicho ? '#fff' : '#b9b09c') : sonando ? ROJO_P : t > p.fin ? TINTA_P : '#a39b89', background: fuerte && dicho ? ROJO_P : 'transparent', WebkitTextStroke: fuerte ? '0px' : undefined, padding: fuerte ? '0 14px' : 0, margin: '0 10px', borderRadius: 6, transform: `scale(${sonando ? 1.08 : 1})`}}>{p.texto}</span>
          );
        })}
      </div>
    </div>
  );
};

/** Sello de hule: entra grande, golpea y tiembla. */
const Sello: React.FC<{texto: string; t0: number; t: number; size?: number; fondo?: string}> = ({texto, t0, t, size = 54, fondo}) => {
  const k = interpolate(t, [t0, t0 + 0.18], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.in(Easing.cubic)});
  if (k <= 0) return null;
  const temblor = t > t0 + 0.18 && t < t0 + 0.5 ? Math.sin((t - t0) * 90) * 6 * (1 - (t - t0 - 0.18) / 0.32) : 0;
  return (
    <div style={{fontFamily: ANTON, fontSize: size, color: fondo ? '#fff' : ROJO_P, background: fondo ?? 'rgba(236,230,216,0.9)', border: `${Math.max(6, size / 14)}px solid ${ROJO_P}`, borderRadius: size / 7, padding: `0 ${size / 3}px`, lineHeight: 1.2, letterSpacing: 2, transform: `translate(${temblor}px, ${temblor * 0.6}px) rotate(-8deg) scale(${2.6 - 1.6 * k})`, opacity: k, whiteSpace: 'nowrap'}}>{texto}</div>
  );
};

/** Titular que entra palabra por palabra, con golpe. */
const Titular: React.FC<{texto: string; t0: number; t: number; size: number}> = ({texto, t0, t, size}) => (
  <div style={{fontFamily: ANTON, fontSize: size, color: TINTA_P, lineHeight: 1.02, textTransform: 'uppercase'}}>
    {texto.split(' ').map((w, i) => {
      const k = interpolate(t, [t0 + i * 0.07, t0 + i * 0.07 + 0.16], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.back(2.4))});
      return <span key={i} style={{display: 'inline-block', marginRight: size * 0.22, opacity: k, transform: `translateY(${(1 - k) * 30}px) scale(${1.5 - 0.5 * k})`}}>{w}</span>;
    })}
  </div>
);

type Historia = {id: string; nivel: string; juego: {home: string; away: string; hs: number; as: number; gana: string}; titular: string; foto?: number; etiqueta: string;
  ficha?: {nombre: string; stat: string; sim: number; ultimos: {rival: string; valor: number}[]}};

// Segundo movimiento: ficha del jugador con sus ultimos partidos contra la proyeccion.
const FichaJugador: React.FC<{h: Historia; t0: number; t: number}> = ({h, t0, t}) => {
  const f = h.ficha!;
  const entra = interpolate(t, [t0, t0 + 0.45], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.back(1.4))});
  const W = 500, H = 230;
  const tope = Math.max(...f.ultimos.map((u) => u.valor), f.sim) * 1.15 || 1;
  const paso = W / f.ultimos.length;
  const linea = avance(t, t0 + 0.45 + f.ultimos.length * 0.12, 0.4);
  const ySim = H - (f.sim / tope) * H;
  return (
    <div style={{position: 'absolute', top: 262, left: 110, right: 110, height: 420, background: '#fff', border: `4px solid ${TINTA_P}`, boxShadow: '10px 10px 0 rgba(23,21,18,0.9)', transform: `translateX(${(1 - entra) * 1000}px) rotate(${(1 - entra) * 4}deg)`, display: 'flex', padding: 22, gap: 22}}>
      <div style={{width: 250, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, flexShrink: 0}}>
        <div style={{width: 200, height: 200, borderRadius: '50%', overflow: 'hidden', background: PAPEL2, border: `5px solid ${TINTA_P}`, position: 'relative'}}>
          {h.foto ? <Img src={foto(h.foto)} style={{position: 'absolute', width: '138%', left: '-19%', top: '4%'}} /> : null}
        </div>
        <div style={{fontFamily: ANTON, fontSize: 40, color: TINTA_P, textAlign: 'center', lineHeight: 1.0, textTransform: 'uppercase'}}>{f.nombre}</div>
        <div style={{display: 'flex', alignItems: 'center', gap: 8}}>
          <Ficha abbr={(h as any).equipo ?? h.juego.gana} size={44} />
          <Sello texto={h.nivel} t0={t0 + 0.3} t={t} size={52} fondo={nivelDe(h.nivel).fondo} />
        </div>
      </div>
      <div style={{flex: 1, display: 'flex', flexDirection: 'column'}}>
        <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
          <div style={{fontFamily: TEXTO, fontWeight: 700, fontSize: 22, color: GRIS_P, letterSpacing: 2, whiteSpace: 'nowrap'}}>ÚLTIMOS {f.ultimos.length} · {f.stat}</div>
          <div style={{opacity: linea, background: ROJO_P, color: '#fff', fontFamily: ANTON, fontSize: 38, padding: '2px 14px', whiteSpace: 'nowrap', transform: `scale(${0.6 + 0.4 * linea}) rotate(-3deg)`}}>HOY: {f.sim}</div>
        </div>
        <div style={{position: 'relative', width: W, height: H, marginTop: 44}}>
          {f.ultimos.map((u, i) => {
            const k = interpolate(t, [t0 + 0.4 + i * 0.12, t0 + 0.75 + i * 0.12], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.back(1.8))});
            const alto = (u.valor / tope) * H * k;
            const arriba = u.valor >= f.sim;
            return (
              <div key={i} style={{position: 'absolute', left: i * paso + 12, width: paso - 24, bottom: 0, height: alto, background: arriba ? TINTA_P : '#b9b09c', border: `3px solid ${TINTA_P}`}}>
                <div style={{position: 'absolute', top: -40, left: -10, right: -10, textAlign: 'center', fontFamily: ANTON, fontSize: 34, color: TINTA_P, opacity: k}}>{u.valor}</div>
              </div>
            );
          })}
          <div style={{position: 'absolute', left: 0, top: ySim, width: W * linea, borderTop: `5px dashed ${ROJO_P}`}} />
        </div>
        <div style={{display: 'flex', width: W, marginTop: 10}}>
          {f.ultimos.map((u, i) => (
            <div key={i} style={{width: paso, display: 'flex', justifyContent: 'center', opacity: avance(t, t0 + 0.4 + i * 0.12, 0.3)}}><Ficha abbr={u.rival} size={50} /></div>
          ))}
        </div>
      </div>
    </div>
  );
};

const Raro: React.FC<{d: any}> = ({d}) => {
  const t = useT();
  const hs: Historia[] = d.historias;
  const puntos: Record<string, [number, number]> = (mapa as any)[d.liga ?? 'nba'];
  const cues: Record<string, number> = Object.assign({}, ...d.escenas.map((e: Escena) => e.cues));
  const llega = (id: string) => cues[id] ?? Infinity;
  const orden = [...hs].sort((a, b) => llega(a.id) - llega(b.id));
  let foco: Historia | null = null;
  for (const h of orden) if (llega(h.id) <= t) foco = h;
  const escena = [...d.escenas].reverse().find((e: Escena) => e.ini <= t + 0.01) ?? d.escenas[0];
  const nivelActivo = escena.props?.fila as string | undefined;
  const inicioNivel: Record<string, number> = {};
  for (const e of d.escenas) if (e.props?.fila) inicioNivel[e.props.fila] = e.cues.sello ?? e.ini;

  // Mapa grande dentro de un marco; la camara se acerca a cada partido.
  const sinMapa = !!d.sin_mapa;
  const conFichas = hs.some((h) => h.ficha);
  const G = sinMapa ? (conFichas ? 1.5 : 1.9) : 1;  // escala de la tabla cuando no hay mapa
  const TOPE = sinMapa ? (conFichas ? 715 : 460) : 985;
  const BX = 100, BY = sinMapa ? TOPE : 250, BW = 880, BH = sinMapa ? 5 * 72 * G + 4 * 14 : 560;
  const MX = BW / 860;
  const loc = (a: string) => {
    const p = puntos[a] ?? [430, 270];
    return [p[0] * MX, p[1] * MX + (BH - 540 * MX) / 2];
  };
  let zin = 0, cx = BW / 2, cy = BH / 2;
  if (foco) {
    const i = orden.indexOf(foco);
    const sig = orden[i + 1] ? llega(orden[i + 1].id) : escena.tipo === 'cierre' ? escena.ini : Infinity;
    const fin = Math.min(sig, (d.escenas.find((e: Escena) => e.ini > llega(foco!.id))?.ini ?? Infinity));
    zin = avance(t, llega(foco.id) + 0.1, 0.8) * (1 - avance(t, fin - 0.45, 0.4));
    const [x1, y1] = loc(foco.juego.away), [x2, y2] = loc(foco.juego.home);
    cx = (x1 + x2) / 2;
    cy = (y1 + y2) / 2;
  }
  const lejos = foco ? Math.hypot(loc(foco.juego.away)[0] - loc(foco.juego.home)[0], loc(foco.juego.away)[1] - loc(foco.juego.home)[1]) : 0;
  const zmax = Math.max(0.15, Math.min(1.1, 380 / Math.max(lejos, 120) - 1));
  const z = (1 + 0.025 * Math.sin(t * 0.6)) * (1 + zmax * zin);
  const ox = (BW / 2 - cx) * zin, oy = (BH / 2 - cy) * zin;
  const camara = `translate(${cx + ox}px, ${cy + oy}px) scale(${z}) translate(${-cx}px, ${-cy}px)`;
  const kf = foco ? avance(t, llega(foco.id), 0.7) : 0;
  const sello = nivelActivo && escena.tipo === 'nivel' ? inicioNivel[nivelActivo] : null;

  return (
    <AbsoluteFill style={{background: PAPEL, overflow: 'hidden'}}>
      <AbsoluteFill style={{backgroundImage: 'radial-gradient(rgba(23,21,18,0.07) 1px, transparent 1.2px)', backgroundSize: '7px 7px'}} />
      {/* Cabezal */}
      <div style={{position: 'absolute', top: 100, left: 110, right: 110, ...entrada(t, 0, 0.35, 20)}}>
        <div style={{height: 6, background: TINTA_P}} />
        <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontFamily: TEXTO, fontWeight: 700, fontSize: 22, color: GRIS_P, letterSpacing: 2, padding: '6px 0'}}>
          <span>{d.subtitulo}</span>
          <span style={{color: TINTA_P}}>edgebook</span>
        </div>
        <div style={{height: 2, background: TINTA_P}} />
        <div style={{fontFamily: ANTON, fontSize: 86, color: TINTA_P, lineHeight: 1.05, textAlign: 'center', textTransform: 'uppercase', letterSpacing: 1}}>{d.titulo}</div>
      </div>
      {/* Mapa con camara */}
      <div style={{position: 'absolute', left: BX, top: BY, width: BW, height: BH, overflow: sinMapa ? 'visible' : 'hidden', zIndex: sinMapa ? 5 : 0, pointerEvents: 'none', borderTop: sinMapa ? 'none' : `4px solid ${TINTA_P}`, borderBottom: sinMapa ? 'none' : `4px solid ${TINTA_P}`}}>
        <div style={{position: 'absolute', inset: 0, transformOrigin: '0 0', transform: camara, display: sinMapa ? 'none' : 'block'}}>
          <svg width={BW} height={BH} style={{position: 'absolute', inset: 0, overflow: 'visible'}}>
            <g transform={`translate(0,${(BH - 540 * MX) / 2}) scale(${MX})`}>
              <path d={(mapa as any).nacion} fill={PAPEL2} stroke={TINTA_P} strokeWidth={2.5} />
              <path d={(mapa as any).bordes} fill="none" stroke="#b8ae98" strokeWidth={1.2} />
            </g>
            {hs.map((h) => {
              const [x, y] = loc(h.juego.home);
              const k = avance(t, llega(h.id) + 0.5, 0.3);
              return k > 0 ? <circle key={h.id} cx={x} cy={y} r={9 * k} fill={nivelDe(h.nivel).fondo} stroke={TINTA_P} strokeWidth={2} /> : null;
            })}
            {foco ? (() => {
              const [x1, y1] = loc(foco.juego.away);
              const [x2, y2] = loc(foco.juego.home);
              const qx = (x1 + x2) / 2, qy = Math.min(y1, y2) - 50 - Math.abs(x2 - x1) * 0.18;
              const largo = Math.hypot(x2 - x1, y2 - y1) * 1.35 + 40;
              return <path d={`M${x1},${y1} Q${qx},${qy} ${x2},${y2}`} fill="none" stroke={ROJO_P} strokeWidth={6 / z * 1.2} strokeDasharray={`${largo}`} strokeDashoffset={largo * (1 - kf)} strokeLinecap="round" />;
            })() : null}
          </svg>
          {foco ? (['away', 'home'] as const).map((lado) => {
            const a = lado === 'home' ? foco!.juego.home : foco!.juego.away;
            const [x, y] = loc(a);
            const gano = foco!.juego.gana === a;
            const k = interpolate(t, [llega(foco!.id) + (lado === 'home' ? 0.35 : 0), llega(foco!.id) + (lado === 'home' ? 0.35 : 0) + 0.3], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.back(2.6))});
            const s = 1 / z;
            return (
              <div key={foco!.id + lado} style={{position: 'absolute', left: x, top: y, transform: `translate(-50%, -50%) scale(${s * (0.4 + 0.6 * k) * (gano ? 1.1 : 0.9)}) translateY(${-50 * (1 - k)}px)`, opacity: Math.min(1, k * 2)}}>
                <Ficha abbr={a} size={110} style={{border: `5px solid ${gano ? ROJO_P : TINTA_P}`, boxShadow: '8px 8px 0 rgba(23,21,18,0.85)', filter: gano ? 'none' : 'grayscale(0.8)'}} />
              </div>
            );
          }) : null}
        </div>
        {/* Sello grande sobre el mapa al abrir cada letra */}
        {sello !== null && t < sello + 1.3 ? (
          <div style={{position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: 1 - avance(t, sello + 1.0, 0.3)}}>
            <Sello texto={nivelActivo!} t0={sello} t={t} size={230} fondo={nivelDe(nivelActivo!).fondo} />
          </div>
        ) : null}
        {d.teaser && escena.tipo === 'gancho' ? (() => {
          const fin = escena.cues.n_S ?? escena.ini + escena.dur;
          const sale = 1 - avance(t, fin - 0.1, 0.25);
          return (
            <>
              {!sinMapa && hs.map((h, i) => {
                const [x, y] = loc(h.juego.home);
                const k = interpolate(t, [0.3 + i * 0.12, 0.6 + i * 0.12], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.back(2.5))});
                return <div key={h.id} style={{position: 'absolute', left: x, top: y, transform: `translate(-50%, -50%) scale(${k * sale}) rotate(${Math.sin(t * 3 + i) * 10}deg)`, width: 64, height: 64, borderRadius: '50%', background: TINTA_P, color: PAPEL, fontFamily: ANTON, fontSize: 46, display: 'flex', alignItems: 'center', justifyContent: 'center', border: `3px solid ${PAPEL}`}}>?</div>;
              })}
              <div style={{position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none'}}>
                <div style={{fontFamily: ANTON, fontSize: 300, color: ROJO_P, lineHeight: 1, textShadow: `10px 10px 0 ${TINTA_P}`, transform: `scale(${avance(t, 0.15, 0.35) * sale * (1 + 0.04 * Math.sin(t * 5))}) rotate(-6deg)`}}>?</div>
              </div>
            </>
          );
        })() : null}
        {escena.tipo === 'gancho' ? ['D', 'S'].map((l, i) => {
          const c = escena.cues['n_' + l];
          return c && t < escena.ini + escena.dur ? (
            <div key={l} style={{position: 'absolute', top: BH / 2 - 130, left: i === 0 ? 120 : BW - 340, opacity: 1 - avance(t, escena.ini + escena.dur - 0.3, 0.3)}}>
              <Sello texto={l} t0={c} t={t} size={200} fondo={nivelDe(l).fondo} />
            </div>
          ) : null;
        }) : null}
      </div>
      {/* Nota principal */}
      {sinMapa && foco && foco.ficha && escena.tipo === 'nivel' && llega(foco.id) >= escena.ini - 0.01 ? <FichaJugador key={foco.id} h={foco} t0={llega(foco.id)} t={t} /> : null}
      <div style={{position: 'absolute', top: sinMapa ? (conFichas ? 400 : 280) : 828, left: 110, right: 110, height: 140, opacity: sinMapa && foco && foco.ficha && escena.tipo === 'nivel' ? 0 : 1, borderBottom: `2px solid ${TINTA_P}`, display: 'flex', alignItems: 'center', gap: 20}}>
        {escena.tipo === 'gancho' ? (
          <Titular texto={d.gancho_titular ?? "Pasaron cosas que no deberían pasar"} t0={escena.cues.titular ?? 0.1} t={t} size={58} />
        ) : escena.tipo === 'cierre' ? (
          (escena.cues.comenta ?? Infinity) <= t ? (
            <div style={{flex: 1, display: 'flex', alignItems: 'center', gap: 20, background: '#fff', border: `4px solid ${TINTA_P}`, borderRadius: 18, padding: '16px 24px', boxShadow: '8px 8px 0 rgba(23,21,18,0.9)', ...entrada(t, escena.cues.comenta - 0.1)}}>
              <div style={{fontFamily: TEXTO, fontWeight: 700, fontSize: 30, color: GRIS_P}}>TÚ:</div>
              <div style={{fontFamily: ANTON, fontSize: 72, color: TINTA_P, flex: 1, lineHeight: 1}}>
                {'PREDICCIÓN'.slice(0, Math.round(10 * avance(t, escena.cues.comenta + 0.15, 0.6)))}
                <span style={{color: ROJO_P, opacity: Math.floor(t * 3) % 2 ? 1 : 0}}>|</span>
              </div>
            </div>
          ) : <Titular texto={d.cierre_titular ?? "Ni nuestro simulador lo vio venir"} t0={escena.cues.titular ?? escena.ini} t={t} size={58} />
        ) : foco ? (
          <React.Fragment key={foco.id}>
            {(() => {
              const k = interpolate(t, [llega(foco.id), llega(foco.id) + 0.3], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.back(2))});
              return foco.foto ? (
                <div style={{width: 132, height: 132, borderRadius: '50%', overflow: 'hidden', background: PAPEL2, border: `4px solid ${TINTA_P}`, flexShrink: 0, position: 'relative', transform: `scale(${k}) rotate(${(1 - k) * -40}deg)`}}>
                  <Img src={foto(foco.foto)} style={{position: 'absolute', width: '138%', left: '-19%', top: '4%'}} />
                </div>
              ) : (
                foco.juego.as === undefined ? (
                <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', flexShrink: 0, transform: `scale(${k}) rotate(${-6 * (1 - k)}deg)`}}>
                  <Ficha abbr={foco.juego.gana} size={96} style={{border: `4px solid ${ROJO_P}`, boxShadow: '6px 6px 0 rgba(23,21,18,0.85)'}} />
                  <div style={{fontFamily: ANTON, fontSize: 24, color: ROJO_P, letterSpacing: 3, marginTop: 4}}>PICK</div>
                </div>
                ) : (
                <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', flexShrink: 0, transform: `scale(${k})`}}>
                  <div style={{fontFamily: ANTON, fontSize: 56, color: TINTA_P, lineHeight: 1}}>{foco.juego.as}-{foco.juego.hs}</div>
                  <div style={{fontFamily: TEXTO, fontWeight: 700, fontSize: 22, color: GRIS_P, letterSpacing: 2}}>FINAL</div>
                </div>
                )
              );
            })()}
            <div style={{flex: 1}}><Titular texto={foco.titular} t0={llega(foco.id) + 0.1} t={t} size={foco.titular.length > 26 ? 54 : 64} /></div>
            <div style={{flexShrink: 0, marginRight: 14}}><Sello texto={foco.nivel} t0={llega(foco.id) + 0.5} t={t} size={60} fondo={nivelDe(foco.nivel).fondo} /></div>
          </React.Fragment>
        ) : null}
      </div>
      {/* Tabla S a D */}
      <div style={{position: 'absolute', top: TOPE, left: 110, right: 110, display: 'flex', flexDirection: 'column', gap: sinMapa ? 14 : 8}}>
        {NIVELES.map((n, i) => {
          const activo = nivelActivo === n.id;
          const enNivel = hs.filter((h) => h.nivel === n.id);
          const base = d.teaser ? 0.5 : (d.escenas[0].cues.n_D ?? 1);
          const aparece = interpolate(t, [base - 0.3 + (4 - i) * 0.06, base + (4 - i) * 0.06], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic)});
          const t0 = inicioNivel[n.id] ?? Infinity;
          const flash = t >= t0 && t < t0 + 0.6 ? 1 - (t - t0) / 0.6 : 0;
          return (
            <div key={n.id} style={{display: 'flex', height: 72 * G, border: `3px solid ${TINTA_P}`, background: activo ? '#fff' : PAPEL, boxShadow: activo ? '7px 7px 0 rgba(23,21,18,0.9)' : 'none', opacity: aparece, transform: `translateX(${(1 - aparece) * -120}px) scale(${activo ? 1.02 : 1})`}}>
              <div style={{width: 96 * G, background: n.fondo, color: n.texto, fontFamily: ANTON, fontSize: 54 * G, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, borderRight: `3px solid ${TINTA_P}`, transform: `scale(${1 + 0.25 * flash})`}}>{n.id}</div>
              <div style={{flex: 1, display: 'flex', alignItems: 'center', gap: 10, padding: '0 10px', background: flash ? `rgba(212,36,28,${0.25 * flash})` : 'transparent'}}>
                {d.teaser && t < (inicioNivel[n.id] ?? Infinity) ? (() => {
                  const sCue = d.escenas[0].cues.n_S ?? Infinity;
                  const brilla = n.id === 'S' && t >= sCue ? 0.5 + 0.5 * Math.sin((t - sCue) * 8) : 0;
                  return <div style={{display: 'flex', alignItems: 'center', justifyContent: 'center', width: 58 * G, height: 58 * G, border: `2px dashed ${TINTA_P}`, fontFamily: ANTON, fontSize: 40 * G, color: n.id === 'S' && t >= sCue ? ROJO_P : GRIS_P, transform: `scale(${1 + 0.15 * brilla})`, opacity: 0.4 + 0.6 * avance(t, 0.8 + (4 - i) * 0.1, 0.3)}}>?</div>;
                })() : null}
                {enNivel.map((h) => {
                  const k = interpolate(t, [llega(h.id) + 0.8, llega(h.id) + 1.1], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.back(2.6))});
                  if (k <= 0) return null;
                  return (
                    <div key={h.id} style={{display: 'flex', alignItems: 'center', gap: 8 * G, height: 58 * G, padding: `0 ${12 * G}px 0 ${6 * G}px`, background: '#fff', border: `${sinMapa ? 3 : 2}px solid ${TINTA_P}`, boxShadow: sinMapa ? '5px 5px 0 rgba(23,21,18,0.85)' : 'none', transform: `translateY(${(1 - k) * -160}px) rotate(${(1 - k) * -12}deg) scale(${0.6 + 0.4 * k})`, opacity: Math.min(1, k * 3)}}>
                      <Ficha abbr={h.juego.gana} size={46 * G} />
                      <span style={{fontFamily: ANTON, fontSize: 30 * G, color: n.id === 'S' ? ROJO_P : TINTA_P, whiteSpace: 'nowrap'}}>{h.etiqueta}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      {/* Cortinilla de tinta entre bloques */}
      {d.escenas.slice(1).map((e: Escena, i: number) => {
        const k = interpolate(t, [e.ini - 0.18, e.ini + 0.22], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
        if (k <= 0 || k >= 1) return null;
        return <div key={i} style={{position: 'absolute', top: -200, bottom: -200, left: -700 + k * 2300, width: 300, background: TINTA_P, transform: 'skewX(-14deg)', boxShadow: `40px 0 0 ${ROJO_P}`}} />;
      })}
      <SubtitulosPapel d={d} />
    </AbsoluteFill>
  );
};

export const Partido: React.FC<Datos> = (d) => {
  LIGA = d.liga ?? 'nba';
  if ((d as any).formato === 'raro') {
    return (
      <AbsoluteFill style={{background: '#ece6d8'}}>
        <style>{fuentes}</style>
        <Audio src={staticFile('voz.wav')} />
        <Raro d={d} />
      </AbsoluteFill>
    );
  }
  if ((d as any).formato === 'tier') {
    return (
      <AbsoluteFill style={{background: FONDO}}>
        <style>{fuentes}</style>
        <Audio src={staticFile('voz.wav')} />
        <Tier d={d} />
      </AbsoluteFill>
    );
  }
  const {fps} = useVideoConfig();
  const cuadro = (s: number) => Math.round(s * fps);
  const resultado = d.escenas.find((e) => e.tipo === 'resultado');
  const cierre = d.escenas[d.escenas.length - 1];
  const v3 = d.formato === 'v3';
  // v3: todo un poco mas chico y mas abajo, para dejar libre la barra de arriba
  // de TikTok y el renglon de subtitulos grandes.
  // TikTok recorta los lados en pantallas mas altas que 9:16 (~100 px por lado
  // en iPhone): en v3 todo va escalado al 80% para dejar ese margen.
  const capa: React.CSSProperties = v3 ? {transform: 'translateY(20px) scale(0.8)', transformOrigin: 'center 42%'} : {};
  return (
    <AbsoluteFill style={{background: FONDO}}>
      <style>{fuentes}</style>
      <Fondo d={d} />
      <Audio src={staticFile('voz.wav')} />
      {d.escenas.map((e, i) => {
        const Comp = ESCENAS[e.tipo];
        const ultima = i === d.escenas.length - 1;
        return (
          <Sequence key={i} from={cuadro(e.ini)} durationInFrames={ultima ? undefined : cuadro(e.ini + e.dur) - cuadro(e.ini)}>
            <Reloj.Provider value={e.ini}>
              <AbsoluteFill style={capa}>
                <Comp e={e} d={d} />
              </AbsoluteFill>
            </Reloj.Provider>
          </Sequence>
        );
      })}
      {d.escenas.slice(1).map((e, i) => (
        <Barrido key={i} ini={e.ini} />
      ))}
      {v3 ? null : <Cabecera d={d} cinta={resultado ? resultado.ini : Infinity} fin={cierre.ini} />}
      {v3 ? <SubtitulosGrandes d={d} /> : <Subtitulos d={d} />}
    </AbsoluteFill>
  );
};
