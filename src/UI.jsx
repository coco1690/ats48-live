// Componentes visuales: medidor circular, grafica de area, barras e iconos
export const Icon = {
  bolt: (p) => (<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z" /></svg>),
  bt: (p) => (<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}><path d="m7 7 10 10-5 5V2l5 5L7 17" /></svg>),
  live: (p) => (<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}><path d="M3 12h4l3-8 4 16 3-8h4" /></svg>),
  list: (p) => (<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" /></svg>),
  sliders: (p) => (<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}><path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6" /></svg>),
  alert: (p) => (<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01" /></svg>),
};

// Color segun porcentaje (verde -> ambar -> rojo)
export const colorPct = (pct, amb = 80, rojo = 100) => (pct >= rojo ? 'var(--bad)' : pct >= amb ? 'var(--warn)' : 'var(--ok)');

// Medidor circular de 270 grados
export function Gauge({ valor, max, unidad, sub, color }) {
  const R = 84, C = 2 * Math.PI * R, arco = C * 0.75;
  const frac = Math.max(0, Math.min(1, max ? (valor ?? 0) / max : 0));
  return (
    <div className="gauge">
      <svg viewBox="0 0 200 200">
        <defs>
          <linearGradient id="gGrad" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0%" stopColor="var(--acc2)" />
            <stop offset="100%" stopColor={color} />
          </linearGradient>
        </defs>
        <circle cx="100" cy="100" r={R} className="gauge-pista" strokeDasharray={`${arco} ${C}`} transform="rotate(135 100 100)" />
        <circle
          cx="100" cy="100" r={R} className="gauge-valor" stroke="url(#gGrad)"
          strokeDasharray={`${arco * frac} ${C}`} transform="rotate(135 100 100)"
          style={{ filter: `drop-shadow(0 0 8px ${color})`, opacity: frac > 0.005 ? 1 : 0 }}
        />
      </svg>
      <div className="gauge-centro">
        <div className="gauge-num">{valor === null || valor === undefined ? '—' : valor.toFixed(1)}</div>
        <div className="gauge-unid">{unidad}</div>
        {sub && <div className="gauge-sub">{sub}</div>}
      </div>
    </div>
  );
}

// Grafica de area con degradado
export function AreaChart({ datos, n }) {
  if (datos.length < 2) return <div className="chart vacio">Esperando datos…</div>;
  const max = Math.max(1, ...datos) * 1.15;
  const w = 320, h = 90;
  const x = (k) => (k / (n - 1)) * w;
  const y = (v) => h - (v / max) * h;
  const off = n - datos.length;
  const linea = datos.map((v, k) => `${x(k + off)},${y(v)}`).join(' ');
  const area = `${x(off)},${h} ${linea} ${x(n - 1)},${h}`;
  const ult = datos[datos.length - 1];
  return (
    <svg className="chart" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-label="Historial de corriente">
      <defs>
        <linearGradient id="aGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--acc)" stopOpacity=".45" />
          <stop offset="100%" stopColor="var(--acc)" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[0.25, 0.5, 0.75].map((f) => <line key={f} x1="0" x2={w} y1={h * f} y2={h * f} className="chart-grid" />)}
      <polygon points={area} fill="url(#aGrad)" />
      <polyline points={linea} fill="none" stroke="var(--acc)" strokeWidth="2.2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      <circle cx={x(n - 1)} cy={y(ult)} r="3.5" fill="var(--acc)" className="chart-punto" />
    </svg>
  );
}

// Tarjeta con barra de progreso
export function Meter({ label, valor, unidad = '%', max = 100, amb = 80, rojo = 100, texto, hint }) {
  const pct = valor === null || valor === undefined ? null : (100 * valor) / max;
  const col = pct === null ? 'var(--muted)' : colorPct(pct, amb, rojo);
  return (
    <div className="card meter">
      <div className="meter-label">{label}</div>
      <div className="meter-valor">{texto ?? (valor === null || valor === undefined ? '—' : valor)}<span>{texto ? '' : unidad}</span></div>
      <div className="barra"><div style={{ width: `${Math.min(100, pct ?? 0)}%`, background: col, boxShadow: `0 0 10px ${col}` }} /></div>
      {hint && <div className="meter-hint">{hint}</div>}
    </div>
  );
}

export function Stat({ label, valor, hint }) {
  return (
    <div className="card stat">
      <div className="meter-label">{label}</div>
      <div className="stat-valor">{valor}</div>
      {hint && <div className="meter-hint">{hint}</div>}
    </div>
  );
}
