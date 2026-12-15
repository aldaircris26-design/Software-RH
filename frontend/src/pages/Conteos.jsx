import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ClipboardCheck, Plus } from 'lucide-react';
import { api } from '../services/api.js';
import { useCarga } from '../hooks.js';
import { dinero, fecha, hoyISO } from '../utils.js';
import { Cargando, ErrorCarga, Girando, Modal, Vacio } from '../components/UI.jsx';

const TURNOS = { MATUTINO: 'Matutino', VESPERTINO: 'Vespertino', NOCTURNO: 'Nocturno' };

function NuevoConteo({ almacenes, personal, onCerrar }) {
  const navegar = useNavigate();
  const ahora = new Date().getHours();
  const [f, setF] = useState({
    id_almacen: almacenes[0]?.id_almacen ?? '', fecha: hoyISO(),
    turno: ahora < 15 ? 'MATUTINO' : 'VESPERTINO', id_empleado_contador: '',
  });
  const [error, setError] = useState('');
  const [creando, setCreando] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const almacen = almacenes.find((a) => a.id_almacen === Number(f.id_almacen));

  async function crear() {
    setCreando(true);
    try {
      const c = await api.crearConteo({ ...f, id_almacen: Number(f.id_almacen) });
      navegar(`/inventario/conteos/${c.id_conteo}`);
    } catch (e) {
      setError(e.message);
      setCreando(false);
    }
  }

  return (
    <Modal titulo="Nuevo conteo de cierre de turno" onCerrar={onCerrar}
      pie={<><button className="btn" onClick={onCerrar}>Cancelar</button>
        <button className="btn primary" onClick={crear} disabled={creando}>{creando && <Girando />} Empezar a contar</button></>}>
      {error && <div className="alert-box">{error}</div>}
      <p>Se cuentan los productos de alto riesgo. Quien cuenta <strong>no ve</strong> cuánto debería haber: el sistema compara al cerrar.</p>
      <div className="form-grid" style={{ marginTop: 14 }}>
        <label className="field"><span>Almacén</span>
          <select value={f.id_almacen} onChange={set('id_almacen')}>
            {almacenes.map((a) => <option key={a.id_almacen} value={a.id_almacen}>{a.nombre}</option>)}
          </select>
        </label>
        <label className="field"><span>Fecha</span><input type="date" value={f.fecha} onChange={set('fecha')} /></label>
        <label className="field"><span>Turno que cierra</span>
          <select value={f.turno} onChange={set('turno')}>{Object.entries(TURNOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </label>
        <label className="field"><span>Quién cuenta</span>
          <select value={f.id_empleado_contador} onChange={set('id_empleado_contador')}>
            <option value="">Elige…</option>
            {personal.filter((p) => p.id_empresa === almacen?.id_empresa).map((p) => <option key={p.id_empleado} value={p.id_empleado}>{p.nombre}</option>)}
          </select>
        </label>
      </div>
    </Modal>
  );
}

export default function Conteos() {
  const [idAlmacen, setIdAlmacen] = useState('');
  const [nuevo, setNuevo] = useState(false);
  const base = useCarga(() => Promise.all([api.almacenes(), api.personalInventario()]), []);
  const lista = useCarga(() => api.conteos({ id_almacen: idAlmacen }), [idAlmacen]);
  const [almacenes, personal] = base.datos ?? [[], []];

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Conteos por turno</h1>
          <p className="sub">Conteo ciego al cerrar cada turno: así se sabe en qué turno se perdió la mercancía</p>
        </div>
        <div className="acciones">
          <select value={idAlmacen} onChange={(e) => setIdAlmacen(e.target.value)} style={{ width: 'auto' }}>
            <option value="">Todos los almacenes</option>
            {almacenes.map((a) => <option key={a.id_almacen} value={a.id_almacen}>{a.nombre}</option>)}
          </select>
          <button className="btn primary" onClick={() => setNuevo(true)} disabled={!almacenes.length}><Plus /> Nuevo conteo</button>
        </div>
      </header>

      <section className="card">
        {lista.error ? <ErrorCarga error={lista.error} reintentar={lista.recargar} /> : !lista.datos ? <Cargando /> : !lista.datos.length ? (
          <Vacio icono={ClipboardCheck} titulo="Aún no hay conteos">Al cerrar un turno, cuenta los productos de alto riesgo.</Vacio>
        ) : (
          <div className="table-wrap">
            <table>
              <thead><tr>
                <th>Fecha</th><th>Turno</th><th>Almacén</th><th>Contó</th><th>Estado</th>
                <th className="num">Faltante</th><th className="num">Sobrante</th>
              </tr></thead>
              <tbody>
                {lista.datos.map((c) => {
                  const falta = Number(c.valor_faltante) > 0;
                  return (
                    <tr key={c.id_conteo} className="clic">
                      <td className="mono"><Link className="muted-link" to={`/inventario/conteos/${c.id_conteo}`}>{fecha(c.fecha)}</Link></td>
                      <td>{TURNOS[c.turno]}</td>
                      <td>{c.almacen}</td>
                      <td>{c.contador ?? '—'}</td>
                      <td>
                        {c.estado === 'ABIERTO'
                          ? <span className="badge info">Contando {c.capturados}/{c.productos}</span>
                          : falta ? <span className="badge danger">Con faltante</span> : <span className="badge ok">Cuadró</span>}
                      </td>
                      <td className="num" style={{ color: falta ? 'var(--rojo)' : 'var(--tinta-3)' }}>{c.estado === 'CERRADO' ? dinero(c.valor_faltante) : '—'}</td>
                      <td className="num" style={{ color: 'var(--tinta-3)' }}>{c.estado === 'CERRADO' ? dinero(c.valor_sobrante) : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {nuevo && <NuevoConteo almacenes={almacenes} personal={personal} onCerrar={() => setNuevo(false)} />}
    </>
  );
}
