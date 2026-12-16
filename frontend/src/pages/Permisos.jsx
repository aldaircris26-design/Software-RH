import { useEffect, useState } from 'react';
import { CalendarClock } from 'lucide-react';
import { api } from '../services/api.js';
import { useCarga } from '../hooks.js';
import { useAuth } from '../context/AuthContext.jsx';
import SelectEmpresa from '../components/SelectEmpresa.jsx';
import { Vacio } from '../components/UI.jsx';
import { FormSolicitud, ResolverSolicitud, TarjetaSolicitud } from '../components/Solicitudes.jsx';
import { nombreCompleto } from '../utils.js';

export default function Permisos() {
  const { usuario, puede } = useAuth();
  const esStaff = puede('SUPER_ADMIN'); // bandeja completa: solo Dirección
  const [estado, setEstado] = useState(esStaff ? 'PENDIENTE' : '');
  const { datos: solicitudes, error, recargar } = useCarga(() => api.permisos({ estado }), [estado]);

  const [idEmpresa, setIdEmpresa] = useState('');
  const [idEmpleado, setIdEmpleado] = useState(esStaff ? '' : usuario.id_empleado);
  const [empleados, setEmpleados] = useState([]);
  const [saldo, setSaldo] = useState(null);
  const [resolviendo, setResolviendo] = useState(null);

  useEffect(() => {
    if (!esStaff || !idEmpresa) { setEmpleados([]); return; }
    api.empleados({ id_empresa: idEmpresa, estatus: 'ACTIVO' }).then(setEmpleados);
  }, [idEmpresa, esStaff]);

  const cargarSaldo = () => {
    if (!idEmpleado) { setSaldo(null); return; }
    api.saldoVacaciones(idEmpleado).then(setSaldo).catch(() => setSaldo(null));
  };
  useEffect(cargarSaldo, [idEmpleado]); // eslint-disable-line react-hooks/exhaustive-deps

  const encabezado = esStaff && (
    <>
      <label className="field"><span>Empresa</span>
        <SelectEmpresa value={idEmpresa} onChange={(e) => { setIdEmpresa(e.target.value); setIdEmpleado(''); }} todas="Selecciona…" />
      </label>
      <label className="field"><span>Empleado</span>
        <select value={idEmpleado} onChange={(e) => setIdEmpleado(e.target.value)} disabled={!idEmpresa}>
          <option value="">{idEmpresa ? 'Selecciona…' : 'Primero elige empresa'}</option>
          {empleados.map((e) => <option key={e.id_empleado} value={e.id_empleado}>{e.numero_empleado} · {nombreCompleto(e)}</option>)}
        </select>
      </label>
    </>
  );

  return (
    <>
      <header className="page-head">
        <div>
          <h1>{esStaff ? 'Permisos e incapacidades' : 'Mis permisos'}</h1>
          <p className="sub">{esStaff ? 'Bandeja de aprobación con pre-evaluación automática' : 'Solicita vacaciones, incapacidades o permisos y revisa su estado'}</p>
        </div>
      </header>

      <FormSolicitud idEmpleado={idEmpleado} saldo={saldo} encabezado={encabezado}
        titulo={esStaff ? 'Registrar solicitud' : 'Nueva solicitud'} onEnviada={() => { recargar(); cargarSaldo(); }} />

      <section className="card">
        <div className="filters">
          <select value={estado} onChange={(e) => setEstado(e.target.value)} aria-label="Estado">
            <option value="">Todas</option>
            <option value="PENDIENTE">Pendientes</option>
            <option value="APROBADO">Aprobadas</option>
            <option value="RECHAZADO">Rechazadas</option>
            <option value="CANCELADO">Canceladas</option>
          </select>
        </div>
        {error && <div className="alert-box">{error.message ?? String(error)}</div>}
        <div className="solicitudes">
          {solicitudes?.map((p) => (
            <TarjetaSolicitud key={p.id_solicitud} p={p} verEmpleado={esStaff} verEvaluacion={esStaff}
              puedeResolver={esStaff} onResolver={(sol, decision) => setResolviendo({ sol, decision })}
              puedeCancelar={p.id_empleado === usuario.id_empleado} onCancelada={() => { recargar(); cargarSaldo(); }} />
          ))}
          {solicitudes?.length === 0 && <Vacio icono={CalendarClock} titulo={estado === 'PENDIENTE' ? 'No hay solicitudes por aprobar' : 'No hay solicitudes'} />}
        </div>
      </section>

      {resolviendo && (
        <ResolverSolicitud solicitud={resolviendo.sol} decision={resolviendo.decision}
          onCerrar={() => setResolviendo(null)} onHecho={() => { setResolviendo(null); recargar(); cargarSaldo(); }} />
      )}
    </>
  );
}
