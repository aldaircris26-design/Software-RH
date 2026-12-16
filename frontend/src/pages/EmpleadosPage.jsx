import { Search, UserPlus, Users } from 'lucide-react';
import { Vacio, Cargando } from '../components/UI.jsx';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../services/api.js';
import { AvatarEmpleado } from '../components/Foto.jsx';
import Badge from '../components/Badge.jsx';
import { nombreCompleto, fecha, iniciales } from '../utils.js';

export default function EmpleadosPage() {
  const navigate = useNavigate();
  const [empresas, setEmpresas] = useState([]);
  const [filtros, setFiltros] = useState({ q: '', id_empresa: '', estatus: '' });
  const [empleados, setEmpleados] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api.empresas().then(setEmpresas).catch((e) => setError(e.message));
  }, []);

  // Busca 300 ms después de que el usuario deja de escribir
  useEffect(() => {
    setCargando(true);
    const t = setTimeout(() => {
      api.empleados(filtros)
        .then((data) => { setEmpleados(data); setError(''); })
        .catch((e) => setError(e.message))
        .finally(() => setCargando(false));
    }, 300);
    return () => clearTimeout(t);
  }, [filtros]);

  const cambiar = (e) => setFiltros({ ...filtros, [e.target.name]: e.target.value });
  const vencidos = empleados.filter((e) => e.contrato_vencido).length;

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Empleados</h1>
          <p className="sub">Consulta de todas las empresas cliente del despacho</p>
        </div>
        <Link to="/empleados/nuevo" className="btn primary"><UserPlus /> Registrar empleado</Link>
      </header>

      <section className="stats">
        <div className="stat"><span>Empleados</span><strong>{empleados.length}</strong></div>
        <div className="stat"><span>Empresas</span><strong>{empresas.length}</strong></div>
        <div className={`stat ${vencidos ? 'alert' : ''}`}>
          <span>Contratos vencidos</span><strong>{vencidos}</strong>
        </div>
      </section>

      <section className="card">
        <div className="filters">
          <span className="buscador"><Search aria-hidden="true" />
          <input name="q" value={filtros.q} onChange={cambiar} aria-label="Buscar empleado"
                 placeholder="Buscar por nombre, número, CURP o RFC…" /></span>
          <select name="id_empresa" value={filtros.id_empresa} onChange={cambiar}>
            <option value="">Todas las empresas</option>
            {empresas.map((e) => <option key={e.id_empresa} value={e.id_empresa}>{e.nombre_comercial}</option>)}
          </select>
          <select name="estatus" value={filtros.estatus} onChange={cambiar}>
            <option value="">Todos los estatus</option>
            {['ACTIVO', 'INACTIVO', 'LICENCIA', 'BAJA'].map((s) => <option key={s}>{s}</option>)}
          </select>
        </div>

        {error && <div className="alert-box">{error}</div>}

        {cargando && !empleados.length ? <Cargando filas={5} /> : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Empleado</th><th>No.</th><th>Empresa</th><th>Puesto</th>
                <th>Sucursal</th><th>Ingreso</th><th>Estatus</th>
              </tr>
            </thead>
            <tbody>
              {empleados.map((e) => (
                <tr key={e.id_empleado} className="clic" onClick={() => navigate(`/empleados/${e.id_empleado}`)}>
                  <td>
                    <div className="person">
                      <AvatarEmpleado id={e.id_empleado} version={e.foto_version} persona={e} />
                      <div>
                        <strong>{nombreCompleto(e)}</strong>
                        <small className="mono">{e.curp}</small>
                      </div>
                    </div>
                  </td>
                  <td className="mono">{e.numero_empleado}</td>
                  <td>{e.empresa}</td>
                  <td>{e.puesto}<small className="block">{e.departamento}</small></td>
                  <td>{e.sucursal ?? '—'}</td>
                  <td>{fecha(e.fecha_ingreso)}</td>
                  <td>
                    <Badge>{e.estatus}</Badge>
                    {e.contrato_vencido && <Badge tono="danger">Contrato vencido</Badge>}
                  </td>
                </tr>
              ))}
              {!cargando && empleados.length === 0 && (
                <tr><td colSpan="7"><Vacio icono={Users} titulo="Ningún empleado coincide">Prueba con otro nombre, CURP o quita los filtros.</Vacio></td></tr>
              )}
            </tbody>
          </table>
        </div>
        )}
      </section>
    </>
  );
}
