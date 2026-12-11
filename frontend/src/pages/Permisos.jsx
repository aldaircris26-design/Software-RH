import { useEffect, useState } from 'react';
import { api } from '../services/api.js';
import { useCarga } from '../hooks.js';
import { useAuth } from '../context/AuthContext.jsx';
import Badge from '../components/Badge.jsx';
import SelectEmpresa from '../components/SelectEmpresa.jsx';
import { useAviso, useConfirmar, Vacio } from '../components/UI.jsx';
import { Check, X, Send, CalendarClock } from 'lucide-react';
import { fecha, hoyISO, nombreCompleto } from '../utils.js';

const TIPOS = { VACACIONES: 'Vacaciones', INCAPACIDAD: 'Incapacidad', PERMISO_GOCE: 'Permiso con goce', PERMISO_SIN_GOCE: 'Permiso sin goce' };
const NIVEL = { ok: 'ok', revisar: 'warn', no: 'danger' };

export default function Permisos() {
  const { usuario, puede } = useAuth();
  const avisar = useAviso();
  const confirmar = useConfirmar();
  const esEmpleado = usuario.rol === 'EMPLEADO';
  const [estado, setEstado] = useState(esEmpleado ? '' : 'PENDIENTE');
  const { datos: solicitudes, error, recargar } = useCarga(() => api.permisos({ estado }), [estado]);

  const [s, setS] = useState({ id_empresa: '', id_empleado: esEmpleado ? usuario.id_empleado : '', tipo: 'VACACIONES', fecha_inicio: hoyISO(), fecha_fin: hoyISO() });
  const [empleados, setEmpleados] = useState([]);
  const [saldo, setSaldo] = useState(null);
  const [aviso, setAviso] = useState(null);

  useEffect(() => {
    if (esEmpleado || !s.id_empresa) { setEmpleados([]); return; }
    api.empleados({ id_empresa: s.id_empresa, estatus: 'ACTIVO' }).then(setEmpleados);
  }, [s.id_empresa, esEmpleado]);

  useEffect(() => {
    if (!s.id_empleado) { setSaldo(null); return; }
    api.saldoVacaciones(s.id_empleado).then(setSaldo).catch(() => setSaldo(null));
  }, [s.id_empleado]);

  const cambiar = (e) => {
    const { name, value } = e.target;
    setS((p) => ({ ...p, [name]: value, ...(name === 'id_empresa' ? { id_empleado: '' } : {}),
      ...(name === 'fecha_inicio' && p.fecha_fin < value ? { fecha_fin: value } : {}) }));
  };

  async function solicitar(e) {
    e.preventDefault();
    setAviso(null);
    try {
      await api.crearPermiso({ ...s, id_empleado: Number(s.id_empleado) });
      setAviso(null);
      avisar('Solicitud enviada. Quedó pendiente de aprobación.');
      recargar();
    } catch (err) { setAviso({ tipo: 'error', texto: err.message }); }
  }

  async function resolver(p, decision) {
    if (decision === 'RECHAZADO' && !(await confirmar({
      titulo: 'Rechazar solicitud', accion: 'Rechazar', peligro: true,
      texto: `Se rechazará la solicitud de ${p.nombres} ${p.primer_apellido} (${TIPOS[p.tipo].toLowerCase()}, ${p.dias_habiles} día(s)).`,
    }))) return;
    try {
      await api.resolverPermiso(p.id_solicitud, decision);
      avisar(decision === 'APROBADO' ? 'Solicitud aprobada' : 'Solicitud rechazada');
      recargar();
    } catch (err) { avisar(err.message, 'error'); }
  }

  return (
    <>
      <header className="page-head">
        <div>
          <h1>{esEmpleado ? 'Mis permisos' : 'Permisos e incapacidades'}</h1>
          <p className="sub">{esEmpleado ? 'Solicita vacaciones o permisos y revisa su estado' : 'Bandeja de aprobación con pre-evaluación automática'}</p>
        </div>
      </header>

      <form className="card" onSubmit={solicitar}>
        <h2>Nueva solicitud</h2>
        <div className="form-grid">
          {!esEmpleado && (
            <>
              <label className="field"><span>Empresa</span><SelectEmpresa value={s.id_empresa} onChange={cambiar} todas="Selecciona…" required /></label>
              <label className="field"><span>Empleado</span>
                <select name="id_empleado" value={s.id_empleado} onChange={cambiar} disabled={!s.id_empresa} required>
                  <option value="">{s.id_empresa ? 'Selecciona…' : 'Primero elige empresa'}</option>
                  {empleados.map((e) => <option key={e.id_empleado} value={e.id_empleado}>{e.numero_empleado} · {nombreCompleto(e)}</option>)}
                </select>
              </label>
            </>
          )}
          <label className="field"><span>Tipo</span>
            <select name="tipo" value={s.tipo} onChange={cambiar}>{Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          </label>
          <label className="field"><span>Del</span><input type="date" name="fecha_inicio" value={s.fecha_inicio} onChange={cambiar} required /></label>
          <label className="field"><span>Al</span><input type="date" name="fecha_fin" value={s.fecha_fin} min={s.fecha_inicio} onChange={cambiar} required /></label>
        </div>
        {saldo && s.tipo === 'VACACIONES' && (
          <p className="saldo">
            Saldo de vacaciones: <strong>{saldo.disponibles} día(s) disponibles</strong> · {saldo.anios} año(s) de antigüedad,
            le corresponden {saldo.correspondientes} y ha usado {saldo.usados}.
          </p>
        )}
        {aviso && <div className={`${aviso.tipo === 'ok' ? 'ok-box' : 'alert-box'} top`}>{aviso.texto}</div>}
        <div className="actions inline"><button className="btn primary"><Send /> Enviar solicitud</button></div>
      </form>

      <section className="card">
        <div className="filters">
          <select value={estado} onChange={(e) => setEstado(e.target.value)}>
            <option value="">Todas</option>
            <option value="PENDIENTE">Pendientes</option>
            <option value="APROBADO">Aprobadas</option>
            <option value="RECHAZADO">Rechazadas</option>
          </select>
        </div>
        {error && <div className="alert-box">{error}</div>}
        <div className="solicitudes">
          {solicitudes?.map((p) => (
            <article key={p.id_solicitud} className="solicitud">
              <div className="solicitud-main">
                <div>
                  <strong>{TIPOS[p.tipo]}</strong> · {p.nombres} {p.primer_apellido}
                  <small className="block">{p.empresa} · {p.departamento}</small>
                </div>
                <div className="fechas">
                  {fecha(p.fecha_inicio)} – {fecha(p.fecha_fin)}
                  <small className="block">{p.dias_habiles} día(s) hábil(es)</small>
                </div>
                <Badge>{p.estado_aprobacion}</Badge>
              </div>
              {p.evaluacion && !esEmpleado && (
                <div className={`evaluacion ${NIVEL[p.evaluacion.nivel]}`}>
                  <strong>{p.evaluacion.titulo}</strong>
                  <ul>{p.evaluacion.motivos.map((m) => <li key={m}>{m}</li>)}</ul>
                </div>
              )}
              {p.estado_aprobacion === 'PENDIENTE' && puede('SUPER_ADMIN', 'CONTADOR', 'ADMIN_EMPRESA') && (
                <div className="actions inline">
                  <button className="btn small" onClick={() => resolver(p, 'RECHAZADO')}><X /> Rechazar</button>
                  <button className="btn small primary" onClick={() => resolver(p, 'APROBADO')}><Check /> Aprobar</button>
                </div>
              )}
            </article>
          ))}
          {solicitudes?.length === 0 && <Vacio icono={CalendarClock} titulo={estado === 'PENDIENTE' ? 'No hay solicitudes por aprobar' : 'No hay solicitudes'} />}
        </div>
      </section>
    </>
  );
}
