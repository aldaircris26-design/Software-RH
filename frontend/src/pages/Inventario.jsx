import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowDownToLine, ArrowRightLeft, Boxes, PackagePlus, Plus, ScanLine, Search } from 'lucide-react';
import { api } from '../services/api.js';
import { useCarga } from '../hooks.js';
import { useAuth } from '../context/AuthContext.jsx';
import { dinero, fecha } from '../utils.js';
import { Cargando, ErrorCarga, Girando, Modal, Vacio, useAviso } from '../components/UI.jsx';

export const TIPOS_MOV = {
  ENTRADA: { nombre: 'Entrada de proveedor', badge: 'ok' },
  VENTA: { nombre: 'Venta', badge: 'muted' },
  SALIDA: { nombre: 'Salida (uso interno)', badge: 'info' },
  MERMA: { nombre: 'Merma', badge: 'warn' },
  AJUSTE: { nombre: 'Ajuste manual', badge: 'warn' },
  TRASPASO: { nombre: 'Traspaso entre almacenes', badge: 'info' },
  TRASPASO_SALIDA: { nombre: 'Traspaso (sale)', badge: 'info' },
  TRASPASO_ENTRADA: { nombre: 'Traspaso (entra)', badge: 'info' },
  FALTANTE: { nombre: 'Faltante en conteo', badge: 'danger' },
  SOBRANTE: { nombre: 'Sobrante en conteo', badge: 'muted' },
};

const cantidad = (n) => Number(n).toLocaleString('es-MX', { maximumFractionDigits: 2 });
const fechaHora = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  return `${fecha(d.toLocaleDateString('en-CA'))} ${d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}`;
};

/* ---------- Registrar un movimiento ---------- */
export function MovimientoModal({ almacenes, personal, productos, inicial = {}, onCerrar, onGuardado }) {
  const aviso = useAviso();
  const [f, setF] = useState({
    tipo: 'ENTRADA', id_almacen: almacenes[0]?.id_almacen ?? '', id_almacen_destino: '', id_producto: '',
    cantidad: '', costo_unitario: '', id_empleado_responsable: '', motivo: '', referencia: '', signo: '-1', ...inicial,
  });
  const [busca, setBusca] = useState('');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  const almacen = almacenes.find((a) => a.id_almacen === Number(f.id_almacen));
  const deLaEmpresa = productos.filter((p) => p.id_empresa === almacen?.id_empresa && p.activo);
  const elegido = deLaEmpresa.find((p) => p.id_producto === Number(f.id_producto));
  const gente = personal.filter((p) => p.id_empresa === almacen?.id_empresa);
  const pideMotivo = ['MERMA', 'AJUSTE', 'SALIDA'].includes(f.tipo);

  // Un lector de código de barras "escribe" el código y da Enter
  function escanear(e) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const t = busca.trim().toUpperCase();
    const p = deLaEmpresa.find((x) => x.codigo_barras === t || x.sku === t)
      ?? (deLaEmpresa.filter((x) => x.nombre.toUpperCase().includes(t)).length === 1
        ? deLaEmpresa.find((x) => x.nombre.toUpperCase().includes(t)) : null);
    if (p) { setF((x) => ({ ...x, id_producto: p.id_producto })); setBusca(''); setError(''); }
    else setError(`No encontré "${busca}" en el catálogo de esta empresa`);
  }

  async function guardar() {
    setError('');
    setGuardando(true);
    try {
      await api.registrarMovimiento({ ...f, id_almacen: Number(f.id_almacen), id_producto: Number(f.id_producto) });
      aviso(`${TIPOS_MOV[f.tipo].nombre} registrada: ${cantidad(f.cantidad)} × ${elegido?.nombre}`);
      onGuardado?.();
      onCerrar();
    } catch (e) {
      setError(e.message);
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Modal titulo="Registrar movimiento" onCerrar={onCerrar} ancho
      pie={<>
        <button className="btn" onClick={onCerrar}>Cancelar</button>
        <button className="btn primary" onClick={guardar} disabled={guardando || !f.id_producto || !(Number(f.cantidad) > 0)}>
          {guardando && <Girando />} Registrar
        </button>
      </>}>
      {error && <div className="alert-box">{error}</div>}
      <div className="form-grid">
        <label className="field">
          <span>Tipo</span>
          <select value={f.tipo} onChange={set('tipo')}>
            {['ENTRADA', 'VENTA', 'SALIDA', 'MERMA', 'AJUSTE', 'TRASPASO'].map((t) => <option key={t} value={t}>{TIPOS_MOV[t].nombre}</option>)}
          </select>
        </label>
        <label className="field">
          <span>{f.tipo === 'TRASPASO' ? 'Sale de' : 'Almacén'}</span>
          <select value={f.id_almacen} onChange={(e) => setF((x) => ({ ...x, id_almacen: e.target.value, id_producto: '', id_empleado_responsable: '' }))}>
            {almacenes.map((a) => <option key={a.id_almacen} value={a.id_almacen}>{a.nombre}</option>)}
          </select>
        </label>
        {f.tipo === 'TRASPASO' && (
          <label className="field">
            <span>Entra a</span>
            <select value={f.id_almacen_destino} onChange={set('id_almacen_destino')}>
              <option value="">Elige…</option>
              {almacenes.filter((a) => a.id_empresa === almacen?.id_empresa && a.id_almacen !== almacen?.id_almacen)
                .map((a) => <option key={a.id_almacen} value={a.id_almacen}>{a.nombre}</option>)}
            </select>
          </label>
        )}
        {f.tipo === 'AJUSTE' && (
          <label className="field">
            <span>El ajuste…</span>
            <select value={f.signo} onChange={set('signo')}>
              <option value="-1">Resta piezas</option>
              <option value="1">Suma piezas</option>
            </select>
          </label>
        )}
      </div>

      <label className="field" style={{ marginTop: 14 }}>
        <span>Producto</span>
        <div className="buscador">
          <ScanLine />
          <input value={busca} onChange={(e) => setBusca(e.target.value)} onKeyDown={escanear}
            placeholder="Escanea el código de barras o escribe el SKU y presiona Enter" />
        </div>
        <select value={f.id_producto} onChange={set('id_producto')}>
          <option value="">…o elígelo de la lista</option>
          {deLaEmpresa.map((p) => <option key={p.id_producto} value={p.id_producto}>{p.sku} · {p.nombre}</option>)}
        </select>
      </label>

      <div className="form-grid" style={{ marginTop: 14 }}>
        <label className="field">
          <span>Cantidad {elegido ? `(${elegido.unidad})` : ''}</span>
          <input type="number" min="0" step="any" inputMode="decimal" value={f.cantidad} onChange={set('cantidad')} />
        </label>
        {f.tipo === 'ENTRADA' && (
          <label className="field">
            <span>Costo unitario de compra</span>
            <input type="number" min="0" step="any" inputMode="decimal" value={f.costo_unitario} onChange={set('costo_unitario')}
              placeholder={elegido ? String(elegido.costo) : ''} />
          </label>
        )}
        <label className="field">
          <span>Responsable</span>
          <select value={f.id_empleado_responsable} onChange={set('id_empleado_responsable')}>
            <option value="">¿Quién entrega o recibe?</option>
            {gente.map((p) => <option key={p.id_empleado} value={p.id_empleado}>{p.nombre} · {p.puesto}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Referencia</span>
          <input value={f.referencia} onChange={set('referencia')} placeholder="Factura, remisión, ticket…" />
        </label>
      </div>
      <label className="field" style={{ marginTop: 14 }}>
        <span>Motivo {pideMotivo ? '(obligatorio)' : '(opcional)'}</span>
        <textarea rows={2} value={f.motivo} onChange={set('motivo')}
          placeholder={pideMotivo ? 'Explica qué pasó: queda en el registro que revisa la dirección' : ''} />
      </label>
      {pideMotivo && <p className="sub" style={{ fontSize: '0.8rem' }}>Las mermas, salidas y ajustes aparecen en el reporte de faltantes. Los movimientos no se pueden borrar ni editar.</p>}
    </Modal>
  );
}

/* ---------- Alta de producto ---------- */
function ProductoModal({ empresas, onCerrar, onGuardado }) {
  const aviso = useAviso();
  const [f, setF] = useState({ id_empresa: empresas[0]?.id_empresa ?? '', sku: '', codigo_barras: '', nombre: '', categoria: '',
    unidad: 'PZA', costo: '', precio_venta: '', stock_minimo: '', alto_riesgo: false });
  const [error, setError] = useState('');
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  async function guardar() {
    try {
      await api.crearProducto(f);
      aviso(`Producto ${f.nombre} agregado`);
      onGuardado();
      onCerrar();
    } catch (e) { setError(e.message); }
  }
  return (
    <Modal titulo="Nuevo producto" onCerrar={onCerrar} ancho
      pie={<><button className="btn" onClick={onCerrar}>Cancelar</button><button className="btn primary" onClick={guardar}>Agregar</button></>}>
      {error && <div className="alert-box">{error}</div>}
      <div className="form-grid">
        {empresas.length > 1 && (
          <label className="field"><span>Empresa</span>
            <select value={f.id_empresa} onChange={set('id_empresa')}>
              {empresas.map((e) => <option key={e.id_empresa} value={e.id_empresa}>{e.nombre_comercial}</option>)}
            </select>
          </label>
        )}
        <label className="field"><span>SKU</span><input value={f.sku} onChange={set('sku')} placeholder="ABA-010" /></label>
        <label className="field"><span>Código de barras</span><input value={f.codigo_barras} onChange={set('codigo_barras')} /></label>
        <label className="field"><span>Nombre</span><input value={f.nombre} onChange={set('nombre')} /></label>
        <label className="field"><span>Categoría</span><input value={f.categoria} onChange={set('categoria')} /></label>
        <label className="field"><span>Unidad</span>
          <select value={f.unidad} onChange={set('unidad')}>{['PZA', 'KG', 'L', 'CAJA', 'PAQ'].map((u) => <option key={u}>{u}</option>)}</select>
        </label>
        <label className="field"><span>Costo</span><input type="number" min="0" step="any" value={f.costo} onChange={set('costo')} /></label>
        <label className="field"><span>Precio de venta</span><input type="number" min="0" step="any" value={f.precio_venta} onChange={set('precio_venta')} /></label>
        <label className="field"><span>Mínimo en anaquel</span><input type="number" min="0" step="any" value={f.stock_minimo} onChange={set('stock_minimo')} /></label>
      </div>
      <label className="check-chip" style={{ marginTop: 14 }}>
        <input type="checkbox" checked={f.alto_riesgo} onChange={set('alto_riesgo')} />
        Producto de alto riesgo: se cuenta en cada cierre de turno
      </label>
    </Modal>
  );
}

/* ---------- Página ---------- */
export default function Inventario() {
  const { empresas, puede } = useAuth();
  const [params, setParams] = useSearchParams();
  const vista = params.get('vista') ?? 'existencias';
  const [idAlmacen, setIdAlmacen] = useState('');
  const [q, setQ] = useState('');
  const [bajoMinimo, setBajoMinimo] = useState(params.get('bajo') === '1');
  const [tipo, setTipo] = useState('');
  const [modal, setModal] = useState(null);

  const base = useCarga(() => Promise.all([api.almacenes(), api.personalInventario(), api.productos()]), []);
  const [almacenes, personal, productos] = base.datos ?? [[], [], []];
  const existencias = useCarga(() => (vista === 'existencias'
    ? api.existencias({ id_almacen: idAlmacen, q, bajo_minimo: bajoMinimo ? 'true' : '' }) : Promise.resolve(null)),
  [vista, idAlmacen, q, bajoMinimo]);
  const movimientos = useCarga(() => (vista === 'movimientos'
    ? api.movimientos({ id_almacen: idAlmacen, tipo, limite: 300 }) : Promise.resolve(null)), [vista, idAlmacen, tipo]);

  const totales = useMemo(() => {
    const l = existencias.datos ?? [];
    return { valor: l.reduce((t, x) => t + Number(x.valor), 0), bajo: l.filter((x) => x.bajo_minimo).length, piezas: l.length };
  }, [existencias.datos]);

  const recargarTodo = () => { existencias.recargar(); movimientos.recargar(); base.recargar(); };

  if (base.error) return <ErrorCarga error={base.error} reintentar={base.recargar} />;

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Inventario</h1>
          <p className="sub">Existencias por almacén y cada movimiento con su responsable</p>
        </div>
        <div className="acciones">
          <button className="btn" onClick={() => setModal('producto')}><PackagePlus /> Nuevo producto</button>
          <button className="btn primary" onClick={() => setModal('movimiento')} disabled={!almacenes.length}><Plus /> Registrar movimiento</button>
        </div>
      </header>

      {!base.datos ? <section className="card"><Cargando /></section> : !almacenes.length ? (
        <section className="card">
          <Vacio icono={Boxes} titulo="Todavía no hay almacenes">
            {puede('SUPER_ADMIN', 'ADMIN_EMPRESA') ? 'Da de alta tu primer almacén para empezar a registrar mercancía.' : 'Pide a la dirección que dé de alta los almacenes.'}
          </Vacio>
        </section>
      ) : (
        <>
          <div className="filters">
            <div className="tabs" style={{ marginLeft: 0 }}>
              <button className={vista === 'existencias' ? 'on' : ''} onClick={() => setParams({})}>Existencias</button>
              <button className={vista === 'movimientos' ? 'on' : ''} onClick={() => setParams({ vista: 'movimientos' })}>Movimientos</button>
            </div>
            <select value={idAlmacen} onChange={(e) => setIdAlmacen(e.target.value)}>
              <option value="">Todos los almacenes</option>
              {almacenes.map((a) => <option key={a.id_almacen} value={a.id_almacen}>{a.nombre}</option>)}
            </select>
            {vista === 'existencias' ? (
              <>
                <div className="buscador">
                  <Search />
                  <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre, SKU o código de barras" />
                </div>
                <label className="check-chip">
                  <input type="checkbox" checked={bajoMinimo} onChange={(e) => setBajoMinimo(e.target.checked)} /> Solo bajo mínimo
                </label>
              </>
            ) : (
              <select value={tipo} onChange={(e) => setTipo(e.target.value)}>
                <option value="">Todos los tipos</option>
                {['ENTRADA', 'VENTA', 'SALIDA', 'MERMA', 'AJUSTE', 'TRASPASO', 'FALTANTE', 'SOBRANTE'].map((t) => <option key={t} value={t}>{TIPOS_MOV[t].nombre}</option>)}
              </select>
            )}
          </div>

          {vista === 'existencias' ? (
            <section className="card">
              <div className="card-head">
                <h2>{existencias.datos ? `${totales.piezas} productos` : 'Existencias'}</h2>
                {existencias.datos && (
                  <p className="sub" style={{ margin: 0 }}>
                    Valor al costo <strong className="num">{dinero(totales.valor)}</strong>
                    {totales.bajo > 0 && <> · <span style={{ color: 'var(--ambar)' }}>{totales.bajo} bajo el mínimo</span></>}
                  </p>
                )}
              </div>
              {existencias.error ? <ErrorCarga error={existencias.error} reintentar={existencias.recargar} /> : !existencias.datos ? <Cargando /> : (
                <div className="table-wrap">
                  <table>
                    <thead><tr>
                      <th>Producto</th>{!idAlmacen && <th>Almacén</th>}<th className="num">Existencia</th><th className="num">Mínimo</th>
                      <th className="num">Valor</th><th>Último movimiento</th><th />
                    </tr></thead>
                    <tbody>
                      {existencias.datos.map((x) => (
                        <tr key={`${x.id_almacen}-${x.id_producto}`}>
                          <td>
                            <strong>{x.nombre}</strong>
                            <span className="block mono">{x.sku}{x.alto_riesgo && <span className="badge warn" style={{ marginLeft: 8 }}>Alto riesgo</span>}</span>
                          </td>
                          {!idAlmacen && <td>{x.almacen}</td>}
                          <td className="num">
                            <span style={{ color: x.bajo_minimo ? 'var(--ambar)' : undefined }}>{cantidad(x.cantidad)}</span>
                          </td>
                          <td className="num" style={{ color: 'var(--tinta-3)' }}>{cantidad(x.stock_minimo)}</td>
                          <td className="num">{dinero(x.valor)}</td>
                          <td className="nowrap" style={{ color: 'var(--tinta-2)' }}>{fechaHora(x.ultimo_movimiento)}</td>
                          <td>
                            <button className="btn small ghost" title="Registrar entrada"
                              onClick={() => setModal({ tipo: 'ENTRADA', id_almacen: x.id_almacen, id_producto: x.id_producto })}>
                              <ArrowDownToLine /> Entrada
                            </button>
                          </td>
                        </tr>
                      ))}
                      {!existencias.datos.length && <tr><td colSpan={7} className="empty">No hay productos con ese filtro.</td></tr>}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ) : (
            <section className="card">
              <div className="card-head">
                <h2>Movimientos recientes</h2>
                <p className="sub" style={{ margin: 0 }}>No se pueden borrar ni editar: un error se corrige con un ajuste.</p>
              </div>
              {movimientos.error ? <ErrorCarga error={movimientos.error} reintentar={movimientos.recargar} /> : !movimientos.datos ? <Cargando /> : (
                <div className="table-wrap">
                  <table className="compact">
                    <thead><tr>
                      <th>Fecha</th><th>Tipo</th><th>Producto</th>{!idAlmacen && <th>Almacén</th>}<th className="num">Cambio</th>
                      <th className="num">Queda</th><th>Responsable</th><th>Motivo o referencia</th>
                    </tr></thead>
                    <tbody>
                      {movimientos.datos.map((m) => (
                        <tr key={m.id_movimiento}>
                          <td className="nowrap mono">{fechaHora(m.fecha_hora)}</td>
                          <td><span className={`badge ${TIPOS_MOV[m.tipo]?.badge ?? 'muted'}`}>{TIPOS_MOV[m.tipo]?.nombre ?? m.tipo}</span></td>
                          <td>{m.producto}</td>
                          {!idAlmacen && <td>{m.almacen}</td>}
                          <td className="num" style={{ color: m.signo < 0 ? 'var(--rojo)' : 'var(--sello)' }}>
                            {m.signo < 0 ? '−' : '+'}{cantidad(m.cantidad)}
                          </td>
                          <td className="num">{cantidad(m.existencia_resultante)}</td>
                          <td>{m.responsable ?? '—'}</td>
                          <td style={{ color: 'var(--tinta-2)', maxWidth: 280 }}>
                            {m.id_conteo ? <Link className="muted-link" to={`/inventario/conteos/${m.id_conteo}`}>{m.motivo}</Link> : (m.motivo || m.referencia || '—')}
                          </td>
                        </tr>
                      ))}
                      {!movimientos.datos.length && <tr><td colSpan={8} className="empty">Sin movimientos con ese filtro.</td></tr>}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
        </>
      )}

      {modal === 'producto' && <ProductoModal empresas={empresas ?? []} onCerrar={() => setModal(null)} onGuardado={recargarTodo} />}
      {modal && modal !== 'producto' && (
        <MovimientoModal almacenes={almacenes} personal={personal} productos={productos}
          inicial={typeof modal === 'object' ? modal : {}} onCerrar={() => setModal(null)} onGuardado={recargarTodo} />
      )}
      <p className="sub" style={{ fontSize: '0.8rem', marginTop: 4 }}>
        <ArrowRightLeft size={14} style={{ verticalAlign: -2 }} /> Las ventas se importan del punto de venta; las entradas, mermas y traspasos se registran aquí.
      </p>
    </>
  );
}
