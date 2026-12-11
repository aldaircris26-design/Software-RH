import { useState } from 'react';
import { DatabaseBackup, Download, ShieldAlert, CheckCircle2, AlertTriangle, Clock } from 'lucide-react';
import { api } from '../services/api.js';
import { useCarga } from '../hooks.js';
import { useAviso, Cargando, ErrorCarga, Vacio, Girando } from '../components/UI.jsx';
import Badge from '../components/Badge.jsx';

const fechaHora = (iso) => new Date(iso).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' });
const tamano = (b) => (b == null ? '—' : b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(1)} KB` : `${(b / 1048576).toFixed(1)} MB`);
const diasDesde = (iso) => Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);

function EstadoUltimo({ ultimo }) {
  if (!ultimo) {
    return <p className="respaldo-estado danger"><ShieldAlert /> Todavía no hay ningún respaldo.</p>;
  }
  const dias = diasDesde(ultimo.creado_en);
  if (dias >= 7) {
    return <p className="respaldo-estado warn"><Clock /> El último respaldo correcto fue hace {dias} días. Conviene hacer uno nuevo.</p>;
  }
  return <p className="respaldo-estado ok"><CheckCircle2 /> Último respaldo correcto: {fechaHora(ultimo.creado_en)}</p>;
}

export default function Respaldos() {
  const avisar = useAviso();
  const { datos: historial, error, cargando, recargar } = useCarga(() => api.respaldos());
  const [generando, setGenerando] = useState(false);

  async function respaldar() {
    setGenerando(true);
    try {
      const { nombre, tamano: t } = await api.crearRespaldo();
      avisar(`Respaldo descargado: ${nombre} (${tamano(t)})`);
    } catch (e) {
      avisar(`No se pudo crear el respaldo: ${e.message}`, 'error');
    } finally {
      setGenerando(false);
      recargar();
    }
  }

  const ultimoOk = historial?.find((r) => r.estado === 'OK');

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Respaldos</h1>
          <p className="sub">Copia de seguridad de PostgreSQL y MongoDB en un solo archivo</p>
        </div>
      </header>

      <section className="card respaldo-hero">
        <div>
          <h2 style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 2 }}><DatabaseBackup size={20} /> Crear respaldo ahora</h2>
          <p>
            Se descarga un ZIP con todas las tablas de PostgreSQL (archivo SQL), todas las colecciones de MongoDB (JSON)
            y un LEEME con los pasos para restaurar. Las sesiones activas no se incluyen.
          </p>
          {historial && <EstadoUltimo ultimo={ultimoOk} />}
        </div>
        <button className="btn primary big" onClick={respaldar} disabled={generando}>
          {generando ? <><Girando /> Generando…</> : <><Download /> Crear y descargar respaldo</>}
        </button>
      </section>

      <div className="info-box">
        <AlertTriangle />
        <span>El respaldo contiene datos personales (CURP, RFC, NSS y salarios). Guárdalo en un lugar seguro, fuera del servidor, y no lo compartas por chat.</span>
      </div>

      <section className="card">
        <h2>Historial</h2>
        {error && <ErrorCarga error={error} reintentar={recargar} />}
        {cargando && !historial ? <Cargando /> : historial?.length === 0 ? (
          <Vacio icono={DatabaseBackup} titulo="Aún no hay respaldos">Crea el primero con el botón de arriba.</Vacio>
        ) : (
          <div className="table-wrap">
            <table className="compact">
              <thead><tr><th>Fecha</th><th>Hecho por</th><th>Archivo</th><th className="num">PostgreSQL</th><th className="num">MongoDB</th><th className="num">Tamaño</th><th className="num">Tiempo</th><th>Estado</th></tr></thead>
              <tbody>
                {historial?.map((r) => (
                  <tr key={r.id_respaldo}>
                    <td className="nowrap">{fechaHora(r.creado_en)}</td>
                    <td>{r.usuario ?? '—'}</td>
                    <td><small>{r.archivo}</small></td>
                    <td className="num">{r.estado === 'OK' ? <>{r.registros} reg.<small className="block">{r.tablas} tablas</small></> : '—'}</td>
                    <td className="num">{r.estado === 'OK' ? <>{r.documentos} doc.<small className="block">{r.colecciones} colecciones</small></> : '—'}</td>
                    <td className="num">{tamano(r.tamano_bytes)}</td>
                    <td className="num">{r.duracion_ms == null ? '—' : r.duracion_ms < 100 ? 'menos de 0.1 s' : `${(r.duracion_ms / 1000).toFixed(1)} s`}</td>
                    <td>{r.estado === 'OK' ? <Badge>OK</Badge> : <span title={r.error}><Badge>ERROR</Badge></span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="sub" style={{ fontSize: '0.84rem', marginTop: 12 }}>
          Por seguridad, los respaldos no se guardan en el servidor: el archivo solo existe en la computadora donde se descargó.
        </p>
      </section>
    </>
  );
}
