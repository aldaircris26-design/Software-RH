import { ArrowLeft } from 'lucide-react';
import { Sparkles, Upload, Loader2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../services/api.js';

const hoy = new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD

const INICIAL = {
  id_empresa: '', id_sucursal: '', id_puesto: '', numero_empleado: '',
  nombres: '', primer_apellido: '', segundo_apellido: '',
  curp: '', rfc: '', nss: '', correo_institucional: '', codigo_postal: '', fecha_ingreso: hoy,
  tipo_contrato: 'INDETERMINADO', fecha_fin: '', salario_diario: '', salario_diario_integrado: '',
};

// Validaciones en el navegador (el backend vuelve a validar)
const REGLAS = {
  curp: [/^[A-Z]{4}\d{6}[HM][A-Z]{5}[A-Z0-9]\d$/, '18 caracteres, formato de CURP'],
  rfc: [/^[A-ZÑ&]{4}\d{6}[A-Z0-9]{3}$/, '13 caracteres (persona física)'],
  nss: [/^\d{11}$/, '11 dígitos'],
};

function Campo({ label, error, hint, children }) {
  return (
    <label className={`field ${error ? 'has-error' : ''}`}>
      <span>{label}</span>
      {children}
      {(error || hint) && <small>{error || hint}</small>}
    </label>
  );
}

export default function EmpleadoNuevo() {
  const navigate = useNavigate();
  const [f, setF] = useState(INICIAL);
  const [empresas, setEmpresas] = useState([]);
  const [sucursales, setSucursales] = useState([]);
  const [puestos, setPuestos] = useState([]);
  const [tocado, setTocado] = useState({});
  const [enviando, setEnviando] = useState(false);
  const [errorServidor, setErrorServidor] = useState(null);
  const [lectura, setLectura] = useState(null); // resultado de la IA
  const [leyendo, setLeyendo] = useState(false);

  useEffect(() => { api.empresas().then(setEmpresas); }, []);

  // Selects encadenados: al cambiar la empresa se recargan sucursales y puestos
  useEffect(() => {
    if (!f.id_empresa) { setSucursales([]); setPuestos([]); return; }
    api.sucursales(f.id_empresa).then(setSucursales);
    api.puestos(f.id_empresa).then(setPuestos);
  }, [f.id_empresa]);

  const set = (campo, valor) => setF((prev) => ({ ...prev, [campo]: valor }));

  const cambiar = (e) => {
    const { name, value } = e.target;
    const mayus = ['curp', 'rfc'].includes(name) ? value.toUpperCase() : value;
    if (name === 'id_empresa') {
      setF((p) => ({ ...p, id_empresa: value, id_sucursal: '', id_puesto: '' }));
    } else {
      set(name, mayus);
    }
  };

  const puestoSel = puestos.find((p) => String(p.id_puesto) === String(f.id_puesto));

  // Sugerencia: salario diario = base mensual / 30
  useEffect(() => {
    if (puestoSel && !f.salario_diario) {
      set('salario_diario', (puestoSel.salario_base_mensual / 30).toFixed(2));
    }
  }, [puestoSel]); // eslint-disable-line react-hooks/exhaustive-deps

  const errores = useMemo(() => {
    const e = {};
    for (const [campo, [regex, msg]] of Object.entries(REGLAS)) {
      if (!regex.test(f[campo])) e[campo] = msg;
    }
    for (const campo of ['id_empresa', 'id_puesto', 'numero_empleado', 'nombres', 'primer_apellido', 'fecha_ingreso']) {
      if (!f[campo]) e[campo] = 'Obligatorio';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.correo_institucional)) e.correo_institucional = 'Correo inválido';
    if (!(Number(f.salario_diario) > 0)) e.salario_diario = 'Mayor a 0';
    if (!f.salario_diario_integrado || Number(f.salario_diario_integrado) < Number(f.salario_diario)) {
      e.salario_diario_integrado = 'Debe ser mayor o igual al salario diario';
    }
    if (f.tipo_contrato !== 'INDETERMINADO') {
      if (!f.fecha_fin) e.fecha_fin = 'Obligatoria para este tipo de contrato';
      else if (f.fecha_fin < f.fecha_ingreso) e.fecha_fin = 'No puede ser antes del ingreso';
    }
    return e;
  }, [f]);

  const err = (campo) => (tocado[campo] || tocado.__submit) && errores[campo];
  const blur = (e) => setTocado((t) => ({ ...t, [e.target.name]: true }));

  // Sube un documento (CURP, constancia fiscal, NSS…) y prellena el formulario
  async function leerDocumento(e) {
    const archivo = e.target.files?.[0];
    e.target.value = '';
    if (!archivo) return;
    setLeyendo(true);
    setLectura(null);
    try {
      const r = await api.extraerDocumento(archivo);
      const encontrados = Object.entries(r.datos).filter(([k, v]) => v && k in INICIAL);
      setF((prev) => ({ ...prev, ...Object.fromEntries(encontrados) }));
      setLectura({ ...r, archivo: archivo.name, campos: encontrados.map(([k]) => k) });
    } catch (err) {
      setLectura({ error: err.message, archivo: archivo.name });
    } finally {
      setLeyendo(false);
    }
  }

  const prellenado = (campo) => lectura?.campos?.includes(campo);

  async function guardar(e) {
    e.preventDefault();
    setTocado((t) => ({ ...t, __submit: true }));
    if (Object.keys(errores).length) return;

    setEnviando(true);
    setErrorServidor(null);
    try {
      const nuevo = await api.crearEmpleado({
        id_empresa: Number(f.id_empresa),
        id_sucursal: f.id_sucursal ? Number(f.id_sucursal) : null,
        id_puesto: Number(f.id_puesto),
        numero_empleado: f.numero_empleado,
        nombres: f.nombres, primer_apellido: f.primer_apellido, segundo_apellido: f.segundo_apellido,
        curp: f.curp, rfc: f.rfc, nss: f.nss,
        correo_institucional: f.correo_institucional, fecha_ingreso: f.fecha_ingreso, codigo_postal: f.codigo_postal || null,
        contrato: {
          tipo_contrato: f.tipo_contrato,
          fecha_fin: f.tipo_contrato === 'INDETERMINADO' ? null : f.fecha_fin,
          salario_diario: Number(f.salario_diario),
          salario_diario_integrado: Number(f.salario_diario_integrado),
        },
      });
      navigate(`/empleados/${nuevo.id_empleado}`, { state: { creado: true } });
    } catch (ex) {
      setErrorServidor(ex.message);
    } finally {
      setEnviando(false);
    }
  }

  const input = (name, props = {}) => (
    <input name={name} value={f[name]} onChange={cambiar} onBlur={blur} {...props}
           className={[props.className, prellenado(name) ? 'prefilled' : ''].filter(Boolean).join(' ')} />
  );

  return (
    <>
      <Link to="/empleados" className="back"><ArrowLeft aria-hidden="true" /> Empleados</Link>
      <header className="page-head">
        <div>
          <h1>Registrar empleado</h1>
          <p className="sub">El alta crea al empleado y su contrato en una sola operación.</p>
        </div>
      </header>

      {errorServidor && <div className="alert-box">{errorServidor}</div>}

      <section className="card doc-upload">
        <div>
          <h2><Sparkles /> Llenar desde un documento</h2>
          <p className="sub">Sube la CURP, la Constancia de Situación Fiscal, la constancia de NSS o un formato de alta (PDF o imagen).
            Los datos se prellenan y tú los revisas antes de guardar. El archivo no se guarda en el servidor.</p>
        </div>
        <label className={`btn ${leyendo ? '' : 'primary'} upload`}>
          {leyendo ? <><Loader2 className="spin" /> Leyendo documento…</> : <><Upload /> Subir documento</>}
          <input type="file" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={leerDocumento} disabled={leyendo} hidden />
        </label>
        {lectura?.error && <div className="alert-box wide">{lectura.archivo}: {lectura.error}</div>}
        {lectura && !lectura.error && (
          <div className="ok-box wide">
            <strong>{lectura.campos.length} campo(s) prellenado(s)</strong> desde {lectura.archivo}
            {' '}({lectura.metodo === 'ia' ? 'leído con IA' : 'leído por reglas, sin IA'}).
            {lectura.datos.fecha_nacimiento && <> Según la CURP: {lectura.datos.sexo}, nacido(a) el {lectura.datos.fecha_nacimiento}.</>}
            {lectura.advertencias.length > 0 && <ul>{lectura.advertencias.map((a) => <li key={a}>{a}</li>)}</ul>}
          </div>
        )}
      </section>

      <form onSubmit={guardar} noValidate>
        <section className="card">
          <h2>1 · Empresa y puesto</h2>
          <div className="form-grid">
            <Campo label="Empresa *" error={err('id_empresa')}>
              <select name="id_empresa" value={f.id_empresa} onChange={cambiar} onBlur={blur}>
                <option value="">Selecciona…</option>
                {empresas.map((e) => <option key={e.id_empresa} value={e.id_empresa}>{e.nombre_comercial}</option>)}
              </select>
            </Campo>
            <Campo label="Sucursal">
              <select name="id_sucursal" value={f.id_sucursal} onChange={cambiar} disabled={!f.id_empresa}>
                <option value="">{f.id_empresa ? 'Sin sucursal' : 'Primero elige empresa'}</option>
                {sucursales.map((s) => <option key={s.id_sucursal} value={s.id_sucursal}>{s.nombre}</option>)}
              </select>
            </Campo>
            <Campo label="Puesto *" error={err('id_puesto')}
                   hint={puestoSel && `${puestoSel.departamento} · base mensual $${puestoSel.salario_base_mensual.toLocaleString('es-MX')}`}>
              <select name="id_puesto" value={f.id_puesto} onChange={cambiar} onBlur={blur} disabled={!f.id_empresa}>
                <option value="">{f.id_empresa ? 'Selecciona…' : 'Primero elige empresa'}</option>
                {puestos.map((p) => <option key={p.id_puesto} value={p.id_puesto}>{p.titulo_puesto}</option>)}
              </select>
            </Campo>
            <Campo label="No. de empleado *" error={err('numero_empleado')} hint="Único dentro de la empresa">
              {input('numero_empleado', { placeholder: 'EMP-003' })}
            </Campo>
          </div>
        </section>

        <section className="card">
          <h2>2 · Datos personales</h2>
          <div className="form-grid">
            <Campo label="Nombre(s) *" error={err('nombres')}>{input('nombres')}</Campo>
            <Campo label="Primer apellido *" error={err('primer_apellido')}>{input('primer_apellido')}</Campo>
            <Campo label="Segundo apellido">{input('segundo_apellido')}</Campo>
            <Campo label="CURP *" error={err('curp')}>{input('curp', { maxLength: 18, className: 'mono' })}</Campo>
            <Campo label="RFC *" error={err('rfc')}>{input('rfc', { maxLength: 13, className: 'mono' })}</Campo>
            <Campo label="NSS *" error={err('nss')}>{input('nss', { maxLength: 11, inputMode: 'numeric', className: 'mono' })}</Campo>
            <Campo label="Correo institucional *" error={err('correo_institucional')}>
              {input('correo_institucional', { type: 'email' })}
            </Campo>
            <Campo label="Código postal (domicilio fiscal)" hint="Lo pide el CFDI de nómina">
              {input('codigo_postal', { maxLength: 5, inputMode: 'numeric', className: 'mono' })}
            </Campo>
            <Campo label="Fecha de ingreso *" error={err('fecha_ingreso')} hint="Alta en IMSS: máximo 5 días hábiles">
              {input('fecha_ingreso', { type: 'date' })}
            </Campo>
          </div>
        </section>

        <section className="card">
          <h2>3 · Contrato</h2>
          <div className="form-grid">
            <Campo label="Tipo de contrato *">
              <select name="tipo_contrato" value={f.tipo_contrato} onChange={cambiar}>
                <option value="INDETERMINADO">Indeterminado</option>
                <option value="DETERMINADO">Determinado</option>
                <option value="PRUEBA">Periodo de prueba</option>
              </select>
            </Campo>
            {f.tipo_contrato !== 'INDETERMINADO' && (
              <Campo label="Fecha de fin *" error={err('fecha_fin')}>{input('fecha_fin', { type: 'date' })}</Campo>
            )}
            <Campo label="Salario diario *" error={err('salario_diario')} hint="Sugerido: base mensual ÷ 30">
              {input('salario_diario', { type: 'number', step: '0.01', min: '0' })}
            </Campo>
            <Campo label="Salario diario integrado *" error={err('salario_diario_integrado')}>
              {input('salario_diario_integrado', { type: 'number', step: '0.01', min: '0' })}
            </Campo>
          </div>
        </section>

        <div className="actions">
          <Link to="/empleados" className="btn">Cancelar</Link>
          <button type="submit" className="btn primary" disabled={enviando}>
            {enviando ? 'Guardando…' : 'Registrar empleado'}
          </button>
        </div>
      </form>
    </>
  );
}
