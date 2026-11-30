import { useState } from 'react';

// Parametros editables. Deben coincidir con PARAMS_ESC del firmware v1.8.
// escala: valor que se envia = valor mostrado * escala
export const PARAMS = [
  { id: 'in', label: 'In motor', unid: 'A', min: 0.1, max: 999.9, paso: 0.1, escala: 10, actual: (p) => p?.in },
  { id: 'ilt', label: 'Límite de corriente (ILT)', unid: '% In', min: 150, max: 700, paso: 10, actual: (p) => p?.ilt },
  { id: 'tq0', label: 'Par inicial (TQ0)', unid: '%', min: 0, max: 100, paso: 1, actual: (p) => p?.tq0 },
  { id: 'acc', label: 'Rampa aceleración (ACC)', unid: 's', min: 1, max: 60, paso: 1, actual: (p) => p?.acc },
  { id: 'dec', label: 'Rampa desaceleración (DEC)', unid: 's', min: 1, max: 60, paso: 1, actual: (p) => p?.dec, nota: 'Solo se usa con STY = d' },
  { id: 'tls', label: 'Tiempo máx. arranque (TLS)', unid: 's', min: 9, max: 999, paso: 1, actual: (p) => p?.r?.[3], nota: '9 = OFF' },
  { id: 'phl', label: 'Umbral pérdida de fase (PHL)', unid: '%', min: 5, max: 10, paso: 1, actual: (p) => p?.phl },
  {
    id: 'thp', label: 'Clase térmica (THP)', actual: (p) => p?.r?.[2],
    opciones: [[0, 'OFF'], [1, 'Clase 2'], [2, '10A'], [3, '10'], [4, '15'], [5, '20'], [6, '25'], [7, '30']],
  },
  {
    id: 'sty', label: 'Tipo de paro (STY)', actual: (p) => p?.r?.[1], nota: 'En conexión triángulo solo F',
    opciones: [[0, 'F - rueda libre'], [1, 'd - desaceleración'], [2, 'b - frenado']],
  },
];

const textoValor = (par, v) => {
  if (v === null || v === undefined) return '—';
  if (par.opciones) return par.opciones.find(([k]) => k === v)?.[1] ?? `?${v}`;
  return `${v} ${par.unid}`;
};

export default function Ajustes({ p, motorEnMarcha, habilitado, enviar, ocupado, siempreAbierto }) {
  const [abierto, setAbierto] = useState(!!siempreAbierto);
  const [valores, setValores] = useState({});
  const [confirmar, setConfirmar] = useState(null); // { titulo, detalle, orden }

  if (!abierto) {
    return (
      <button className="pill ancho" onClick={() => setAbierto(true)} disabled={!habilitado}>
        ✎ Modificar parámetros
      </button>
    );
  }

  const bloqueado = !habilitado || motorEnMarcha || ocupado;

  const pedirEscritura = (par) => {
    const crudo = valores[par.id];
    if (crudo === undefined || crudo === '') return;
    const v = Number(crudo);
    if (Number.isNaN(v) || v < (par.min ?? -Infinity) || v > (par.max ?? Infinity)) return;
    const enviado = Math.round(v * (par.escala || 1));
    setConfirmar({
      titulo: `Cambiar ${par.label}`,
      detalle: `${textoValor(par, par.actual(p))}  →  ${textoValor(par, par.opciones ? enviado : v)}`,
      orden: `S ${par.id} ${enviado}`,
    });
  };

  return (
    <section className="card ajustes">
      <div className="ajustes-cab">
        <div className="etiqueta">Modificar parámetros</div>
        {!siempreAbierto && <button className="link" onClick={() => setAbierto(false)}>Cerrar</button>}
      </div>
      {motorEnMarcha && <div className="aviso warn">El motor está en marcha. Detenlo para cambiar parámetros.</div>}
      <p className="ajustes-nota">
        Los cambios quedan en la RAM del ATS48. Toca <b>Grabar en EEPROM</b> para que no se pierdan al apagar.
        La primera vez el celular pedirá el <b>PIN</b> del ESP32.
      </p>

      {PARAMS.map((par) => {
        const actual = par.actual(p);
        const val = valores[par.id] ?? '';
        const fuera = val !== '' && !par.opciones && (Number(val) < par.min || Number(val) > par.max);
        return (
          <div className="fila-param" key={par.id}>
            <div className="fila-info">
              <div className="fila-label">{par.label}</div>
              <div className="fila-actual">Actual: {textoValor(par, actual)}{par.nota ? ` · ${par.nota}` : ''}</div>
            </div>
            <div className="fila-ctrl">
              {par.opciones ? (
                <select value={val} onChange={(e) => setValores({ ...valores, [par.id]: e.target.value })} disabled={bloqueado}>
                  <option value="">—</option>
                  {par.opciones.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
                </select>
              ) : (
                <input
                  type="number" inputMode="decimal" min={par.min} max={par.max} step={par.paso}
                  placeholder={`${par.min}–${par.max}`} value={val} className={fuera ? 'mal' : ''}
                  onChange={(e) => setValores({ ...valores, [par.id]: e.target.value })} disabled={bloqueado}
                />
              )}
              <button className="pill chico" disabled={bloqueado || val === '' || fuera} onClick={() => pedirEscritura(par)}>
                Escribir
              </button>
            </div>
          </div>
        );
      })}

      <button
        className="pill primario ancho" disabled={bloqueado}
        onClick={() => setConfirmar({ titulo: 'Grabar en EEPROM', detalle: 'Los parámetros actuales quedarán guardados en el ATS48.', orden: 'W' })}
      >
        Grabar en EEPROM
      </button>

      {confirmar && (
        <div className="modal-fondo" onClick={() => setConfirmar(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>{confirmar.titulo}</h3>
            <p className="modal-detalle">{confirmar.detalle}</p>
            <div className="modal-botones">
              <button className="pill" onClick={() => setConfirmar(null)}>Cancelar</button>
              <button className="pill primario" onClick={() => { enviar(confirmar.orden); setConfirmar(null); }}>Confirmar</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
