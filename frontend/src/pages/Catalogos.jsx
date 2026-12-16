import { useEffect, useState } from 'react';
import { api } from '../services/api.js';
import { useCarga } from '../hooks.js';
import { useAuth } from '../context/AuthContext.jsx';
import Badge from '../components/Badge.jsx';
import { dinero } from '../utils.js';
import { Plus } from 'lucide-react';
import { useAviso } from '../components/UI.jsx';

/*
 * Cada pestaña define: cómo cargar, columnas de la tabla, campos del formulario
 * y qué roles pueden dar de alta.
 */
const PESTANAS = {
  empresas: {
    titulo: 'Empresas',
    cargar: () => api.empresas(),
    crear: api.crearEmpresa,
    roles: ['SUPER_ADMIN'],
    columnas: [['Nombre comercial', (r) => <strong>{r.nombre_comercial}</strong>], ['Razón social', (r) => r.razon_social],
      ['RFC', (r) => <span className="mono">{r.rfc}</span>], ['Registro patronal', (r) => <span className="mono">{r.registro_patronal ?? '—'}</span>],
      ['Prima de riesgo', (r) => <span className="mono">{Number(r.prima_riesgo_trabajo).toFixed(5)} %</span>], ['Empleados', (r) => r.total_empleados],
      ['Estado', (r) => <Badge tono={r.activo ? 'ok' : 'muted'}>{r.activo ? 'ACTIVA' : 'INACTIVA'}</Badge>]],
    campos: [['rfc', 'RFC', { maxLength: 13, placeholder: '12 caracteres (moral) o 13 (física)' }], ['razon_social', 'Razón social'], ['nombre_comercial', 'Nombre comercial'],
      ['registro_patronal', 'Registro patronal IMSS', { maxLength: 11, placeholder: '11 caracteres', opcional: true }], ['codigo_postal', 'Código postal fiscal', { maxLength: 5, placeholder: '5 dígitos', opcional: true }],
      ['prima_riesgo_trabajo', 'Prima de riesgo de trabajo (%)', { type: 'number', step: '0.00001', min: '0.5', max: '15', placeholder: '0.54355 si es nueva (clase I)', opcional: true }]],
  },
  sucursales: {
    titulo: 'Sucursales',
    cargar: () => api.sucursales(),
    crear: api.crearSucursal,
    roles: ['SUPER_ADMIN', 'CONTADOR', 'ADMIN_EMPRESA'],
    columnas: [['Sucursal', (r) => <strong>{r.nombre}</strong>], ['Empresa', (r) => r.empresa], ['Dirección', (r) => r.direccion]],
    campos: [['id_empresa', 'Empresa', { tipo: 'empresa' }], ['nombre', 'Nombre'], ['direccion', 'Dirección']],
  },
  departamentos: {
    titulo: 'Departamentos',
    cargar: () => api.departamentos(),
    crear: api.crearDepartamento,
    roles: ['SUPER_ADMIN', 'CONTADOR', 'ADMIN_EMPRESA'],
    columnas: [['Departamento', (r) => <strong>{r.nombre}</strong>], ['Empresa', (r) => r.empresa], ['Puestos', (r) => r.total_puestos]],
    campos: [['id_empresa', 'Empresa', { tipo: 'empresa' }], ['nombre', 'Nombre']],
  },
  puestos: {
    titulo: 'Puestos',
    cargar: () => api.puestos(),
    crear: api.crearPuesto,
    roles: ['SUPER_ADMIN', 'CONTADOR', 'ADMIN_EMPRESA'],
    columnas: [['Puesto', (r) => <strong>{r.titulo_puesto}</strong>], ['Departamento', (r) => r.departamento], ['Empresa', (r) => r.empresa],
      ['Salario base mensual', (r) => dinero(r.salario_base_mensual)]],
    campos: [['id_departamento', 'Departamento', { tipo: 'departamento' }], ['titulo_puesto', 'Título del puesto'],
      ['salario_base_mensual', 'Salario base mensual', { type: 'number', step: '0.01', min: '1' }]],
  },
  conceptos: {
    titulo: 'Conceptos de nómina',
    cargar: () => api.conceptos(),
    crear: api.crearConcepto,
    roles: ['SUPER_ADMIN', 'CONTADOR'],
    columnas: [['Código', (r) => <span className="mono">{r.codigo}</span>], ['Concepto', (r) => r.nombre],
      ['Tipo', (r) => <Badge tono={r.tipo === 'PERCEPCION' ? 'ok' : 'muted'}>{r.tipo}</Badge>]],
    campos: [['codigo', 'Código', { maxLength: 10, placeholder: 'P003' }], ['nombre', 'Nombre'], ['tipo', 'Tipo', { tipo: 'concepto' }]],
  },
};

function Formulario({ config, onCreado }) {
  const { empresas } = useAuth();
  const [valores, setValores] = useState({});
  const [departamentos, setDepartamentos] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    if (config.campos.some(([, , o]) => o?.tipo === 'departamento')) api.departamentos().then(setDepartamentos);
  }, [config]);

  const avisar = useAviso();
  async function guardar(e) {
    e.preventDefault();
    setError('');
    try {
      await config.crear(valores);
      avisar('Registro agregado');
      setValores({});
      onCreado();
    } catch (err) { setError(err.message); }
  }

  const control = ([name, , opts = {}]) => {
    const props = { name, value: valores[name] ?? '', required: !opts.opcional, onChange: (e) => setValores({ ...valores, [name]: e.target.value }) };
    if (opts.tipo === 'empresa') return (
      <select {...props}><option value="">Selecciona…</option>{empresas.map((x) => <option key={x.id_empresa} value={x.id_empresa}>{x.nombre_comercial}</option>)}</select>);
    if (opts.tipo === 'departamento') return (
      <select {...props}><option value="">Selecciona…</option>{departamentos.map((d) => <option key={d.id_departamento} value={d.id_departamento}>{d.nombre} · {d.empresa}</option>)}</select>);
    if (opts.tipo === 'concepto') return (
      <select {...props}><option value="">Selecciona…</option><option value="PERCEPCION">Percepción</option><option value="DEDUCCION">Deducción</option></select>);
    const { tipo, opcional, ...resto } = opts;
    return <input {...props} {...resto} />;
  };

  return (
    <form onSubmit={guardar} className="catalogo-form">
      <div className="form-grid">
        {config.campos.map((c) => <label key={c[0]} className="field"><span>{c[1]}</span>{control(c)}</label>)}
      </div>
      {error && <div className="alert-box top">{error}</div>}
      <div className="actions inline"><button className="btn primary"><Plus /> Agregar</button></div>
    </form>
  );
}

export default function Catalogos() {
  const { puede } = useAuth();
  const [tab, setTab] = useState('empresas');
  const config = PESTANAS[tab];
  const { datos, error, recargar } = useCarga(config.cargar, [tab]);

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Catálogos</h1>
          <p className="sub">Estructura de cada empresa cliente: sucursales, departamentos, puestos y conceptos de nómina</p>
        </div>
      </header>
      <div className="tabs big">
        {Object.entries(PESTANAS).map(([k, v]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{v.titulo}</button>
        ))}
      </div>
      <section className="card">
        {puede(...config.roles) && <Formulario key={tab} config={config} onCreado={recargar} />}
        {error && <div className="alert-box">{error}</div>}
        <div className="table-wrap">
          <table className="compact">
            <thead><tr>{config.columnas.map(([t]) => <th key={t}>{t}</th>)}</tr></thead>
            <tbody>
              {datos?.map((r, i) => <tr key={i}>{config.columnas.map(([t, fn]) => <td key={t}>{fn(r)}</td>)}</tr>)}
              {datos?.length === 0 && <tr><td colSpan={config.columnas.length} className="empty">Sin registros.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
