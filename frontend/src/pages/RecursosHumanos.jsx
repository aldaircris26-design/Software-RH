import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Archive, BellRing, Cake, CalendarDays, CheckCheck, FileClock, Gift, HandCoins, Megaphone, Plus, Settings2, UserPen, UserPlus, Users } from 'lucide-react';
import { api } from '../services/api.js';
import { useCarga } from '../hooks.js';
import { useAuth } from '../context/AuthContext.jsx';
import { dinero, fecha } from '../utils.js';
import { Cargando, ErrorCarga, Girando, Modal, Vacio, useAviso, useConfirmar } from '../components/UI.jsx';
import Badge from '../components/Badge.jsx';
import Ingresos from './Ingresos.jsx';

const PESTANAS = [
  { id: 'pendientes', label: 'Pendientes', icono: BellRing },
  { id: 'ingresos', label: 'Nuevos ingresos', icono: UserPlus, roles: ['SUPER_ADMIN', 'ADMIN_EMPRESA'] },
  { id: 'calendario', label: 'Calendario de pagos', icono: CalendarDays },
  { id: 'aguinaldo', label: 'Aguinaldo', icono: Gift },
  { id: 'prestamos', label: 'Préstamos', icono: HandCoins },
  { id: 'avisos', label: 'Avisos y reglamento', icono: Megaphone },
  { id: 'indicadores', label: 'Indicadores', icono: Users },
];
const PERIODOS = { SEMANAL: 'Semanal', CATORCENAL: 'Catorcenal', QUINCENAL: 'Quincenal' };
const DIAS = ['', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const enDias = (iso) => Math.round((new Date(`${iso}T12:00:00`) - new Date(new Date().toDateString() + ' 12:00')) / 864e5);
const cuando = (iso) => {
  const d = enDias(iso);
  return d === 0 ? 'hoy' : d === 1 ? 'mañana' : d === -1 ? 'ayer' : d > 0 ? `en ${d} días` : `hace ${-d} días`;
};

export default function RecursosHumanos() {
  const [params, setParams] = useSearchParams();
  const { puede } = useAuth();
  const pestanas = PESTANAS.filter((p) => !p.roles || puede(...p.roles));
  const tab = pestanas.some((p) => p.id === params.get('vista')) ? params.get('vista') : 'pendientes';
  return (
    <>
      <header className="page-head">
        <div>
          <h1>Recursos humanos</h1>
          <p className="sub">Lo que vence, cuándo se paga y lo que se le debe a cada quien</p>
        </div>
      </header>
      <nav className="pestanas" role="tablist">
        {pestanas.map(({ id, label, icono: I }) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'activa' : ''}
            onClick={() => setParams(id === 'pendientes' ? {} : { vista: id })}>
            <I aria-hidden="true" /> {label}
          </button>
        ))}
      </nav>
      {tab === 'pendientes' && <Pendientes />}
      {tab === 'ingresos' && <Ingresos />}
      {tab === 'calendario' && <Calendario />}
      {tab === 'aguinaldo' && <Aguinaldo />}
      {tab === 'prestamos' && <Prestamos />}
      {tab === 'avisos' && <AvisosEmpresa />}
      {tab === 'indicadores' && <Indicadores />}
    </>
  );
}

/* ---------- Pendientes ---------- */
function CambiosDatos() {
  const aviso = useAviso();
  const { datos, recargar } = useCarga(() => api.cambiosDatos(), []);
  if (!datos?.length) return null;
  return (
    <section className="card">
      <h2><UserPen size={17} style={{ verticalAlign: -3, marginRight: 6 }} />Datos actualizados por empleados</h2>
      <ul className="lista-avisos">
        {datos.map((c) => (
          <li key={c.id_cambio}>
            <Link to={`/empleados/${c.id_empleado}`}>{c.nombre}</Link>
            <span className="muted">
              {Object.entries(c.cambios).map(([campo, v]) => `${campo}: ${v.antes ?? '—'} → ${v.despues ?? '—'}`).join(' · ')} · {fecha(c.creado_en)}
            </span>
            <button className="btn small" onClick={async () => {
              try { await api.revisarCambio(c.id_cambio); aviso('Marcado como revisado'); recargar(); } catch (e) { aviso(e.message, 'error'); }
            }}><CheckCheck /> Enterado</button>
          </li>
        ))}
      </ul>
    </section>
  );
}

// Documentos que subieron los empleados desde su portal y esperan validación
function DocumentosPorRevisar() {
  const { datos } = useCarga(() => api.documentosPorRevisar(), []);
  if (!datos?.length) return null;
  return (
    <section className="card">
      <h2><FileClock size={17} style={{ verticalAlign: -3, marginRight: 6 }} />Documentos por revisar</h2>
      <ul className="lista-avisos">
        {datos.map((d) => (
          <li key={`${d.id_empleado}-${d.tipo}`}>
            <Link to={`/empleados/${d.id_empleado}`}>{d.nombre}</Link>
            <span className="muted">{d.documento} · enviado el {fecha(d.entregado_en)}</span>
            <Link className="btn small" to={`/empleados/${d.id_empleado}`}>Revisar</Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Pendientes() {
  const { usuario } = useAuth();
  const { datos: a, error, recargar } = useCarga(() => api.rhAvisos(), []);
  if (error) return <ErrorCarga error={error} reintentar={recargar} />;
  if (!a) return <section className="card"><Cargando /></section>;
  const vencidos = a.contratos.filter((c) => c.vencido).length;
  return (
    <>
      <div className="stats four">
        <div className={`stat ${vencidos ? 'alert' : a.contratos.length ? 'warn' : ''}`}>
          <span>Contratos por vencer</span><strong>{a.contratos.length}</strong>
          <small>{vencidos ? `${vencidos} ya vencido` : 'próximos 30 días'}</small>
        </div>
        <div className={`stat ${a.documentos.length ? 'warn' : ''}`}>
          <span>Expedientes incompletos</span><strong>{a.documentos.length}</strong><small>falta algún documento</small>
        </div>
        <div className="stat"><span>Permisos sin responder</span><strong>{a.permisos_pendientes}</strong><small>{usuario.rol === 'SUPER_ADMIN' ? <Link className="muted-link" to="/permisos">Revisar</Link> : 'los decide Dirección'}</small></div>
        <div className="stat"><span>Préstamos activos</span><strong>{a.prestamos.n}</strong><small>saldo {dinero(a.prestamos.saldo)}</small></div>
      </div>

      <CambiosDatos />
      <DocumentosPorRevisar />

      {a.aguinaldo && a.aguinaldo.empresas_sin_nomina > 0 && (
        <div className="alert-box">
          El aguinaldo se paga a más tardar el {fecha(a.aguinaldo.fecha_limite)} ({cuando(a.aguinaldo.fecha_limite)}).
          Faltan {a.aguinaldo.empresas_sin_nomina} empresa(s) por generar su nómina, por {dinero(a.aguinaldo.total)} en total.{' '}
          <Link to="/rh?vista=aguinaldo">Ir a aguinaldo</Link>
        </div>
      )}

      <div className="grid-2">
        <section className="card">
          <h2>Contratos y periodo de prueba</h2>
          {!a.contratos.length && !a.periodo_prueba.length ? <p className="muted">Nada vence en los próximos 30 días.</p> : (
            <ul className="lista-avisos">
              {a.contratos.map((c) => (
                <li key={`c${c.id_empleado}`}>
                  <Link to={`/empleados/${c.id_empleado}`}>{c.nombre}</Link>
                  <span className="muted">{c.empresa}</span>
                  <Badge tono={c.vencido ? 'danger' : 'warn'}>{c.vencido ? `Venció ${cuando(c.fecha_fin)}` : `Vence ${cuando(c.fecha_fin)}`}</Badge>
                </li>
              ))}
              {a.periodo_prueba.map((p) => (
                <li key={`p${p.id_empleado}`}>
                  <Link to={`/empleados/${p.id_empleado}`}>{p.nombre}</Link>
                  <span className="muted">Ingresó el {fecha(p.fecha_ingreso)}</span>
                  <Badge tono="info">Prueba termina {cuando(p.fin_prueba)}</Badge>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card">
          <h2>Cumpleaños y aniversarios</h2>
          {!a.fechas.length ? <p className="muted">Ninguno en las próximas dos semanas.</p> : (
            <ul className="lista-avisos">
              {a.fechas.map((f) => (
                <li key={`${f.tipo}${f.id_empleado}`}>
                  <Link to={`/empleados/${f.id_empleado}`}>{f.tipo === 'CUMPLEAÑOS' ? <Cake aria-hidden="true" /> : <Gift aria-hidden="true" />} {f.nombre}</Link>
                  <span className="muted">
                    {f.tipo === 'CUMPLEAÑOS' ? `Cumple ${f.anios} años` : `${f.anios} año(s) en la empresa · ahora le tocan ${f.dias_vacaciones} días de vacaciones`}
                  </span>
                  <Badge tono="muted">{fecha(f.fecha)} · {cuando(f.fecha)}</Badge>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <div className="grid-2">
        <section className="card">
          <h2>Expedientes incompletos</h2>
          {!a.documentos.length ? <p className="muted">Todos los expedientes están completos.</p> : (
            <ul className="lista-avisos">
              {a.documentos.map((d) => (
                <li key={d.id_empleado}>
                  <Link to={`/empleados/${d.id_empleado}`}>{d.nombre}</Link>
                  <span className="muted">Falta: {d.faltan.join(', ')}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card">
          <h2>Cortes de nómina de esta semana</h2>
          {!a.cortes.length ? <p className="muted">No hay cortes en los próximos 7 días.</p> : (
            <ul className="lista-avisos">
              {a.cortes.map((c) => (
                <li key={`${c.id_empresa}${c.inicio}`}>
                  <strong>{c.empresa}</strong>
                  <span className="muted">Periodo {fecha(c.inicio)} – {fecha(c.fin)} · se paga el {fecha(c.fecha_pago)}</span>
                  <Badge tono="warn">Corte {cuando(c.corte)}</Badge>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}

/* ---------- Calendario de pagos ---------- */
function Calendario() {
  const { usuario } = useAuth();
  const puedeEditar = usuario.rol !== 'CONTADOR';
  const { datos, error, recargar } = useCarga(() => api.calendarioPagos(), []);
  const [editando, setEditando] = useState(null);
  if (error) return <ErrorCarga error={error} reintentar={recargar} />;
  if (!datos) return <section className="card"><Cargando /></section>;
  return (
    <>
      <p className="muted" style={{ marginBottom: 14 }}>
        Si el día de pago cae en domingo o día festivo (art. 74 LFT) se adelanta al día hábil anterior. El corte es la fecha
        límite para capturar incidencias del periodo.
      </p>
      {datos.map((e) => (
        <section className="card" key={e.id_empresa}>
          <div className="card-head">
            <h2>{e.empresa}</h2>
            <span className="muted">
              {PERIODOS[e.periodicidad_pago]}{e.periodicidad_pago !== 'QUINCENAL' && ` · paga el ${DIAS[e.dia_pago].toLowerCase()}`} · corte {e.dias_corte} día(s) antes
            </span>
            {puedeEditar && <button className="btn small" onClick={() => setEditando(e)}><Settings2 /> Configurar</button>}
          </div>
          <div className="table-wrap"><table className="compact">
            <thead><tr><th>Periodo</th><th>Corte de incidencias</th><th>Fecha de pago</th><th>Nómina</th></tr></thead>
            <tbody>
              {e.periodos.map((p) => (
                <tr key={p.inicio}>
                  <td data-label="Periodo">{fecha(p.inicio)} – {fecha(p.fin)}</td>
                  <td data-label="Corte">{fecha(p.corte)}</td>
                  <td data-label="Pago">{fecha(p.fecha_pago)}{p.movido && <small className="block muted">adelantado por día inhábil</small>}</td>
                  <td data-label="Nómina">{p.nomina ? <Link to={`/nominas/${p.nomina.id_nomina}`}><Badge>{p.nomina.estatus}</Badge></Link> : <span className="muted">Sin crear</span>}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </section>
      ))}
      {editando && <ConfigPago empresa={editando} onCerrar={() => setEditando(null)} onGuardado={() => { setEditando(null); recargar(); }} />}
    </>
  );
}

function ConfigPago({ empresa, onCerrar, onGuardado }) {
  const aviso = useAviso();
  const [f, setF] = useState({
    periodicidad_pago: empresa.periodicidad_pago, dia_pago: empresa.dia_pago,
    fecha_base_pago: empresa.fecha_base_pago?.slice(0, 10) ?? '', dias_corte: empresa.dias_corte,
  });
  const [guardando, setGuardando] = useState(false);
  const cambiar = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function guardar() {
    setGuardando(true);
    try { await api.configurarPago(empresa.id_empresa, f); aviso('Calendario de pagos actualizado'); onGuardado(); } catch (e) { aviso(e.message, 'error'); setGuardando(false); }
  }
  return (
    <Modal titulo={`Pago de ${empresa.empresa}`} onCerrar={onCerrar}
      pie={<><button className="btn" onClick={onCerrar}>Cancelar</button><button className="btn primary" onClick={guardar} disabled={guardando}>{guardando && <Girando />} Guardar</button></>}>
      <div className="form-grid">
        <label className="field"><span>Periodicidad</span>
          <select value={f.periodicidad_pago} onChange={cambiar('periodicidad_pago')}>
            {Object.entries(PERIODOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        {f.periodicidad_pago !== 'QUINCENAL' && (
          <label className="field"><span>Día de pago</span>
            <select value={f.dia_pago} onChange={cambiar('dia_pago')}>
              {DIAS.slice(1).map((d, i) => <option key={d} value={i + 1}>{d}</option>)}
            </select>
          </label>
        )}
        {f.periodicidad_pago === 'CATORCENAL' && (
          <label className="field"><span>Primer día de pago</span>
            <input type="date" value={f.fecha_base_pago} onChange={cambiar('fecha_base_pago')} />
            <small>Una fecha de pago real, para contar cada 14 días</small>
          </label>
        )}
        <label className="field"><span>Días de corte antes del pago</span>
          <input type="number" min="0" max="10" value={f.dias_corte} onChange={cambiar('dias_corte')} />
        </label>
      </div>
      {f.periodicidad_pago === 'QUINCENAL' && <p className="muted" style={{ marginTop: 12 }}>La quincena se paga el día 15 y el último día de cada mes.</p>}
    </Modal>
  );
}

/* ---------- Aguinaldo ---------- */
function Aguinaldo() {
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const { usuario } = useAuth();
  const { datos, error, recargar } = useCarga(() => api.aguinaldo(), []);
  const [generando, setGenerando] = useState(null);
  if (error) return <ErrorCarga error={error} reintentar={recargar} />;
  if (!datos) return <section className="card"><Cargando /></section>;

  const empresas = [...new Map(datos.empleados.map((e) => [e.id_empresa, e.empresa])).entries()];
  async function generar(id, nombre) {
    const ok = await confirmar({ titulo: 'Generar nómina de aguinaldo', accion: 'Generar', texto: `Se crea la nómina "Aguinaldo ${datos.anio}" de ${nombre} con el cálculo de esta tabla. Podrás revisarla antes de pagarla.` });
    if (!ok) return;
    setGenerando(id);
    try { await api.generarAguinaldo(id, datos.anio); aviso('Nómina de aguinaldo creada'); recargar(); } catch (e) { aviso(e.message, 'error'); } finally { setGenerando(null); }
  }

  return (
    <>
      <div className="stats">
        <div className="stat destacado"><span>Total a pagar</span><strong className="small">{dinero(datos.total)}</strong><small>{datos.empleados.length} personas</small></div>
        <div className={`stat ${enDias(datos.fecha_limite) <= 7 && enDias(datos.fecha_limite) >= 0 ? 'warn' : ''}`}><span>Fecha límite (art. 87 LFT)</span><strong className="small">{fecha(datos.fecha_limite)}</strong><small>{cuando(datos.fecha_limite)}</small></div>
        <div className="stat"><span>Cálculo</span><strong className="small">15 días</strong><small>proporcional a los días trabajados en {datos.anio}</small></div>
      </div>

      <section className="card">
        <h2>Nómina por empresa</h2>
        <ul className="lista-avisos">
          {empresas.map(([id, nombre]) => {
            const n = datos.nominas.find((x) => x.id_empresa === id);
            const total = datos.empleados.filter((e) => e.id_empresa === id).reduce((t, e) => t + e.monto, 0);
            return (
              <li key={id}>
                <strong>{nombre}</strong>
                <span className="num">{dinero(total)}</span>
                {n ? <Link to={`/nominas/${n.id_nomina}`}><Badge>{n.estatus}</Badge></Link>
                  : usuario.rol === 'CONTADOR' ? <span className="muted">Sin generar</span>
                    : <button className="btn small primary" disabled={generando === id} onClick={() => generar(id, nombre)}>{generando === id ? <Girando /> : <Plus />} Generar nómina</button>}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="card">
        <h2>Detalle por empleado</h2>
        <div className="table-wrap"><table className="compact">
          <thead><tr><th>Empleado</th><th>Empresa</th><th>Ingreso</th><th className="num">Salario diario</th><th className="num">Días trabajados</th><th className="num">Días de aguinaldo</th><th className="num">Monto</th></tr></thead>
          <tbody>
            {datos.empleados.map((e) => (
              <tr key={e.id_empleado}>
                <td data-label="Empleado"><Link to={`/empleados/${e.id_empleado}`}>{e.nombre}</Link></td>
                <td data-label="Empresa">{e.empresa}</td>
                <td data-label="Ingreso">{fecha(e.fecha_ingreso)}</td>
                <td data-label="Salario diario" className="num">{dinero(e.salario_diario)}</td>
                <td data-label="Días trabajados" className="num">{e.dias_trabajados}</td>
                <td data-label="Días de aguinaldo" className="num">{e.dias_aguinaldo}</td>
                <td data-label="Monto" className="num"><strong>{dinero(e.monto)}</strong></td>
              </tr>
            ))}
          </tbody>
        </table></div>
      </section>
    </>
  );
}

/* ---------- Préstamos ---------- */
function Prestamos() {
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const { usuario } = useAuth();
  const puedeEditar = usuario.rol !== 'CONTADOR';
  const { datos, error, recargar } = useCarga(() => api.prestamos(), []);
  const [nuevo, setNuevo] = useState(false);
  if (error) return <ErrorCarga error={error} reintentar={recargar} />;
  if (!datos) return <section className="card"><Cargando /></section>;

  async function cancelar(p) {
    const ok = await confirmar({ titulo: 'Cancelar préstamo', accion: 'Cancelar préstamo', peligro: true, texto: `Se deja de descontar a ${p.nombre}. El saldo de ${dinero(p.saldo)} queda sin cobrar.` });
    if (!ok) return;
    try { await api.cancelarPrestamo(p.id_prestamo); aviso('Préstamo cancelado'); recargar(); } catch (e) { aviso(e.message, 'error'); }
  }

  return (
    <>
      <section className="card">
        <div className="card-head">
          <h2>Préstamos y adelantos</h2>
          {puedeEditar && <button className="btn small primary" onClick={() => setNuevo(true)}><Plus /> Nuevo préstamo</button>}
        </div>
        <p className="muted" style={{ marginBottom: 12 }}>
          El descuento se aplica solo al generar los sueldos de cada nómina y nunca pasa del 30 % del excedente del salario mínimo
          (art. 110 LFT). El saldo baja cuando la nómina se marca como pagada.
        </p>
        {!datos.length ? <Vacio icono={HandCoins} titulo="Sin préstamos">Registra aquí los adelantos de sueldo para que se descuenten solos.</Vacio> : (
          <div className="table-wrap"><table className="compact">
            <thead><tr><th>Empleado</th><th>Otorgado</th><th>Motivo</th><th className="num">Monto</th><th className="num">Por periodo</th><th className="num">Saldo</th><th>Estado</th><th /></tr></thead>
            <tbody>
              {datos.map((p) => (
                <tr key={p.id_prestamo}>
                  <td data-label="Empleado"><Link to={`/empleados/${p.id_empleado}`}>{p.nombre}</Link><small className="block muted">{p.empresa}</small></td>
                  <td data-label="Otorgado">{fecha(p.fecha_otorgado)}</td>
                  <td data-label="Motivo">{p.motivo ?? '—'}</td>
                  <td data-label="Monto" className="num">{dinero(p.monto)}</td>
                  <td data-label="Por periodo" className="num">{dinero(p.descuento_periodo)}</td>
                  <td data-label="Saldo" className="num"><strong>{dinero(p.saldo)}</strong><small className="block muted">{p.abonos} abono(s)</small></td>
                  <td data-label="Estado"><Badge tono={{ ACTIVO: 'warn', LIQUIDADO: 'ok', CANCELADO: 'muted' }[p.estado]}>{{ ACTIVO: 'Activo', LIQUIDADO: 'Liquidado', CANCELADO: 'Cancelado' }[p.estado]}</Badge></td>
                  <td>{puedeEditar && p.estado === 'ACTIVO' && <button className="btn small" onClick={() => cancelar(p)}>Cancelar</button>}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </section>
      {nuevo && <NuevoPrestamo onCerrar={() => setNuevo(false)} onGuardado={() => { setNuevo(false); recargar(); }} />}
    </>
  );
}

function NuevoPrestamo({ onCerrar, onGuardado }) {
  const aviso = useAviso();
  const empleados = useCarga(() => api.empleados({ estatus: 'ACTIVO' }), []);
  const [f, setF] = useState({ id_empleado: '', monto: '', descuento_periodo: '', motivo: '' });
  const [guardando, setGuardando] = useState(false);
  const cambiar = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const periodos = Number(f.monto) > 0 && Number(f.descuento_periodo) > 0 ? Math.ceil(f.monto / f.descuento_periodo) : null;
  async function guardar() {
    setGuardando(true);
    try { await api.crearPrestamo({ ...f, id_empleado: Number(f.id_empleado) }); aviso('Préstamo registrado'); onGuardado(); } catch (e) { aviso(e.message, 'error'); setGuardando(false); }
  }
  const lista = Array.isArray(empleados.datos) ? empleados.datos : empleados.datos?.empleados ?? [];
  return (
    <Modal titulo="Nuevo préstamo" onCerrar={onCerrar}
      pie={<><button className="btn" onClick={onCerrar}>Cancelar</button><button className="btn primary" onClick={guardar} disabled={guardando || !f.id_empleado}>{guardando && <Girando />} Registrar</button></>}>
      <div className="form-grid">
        <label className="field"><span>Empleado</span>
          <select value={f.id_empleado} onChange={cambiar('id_empleado')}>
            <option value="">Elige…</option>
            {lista.map((e) => <option key={e.id_empleado} value={e.id_empleado}>{e.nombres} {e.primer_apellido}</option>)}
          </select>
        </label>
        <label className="field"><span>Monto prestado</span><input type="number" min="1" step="0.01" value={f.monto} onChange={cambiar('monto')} /></label>
        <label className="field"><span>Descuento por periodo</span><input type="number" min="1" step="0.01" value={f.descuento_periodo} onChange={cambiar('descuento_periodo')} />
          {periodos && <small>Se termina de pagar en unos {periodos} periodos</small>}
        </label>
      </div>
      <label className="field" style={{ marginTop: 14 }}><span>Motivo</span><input value={f.motivo} onChange={cambiar('motivo')} placeholder="Opcional" /></label>
    </Modal>
  );
}

/* ---------- Indicadores ---------- */
function Indicadores() {
  const { datos: d, error, recargar } = useCarga(() => api.rhIndicadores(), []);
  if (error) return <ErrorCarga error={error} reintentar={recargar} />;
  if (!d) return <section className="card"><Cargando /></section>;
  const maxFaltas = Math.max(...d.por_sucursal.map((s) => s.faltas + s.retardos), 1);
  return (
    <>
      <div className="stats four">
        <div className="stat"><span>Plantilla activa</span><strong>{d.activos}</strong><small>personas</small></div>
        <div className="stat"><span>Antigüedad promedio</span><strong>{d.antiguedad_promedio ?? 0}</strong><small>años</small></div>
        <div className={`stat ${d.rotacion >= 20 ? 'warn' : ''}`}><span>Rotación anual</span><strong>{d.rotacion} %</strong><small>bajas entre plantilla promedio</small></div>
        <div className="stat"><span>Últimos 12 meses</span><strong className="small">{d.altas} altas · {d.bajas} bajas</strong></div>
      </div>
      <div className="grid-2">
        <section className="card">
          <h2>Faltas y retardos por sucursal</h2>
          <p className="muted" style={{ marginBottom: 12 }}>Últimos 30 días</p>
          <ul className="barras-h">
            {d.por_sucursal.map((s) => (
              <li key={s.sucursal}>
                <span>{s.sucursal}<small className="block muted">{s.personas} personas</small></span>
                <span className="barra" aria-hidden="true">
                  <i className="falta" style={{ width: `${(s.faltas / maxFaltas) * 100}%` }} />
                  <i className="retardo" style={{ width: `${(s.retardos / maxFaltas) * 100}%` }} />
                </span>
                <span className="num">{s.faltas} {s.faltas === 1 ? "falta" : "faltas"} · {s.retardos} {s.retardos === 1 ? "retardo" : "retardos"}</span>
              </li>
            ))}
          </ul>
          <p className="leyenda"><i className="falta" /> Faltas <i className="retardo" /> Retardos</p>
        </section>
        <section className="card">
          <h2>Quién falta más</h2>
          <p className="muted" style={{ marginBottom: 12 }}>Últimos 30 días</p>
          {!d.faltas_por_persona.length ? <p className="muted">Nadie tiene faltas ni retardos.</p> : (
            <div className="table-wrap"><table className="compact">
              <thead><tr><th>Empleado</th><th>Sucursal</th><th className="num">Faltas</th><th className="num">Retardos</th></tr></thead>
              <tbody>
                {d.faltas_por_persona.map((p) => (
                  <tr key={p.id_empleado}>
                    <td data-label="Empleado"><Link to={`/empleados/${p.id_empleado}`}>{p.nombre}</Link></td>
                    <td data-label="Sucursal">{p.sucursal}</td>
                    <td data-label="Faltas" className="num">{p.faltas}</td>
                    <td data-label="Retardos" className="num">{p.retardos}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}
        </section>
      </div>
    </>
  );
}

/* ---------- Avisos, políticas y reglamento ---------- */
const TIPO_AVISO = { COMUNICADO: 'Aviso', POLITICA: 'Política', REGLAMENTO: 'Reglamento' };

function AvisosEmpresa() {
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const { usuario, empresas } = useAuth();
  const puedeEditar = usuario.rol !== 'CONTADOR';
  const { datos, error, recargar } = useCarga(() => api.comunicados(), []);
  const [nuevo, setNuevo] = useState(false);
  const [lecturas, setLecturas] = useState(null);
  if (error) return <ErrorCarga error={error} reintentar={recargar} />;
  if (!datos) return <section className="card"><Cargando /></section>;

  async function archivar(c) {
    if (!(await confirmar({ titulo: 'Archivar aviso', accion: 'Archivar', texto: `"${c.titulo}" dejará de mostrarse a los empleados. Los acuses de lectura se conservan.` }))) return;
    try { await api.archivarComunicado(c.id_comunicado); aviso('Aviso archivado'); recargar(); } catch (e) { aviso(e.message, 'error'); }
  }
  async function verLecturas(c) {
    try { setLecturas({ c, lista: await api.enteradosComunicado(c.id_comunicado) }); } catch (e) { aviso(e.message, 'error'); }
  }

  return (
    <>
      <section className="card">
        <div className="card-head">
          <div>
            <h2>Avisos, políticas y reglamento</h2>
            <p className="sub">Los empleados los ven en su portal y confirman con "Enterado". El acuse queda registrado con fecha y hora, como respaldo ante la STPS.</p>
          </div>
          {puedeEditar && <button className="btn small primary" onClick={() => setNuevo(true)}><Plus /> Publicar aviso</button>}
        </div>
        {!datos.length ? <Vacio icono={Megaphone} titulo="Sin avisos publicados">Publica el reglamento interior o un comunicado para que el personal lo lea.</Vacio> : (
          <ul className="lista-avisos">
            {datos.map((c) => (
              <li key={c.id_comunicado}>
                <strong>{c.titulo}</strong>
                <span className="muted">{TIPO_AVISO[c.tipo]} · {c.empresa ?? 'Todas las empresas'} · {fecha(c.publicado_en)}{c.requiere_enterado ? ` · ${c.enterados} de ${c.destinatarios} enterados` : ''}</span>
                <span className="acciones-fila">
                  {c.requiere_enterado && <button className="btn small" onClick={() => verLecturas(c)}><CheckCheck /> Quién lo leyó</button>}
                  {puedeEditar && <button className="btn small" onClick={() => archivar(c)}><Archive /> Archivar</button>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {nuevo && <NuevoAviso empresas={empresas} esDireccion={usuario.rol === 'SUPER_ADMIN'} onCerrar={() => setNuevo(false)} onGuardado={() => { setNuevo(false); recargar(); }} />}
      {lecturas && (
        <Modal titulo={`Lectura: ${lecturas.c.titulo}`} onCerrar={() => setLecturas(null)} pie={<button className="btn" onClick={() => setLecturas(null)}>Cerrar</button>}>
          <ul className="lista-avisos">
            {lecturas.lista.map((l) => (
              <li key={l.id_empleado}>
                <Link to={`/empleados/${l.id_empleado}`}>{l.nombre}</Link>
                <span className="muted">{l.enterado_en ? `Enterado el ${fecha(l.enterado_en)}` : 'Sin leer'}</span>
                <Badge tono={l.enterado_en ? 'ok' : 'warn'}>{l.enterado_en ? 'Enterado' : 'Pendiente'}</Badge>
              </li>
            ))}
          </ul>
        </Modal>
      )}
    </>
  );
}

function NuevoAviso({ empresas, esDireccion, onCerrar, onGuardado }) {
  const aviso = useAviso();
  const [f, setF] = useState({ tipo: 'COMUNICADO', id_empresa: esDireccion ? '' : String(empresas[0]?.id_empresa ?? ''), titulo: '', cuerpo: '', requiere_enterado: true });
  const [guardando, setGuardando] = useState(false);
  const cambiar = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  async function guardar() {
    setGuardando(true);
    try { await api.publicarComunicado({ ...f, id_empresa: f.id_empresa ? Number(f.id_empresa) : null }); aviso('Aviso publicado'); onGuardado(); } catch (e) { aviso(e.message, 'error'); setGuardando(false); }
  }
  return (
    <Modal titulo="Publicar aviso" onCerrar={onCerrar} ancho
      pie={<><button className="btn" onClick={onCerrar}>Cancelar</button><button className="btn primary" disabled={guardando || f.titulo.trim().length < 3 || f.cuerpo.trim().length < 10} onClick={guardar}>{guardando && <Girando />} Publicar</button></>}>
      <div className="form-grid">
        <label className="field"><span>Tipo</span>
          <select value={f.tipo} onChange={cambiar('tipo')}>{Object.entries(TIPO_AVISO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </label>
        <label className="field"><span>Para</span>
          <select value={f.id_empresa} onChange={cambiar('id_empresa')}>
            {esDireccion && <option value="">Todas las empresas</option>}
            {empresas.map((e) => <option key={e.id_empresa} value={e.id_empresa}>{e.nombre_comercial}</option>)}
          </select>
        </label>
      </div>
      <label className="field" style={{ marginTop: 14 }}><span>Título</span><input value={f.titulo} maxLength={150} onChange={cambiar('titulo')} placeholder='Ej. "Cierre de inventario anual"' /></label>
      <label className="field" style={{ marginTop: 14 }}><span>Texto</span><textarea rows={8} value={f.cuerpo} onChange={cambiar('cuerpo')} /></label>
      <label className="mini-check" style={{ marginTop: 12 }}><input type="checkbox" checked={f.requiere_enterado} onChange={cambiar('requiere_enterado')} /> Pedir que cada empleado confirme "Enterado"</label>
    </Modal>
  );
}
