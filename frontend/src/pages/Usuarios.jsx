import { useEffect, useState } from 'react';
import { UserPlus, Pencil, KeyRound, LogOut, Ban, CheckCircle2, Copy, ShieldCheck } from 'lucide-react';
import { api } from '../services/api.js';
import { useCarga } from '../hooks.js';
import { useAuth, ROLES } from '../context/AuthContext.jsx';
import { useAviso, useConfirmar, Modal, Cargando, ErrorCarga, Girando } from '../components/UI.jsx';
import Badge from '../components/Badge.jsx';

const MOTIVOS = {
  LOGOUT: ['Cerró sesión', 'muted'],
  INACTIVIDAD: ['Inactividad', 'warn'],
  EXPIRADA: ['Tiempo máximo', 'warn'],
  OTRO_INICIO: ['Inició en otro lugar', 'info'],
  ADMIN: ['Cerrada por admin.', 'danger'],
};
const DESCRIPCION_ROL = {
  SUPER_ADMIN: 'Ve todas las empresas, administra usuarios y respaldos.',
  CONTADOR: 'Opera la nómina de las empresas que se le asignen.',
  ADMIN_EMPRESA: 'Lleva RH de sus empresas; no paga nómina.',
  EMPLEADO: 'Solo ve su ficha y sus permisos.',
};

const fechaHora = (iso) => (iso ? new Date(iso).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' }) : '—');
const hace = (iso) => {
  if (!iso) return '—';
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return 'hace un momento';
  if (min < 60) return `hace ${min} min`;
  return `hace ${Math.floor(min / 60)} h ${min % 60} min`;
};
function navegador(ua = '') {
  const nav = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox'
    : /Safari\//.test(ua) ? 'Safari' : 'Otro';
  const so = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS'
    : /Mac OS/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : '';
  return [nav, so].filter(Boolean).join(' en ');
}

// Muestra una contraseña temporal una sola vez
function ContrasenaTemporal({ datos, onCerrar }) {
  const avisar = useAviso();
  const copiar = async () => {
    try { await navigator.clipboard.writeText(datos.password_temporal); avisar('Contraseña copiada'); }
    catch { avisar('No se pudo copiar; selecciónala y cópiala a mano', 'error'); }
  };
  return (
    <Modal titulo="Contraseña temporal" onCerrar={onCerrar} pie={<button className="btn primary" onClick={onCerrar}>Listo</button>}>
      <p>Entrégala a <strong>{datos.correo}</strong> por un medio privado. Al entrar, el sistema le pedirá cambiarla.</p>
      <div className="secreto">
        <code>{datos.password_temporal}</code>
        <button className="btn small" onClick={copiar}><Copy /> Copiar</button>
      </div>
      <p>Esta es la única vez que se muestra. Si se pierde, restablécela de nuevo.</p>
    </Modal>
  );
}

function SelectorEmpresas({ valor, onChange }) {
  const { empresas } = useAuth();
  const alternar = (id) => onChange(valor.includes(id) ? valor.filter((x) => x !== id) : [...valor, id]);
  return (
    <div className="checks">
      {empresas.map((e) => (
        <label key={e.id_empresa} className="check-chip">
          <input type="checkbox" checked={valor.includes(e.id_empresa)} onChange={() => alternar(e.id_empresa)} />
          {e.nombre_comercial}
        </label>
      ))}
    </div>
  );
}

function FormUsuario({ usuario, onCerrar, onGuardado }) {
  const editar = Boolean(usuario);
  const [f, setF] = useState({
    correo: usuario?.correo ?? '', rol: usuario?.rol ?? 'CONTADOR', nombre: usuario?.id_empleado ? '' : (usuario?.nombre ?? ''),
    id_empleado: '', empresas: usuario?.ids_empresas ?? [],
  });
  const [empleados, setEmpleados] = useState([]);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  useEffect(() => { if (!editar) api.empleadosSinCuenta().then(setEmpleados).catch(() => {}); }, [editar]);

  const elegirEmpleado = (id) => {
    const e = empleados.find((x) => String(x.id_empleado) === id);
    setF({ ...f, id_empleado: id, correo: e?.correo_institucional ?? f.correo });
  };

  async function guardar(ev) {
    ev.preventDefault();
    setError('');
    setGuardando(true);
    try {
      if (editar) {
        await api.actualizarUsuario(usuario.id_usuario, {
          rol: f.rol, nombre: usuario.id_empleado ? undefined : f.nombre, empresas: f.rol === 'SUPER_ADMIN' ? [] : f.empresas,
        });
        onGuardado(null, 'Usuario actualizado. Si tenía una sesión abierta, deberá entrar de nuevo.');
      } else {
        const r = await api.crearUsuario({ ...f, id_empleado: f.id_empleado ? Number(f.id_empleado) : null });
        onGuardado(r, 'Usuario creado');
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setGuardando(false);
    }
  }

  const necesitaEmpresas = ['CONTADOR', 'ADMIN_EMPRESA'].includes(f.rol);
  return (
    <Modal ancho titulo={editar ? `Editar ${usuario.nombre}` : 'Nuevo usuario'} onCerrar={onCerrar}
      pie={<>
        <button className="btn" onClick={onCerrar}>Cancelar</button>
        <button className="btn primary" form="form-usuario" disabled={guardando}>{guardando && <Girando />}{editar ? 'Guardar cambios' : 'Crear usuario'}</button>
      </>}>
      <form id="form-usuario" onSubmit={guardar} style={{ display: 'grid', gap: 14 }}>
        <label className="field"><span>Rol</span>
          <select value={f.rol} onChange={(e) => setF({ ...f, rol: e.target.value })}>
            {Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <small>{DESCRIPCION_ROL[f.rol]}</small>
        </label>
        {!editar && f.rol === 'EMPLEADO' && (
          <label className="field"><span>Empleado</span>
            <select value={f.id_empleado} onChange={(e) => elegirEmpleado(e.target.value)} required>
              <option value="">{empleados.length ? 'Selecciona…' : 'Todos los empleados activos ya tienen cuenta'}</option>
              {empleados.map((e) => <option key={e.id_empleado} value={e.id_empleado}>{e.nombres} {e.primer_apellido} · {e.empresa}</option>)}
            </select>
          </label>
        )}
        {!editar && (
          <label className="field"><span>Correo</span>
            <input type="email" value={f.correo} onChange={(e) => setF({ ...f, correo: e.target.value })} required />
          </label>
        )}
        {f.rol !== 'EMPLEADO' && !usuario?.id_empleado && (
          <label className="field"><span>Nombre</span>
            <input value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} placeholder="Nombre y apellido" required={f.rol !== 'SUPER_ADMIN'} />
          </label>
        )}
        {necesitaEmpresas && (
          <div className="field"><span>Empresas que atiende</span>
            <SelectorEmpresas valor={f.empresas} onChange={(empresas) => setF({ ...f, empresas })} />
          </div>
        )}
        {!editar && <p className="sub" style={{ fontSize: '0.84rem' }}>Se generará una contraseña temporal que verás una sola vez.</p>}
        {error && <div className="alert-box">{error}</div>}
      </form>
    </Modal>
  );
}

export default function Usuarios() {
  const { usuario: yo, infoSesion } = useAuth();
  const avisar = useAviso();
  const confirmar = useConfirmar();
  const [tab, setTab] = useState('usuarios');
  const usuarios = useCarga(() => api.adminUsuarios());
  const historial = useCarga(() => api.historialSesiones());
  const [form, setForm] = useState(null); // null | 'nuevo' | usuario
  const [temporal, setTemporal] = useState(null);

  useEffect(() => {
    const t = setInterval(() => { usuarios.recargar(); historial.recargar(); }, 30000);
    return () => clearInterval(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function hacer(fn, exito) {
    try { const r = await fn(); if (exito) avisar(exito); usuarios.recargar(); historial.recargar(); return r; }
    catch (e) { avisar(e.message, 'error'); return null; }
  }

  async function restablecer(u) {
    const ok = await confirmar({
      titulo: 'Restablecer contraseña', accion: 'Restablecer',
      texto: `Se generará una contraseña temporal para ${u.correo} y se cerrará su sesión. Su contraseña actual dejará de funcionar.`,
    });
    if (!ok) return;
    const r = await hacer(() => api.restablecerPassword(u.id_usuario));
    if (r) setTemporal(r);
  }

  async function alternarActivo(u) {
    if (u.activo) {
      const ok = await confirmar({
        titulo: 'Desactivar cuenta', accion: 'Desactivar', peligro: true,
        texto: `${u.nombre} no podrá entrar al sistema y se cerrará su sesión. Podrás reactivar la cuenta después.`,
      });
      if (!ok) return;
    }
    hacer(() => api.activarUsuario(u.id_usuario, !u.activo), u.activo ? 'Cuenta desactivada' : 'Cuenta reactivada');
  }

  const cfg = usuarios.datos?.config;
  const lista = usuarios.datos?.usuarios ?? [];
  const conectados = lista.filter((u) => u.id_sesion).length;

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Usuarios y sesiones</h1>
          <p className="sub">Quién puede entrar, con qué permisos y quién está conectado ahora</p>
        </div>
        <button className="btn primary" onClick={() => setForm('nuevo')}><UserPlus /> Nuevo usuario</button>
      </header>

      {cfg && (
        <section className="stats four">
          <div className="stat"><span>Conectados ahora</span><strong>{conectados} de {lista.length}</strong></div>
          <div className="stat"><span>Cierre por inactividad</span><strong className="small">{cfg.inactividadMin} min</strong></div>
          <div className="stat"><span>Duración máxima de sesión</span><strong className="small">{cfg.maxHoras} h</strong></div>
          <div className="stat"><span>Sesiones por usuario</span><strong className="small">1</strong>
            <small>{cfg.modoUnica === 'bloquear' ? 'Bloquea un segundo inicio' : 'Un nuevo inicio cierra el anterior'}</small></div>
        </section>
      )}

      <div className="tabs big">
        <button className={tab === 'usuarios' ? 'on' : ''} onClick={() => setTab('usuarios')}>Usuarios</button>
        <button className={tab === 'historial' ? 'on' : ''} onClick={() => setTab('historial')}>Historial de sesiones</button>
      </div>

      {tab === 'usuarios' ? (
        <section className="card">
          {usuarios.error && <ErrorCarga error={usuarios.error} reintentar={usuarios.recargar} />}
          {!usuarios.datos ? <Cargando /> : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Usuario</th><th>Rol</th><th>Sesión</th><th>Desde</th><th className="num">Acciones</th></tr></thead>
                <tbody>
                  {lista.map((u) => {
                    const esYo = u.id_usuario === yo.id_usuario;
                    return (
                      <tr key={u.id_usuario} className={u.activo ? '' : 'inactivo'}>
                        <td>
                          <strong>{u.nombre}</strong> {esYo && <Badge tono="info">Tú</Badge>}
                          {u.debe_cambiar_password && <Badge tono="warn">Contraseña temporal</Badge>}
                          <small className="block">{u.correo}{u.empresas ? ` · ${u.empresas}` : ''}</small>
                        </td>
                        <td>{ROLES[u.rol]}</td>
                        <td>
                          {!u.activo ? <Badge tono="danger">Desactivada</Badge>
                            : u.id_sesion ? <><span className="dot on" />Conectado<small className="block">activo {hace(u.ultima_actividad)}</small></>
                            : <><span className="dot" />Sin sesión<small className="block">{u.ultimo_acceso ? `último acceso ${fechaHora(u.ultimo_acceso)}` : 'nunca ha entrado'}</small></>}
                        </td>
                        <td>{u.id_sesion ? <>{u.ip}<small className="block">{navegador(u.navegador)}</small></> : '—'}</td>
                        <td className="num nowrap">
                          <button className="icon-btn" title="Editar rol y empresas" aria-label={`Editar ${u.nombre}`} onClick={() => setForm(u)}><Pencil /></button>
                          {!esYo && <button className="icon-btn" title="Restablecer contraseña" aria-label={`Restablecer contraseña de ${u.nombre}`} onClick={() => restablecer(u)}><KeyRound /></button>}
                          {u.id_sesion && u.id_sesion !== infoSesion?.id_sesion && (
                            <button className="icon-btn" title="Cerrar su sesión" aria-label={`Cerrar sesión de ${u.nombre}`}
                              onClick={() => hacer(() => api.cerrarSesionDe(u.id_sesion), 'Sesión cerrada')}><LogOut /></button>
                          )}
                          {!esYo && (
                            <button className="icon-btn" title={u.activo ? 'Desactivar cuenta' : 'Reactivar cuenta'} aria-label={u.activo ? `Desactivar a ${u.nombre}` : `Reactivar a ${u.nombre}`}
                              onClick={() => alternarActivo(u)} style={{ color: u.activo ? 'var(--rojo)' : 'var(--sello)' }}>
                              {u.activo ? <Ban /> : <CheckCircle2 />}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : (
        <section className="card">
          {!historial.datos ? <Cargando /> : (
            <div className="table-wrap">
              <table className="compact">
                <thead><tr><th>Usuario</th><th>Inicio</th><th>Fin</th><th className="num">Duración</th><th>Desde</th><th>Estado</th></tr></thead>
                <tbody>
                  {historial.datos.map((s) => {
                    const fin = s.cerrada_en ?? (s.activa ? null : s.ultima_actividad);
                    const min = Math.max(0, Math.round(((fin ? new Date(fin) : new Date()) - new Date(s.creada_en)) / 60000));
                    const [texto, tono] = s.activa ? ['Activa', 'ok'] : (MOTIVOS[s.motivo_cierre] ?? ['Cerrada', 'muted']);
                    return (
                      <tr key={s.id_sesion}>
                        <td>{s.correo}</td>
                        <td className="nowrap">{fechaHora(s.creada_en)}</td>
                        <td className="nowrap">{s.activa ? '—' : fechaHora(s.cerrada_en)}</td>
                        <td className="num">{min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`}</td>
                        <td>{s.ip}<small className="block">{navegador(s.navegador)}</small></td>
                        <td><Badge tono={tono}>{texto}</Badge></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <p className="sub" style={{ fontSize: '0.84rem', display: 'flex', gap: 6, alignItems: 'center' }}>
        <ShieldCheck size={15} /> Al cambiar el rol o las empresas de alguien, su sesión se cierra para que entre con los permisos nuevos.
      </p>

      {form && (
        <FormUsuario usuario={form === 'nuevo' ? null : form} onCerrar={() => setForm(null)}
          onGuardado={(r, mensaje) => { setForm(null); avisar(mensaje); usuarios.recargar(); if (r?.password_temporal) setTemporal(r); }} />
      )}
      {temporal && <ContrasenaTemporal datos={temporal} onCerrar={() => setTemporal(null)} />}
    </>
  );
}
