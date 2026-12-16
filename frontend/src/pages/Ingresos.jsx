import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Ban, Check, Copy, Eye, Link2, MessageCircle, RotateCcw, Send, UserPlus } from 'lucide-react';
import { api } from '../services/api.js';
import { useCarga } from '../hooks.js';
import { useAuth } from '../context/AuthContext.jsx';
import { fecha, hoyISO } from '../utils.js';
import { Cargando, ErrorCarga, Girando, Modal, Vacio, useAviso, useConfirmar } from '../components/UI.jsx';
import Badge from '../components/Badge.jsx';

const ESTADO = { ABIERTA: ['Esperando sus datos', 'warn'], ENVIADA: ['Por revisar', 'info'], ACTIVADA: ['Ya es empleado', 'ok'], CANCELADA: ['Cancelada', 'muted'], VENCIDA: ['Enlace vencido', 'danger'] };
const enlaceDe = (token) => `${window.location.origin}/bienvenida/${token}`;
// SDI del primer año: (365 días + 15 de aguinaldo + 12 de vacaciones × 25 % de prima) ÷ 365
const FACTOR_SDI = Math.round(((365 + 15 + 12 * 0.25) / 365) * 10000) / 10000;

// Enlace de bienvenida recién generado: se muestra una sola vez para copiarlo o mandarlo por WhatsApp
function EnlaceGenerado({ datos, onCerrar }) {
  const aviso = useAviso();
  const url = enlaceDe(datos.token);
  const mensaje = `Hola ${datos.nombre.split(' ')[0]}, bienvenida(o) a ${datos.empresa}. Para tu alta, llena tus datos y sube tus documentos aquí (el enlace vence el ${fecha(datos.expira_en)}): ${url}`;
  return (
    <Modal titulo="Enlace de bienvenida listo" onCerrar={onCerrar}
      pie={<button className="btn primary" onClick={onCerrar}>Listo</button>}>
      <p className="muted" style={{ marginTop: 0 }}>Mándaselo a <strong>{datos.nombre}</strong>. Solo sirve para enviar sus datos una vez y vence el {fecha(datos.expira_en)}. No le da acceso al resto del sistema.</p>
      <div className="enlace-caja">
        <input readOnly value={url} onFocus={(e) => e.target.select()} aria-label="Enlace de bienvenida" />
        <button className="btn small" onClick={async () => { try { await navigator.clipboard.writeText(url); aviso('Enlace copiado'); } catch { aviso('Selecciónalo y cópialo con Ctrl+C', 'error'); } }}><Copy /> Copiar</button>
      </div>
      <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(mensaje)}`} target="_blank" rel="noopener noreferrer"><MessageCircle /> Enviar por WhatsApp</a>
      <p className="muted nota">Por seguridad el enlace no se vuelve a mostrar. Si se pierde, genera uno nuevo desde la lista.</p>
    </Modal>
  );
}

function NuevaInvitacion({ onCreada, onCerrar }) {
  const { empresas } = useAuth();
  const aviso = useAviso();
  const [f, setF] = useState({ id_empresa: empresas.length === 1 ? String(empresas[0].id_empresa) : '', id_puesto: '', id_sucursal: '', nombre: '', correo: '' });
  const catalogos = useCarga(() => (f.id_empresa ? Promise.all([api.puestos(f.id_empresa), api.sucursales(f.id_empresa)]) : Promise.resolve([[], []])), [f.id_empresa]);
  const [guardando, setGuardando] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value, ...(k === 'id_empresa' ? { id_puesto: '', id_sucursal: '' } : {}) });
  async function crear(e) {
    e.preventDefault();
    setGuardando(true);
    try {
      const r = await api.crearIngreso({ ...f, id_empresa: Number(f.id_empresa), id_puesto: f.id_puesto ? Number(f.id_puesto) : null, id_sucursal: f.id_sucursal ? Number(f.id_sucursal) : null });
      onCreada({ ...r, nombre: f.nombre, empresa: empresas.find((x) => String(x.id_empresa) === f.id_empresa)?.nombre_comercial ?? '' });
    } catch (err) { aviso(err.message, 'error'); setGuardando(false); }
  }
  const [puestos, sucursales] = catalogos.datos ?? [[], []];
  return (
    <Modal titulo="Invitar a un nuevo ingreso" onCerrar={onCerrar}
      pie={<><button className="btn" onClick={onCerrar}>Cancelar</button><button className="btn primary" form="form-invitar" disabled={guardando}>{guardando ? <Girando /> : <Link2 />} Generar enlace</button></>}>
      <form id="form-invitar" className="form-grid" onSubmit={crear}>
        <label className="field" style={{ gridColumn: '1 / -1' }}><span>Nombre de la persona</span><input value={f.nombre} onChange={set('nombre')} required maxLength={120} placeholder="Como aparece en su INE" /></label>
        <label className="field"><span>Empresa</span>
          <select value={f.id_empresa} onChange={set('id_empresa')} required><option value="">Selecciona…</option>{empresas.map((x) => <option key={x.id_empresa} value={x.id_empresa}>{x.nombre_comercial}</option>)}</select>
        </label>
        <label className="field"><span>Puesto</span>
          <select value={f.id_puesto} onChange={set('id_puesto')} disabled={!f.id_empresa}><option value="">Lo defino al activarlo</option>{puestos.map((x) => <option key={x.id_puesto} value={x.id_puesto}>{x.titulo_puesto}</option>)}</select>
        </label>
        <label className="field"><span>Sucursal</span>
          <select value={f.id_sucursal} onChange={set('id_sucursal')} disabled={!f.id_empresa}><option value="">Sin sucursal / corporativo</option>{sucursales.map((x) => <option key={x.id_sucursal} value={x.id_sucursal}>{x.nombre}</option>)}</select>
        </label>
        <label className="field"><span>Correo para su cuenta (opcional)</span><input type="email" value={f.correo} onChange={set('correo')} maxLength={160} placeholder="nombre@empresa.mx" /></label>
      </form>
    </Modal>
  );
}

// Revisión de lo que mandó la persona y activación como empleado
function Revisar({ id, onCerrar, onCambio }) {
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const { datos: i, error, recargar } = useCarga(() => api.ingreso(id), [id]);
  const [f, setF] = useState(null);
  const [ocupado, setOcupado] = useState('');
  const [resultado, setResultado] = useState(null);
  if (error) return <Modal titulo="Nuevo ingreso" onCerrar={onCerrar}><ErrorCarga error={error} reintentar={recargar} /></Modal>;
  if (!i) return <Modal titulo="Nuevo ingreso" onCerrar={onCerrar}><Cargando filas={4} /></Modal>;
  const d = i.datos ?? {};
  const forma = f ?? (() => {
    const sd = i.salario_base_mensual ? Math.round((Number(i.salario_base_mensual) / 30) * 100) / 100 : '';
    return { numero_empleado: i.numero_sugerido, fecha_ingreso: hoyISO(), tipo_contrato: 'PRUEBA', fecha_fin: '', salario_diario: sd,
      salario_diario_integrado: sd ? Math.round(sd * FACTOR_SDI * 100) / 100 : '', correo_institucional: i.correo ?? d.correo_personal ?? '', crear_cuenta: true };
  })();
  const set = (k) => (e) => {
    const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setF({ ...forma, [k]: v, ...(k === 'salario_diario' && v ? { salario_diario_integrado: Math.round(Number(v) * FACTOR_SDI * 100) / 100 } : {}) });
  };
  const subidos = i.documentos.filter((x) => x.subido).length;

  async function ver(tipo) {
    setOcupado(`v${tipo}`);
    try { const url = await api.archivoIngreso(id, tipo); if (url) window.open(url, '_blank', 'noopener'); } catch (e) { aviso(e.message, 'error'); } finally { setOcupado(''); }
  }
  async function activar(e) {
    e.preventDefault();
    setOcupado('activar');
    try {
      const r = await api.activarIngreso(id, {
        numero_empleado: forma.numero_empleado, fecha_ingreso: forma.fecha_ingreso, correo_institucional: forma.correo_institucional, crear_cuenta: forma.crear_cuenta,
        contrato: { tipo_contrato: forma.tipo_contrato, fecha_fin: forma.fecha_fin || null, salario_diario: Number(forma.salario_diario), salario_diario_integrado: Number(forma.salario_diario_integrado) },
      });
      setResultado(r);
      onCambio();
    } catch (err) { aviso(err.message, 'error'); } finally { setOcupado(''); }
  }
  async function devolver() {
    const ok = await confirmar({ titulo: 'Devolver para corregir', accion: 'Generar enlace nuevo', texto: `${i.nombre} podrá corregir sus datos con un enlace nuevo. El anterior deja de servir.` });
    if (!ok) return;
    try { const r = await api.devolverIngreso(id); onCambio(); onCerrar({ token: r.token, nombre: i.nombre, empresa: i.empresa, expira_en: new Date(Date.now() + 7 * 864e5).toISOString() }); } catch (err) { aviso(err.message, 'error'); }
  }

  if (resultado) {
    return (
      <Modal titulo="Empleado activado" onCerrar={() => onCerrar()} pie={<Link className="btn primary" to={`/empleados/${resultado.id_empleado}`}>Ver su ficha</Link>}>
        <p style={{ marginTop: 0 }}><strong>{i.nombre}</strong> ya es empleado. Sus {subidos} documento(s) quedaron en su expediente y sus datos de contacto en su ficha.</p>
        {resultado.cuenta?.password_temporal && (
          <div className="ok-box"><div>
            Cuenta del portal: <strong>{resultado.cuenta.correo}</strong><br />
            Contraseña temporal: <strong className="mono">{resultado.cuenta.password_temporal}</strong>
            <small className="block" style={{ marginTop: 6 }}>Dásela en persona o por mensaje privado. Se le pedirá cambiarla al entrar. No se vuelve a mostrar.</small>
          </div></div>
        )}
        {resultado.cuenta?.error && <div className="alert-box">No se pudo crear su cuenta: {resultado.cuenta.error}. Créala desde Usuarios.</div>}
      </Modal>
    );
  }

  return (
    <Modal titulo={`Nuevo ingreso: ${i.nombre}`} onCerrar={() => onCerrar()} ancho
      pie={i.estado === 'ENVIADA' ? <>
        <button className="btn" onClick={devolver}><RotateCcw /> Devolver para corregir</button>
        <button className="btn primary" form="form-activar" disabled={ocupado === 'activar'}>{ocupado === 'activar' ? <Girando /> : <Check />} Activar empleado</button>
      </> : <button className="btn" onClick={() => onCerrar()}>Cerrar</button>}>
      <p className="muted" style={{ marginTop: 0 }}>{i.empresa}{i.puesto ? ` · ${i.puesto}` : ''}{i.sucursal ? ` · ${i.sucursal}` : ''} · {ESTADO[i.estado]?.[0]}{i.enviado_en ? ` el ${fecha(i.enviado_en)}` : ''}</p>
      {i.estado === 'ABIERTA' && <div className="ok-box">Todavía no envía sus datos. Lleva {subidos} de {i.documentos.length} documentos.</div>}
      {i.datos && (
        <div className="datos ingreso-datos">
          {[['Nombre', [d.nombres, d.primer_apellido, d.segundo_apellido].filter(Boolean).join(' ')], ['CURP', d.curp, true], ['RFC', d.rfc, true], ['NSS', d.nss, true],
            ['Teléfono', d.telefono], ['Domicilio', `${d.domicilio}, C.P. ${d.codigo_postal}`], ['En emergencia', `${d.contacto_emergencia_nombre}${d.contacto_emergencia_parentesco ? ` (${d.contacto_emergencia_parentesco})` : ''} · ${d.contacto_emergencia_telefono}`],
            ['Correo personal', d.correo_personal]].map(([k, v, mono]) => (
            <div className="dato" key={k}><span>{k}</span><strong className={mono ? 'mono' : ''}>{v || '—'}</strong></div>
          ))}
        </div>
      )}
      <h3 className="subtitulo">Documentos ({subidos} de {i.documentos.length})</h3>
      <ul className="lista-expediente compacta">
        {i.documentos.map((x) => {
          const leidos = x.datos_leidos;
          const difiere = leidos && i.datos && ['curp', 'rfc', 'nss'].some((k) => leidos[k] && leidos[k] !== d[k]);
          return (
            <li key={x.tipo} className={x.subido ? 'hecho' : 'falta'}>
              <span className="check" aria-hidden="true">{x.subido ? <Check /> : null}</span>
              <div className="doc-info">
                <strong>{x.nombre}</strong>
                <small>{x.subido ? `Subido el ${fecha(x.subido_en)}` : 'No lo subió'}{difiere ? ' · ojo: lo que dice el documento no coincide con lo que capturó' : ''}</small>
              </div>
              <div className="doc-acciones">
                {x.subido && <button type="button" className="btn small ghost" onClick={() => ver(x.tipo)} disabled={ocupado === `v${x.tipo}`}>{ocupado === `v${x.tipo}` ? <Girando /> : <Eye />} Ver</button>}
              </div>
            </li>
          );
        })}
      </ul>
      {i.estado === 'ENVIADA' && (
        <form id="form-activar" onSubmit={activar}>
          <h3 className="subtitulo">Datos de contratación</h3>
          <div className="form-grid">
            <label className="field"><span>No. de empleado</span><input value={forma.numero_empleado} onChange={set('numero_empleado')} required maxLength={20} /></label>
            <label className="field"><span>Fecha de ingreso</span><input type="date" value={forma.fecha_ingreso} onChange={set('fecha_ingreso')} required /></label>
            <label className="field"><span>Tipo de contrato</span>
              <select value={forma.tipo_contrato} onChange={set('tipo_contrato')}><option value="PRUEBA">Periodo de prueba</option><option value="DETERMINADO">Tiempo determinado</option><option value="INDETERMINADO">Tiempo indeterminado</option></select>
            </label>
            {forma.tipo_contrato !== 'INDETERMINADO' && <label className="field"><span>Fin del contrato</span><input type="date" value={forma.fecha_fin} onChange={set('fecha_fin')} required min={forma.fecha_ingreso} /></label>}
            <label className="field"><span>Salario diario</span><input type="number" step="0.01" min="1" value={forma.salario_diario} onChange={set('salario_diario')} required /></label>
            <label className="field"><span>Salario diario integrado</span><input type="number" step="0.01" min="1" value={forma.salario_diario_integrado} onChange={set('salario_diario_integrado')} required />
              <small>Calculado con el factor del primer año ({FACTOR_SDI}); ajústalo si dan más prestaciones.</small></label>
            <label className="field"><span>Correo de su cuenta</span><input type="email" value={forma.correo_institucional} onChange={set('correo_institucional')} required /></label>
            <label className="check-linea"><input type="checkbox" checked={forma.crear_cuenta} onChange={set('crear_cuenta')} /> Crear su cuenta del portal del empleado</label>
          </div>
        </form>
      )}
    </Modal>
  );
}

export default function Ingresos() {
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const { datos, error, recargar } = useCarga(() => api.ingresos(), []);
  const [nueva, setNueva] = useState(false);
  const [enlace, setEnlace] = useState(null);
  const [revisando, setRevisando] = useState(null);
  if (error) return <ErrorCarga error={error} reintentar={recargar} />;
  if (!datos) return <section className="card"><Cargando /></section>;
  const lista = datos.invitaciones;

  async function renovar(i) {
    try { const r = await api.renovarIngreso(i.id_invitacion); setEnlace({ ...r, nombre: i.nombre, empresa: i.empresa }); recargar(); } catch (e) { aviso(e.message, 'error'); }
  }
  async function cancelar(i) {
    const ok = await confirmar({ titulo: 'Cancelar invitación', accion: 'Cancelar invitación', peligro: true, texto: `El enlace de ${i.nombre} dejará de funcionar.` });
    if (!ok) return;
    try { await api.cancelarIngreso(i.id_invitacion); aviso('Invitación cancelada'); recargar(); } catch (e) { aviso(e.message, 'error'); }
  }

  return (
    <>
      <section className="card">
        <div className="card-head">
          <div>
            <h2>Nuevos ingresos</h2>
            <p className="sub">Manda un enlace a quien vas a contratar: llena sus datos y sube sus {datos.total_documentos} documentos sin tener cuenta. Tú revisas y lo activas.</p>
          </div>
          <button className="btn primary" onClick={() => setNueva(true)}><UserPlus /> Invitar</button>
        </div>
        {!lista.length ? (
          <Vacio icono={Send} titulo="Aún no hay invitaciones">Genera un enlace para tu próxima contratación.</Vacio>
        ) : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Persona</th><th>Empresa y puesto</th><th>Documentos</th><th>Estado</th><th></th></tr></thead>
              <tbody>
                {lista.map((i) => {
                  const est = i.vencida ? 'VENCIDA' : i.estado;
                  return (
                    <tr key={i.id_invitacion}>
                      <td><strong>{i.nombre}</strong><small className="block">{i.correo ?? 'Sin correo'} · invitada el {fecha(i.creado_en)}</small></td>
                      <td>{i.empresa}<small className="block">{i.puesto ?? 'Puesto por definir'}</small></td>
                      <td className="num">{i.documentos} de {datos.total_documentos}</td>
                      <td><Badge tono={ESTADO[est][1]}>{ESTADO[est][0]}</Badge>{est === 'ABIERTA' && <small className="block">vence el {fecha(i.expira_en)}</small>}</td>
                      <td className="nowrap acciones-fila">
                        {i.estado === 'ENVIADA' && <button className="btn small primary" onClick={() => setRevisando(i.id_invitacion)}>Revisar y activar</button>}
                        {i.estado === 'ABIERTA' && <>
                          <button className="btn small ghost" onClick={() => setRevisando(i.id_invitacion)}><Eye /> Ver avance</button>
                          <button className="btn small ghost" onClick={() => renovar(i)}><Link2 /> Enlace nuevo</button>
                          <button className="btn small ghost" onClick={() => cancelar(i)} aria-label={`Cancelar invitación de ${i.nombre}`}><Ban /></button>
                        </>}
                        {i.estado === 'ACTIVADA' && i.id_empleado && <Link className="btn small ghost" to={`/empleados/${i.id_empleado}`}>Ver ficha</Link>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {nueva && <NuevaInvitacion onCerrar={() => setNueva(false)} onCreada={(r) => { setNueva(false); setEnlace(r); recargar(); }} />}
      {enlace && <EnlaceGenerado datos={enlace} onCerrar={() => setEnlace(null)} />}
      {revisando && <Revisar id={revisando} onCambio={recargar} onCerrar={(nuevo) => { setRevisando(null); if (nuevo?.token) setEnlace(nuevo); }} />}
    </>
  );
}
