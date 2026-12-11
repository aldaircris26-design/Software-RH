import { useEffect, useRef, useState } from 'react';
import { AlertOctagon, AlertTriangle, Info } from 'lucide-react';
import { dinero } from '../utils.js';
import { TIPOS } from './AlertaItem.jsx';

// Colores de serie en orden fijo; cada empresa conserva su color aunque cambie el filtro
export const colorEmpresa = (idEmpresa, empresas = []) => {
  const orden = [...empresas].sort((a, b) => a.id_empresa - b.id_empresa).findIndex((e) => e.id_empresa === idEmpresa);
  return `var(--serie-${(Math.max(orden, 0) % 6) + 1})`;
};

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const fechaCorta = (iso) => { const [, m, d] = iso.slice(0, 10).split('-'); return `${Number(d)} ${MESES[Number(m) - 1]}`; };
const compacto = (n) => (n >= 1e6 ? `$${(n / 1e6).toFixed(1)} M` : n >= 1e3 ? `$${Math.round(n / 1e3)} k` : `$${Math.round(n)}`);

// Escala "bonita" para el eje Y: 4 marcas redondas
function escala(max) {
  if (max <= 0) return { tope: 4, marcas: [0, 1, 2, 3, 4] };
  const paso0 = max / 4;
  const mag = 10 ** Math.floor(Math.log10(paso0));
  const paso = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((p) => p >= paso0);
  return { tope: paso * 4, marcas: [0, 1, 2, 3, 4].map((i) => i * paso) };
}

/*
 * Columnas apiladas en SVG con tooltip por columna.
 * columnas: [{ clave, etiqueta, segmentos: [{ id, valor, color }], tooltip: { titulo, filas, total } }]
 */
// Ancho real del contenedor: el SVG se dibuja a escala 1:1 para que el texto no se encoja en celular
function useAncho(inicial) {
  const ref = useRef(null);
  const [ancho, setAncho] = useState(inicial);
  useEffect(() => {
    if (!ref.current) return undefined;
    const obs = new ResizeObserver(([e]) => setAncho(Math.max(240, Math.round(e.contentRect.width))));
    obs.observe(ref.current);
    return () => obs.disconnect();
  }, []);
  return [ref, ancho];
}

function Columnas({ columnas, formatoEje, etiquetaTotal, alto = 220, descripcion }) {
  const [activa, setActiva] = useState(null);
  const [ref, ancho] = useAncho(640);
  const m = { arriba: 22, abajo: 26, izq: 52, der: 8 };
  const max = Math.max(...columnas.map((c) => c.segmentos.reduce((t, s) => t + s.valor, 0)), 0);
  const { tope, marcas } = escala(max);
  const areaAncho = ancho - m.izq - m.der;
  const areaAlto = alto - m.arriba - m.abajo;
  const banda = areaAncho / Math.max(columnas.length, 1);
  const barra = Math.min(46, banda * 0.62);
  const y = (v) => m.arriba + areaAlto - (v / tope) * areaAlto;
  const cadaCuantas = Math.ceil(columnas.length / Math.max(2, Math.floor(ancho / 70))); // evita que se encimen las fechas

  return (
    <div className="grafica" ref={ref} onMouseLeave={() => setActiva(null)}>
      <svg viewBox={`0 0 ${ancho} ${alto}`} role="img" aria-label={descripcion}>
        {marcas.map((v) => (
          <g key={v}>
            <line className="rejilla" x1={m.izq} x2={ancho - m.der} y1={y(v)} y2={y(v)} />
            <text className="eje" x={m.izq - 8} y={y(v) + 3.5} textAnchor="end">{formatoEje(v)}</text>
          </g>
        ))}
        {columnas.map((c, i) => {
          const x = m.izq + banda * i + (banda - barra) / 2;
          let acumulado = 0;
          const total = c.segmentos.reduce((t, s) => t + s.valor, 0);
          const visibles = c.segmentos.filter((s) => s.valor > 0);
          return (
            <g key={c.clave}>
              {visibles.map((s, j) => {
                const y0 = y(acumulado);
                acumulado += s.valor;
                const y1 = y(acumulado);
                const h = Math.max(y0 - y1 - (j < visibles.length - 1 ? 2 : 0), 0.5); // 2 px de separación entre segmentos
                const ultimo = j === visibles.length - 1;
                const r = ultimo ? Math.min(4, h) : 0;
                // Solo la punta superior va redondeada; la base queda pegada al eje
                const d = `M${x},${y1 + h} V${y1 + r} Q${x},${y1} ${x + r},${y1} H${x + barra - r} Q${x + barra},${y1} ${x + barra},${y1 + r} V${y1 + h} Z`;
                return <path key={s.id} d={d} fill={s.color} opacity={activa === null || activa === i ? 1 : 0.45} />;
              })}
              {etiquetaTotal && total > 0 && (
                <text className="valor" x={x + barra / 2} y={y(total) - 7} textAnchor="middle">{etiquetaTotal(total)}</text>
              )}
              {i % cadaCuantas === 0 && (
                <text className="eje" x={x + barra / 2} y={alto - 8} textAnchor="middle">{c.etiqueta}</text>
              )}
              <rect className="zona" x={m.izq + banda * i} y={m.arriba} width={banda} height={areaAlto}
                onMouseEnter={() => setActiva(i)} onFocus={() => setActiva(i)} onBlur={() => setActiva(null)}
                tabIndex={0} aria-label={`${c.tooltip.titulo}: ${c.tooltip.total}`} />
            </g>
          );
        })}
        <line className="base" x1={m.izq} x2={ancho - m.der} y1={y(0)} y2={y(0)} />
      </svg>
      {activa !== null && (() => {
        const c = columnas[activa];
        const total = c.segmentos.reduce((t, s) => t + s.valor, 0);
        const left = ((m.izq + banda * activa + banda / 2) / ancho) * 100;
        const top = (y(total) / alto) * 100;
        return (
          <div className="tooltip" style={{ left: `clamp(90px, ${left}%, calc(100% - 90px))`, top: `${Math.max(top, 18)}%` }}>
            <strong>{c.tooltip.titulo}</strong>
            {c.tooltip.filas.map((f) => (
              <div key={f.nombre}><span>{f.color && <i style={{ background: f.color }} />}{f.nombre}</span><b>{f.valor}</b></div>
            ))}
            {c.tooltip.total && <div className="total"><span>Total</span><b>{c.tooltip.total}</b></div>}
          </div>
        );
      })()}
    </div>
  );
}

const Leyenda = ({ items }) => (
  <ul className="leyenda">
    {items.map((i) => <li key={i.nombre}><i style={{ background: i.color }} />{i.nombre}</li>)}
  </ul>
);

/* ---------- Costo de nómina por periodo ---------- */
export function GraficaCosto({ filas, empresas }) {
  const periodos = [...new Set(filas.map((f) => f.fecha_pago))];
  const enGrafica = [...new Map(filas.map((f) => [f.id_empresa, { id: f.id_empresa, nombre: f.empresa }])).values()]
    .sort((a, b) => a.id - b.id);
  const totalDe = (p) => filas.filter((f) => f.fecha_pago === p).reduce((t, f) => t + f.percepciones, 0);
  const ultimo = periodos.length ? totalDe(periodos.at(-1)) : 0;
  const previo = periodos.length > 1 ? totalDe(periodos.at(-2)) : null;
  const cambio = previo ? ((ultimo - previo) / previo) * 100 : null;

  const columnas = periodos.map((p) => {
    const delPeriodo = filas.filter((f) => f.fecha_pago === p);
    const deducciones = delPeriodo.reduce((t, f) => t + f.deducciones, 0);
    return {
      clave: p,
      etiqueta: `Pago ${fechaCorta(p)}`,
      segmentos: enGrafica.map((e) => ({
        id: e.id, color: colorEmpresa(e.id, empresas),
        valor: delPeriodo.find((f) => f.id_empresa === e.id)?.percepciones ?? 0,
      })),
      tooltip: {
        titulo: delPeriodo[0]?.periodo ?? p,
        filas: [
          ...enGrafica.filter((e) => delPeriodo.some((f) => f.id_empresa === e.id)).map((e) => ({
            nombre: e.nombre, color: colorEmpresa(e.id, empresas),
            valor: dinero(delPeriodo.find((f) => f.id_empresa === e.id).percepciones),
          })),
          { nombre: 'Deducciones', valor: `−${dinero(deducciones)}` },
          { nombre: 'Neto pagado', valor: dinero(totalDe(p) - deducciones) },
        ],
        total: dinero(totalDe(p)),
      },
    };
  });

  return (
    <section className="card">
      <div className="grafica-head">
        <div>
          <h2>Costo de nómina por periodo</h2>
          <p>Percepciones de cada empresa, últimas {periodos.length || 6} fechas de pago</p>
        </div>
        {periodos.length > 0 && (
          <div className="grafica-cifra">
            <strong>{dinero(ultimo)}</strong>
            <small>
              último periodo{cambio !== null && <>, {cambio >= 0 ? '+' : '−'}{Math.abs(cambio).toFixed(1)} % contra el anterior</>}
            </small>
          </div>
        )}
      </div>
      {!periodos.length ? <div className="grafica-vacia">Todavía no hay nóminas calculadas para graficar.</div> : (
        <>
          {enGrafica.length > 1 && <Leyenda items={enGrafica.map((e) => ({ nombre: e.nombre, color: colorEmpresa(e.id, empresas) }))} />}
          <Columnas columnas={columnas} formatoEje={compacto} etiquetaTotal={compacto}
            descripcion={`Costo de nómina en ${periodos.length} periodos; último ${dinero(ultimo)}`} />
          <details className="ver-tabla">
            <summary>Ver como tabla</summary>
            <table>
              <thead><tr><th>Periodo</th><th>Empresa</th><th className="num">Percepciones</th><th className="num">Deducciones</th></tr></thead>
              <tbody>{filas.map((f) => (
                <tr key={`${f.fecha_pago}-${f.id_empresa}`}><td>{f.periodo}</td><td>{f.empresa}</td>
                  <td className="num">{dinero(f.percepciones)}</td><td className="num">{dinero(f.deducciones)}</td></tr>
              ))}</tbody>
            </table>
          </details>
        </>
      )}
    </section>
  );
}

/* ---------- Asistencias por día ---------- */
const ESTATUS = [
  { clave: 'ASISTENCIA', nombre: 'Asistencia', color: 'var(--serie-3)' },
  { clave: 'RETARDO', nombre: 'Retardo', color: 'var(--ambar)' },
  { clave: 'FALTA', nombre: 'Falta', color: 'var(--rojo)' },
  { clave: 'INCAPACIDAD', nombre: 'Incapacidad', color: 'var(--azul)' },
  { clave: 'VACACIONES', nombre: 'Vacaciones', color: 'var(--ia)' },
];

export function GraficaAsistencias({ filas }) {
  const dias = [...new Set(filas.map((f) => f.fecha))];
  const cuenta = (dia, est) => filas.find((f) => f.fecha === dia && f.estatus === est)?.n ?? 0;
  const presentes = ESTATUS.filter((e) => filas.some((f) => f.estatus === e.clave));
  const total = (est) => filas.filter((f) => f.estatus === est).reduce((t, f) => t + f.n, 0);
  const laborables = total('ASISTENCIA') + total('RETARDO') + total('FALTA');
  const puntualidad = laborables ? (total('ASISTENCIA') / laborables) * 100 : null;

  const columnas = dias.map((d) => ({
    clave: d,
    etiqueta: fechaCorta(d),
    segmentos: ESTATUS.map((e) => ({ id: e.clave, color: e.color, valor: cuenta(d, e.clave) })),
    tooltip: {
      titulo: new Date(`${d}T12:00:00`).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' }),
      filas: ESTATUS.filter((e) => cuenta(d, e.clave)).map((e) => ({ nombre: e.nombre, color: e.color, valor: cuenta(d, e.clave) })),
      total: `${ESTATUS.reduce((t, e) => t + cuenta(d, e.clave), 0)} registros`,
    },
  }));

  return (
    <section className="card">
      <div className="grafica-head">
        <div>
          <h2>Asistencias</h2>
          <p>{dias.length ? `Del ${fechaCorta(dias[0])} al ${fechaCorta(dias.at(-1))}, últimos días con registro` : 'Últimos 14 días con registro'}</p>
        </div>
        {puntualidad !== null && (
          <div className="grafica-cifra">
            <strong>{puntualidad.toFixed(0)} %</strong>
            <small>llegó a tiempo</small>
          </div>
        )}
      </div>
      {!dias.length ? <div className="grafica-vacia">Sin asistencias registradas.</div> : (
        <>
          <Leyenda items={presentes} />
          <Columnas columnas={columnas} formatoEje={(v) => String(v)} alto={200}
            descripcion={`Asistencias de ${dias.length} días; ${puntualidad?.toFixed(0)} % a tiempo`} />
        </>
      )}
    </section>
  );
}

/* ---------- Alertas por severidad ---------- */
const SEVERIDAD = {
  ALTA: { nombre: 'Alta', color: 'var(--rojo)', icono: AlertOctagon },
  MEDIA: { nombre: 'Media', color: 'var(--ambar)', icono: AlertTriangle },
  BAJA: { nombre: 'Baja', color: 'var(--tinta-2)', icono: Info },
};

const nombreTipo = (t) => TIPOS[t] ?? (t ? t.charAt(0) + t.slice(1).toLowerCase().replaceAll('_', ' ') : 'Sin tipo');

export function GraficaAlertas({ filas, tipos = [] }) {
  const pendientes = filas.reduce((t, f) => t + f.pendientes, 0);
  const revisadas = filas.reduce((t, f) => t + f.revisadas, 0);
  const max = Math.max(...filas.map((f) => f.pendientes + f.revisadas), 1);

  return (
    <section className="card">
      <div className="grafica-head">
        <div>
          <h2>Alertas de auditoría</h2>
          <p>Por severidad; lo tenue ya fue revisado</p>
        </div>
        <div className="grafica-cifra">
          <strong style={{ color: pendientes ? 'var(--rojo)' : 'var(--sello)' }}>{pendientes}</strong>
          <small>sin revisar</small>
        </div>
      </div>
      <div className="sev-lista">
        {filas.map((f) => {
          const s = SEVERIDAD[f.severidad];
          const Icono = s.icono;
          return (
            <div key={f.severidad} className="sev-fila" title={`${f.pendientes} sin revisar, ${f.revisadas} revisadas`}>
              <span><Icono style={{ color: s.color }} aria-hidden="true" />{s.nombre}</span>
              <span className="sev-barra" aria-hidden="true">
                {f.pendientes > 0 && <span style={{ width: `${(f.pendientes / max) * 100}%`, background: s.color }} />}
                {f.revisadas > 0 && <span className="revisadas" style={{ width: `${(f.revisadas / max) * 100}%`, background: s.color }} />}
              </span>
              <strong>{f.pendientes}</strong>
            </div>
          );
        })}
      </div>
      {tipos.length > 0 && (
        <div className="sev-tipos">
          <h3>Qué se encontró</h3>
          <ul>{tipos.map((t) => <li key={t.tipo}><span>{nombreTipo(t.tipo)}</span><b>{t.n}</b></li>)}</ul>
        </div>
      )}
      <p className="sev-pie">
        {pendientes + revisadas === 0
          ? 'Ninguna nómina auditada todavía. Abre una nómina y pulsa Auditar.'
          : `${revisadas} de ${pendientes + revisadas} alertas ya revisadas por el contador.`}
      </p>
    </section>
  );
}
