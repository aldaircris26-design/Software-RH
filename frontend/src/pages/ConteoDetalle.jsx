import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ChevronLeft, EyeOff, Lock, Users } from 'lucide-react';
import { api } from '../services/api.js';
import { useCarga } from '../hooks.js';
import { dinero, fecha } from '../utils.js';
import { Cargando, ErrorCarga, Girando, useAviso, useConfirmar } from '../components/UI.jsx';

const TURNOS = { MATUTINO: 'matutino', VESPERTINO: 'vespertino', NOCTURNO: 'nocturno' };
const n = (v) => Number(v).toLocaleString('es-MX', { maximumFractionDigits: 2 });

export default function ConteoDetalle() {
  const { id } = useParams();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const { datos: c, error, recargar, setDatos } = useCarga(() => api.conteo(id), [id]);
  const [valores, setValores] = useState({});
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    if (c?.estado === 'ABIERTO') setValores(Object.fromEntries(c.detalle.map((d) => [d.id_producto, d.contado ?? ''])));
  }, [c]);

  if (error) return <ErrorCarga error={error} reintentar={recargar} />;
  if (!c) return <section className="card"><Cargando /></section>;

  const abierto = c.estado === 'ABIERTO';
  const capturados = Object.values(valores).filter((v) => v !== '' && v !== null).length;
  const detalles = () => Object.entries(valores).map(([id_producto, contado]) => ({ id_producto: Number(id_producto), contado }));

  async function guardar() {
    setOcupado(true);
    try { setDatos(await api.capturarConteo(id, detalles())); aviso('Avance guardado'); }
    catch (e) { aviso(e.message, 'error'); }
    finally { setOcupado(false); }
  }

  async function cerrar() {
    const ok = await confirmar({
      titulo: 'Cerrar conteo',
      texto: 'Al cerrar, el sistema compara lo contado contra lo que debería haber, registra faltantes y sobrantes y ajusta las existencias. Ya no se puede cambiar.',
      accion: 'Cerrar y comparar',
    });
    if (!ok) return;
    setOcupado(true);
    try {
      await api.capturarConteo(id, detalles());
      setDatos(await api.cerrarConteo(id));
      aviso('Conteo cerrado');
    } catch (e) { aviso(e.message, 'error'); }
    finally { setOcupado(false); }
  }

  const faltante = abierto ? 0 : c.detalle.reduce((t, d) => t + Math.max(0, -Number(d.valor_diferencia)), 0);
  const sobrante = abierto ? 0 : c.detalle.reduce((t, d) => t + Math.max(0, Number(d.valor_diferencia)), 0);

  return (
    <>
      <Link to="/inventario/conteos" className="back"><ChevronLeft /> Conteos</Link>
      <header className="page-head">
        <div>
          <h1>Conteo {TURNOS[c.turno]} · {c.almacen}</h1>
          <p className="sub">{fecha(c.fecha)} · contó {c.contador ?? 'sin asignar'}</p>
        </div>
        {abierto && (
          <div className="acciones">
            <button className="btn" onClick={guardar} disabled={ocupado}>Guardar avance</button>
            <button className="btn primary" onClick={cerrar} disabled={ocupado || capturados < c.detalle.length}>
              {ocupado ? <Girando /> : <Lock />} Cerrar conteo
            </button>
          </div>
        )}
      </header>

      {abierto ? (
        <>
          <div className="info-box"><EyeOff /><span>Conteo ciego: escribe lo que hay físicamente en el anaquel. No se muestra cuánto debería haber.</span></div>
          <section className="card">
            <div className="card-head"><h2>Productos a contar</h2><span className="sub" style={{ margin: 0 }}>{capturados} de {c.detalle.length} capturados</span></div>
            <div className="conteo-lista">
              {c.detalle.map((d) => (
                <label key={d.id_producto} className="conteo-fila">
                  <span>
                    <strong>{d.nombre}</strong>
                    <span className="block mono">{d.sku} · {d.codigo_barras}</span>
                  </span>
                  <input type="number" min="0" step="any" inputMode="numeric" value={valores[d.id_producto] ?? ''}
                    onChange={(e) => setValores((v) => ({ ...v, [d.id_producto]: e.target.value }))} placeholder="0" aria-label={`Cantidad de ${d.nombre}`} />
                </label>
              ))}
            </div>
          </section>
        </>
      ) : (
        <>
          <div className="stats">
            <div className={`stat ${faltante > 0 ? 'alert' : ''}`}><span>Faltante</span><strong>{dinero(faltante)}</strong></div>
            <div className="stat"><span>Sobrante</span><strong>{dinero(sobrante)}</strong></div>
            <div className="stat"><span>Productos contados</span><strong>{c.detalle.length}</strong></div>
          </div>
          <div className="grid-2">
            <section className="card">
              <h2>Resultado</h2>
              <div className="table-wrap">
                <table className="compact">
                  <thead><tr><th>Producto</th><th className="num">Debía haber</th><th className="num">Se contó</th><th className="num">Diferencia</th><th className="num">Valor</th></tr></thead>
                  <tbody>
                    {c.detalle.map((d) => {
                      const dif = Number(d.diferencia);
                      return (
                        <tr key={d.id_producto}>
                          <td>{d.nombre}</td>
                          <td className="num">{n(d.esperado)}</td>
                          <td className="num">{n(d.contado)}</td>
                          <td className="num" style={{ color: dif < 0 ? 'var(--rojo)' : dif > 0 ? 'var(--ambar)' : 'var(--tinta-3)' }}>
                            {dif > 0 ? '+' : dif < 0 ? '−' : ''}{n(Math.abs(dif))}
                          </td>
                          <td className="num" style={{ color: dif < 0 ? 'var(--rojo)' : 'var(--tinta-3)' }}>{dif ? dinero(Math.abs(d.valor_diferencia)) : '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
            <section className="card">
              <h2><Users size={16} style={{ verticalAlign: -2, marginRight: 6 }} />Personal en ese turno</h2>
              <p className="sub" style={{ marginBottom: 12 }}>Según las checadas del {fecha(c.fecha)} en esta sucursal.</p>
              {c.personas?.length ? (
                <ul className="lista-personas">
                  {c.personas.map((p) => (
                    <li key={p.id_empleado}>
                      <span><strong>{p.nombre}</strong><span className="block">{p.puesto}</span></span>
                      <span className="mono">{p.hora_entrada?.slice(0, 5) ?? '—'}–{p.hora_salida?.slice(0, 5) ?? '—'}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="muted">No hay checadas registradas para ese turno.</p>}
            </section>
          </div>
        </>
      )}
    </>
  );
}
