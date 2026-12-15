import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Download, FileSpreadsheet, Upload, XCircle } from 'lucide-react';
import { api } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Girando, useAviso } from '../components/UI.jsx';

const TIPOS = {
  empleados: {
    titulo: 'Empleados con contrato',
    texto: 'Una fila por empleado: datos personales, puesto, sucursal y salario. El salario diario integrado se calcula solo si lo dejas vacío.',
    despues: ['/empleados', 'Ver empleados'],
  },
  productos: {
    titulo: 'Productos y existencias',
    texto: 'Una fila por producto. Si el SKU ya existe se actualizan sus datos; la existencia inicial entra al almacén como una entrada con responsable.',
    despues: ['/inventario', 'Ver inventario'],
  },
};

export default function Importar() {
  const { empresas } = useAuth();
  const aviso = useAviso();
  const archivoRef = useRef(null);
  const [tipo, setTipo] = useState('empleados');
  const [idEmpresa, setIdEmpresa] = useState(empresas.length === 1 ? String(empresas[0].id_empresa) : '');
  const [archivo, setArchivo] = useState(null);
  const [revision, setRevision] = useState(null);
  const [ocupado, setOcupado] = useState('');
  const [guardado, setGuardado] = useState(null);

  function reiniciar(cambios = {}) {
    setRevision(null); setGuardado(null);
    if ('archivo' in cambios) setArchivo(cambios.archivo);
  }

  async function revisar(a = archivo) {
    if (!a || !idEmpresa) return;
    setOcupado('revisar'); setGuardado(null);
    try { setRevision(await api.importarExcel(tipo, idEmpresa, a, false)); } catch (e) { aviso(e.message, 'error'); setRevision(null); } finally { setOcupado(''); }
  }

  async function confirmar() {
    setOcupado('guardar');
    try {
      const r = await api.importarExcel(tipo, idEmpresa, archivo, true);
      setGuardado(r); setRevision(null); setArchivo(null);
      if (archivoRef.current) archivoRef.current.value = '';
      aviso(`${r.guardadas} registro(s) guardado(s)`);
    } catch (e) { aviso(e.message, 'error'); } finally { setOcupado(''); }
  }

  const t = TIPOS[tipo];
  return (
    <>
      <header className="page-head">
        <div>
          <h1>Carga desde Excel</h1>
          <p className="sub">Da de alta muchos registros de una vez: descarga la plantilla, llénala y súbela. Antes de guardar ves qué filas tienen errores.</p>
        </div>
      </header>

      <div className="tipos-carga">
        {Object.entries(TIPOS).map(([k, v]) => (
          <button key={k} className={`tipo-carga ${tipo === k ? 'activo' : ''}`} onClick={() => { setTipo(k); reiniciar({ archivo: null }); if (archivoRef.current) archivoRef.current.value = ''; }}>
            <FileSpreadsheet aria-hidden="true" />
            <span><strong>{v.titulo}</strong><small className="block">{v.texto}</small></span>
          </button>
        ))}
      </div>

      <section className="card">
        <h2>{t.titulo}</h2>
        <ol className="pasos-carga">
          <li>
            <span>Descarga la plantilla y llénala a partir de la fila 3.</span>
            <button className="btn small" disabled={ocupado === 'plantilla'} onClick={async () => {
              setOcupado('plantilla');
              try { await api.plantillaExcel(tipo); } catch (e) { aviso(e.message, 'error'); } finally { setOcupado(''); }
            }}>{ocupado === 'plantilla' ? <Girando /> : <Download />} Plantilla</button>
          </li>
          <li>
            <span>Elige la empresa a la que pertenecen los registros.</span>
            <select value={idEmpresa} onChange={(e) => { setIdEmpresa(e.target.value); reiniciar(); }} aria-label="Empresa">
              <option value="">Selecciona…</option>
              {empresas.map((e) => <option key={e.id_empresa} value={e.id_empresa}>{e.nombre_comercial}</option>)}
            </select>
          </li>
          <li>
            <span>Sube el archivo (.xlsx, máximo 5 MB).</span>
            <label className={`btn small ${!idEmpresa ? 'deshabilitado' : ''}`}>
              {ocupado === 'revisar' ? <Girando /> : <Upload />} {archivo ? archivo.name : 'Elegir archivo'}
              <input ref={archivoRef} type="file" accept=".xlsx" hidden disabled={!idEmpresa}
                onChange={(e) => { const a = e.target.files?.[0] ?? null; reiniciar({ archivo: a }); if (a) revisar(a); }} />
            </label>
          </li>
        </ol>
      </section>

      {revision && (
        <section className="card">
          <div className="card-head">
            <div>
              <h2>Vista previa</h2>
              <p className="sub">{revision.total} fila(s) · {revision.validas} lista(s) para guardar · {revision.con_errores} con errores</p>
            </div>
            <div className="head-actions">
              <button className="btn small" onClick={() => revisar()} disabled={!!ocupado}>Volver a revisar</button>
              <button className="btn small primary" onClick={confirmar} disabled={!revision.validas || !!ocupado}>
                {ocupado === 'guardar' ? <Girando /> : <CheckCircle2 />} Guardar {revision.validas} fila(s)
              </button>
            </div>
          </div>
          {revision.con_errores > 0 && (
            <p className="muted" style={{ marginBottom: 12 }}>Las filas con errores no se guardan. Corrígelas en el Excel y vuelve a subirlo; las que ya se guardaron se detectan como repetidas.</p>
          )}
          <div className="table-wrap">
            <table className="compact">
              <thead><tr><th>Fila</th><th>Registro</th><th>Detalle</th><th>Estado</th></tr></thead>
              <tbody>
                {revision.filas.map((f) => (
                  <tr key={f.fila} className={f.errores.length ? 'fila-error' : ''}>
                    <td data-label="Fila" className="num">{f.fila}</td>
                    <td data-label="Registro"><strong>{f.nombre}</strong></td>
                    <td data-label="Detalle">{f.resumen}</td>
                    <td data-label="Estado">
                      {f.errores.length
                        ? <span className="estado-fila mal"><XCircle aria-hidden="true" /> {f.errores.join(' · ')}</span>
                        : <span className="estado-fila bien"><CheckCircle2 aria-hidden="true" /> Lista</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {guardado && (
        <div className="ok-box">
          Se guardaron {guardado.guardadas} de {guardado.total} fila(s).{' '}
          <Link to={t.despues[0]}>{t.despues[1]}</Link>
        </div>
      )}
    </>
  );
}
