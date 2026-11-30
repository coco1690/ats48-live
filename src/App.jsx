import { useEffect, useRef, useState } from 'react';
import { ATS48Ble, bleDisponible } from './ble.js';
import Ajustes, { PARAMS } from './Ajustes.jsx';
import { Icon, Gauge, AreaChart, Meter, Stat, colorPct } from './UI.jsx';

const HIST = 120; // segundos de historial de corriente

const ESTADOS = {
  RUN_OK: { txt: 'En marcha / habilitado', tono: 'ok' },
  RDY: { txt: 'Listo', tono: 'ok' },
  ON: { txt: 'Encendido', tono: 'ok' },
  NLP: { txt: 'Sin tensión de red (nLP)', tono: 'warn' },
  SW_DIS: { txt: 'Arranque deshabilitado', tono: 'warn' },
  NOT_RDY: { txt: 'No listo', tono: 'warn' },
  Q_STOP: { txt: 'Parada rápida', tono: 'warn' },
  FALLA: { txt: 'FALLA', tono: 'bad' },
  FLT_R: { txt: 'Reacción a falla', tono: 'bad' },
};

const fmt = (v, dec = 0, unid = '') => (v === null || v === undefined ? '—' : `${Number(v).toFixed(dec)}${unid}`);
const PHE = { 0: 'Sin rotación', 1: 'Directa (123)', 2: 'Inversa (321)' };

// Datos simulados para probar la app sin el ESP32
function demoDinamicos(t) {
  const enFalla = t % 60 > 50;
  const i = enFalla ? 0 : 42 + 6 * Math.sin(t / 7) + Math.random() * 1.5;
  return {
    t: 'd', ok: 1, st: enFalla ? 'FALLA' : 'RUN_OK', eta: enFalla ? 0x228 : 0x227, eti: 0x6000, cmd: 0x0f,
    flt: enFalla ? 1 : 0, alm: t % 60 > 40 && !enFalla ? 1 : 0, nlp: 0, line: 1,
    i: Number(i.toFixed(1)), ltr: enFalla ? 0 : Math.round(70 + 10 * Math.sin(t / 5)), thr: Math.min(125, 60 + (t % 60)),
    cos: enFalla ? null : 0.84, kw: enFalla ? 0 : 22, pp: enFalla ? 0 : 74, h: 1532, phe: 1, lft: enFalla ? 9 : 0, err: 0,
  };
}
const DEMO_PAR = {
  t: 'p', fw: 'DEMO', in: 48.0, ilt: 350, tq0: 20, sty: 'd', thp: '10', tls: '15s', phl: 10, acc: 15, dec: 15,
  r: [480, 1, 3, 15], fc: 'PHF', ft: 'Perdida de fase red/motor', fs: 'Revisar fases y PHL',
};
// Simula la respuesta del ESP32 a una orden en modo demo
function demoOrden(orden, d) {
  if (orden === 'R') return d?.flt ? { ok: 1, msg: 'falla reseteada (demo)' } : { ok: 0, msg: 'no hay falla activa' };
  if ((d?.i ?? 0) > 0.2) return { ok: 0, msg: 'motor en marcha: detenlo para cambiar parametros' };
  if (orden === 'W') return { ok: 1, msg: 'parametros grabados en EEPROM (demo)' };
  const [, id, v] = orden.split(' ');
  const n = Number(v);
  const par = PARAMS.find((x) => x.id === id);
  if (id === 'in') DEMO_PAR.in = n / 10, DEMO_PAR.r[0] = n;
  else if (id === 'sty') DEMO_PAR.r[1] = n, DEMO_PAR.sty = 'Fdb'[n];
  else if (id === 'thp') DEMO_PAR.r[2] = n, DEMO_PAR.thp = par.opciones[n][1];
  else if (id === 'tls') DEMO_PAR.r[3] = n, DEMO_PAR.tls = n === 9 ? 'OFF' : `${n}s`;
  else DEMO_PAR[id] = n;
  return { ok: 1, msg: `${id} = ${n} (en RAM; usa Grabar para que no se pierda)` };
}

export default function App() {
  const [conexion, setConexion] = useState({ estado: 'desconectado', detalle: '' });
  const [d, setD] = useState(null);       // dinamicos
  const [p, setP] = useState(null);       // parametros
  const [hist, setHist] = useState([]);
  const [ultimo, setUltimo] = useState(0);
  const [error, setError] = useState('');
  const [demo, setDemo] = useState(false);
  const [, tick] = useState(0);
  const [toast, setToast] = useState(null);   // { ok, msg }
  const [ocupado, setOcupado] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [tab, setTab] = useState('vivo');
  const dRef = useRef(null);
  const bleRef = useRef(null);
  const wakeRef = useRef(null);

  const onMensaje = (m) => {
    setUltimo(Date.now());
    if (m.t === 'r') { setOcupado(false); setToast({ ok: m.ok === 1, msg: m.msg }); return; }
    if (m.t === 'p') setP(m);
    else if (m.t === 'd') {
      setD(m);
      dRef.current = m;
      setHist((h) => [...h, m.i ?? 0].slice(-HIST));
    }
  };

  if (!bleRef.current && bleDisponible()) {
    bleRef.current = new ATS48Ble({
      onMensaje: (m) => onMensaje(m),
      onEstado: (estado, detalle = '') => setConexion({ estado, detalle }),
    });
  }

  // Al abrir la app: intentar reconectar al equipo recordado
  useEffect(() => {
    bleRef.current?.reconectarRecordado().catch(() => {});
  }, []);

  // Mantener la pantalla encendida mientras haya conexion
  useEffect(() => {
    const activo = conexion.estado === 'conectado' || demo;
    if (activo && 'wakeLock' in navigator) {
      navigator.wakeLock.request('screen').then((w) => (wakeRef.current = w)).catch(() => {});
    }
    if (!activo && wakeRef.current) { wakeRef.current.release().catch(() => {}); wakeRef.current = null; }
  }, [conexion.estado, demo]);

  // Reloj para "hace X s" y modo demo
  useEffect(() => {
    let t = 0;
    const id = setInterval(() => {
      tick((x) => x + 1);
      if (demo) { t++; onMensaje(demoDinamicos(t)); if (t % 10 === 1) onMensaje(DEMO_PAR); }
    }, 1000);
    return () => clearInterval(id);
  }, [demo]);

  const conectar = async () => {
    setError('');
    try { await bleRef.current.elegirYConectar(); }
    catch (e) {
      if (e?.name !== 'NotFoundError') setError(e?.message || String(e));
      setConexion({ estado: 'desconectado', detalle: '' });
    }
  };
  const desconectar = () => bleRef.current?.desconectar();
  const enviar = async (orden) => {
    setToast(null);
    if (demo) {
      const r = demoOrden(orden, dRef.current);
      setTimeout(() => { setToast(r); onMensaje({ ...DEMO_PAR }); }, 400);
      return;
    }
    setOcupado(true);
    try {
      await bleRef.current.enviarOrden(orden);
      setTimeout(() => setOcupado(false), 5000); // por si no llega respuesta
    } catch (e) {
      setOcupado(false);
      setToast({ ok: false, msg: e?.message || String(e) });
    }
  };

  // Ocultar el aviso a los 6 s
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(id);
  }, [toast]);

  const toggleDemo = () => { setDemo((v) => !v); setD(null); setP(null); setHist([]); };

  const conectado = conexion.estado === 'conectado' || demo;
  const edad = ultimo ? Math.round((Date.now() - ultimo) / 1000) : null;
  const datosViejos = conectado && edad !== null && edad > 5;
  const est = d?.st ? ESTADOS[d.st] || { txt: d.st, tono: 'warn' } : null;

  const pctIn = p?.in && d?.i != null ? (100 * d.i) / p.in : null;
  const colGauge = pctIn === null ? 'var(--acc)' : colorPct(pctIn, 90, 110);
  const textoConn = demo ? 'Modo demo' : {
    conectado: conexion.detalle || 'Conectado',
    conectando: 'Conectando…',
    reconectando: `Reconectando… ${conexion.detalle}`,
    desconectado: 'Desconectado',
  }[conexion.estado];
  const hMin = hist.length ? Math.min(...hist) : null;
  const hMax = hist.length ? Math.max(...hist) : null;
  const filas = (lista) => lista.map(([k, v, nota]) => (
    <div className="fila" key={k}><span>{k}</span><b>{v}</b>{nota && <small>{nota}</small>}</div>
  ));

  return (
    <div className="app">
      <div className="fondo" aria-hidden="true" />
      <header className="top">
        <div className="marca">
          <div className="logo"><Icon.bolt /></div>
          <div>
            <h1>ATS48 Live</h1>
            <div className={`chip conn-${demo ? 'demo' : conexion.estado}`}><span className="dot" />{textoConn}</div>
          </div>
        </div>
        {demo
          ? <button className="pill" onClick={toggleDemo}>Salir demo</button>
          : conexion.estado === 'desconectado'
            ? <button className="pill primario" onClick={conectar} disabled={!bleDisponible()}><Icon.bt />Conectar</button>
            : <button className="pill" onClick={desconectar}>Desconectar</button>}
      </header>

      {!bleDisponible() && !demo && (
        <div className="aviso">
          Este navegador no tiene Web Bluetooth. Usa <b>Chrome en Android</b> o Chrome/Edge en PC
          (en iPhone, el navegador <b>Bluefy</b>). La página debe abrirse por <b>https</b>.
        </div>
      )}
      {error && <div className="aviso bad">{error}</div>}

      {!conectado && !d && (
        <section className="bienvenida">
          <div className="radar"><span /><span /><div className="radar-icono"><Icon.bt /></div></div>
          <h2>Conecta tu arrancador</h2>
          <p>Toca <b>Conectar</b> y elige <b>ATS48-Monitor</b> para ver corriente, estado y fallas en vivo.</p>
          <button className="pill primario grande" onClick={conectar} disabled={!bleDisponible()}><Icon.bt />Conectar</button>
          <button className="link" onClick={toggleDemo}>Probar con datos de demostración</button>
        </section>
      )}

      {d && (
        <main>
          {datosViejos && <div className="aviso warn">Sin datos nuevos hace {edad} s</div>}
          {d.ok === 0 && <div className="aviso bad">El ESP32 no recibe respuesta del ATS48 por RS485 (errores: {d.err})</div>}

          {d.ok === 1 && d.flt === 1 && (
            <section className="falla">
              <div className="falla-icono"><Icon.alert /></div>
              <div className="falla-cuerpo">
                <div className="falla-cod">Falla {p?.fc ?? ''}</div>
                <div className="falla-txt">{p?.ft ?? `Código LFT ${d.lft}`}</div>
                {p?.fs && <div className="falla-sol">Qué revisar: {p.fs}</div>}
                <button className="pill peligro" disabled={ocupado || (!demo && !bleRef.current?.puedeEscribir)} onClick={() => setConfirmReset(true)}>
                  Resetear falla
                </button>
              </div>
            </section>
          )}

          {tab === 'vivo' && d.ok === 1 && (
            <>
              <section className="card hero">
                <div className="hero-cab">
                  <span className="etiqueta">Corriente del motor</span>
                  {est && <span className={`estado ${est.tono}`}><span className="dot" />{est.txt}</span>}
                </div>
                <Gauge valor={d.i} max={p?.in ? p.in * 1.25 : Math.max(10, ...hist) * 1.2} unidad="A" color={colGauge}
                  sub={pctIn !== null ? `${Math.round(pctIn)} % de In · ${fmt(p.in, 1, ' A')}` : null} />
                <div className="tags">
                  <span className="tag">{d.line ? 'Modo LINE' : 'Modo LOCAL'}</span>
                  {d.alm === 1 && <span className="tag warn">Alarma</span>}
                  {d.nlp === 1 && d.st !== 'NLP' && <span className="tag warn">Sin red</span>}
                  <span className="tag">{PHE[d.phe] ?? 'Rotación —'}</span>
                </div>
              </section>

              <section className="card">
                <div className="card-cab">
                  <span className="etiqueta">Últimos 2 minutos</span>
                  <span className="rango">mín {fmt(hMin, 1)} · máx {fmt(hMax, 1)} A</span>
                </div>
                <AreaChart datos={hist} n={HIST} />
              </section>

              <section className="grid">
                <Meter label="Par motor" valor={d.ltr} max={150} amb={100} rojo={130} />
                <Meter label="Estado térmico" valor={d.thr} max={125} amb={80} rojo={100} hint={d.thr >= 100 ? 'Sobre lo nominal' : null} />
                <Meter label="Cos φ" valor={d.cos} max={1} amb={2} rojo={3} unidad="" texto={fmt(d.cos, 2)} />
                <Meter label="Potencia" valor={d.kw} unidad=" kW" max={d.pp ? (d.kw * 100) / d.pp : 100} amb={90} rojo={110}
                  hint={d.pp != null ? `${d.pp} % nominal` : null} />
              </section>
              <section className="grid">
                <Stat label="Horas de funcionamiento" valor={fmt(d.h, 0, ' h')} />
                <Stat label="Última falla" valor={p?.fc ?? '—'} hint={p?.fc && p.fc !== 'NOF' ? p.ft : null} />
              </section>
            </>
          )}

          {tab === 'param' && (
            <>
              <section className="card lista">
                <div className="etiqueta">Motor</div>
                {filas([['Corriente nominal In', fmt(p?.in, 1, ' A')], ['Clase térmica THP', p?.thp ?? '—'], ['Pérdida de fase PHL', fmt(p?.phl, 0, ' %')]])}
              </section>
              <section className="card lista">
                <div className="etiqueta">Arranque y paro</div>
                {filas([['Límite de corriente ILT', fmt(p?.ilt, 0, ' % In')], ['Par inicial TQ0', fmt(p?.tq0, 0, ' %')],
                  ['Rampa ACC', fmt(p?.acc, 0, ' s')], ['Rampa DEC', fmt(p?.dec, 0, ' s')],
                  ['Tiempo máx. arranque TLS', p?.tls ?? '—'], ['Tipo de paro STY', p?.sty ?? '—']])}
              </section>
              <section className="card lista">
                <div className="etiqueta">Diagnóstico</div>
                {filas([['Estado ETA', `0x${d.eta?.toString(16) ?? '—'}`, est?.txt], ['ETI', `0x${d.eti?.toString(16) ?? '—'}`],
                  ['Comando CMD', `0x${d.cmd?.toString(16) ?? '—'}`], ['Última falla LFT', p?.fc ?? '—', p?.ft],
                  ['Errores Modbus', d.err], ['Firmware', p?.fw ?? '—']])}
              </section>
            </>
          )}

          {tab === 'ajustes' && (
            <Ajustes
              siempreAbierto p={p} enviar={enviar} ocupado={ocupado}
              motorEnMarcha={d.ok === 1 && (d.i ?? 0) > 0.2}
              habilitado={d.ok === 1 && (demo || !!bleRef.current?.puedeEscribir)}
            />
          )}
        </main>
      )}

      {d && (
        <nav className="tabs">
          {[['vivo', 'En vivo', Icon.live], ['param', 'Parámetros', Icon.list], ['ajustes', 'Ajustes', Icon.sliders]].map(([id, txt, Ic]) => (
            <button key={id} className={tab === id ? 'activo' : ''} onClick={() => setTab(id)}>
              <Ic /><span>{txt}</span>
            </button>
          ))}
        </nav>
      )}

      {confirmReset && (
        <div className="modal-fondo" onClick={() => setConfirmReset(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>Resetear falla {p?.fc ?? ''}</h3>
            <p className="modal-detalle">Confirma que revisaste la causa. Si la orden de marcha sigue activa, el motor puede arrancar al resetear.</p>
            <div className="modal-botones">
              <button className="pill" onClick={() => setConfirmReset(false)}>Cancelar</button>
              <button className="pill peligro" onClick={() => { setConfirmReset(false); enviar('R'); }}>Resetear</button>
            </div>
          </div>
        </div>
      )}

      {toast && <div className={`toast ${toast.ok ? 'ok' : 'bad'}`} onClick={() => setToast(null)}>{toast.ok ? '✓ ' : '✕ '}{toast.msg}</div>}
    </div>
  );
}
