import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../services/api.js';
import { useCarga } from '../hooks.js';
import { dinero, fecha, hoyISO, sumarDias } from '../utils.js';
import { Cargando, ErrorCarga } from '../components/UI.jsx';

// Rangos rápidos
function rango(clave) {
  const hoy = hoyISO();
  const [a, m] = hoy.split('-').map(Number);
  const ultimoDia = (y, mes) => new Date(y, mes, 0).getDate();
  if (clave === 'mes') return { desde: `${hoy.slice(0, 7)}-01`, hasta: hoy };
  if (clave === 'pasado') {
    const y = m === 1 ? a - 1 : a; const mes = m === 1 ? 12 : m - 1; const mm = String(mes).padStart(2, '0');
    return { desde: `${y}-${mm}-01`, hasta: `${y}-${mm}-${ultimoDia(y, mes)}` };
  }
  return { desde: sumarDias(hoy, -29), hasta: hoy };
}
const RANGOS = { '30': 'Últimos 30 días', mes: 'Este mes', pasado: 'Mes pasado', otro: 'Otro rango' };
const TIPOS = [
  { clave: 'faltantes', label: 'Faltantes en conteo', clase: 'falta' },
  { clave: 'mermas', label: 'Mermas', clase: 'merma' },
  { clave: 'ajustes', label: 'Ajustes a la baja', clase: 'ajuste' },
];

export default function Costos() {
  const [preset, setPreset] = useState('30');
  const [fechas, setFechas] = useState(rango('30'));
  const { datos: d, error, recargar } = useCarga(() => api.costosSucursales(fechas), [fechas.desde, fechas.hasta]);

  function elegir(v) {
    setPreset(v);
    if (v !== 'otro') setFechas(rango(v));
  }

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Costos por sucursal</h1>
          <p className="sub">Cuánto cuesta el personal de cada sucursal, cuánto se pierde en inventario y cuánto hay en almacén</p>
        </div>
      </header>

      <div className="filters">
        <select value={preset} onChange={(e) => elegir(e.target.value)} aria-label="Periodo">
          {Object.entries(RANGOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        {preset === 'otro' && (
          <>
            <input type="date" value={fechas.desde} max={fechas.hasta} onChange={(e) => setFechas({ ...fechas, desde: e.target.value })} aria-label="Desde" />
            <input type="date" value={fechas.hasta} min={fechas.desde} onChange={(e) => setFechas({ ...fechas, hasta: e.target.value })} aria-label="Hasta" />
          </>
        )}
        {d && <span className="muted">{fecha(d.desde)} – {fecha(d.hasta)} · {d.dias} días</span>}
      </div>

      {error ? <ErrorCarga error={error} reintentar={recargar} /> : !d ? <section className="card"><Cargando /></section> : <Contenido d={d} />}
    </>
  );
}

function Contenido({ d }) {
  const t = d.totales;
  const conAlmacen = d.sucursales.filter((s) => s.tiene_almacen);
  const maxPerdida = Math.max(...conAlmacen.map((s) => s.perdidas.faltantes + s.perdidas.mermas + s.perdidas.ajustes), 1);
  const peor = [...conAlmacen].sort((a, b) => (b.perdida_en_dias_de_nomina ?? 0) - (a.perdida_en_dias_de_nomina ?? 0))[0];

  return (
    <>
      <div className="stats four">
        <div className="stat"><span>Costo de personal</span><strong className="small">{dinero(t.personal)}</strong><small>{t.personas} personas · {dinero(t.horas_extra)} en horas extra</small></div>
        <div className={`stat ${t.perdidas > 0 ? 'alert' : ''}`}><span>Pérdidas de inventario</span><strong className="small">{dinero(t.perdidas)}</strong><small>faltantes y mermas, menos sobrantes</small></div>
        <div className="stat"><span>Inventario en almacén</span><strong className="small">{dinero(t.inventario)}</strong><small>a precio de costo, hoy</small></div>
        <div className="stat"><span>Costo total del periodo</span><strong className="small">{dinero(t.personal + Math.max(t.perdidas, 0))}</strong><small>personal + pérdidas</small></div>
      </div>

      {peor && peor.perdida_en_dias_de_nomina > 0.5 && (
        <div className="alert-box">
          En {peor.sucursal} se perdieron {dinero(peor.perdidas.neto)} en mercancía: equivale a {peor.perdida_en_dias_de_nomina} días
          de la nómina de esa sucursal. <Link to="/inventario/faltantes">Ver faltantes y responsables</Link>
        </div>
      )}

      <section className="card">
        <h2>Por sucursal</h2>
        <div className="table-wrap">
          <table className="compact">
            <thead>
              <tr>
                <th>Sucursal</th><th className="num">Personas</th><th className="num">Sueldos</th><th className="num">Horas extra</th>
                <th className="num">Prestaciones</th><th className="num">Costo de personal</th><th className="num">Pérdidas</th>
                <th className="num">Inventario</th><th className="num">Costo total</th>
              </tr>
            </thead>
            <tbody>
              {d.sucursales.map((s) => (
                <tr key={s.sucursal}>
                  <td data-label="Sucursal"><strong>{s.sucursal}</strong><small className="block">{s.empresa}</small></td>
                  <td data-label="Personas" className="num">{s.personas}</td>
                  <td data-label="Sueldos" className="num">{dinero(s.personal.sueldos)}</td>
                  <td data-label="Horas extra" className="num">{s.personal.horas_extra ? dinero(s.personal.horas_extra) : '—'}</td>
                  <td data-label="Prestaciones" className="num">{s.personal.prestaciones ? dinero(s.personal.prestaciones) : '—'}</td>
                  <td data-label="Costo de personal" className="num">{dinero(s.personal.total)}</td>
                  <td data-label="Pérdidas" className={`num ${s.perdidas.neto > 0 ? 'texto-rojo' : ''}`}>
                    {s.tiene_almacen ? dinero(s.perdidas.neto) : '—'}
                    {s.perdida_en_dias_de_nomina > 0 && <small className="block">{s.perdida_en_dias_de_nomina} días de nómina</small>}
                  </td>
                  <td data-label="Inventario" className="num">{s.tiene_almacen ? dinero(s.inventario.valor) : '—'}</td>
                  <td data-label="Costo total" className="num"><strong>{dinero(s.costo_total)}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted nota">
          El costo de personal suma las percepciones de las nóminas calculadas o pagadas con fecha de pago en el periodo.
          No incluye cuotas patronales del IMSS, INFONAVIT ni el impuesto estatal sobre nómina.
        </p>
      </section>

      <div className="grid-2">
        <section className="card">
          <h2>De dónde vienen las pérdidas</h2>
          {!conAlmacen.length ? <p className="muted">No hay almacenes registrados.</p> : (
            <>
              <ul className="barras-h">
                {conAlmacen.map((s) => (
                  <li key={s.sucursal}>
                    <span>{s.sucursal}{s.perdidas.sobrantes > 0 && <small className="block muted">−{dinero(s.perdidas.sobrantes)} de sobrantes</small>}</span>
                    <span className="barra" aria-hidden="true">
                      {TIPOS.map((tp) => s.perdidas[tp.clave] > 0 && (
                        <i key={tp.clave} className={tp.clase} style={{ width: `${(s.perdidas[tp.clave] / maxPerdida) * 100}%` }}
                          title={`${tp.label}: ${dinero(s.perdidas[tp.clave])}`} />
                      ))}
                    </span>
                    <span className="num">{dinero(s.perdidas.faltantes + s.perdidas.mermas + s.perdidas.ajustes)}</span>
                  </li>
                ))}
              </ul>
              <p className="leyenda">{TIPOS.map((tp) => <span key={tp.clave}><i className={tp.clase} /> {tp.label}</span>)}</p>
            </>
          )}
        </section>

        <section className="card">
          <h2>Lo que más se pierde</h2>
          {!d.productos_perdidos.length ? <p className="muted">Sin pérdidas en el periodo.</p> : (
            <div className="table-wrap">
              <table className="compact">
                <thead><tr><th>Producto</th><th>Sucursal</th><th className="num">Piezas</th><th className="num">Valor</th></tr></thead>
                <tbody>
                  {d.productos_perdidos.map((p) => (
                    <tr key={`${p.sku}${p.sucursal}`}>
                      <td data-label="Producto">{p.nombre}<small className="block mono">{p.sku}</small></td>
                      <td data-label="Sucursal">{p.sucursal ?? '—'}</td>
                      <td data-label="Piezas" className="num">{p.piezas}</td>
                      <td data-label="Valor" className="num">{dinero(p.valor)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
