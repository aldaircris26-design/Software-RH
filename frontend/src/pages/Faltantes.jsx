import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Info, SearchCheck } from 'lucide-react';
import { api } from '../services/api.js';
import { useCarga } from '../hooks.js';
import { dinero, fecha, hoyISO, sumarDias } from '../utils.js';
import { Cargando, ErrorCarga, Vacio } from '../components/UI.jsx';
import { TIPOS_MOV } from './Inventario.jsx';

const TURNOS = { MATUTINO: 'Matutino', VESPERTINO: 'Vespertino', NOCTURNO: 'Nocturno' };

export default function Faltantes() {
  const [desde, setDesde] = useState(sumarDias(hoyISO(), -30));
  const [hasta, setHasta] = useState(hoyISO());
  const [idAlmacen, setIdAlmacen] = useState('');
  const almacenes = useCarga(() => api.almacenes(), []);
  const { datos: r, error, recargar } = useCarga(() => api.reporteFaltantes({ desde, hasta, id_almacen: idAlmacen }), [desde, hasta, idAlmacen]);

  const tipo = (t) => r?.resumen.por_tipo.find((x) => x.tipo === t) ?? { movimientos: 0, valor: 0 };
  const personas = (r?.personas ?? []).filter((p) => p.conteos >= 3).slice(0, 8);
  const maxFaltantes = Math.max(r?.total_conteos_con_faltante ?? 0, 1);

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Faltantes y responsables</h1>
          <p className="sub">Lo que no cuadró en los conteos, cruzado con quién estaba en cada turno</p>
        </div>
        <div className="acciones">
          <select value={idAlmacen} onChange={(e) => setIdAlmacen(e.target.value)} style={{ width: 'auto' }}>
            <option value="">Todos los almacenes</option>
            {(almacenes.datos ?? []).map((a) => <option key={a.id_almacen} value={a.id_almacen}>{a.nombre}</option>)}
          </select>
          <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} style={{ width: 'auto' }} aria-label="Desde" />
          <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} style={{ width: 'auto' }} aria-label="Hasta" />
        </div>
      </header>

      {error ? <ErrorCarga error={error} reintentar={recargar} /> : !r ? <section className="card"><Cargando filas={6} /></section> : !r.resumen.conteos ? (
        <section className="card">
          <Vacio icono={SearchCheck} titulo="No hay conteos cerrados en estas fechas">
            Los faltantes aparecen cuando se cierra un conteo de turno. <Link className="muted-link" to="/inventario/conteos">Ir a conteos</Link>
          </Vacio>
        </section>
      ) : (
        <>
          <div className="stats four">
            <div className={`stat ${Number(r.resumen.valor_faltante) > 0 ? 'alert' : ''}`}>
              <span>Mercancía faltante</span><strong>{dinero(r.resumen.valor_faltante)}</strong>
              <small>al costo, en {r.resumen.conteos_con_faltante} conteos</small>
            </div>
            <div className="stat">
              <span>Conteos que no cuadraron</span><strong>{r.resumen.conteos_con_faltante}<small style={{ fontSize: '1rem' }}> / {r.resumen.conteos}</small></strong>
              <small>{Math.round((r.resumen.conteos_con_faltante / r.resumen.conteos) * 100)} % de los cierres de turno</small>
            </div>
            <div className={`stat ${Number(tipo('MERMA').valor) > 0 ? 'warn' : ''}`}>
              <span>Mermas declaradas</span><strong>{dinero(tipo('MERMA').valor)}</strong>
              <small>{tipo('MERMA').movimientos} registros</small>
            </div>
            <div className={`stat ${tipo('AJUSTE').movimientos ? 'warn' : ''}`}>
              <span>Ajustes manuales</span><strong>{tipo('AJUSTE').movimientos}</strong>
              <small>{dinero(tipo('AJUSTE').valor)}</small>
            </div>
          </div>

          <section className="card patron">
            <div className="card-head">
              <div>
                <h2>¿Quién estaba cuando faltó mercancía?</h2>
                <p className="sub" style={{ margin: 0 }}>
                  De los {r.total_conteos_con_faltante} cierres de turno con faltante, en cuántos estaba cada persona (según el checador)
                </p>
              </div>
            </div>
            {personas.length ? (
              <div className="patron-lista">
                {personas.map((p) => {
                  const pct = p.conteos_con_faltante / maxFaltantes;
                  const destaca = pct >= 0.65 && p.conteos_con_faltante >= 4;
                  return (
                    <div key={p.id_empleado} className={`patron-fila ${destaca ? 'destaca' : ''}`}>
                      <span className="patron-nombre"><strong>{p.nombre}</strong><span className="block">{p.puesto}</span></span>
                      <span className="patron-barra" aria-hidden="true"><span style={{ width: `${pct * 100}%` }} /></span>
                      <span className="patron-cifra">
                        <strong>{p.conteos_con_faltante} de {r.total_conteos_con_faltante}</strong>
                        <span className="block">{p.conteos} turnos contados · {Math.round(p.proporcion * 100)} % con faltante</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : <p className="muted">Faltan checadas para cruzar con los conteos.</p>}
            <div className="info-box" style={{ marginTop: 16, marginBottom: 0 }}>
              <Info />
              <span>Esto <strong>no prueba</strong> que alguien haya tomado algo: muestra un patrón para decidir dónde poner atención (rotar turnos, revisar cámaras, contar más seguido). Cualquier medida con el personal debe respetar la Ley Federal del Trabajo; no se puede descontar del sueldo sin causa comprobada.</span>
            </div>
          </section>

          <div className="grid-2">
            <section className="card">
              <h2>Productos que más faltan</h2>
              {r.productos.length ? (
                <div className="table-wrap">
                  <table className="compact">
                    <thead><tr><th>Producto</th><th className="num">Piezas</th><th className="num">Veces</th><th className="num">Valor</th></tr></thead>
                    <tbody>
                      {r.productos.map((p) => (
                        <tr key={p.id_producto}>
                          <td>{p.nombre}<span className="block mono">{p.sku}</span></td>
                          <td className="num">{p.piezas}</td>
                          <td className="num">{p.veces}</td>
                          <td className="num" style={{ color: 'var(--rojo)' }}>{dinero(p.valor)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <p className="muted">Sin faltantes en el periodo.</p>}
            </section>

            <section className="card">
              <h2>Movimientos manuales que revisar</h2>
              <p className="sub" style={{ marginBottom: 10 }}>Mermas, ajustes y salidas: es donde suele esconderse una pérdida.</p>
              {r.movimientos_manuales.length ? (
                <div className="revisar-lista">
                  {r.movimientos_manuales.map((m) => (
                    <div key={m.id_movimiento} className="revisar-fila">
                      <div>
                        <span className={`badge ${TIPOS_MOV[m.tipo]?.badge}`}>{TIPOS_MOV[m.tipo]?.nombre}</span>
                        <strong> {m.cantidad} × {m.producto}</strong>
                        <p>“{m.motivo}”</p>
                        <span className="block">{fecha(m.fecha_hora)} · {m.almacen} · responsable {m.responsable ?? '—'}</span>
                      </div>
                      <span className="num">{dinero(m.valor)}</span>
                    </div>
                  ))}
                </div>
              ) : <p className="muted">No hubo mermas ni ajustes en el periodo.</p>}
            </section>
          </div>

          <section className="card" style={{ marginTop: 18 }}>
            <h2>Cierres de turno con faltante</h2>
            <div className="table-wrap">
              <table className="compact">
                <thead><tr><th>Fecha</th><th>Turno</th><th>Almacén</th><th>En turno</th><th className="num">Faltante</th></tr></thead>
                <tbody>
                  {r.conteos_con_faltante.map((c) => (
                    <tr key={c.id_conteo}>
                      <td className="mono"><Link className="muted-link" to={`/inventario/conteos/${c.id_conteo}`}>{fecha(c.fecha)}</Link></td>
                      <td>{TURNOS[c.turno]}</td>
                      <td>{c.almacen}</td>
                      <td style={{ color: 'var(--tinta-2)' }}>{c.personas.join(', ') || '—'}</td>
                      <td className="num" style={{ color: 'var(--rojo)' }}>{dinero(c.valor_faltante)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </>
  );
}
