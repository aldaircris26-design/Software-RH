import { useEffect, useState } from 'react';
import { api } from '../services/api.js';
import { useCarga } from '../hooks.js';
import Badge from '../components/Badge.jsx';
import SelectEmpresa from '../components/SelectEmpresa.jsx';
import { useAviso } from '../components/UI.jsx';
import { Save } from 'lucide-react';
import { fecha, hoyISO, sumarDias, nombreCompleto } from '../utils.js';

const ESTATUS = ['ASISTENCIA', 'RETARDO', 'FALTA', 'INCAPACIDAD', 'VACACIONES', 'PERMISO_GOCE', 'PERMISO_SIN_GOCE'];
const TOLERANCIA = '09:10'; // después de esta hora se sugiere RETARDO

const registroVacio = () => ({ id_empresa: '', id_empleado: '', fecha: hoyISO(), hora_entrada: '09:00', hora_salida: '18:00', estatus: 'ASISTENCIA' });

export default function Asistencias() {
  const [f, setF] = useState({ desde: sumarDias(hoyISO(), -30), hasta: hoyISO(), id_empresa: '', estatus: '' });
  const [vista, setVista] = useState('detalle');
  const lista = useCarga(() => api.asistencias(f), [f.desde, f.hasta, f.id_empresa, f.estatus]);
  const resumen = useCarga(() => api.resumenAsistencias(f), [f.desde, f.hasta, f.id_empresa]);

  const [r, setR] = useState(registroVacio);
  const [empleados, setEmpleados] = useState([]);
  const [aviso, setAviso] = useState(null);
  const avisar = useAviso();

  useEffect(() => {
    if (!r.id_empresa) { setEmpleados([]); return; }
    api.empleados({ id_empresa: r.id_empresa, estatus: 'ACTIVO' }).then(setEmpleados);
  }, [r.id_empresa]);

  const cambiarF = (e) => setF({ ...f, [e.target.name]: e.target.value });
  const cambiarR = (e) => {
    const { name, value } = e.target;
    const nuevo = { ...r, [name]: value, ...(name === 'id_empresa' ? { id_empleado: '' } : {}) };
    // Sugerencia automática: entrada después de la tolerancia = retardo
    if (name === 'hora_entrada' && ['ASISTENCIA', 'RETARDO'].includes(r.estatus)) {
      nuevo.estatus = value > TOLERANCIA ? 'RETARDO' : 'ASISTENCIA';
    }
    setR(nuevo);
  };

  const conHorario = ['ASISTENCIA', 'RETARDO'].includes(r.estatus);

  async function guardar(e) {
    e.preventDefault();
    setAviso(null);
    try {
      const fila = await api.guardarAsistencia({ ...r, id_empleado: Number(r.id_empleado) });
      avisar(fila.retardo_automatico ? `Se registró como RETARDO: entró ${fila.retardo_automatico.minutos} min después de su horario (${fila.retardo_automatico.horario})` : fila.actualizado ? 'Se corrigió el registro existente de ese día' : 'Asistencia registrada');
      lista.recargar();
      resumen.recargar();
    } catch (err) {
      setAviso({ tipo: 'error', texto: err.message });
    }
  }

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Asistencias</h1>
          <p className="sub">Registro electrónico de entrada y salida (obligatorio desde enero de 2027)</p>
        </div>
      </header>

      <form className="card" onSubmit={guardar}>
        <h2>Registrar asistencia</h2>
        <div className="form-grid">
          <label className="field"><span>Empresa</span>
            <SelectEmpresa name="id_empresa" value={r.id_empresa} onChange={cambiarR} todas="Selecciona…" required />
          </label>
          <label className="field"><span>Empleado</span>
            <select name="id_empleado" value={r.id_empleado} onChange={cambiarR} disabled={!r.id_empresa} required>
              <option value="">{r.id_empresa ? 'Selecciona…' : 'Primero elige empresa'}</option>
              {empleados.map((e) => <option key={e.id_empleado} value={e.id_empleado}>{e.numero_empleado} · {nombreCompleto(e)}</option>)}
            </select>
          </label>
          <label className="field"><span>Fecha</span><input type="date" name="fecha" value={r.fecha} onChange={cambiarR} max={hoyISO()} required /></label>
          <label className="field"><span>Estatus</span>
            <select name="estatus" value={r.estatus} onChange={cambiarR}>{ESTATUS.map((s) => <option key={s}>{s}</option>)}</select>
          </label>
          {conHorario && (
            <>
              <label className="field"><span>Entrada</span><input type="time" name="hora_entrada" value={r.hora_entrada} onChange={cambiarR} required />
                <small>Tolerancia hasta las {TOLERANCIA}</small></label>
              <label className="field"><span>Salida</span><input type="time" name="hora_salida" value={r.hora_salida} onChange={cambiarR} /></label>
            </>
          )}
        </div>
        {aviso && <div className={`${aviso.tipo === 'ok' ? 'ok-box' : 'alert-box'} top`}>{aviso.texto}</div>}
        <div className="actions inline"><button className="btn primary"><Save /> Guardar asistencia</button></div>
      </form>

      <section className="card">
        <div className="filters">
          <label className="inline-field">Del <input type="date" name="desde" value={f.desde} onChange={cambiarF} /></label>
          <label className="inline-field">al <input type="date" name="hasta" value={f.hasta} onChange={cambiarF} /></label>
          <SelectEmpresa value={f.id_empresa} onChange={cambiarF} />
          {vista === 'detalle' && (
            <select name="estatus" value={f.estatus} onChange={cambiarF}>
              <option value="">Todos los estatus</option>
              {ESTATUS.map((s) => <option key={s}>{s}</option>)}
            </select>
          )}
          <div className="tabs">
            <button type="button" className={vista === 'detalle' ? 'on' : ''} onClick={() => setVista('detalle')}>Detalle</button>
            <button type="button" className={vista === 'resumen' ? 'on' : ''} onClick={() => setVista('resumen')}>Resumen por empleado</button>
          </div>
        </div>

        {vista === 'detalle' ? (
          <div className="table-wrap">
            {lista.error && <div className="alert-box">{lista.error}</div>}
            <table className="compact">
              <thead><tr><th>Fecha</th><th>Empleado</th><th>Empresa</th><th>Entrada</th><th>Salida</th><th className="num">Horas</th><th>Estatus</th><th>Origen</th></tr></thead>
              <tbody>
                {lista.datos?.map((a) => (
                  <tr key={a.id_asistencia}>
                    <td>{fecha(a.fecha)}</td>
                    <td>{nombreCompleto(a)}</td>
                    <td>{a.empresa}</td>
                    <td className="mono">{a.hora_entrada?.slice(0, 5) ?? '—'}</td>
                    <td className="mono">{a.hora_salida?.slice(0, 5) ?? '—'}</td>
                    <td className="num">{a.horas ?? '—'}</td>
                    <td><Badge>{a.estatus}</Badge></td>
                    <td><small>{a.origen}</small></td>
                  </tr>
                ))}
                {lista.datos?.length === 0 && <tr><td colSpan="8" className="empty">Sin registros en ese rango.</td></tr>}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="compact">
              <thead><tr><th>Empleado</th><th>Empresa</th><th className="num">Asistencias</th><th className="num">Retardos</th><th className="num">Faltas</th><th className="num">Justificadas</th><th className="num">Horas</th></tr></thead>
              <tbody>
                {resumen.datos?.map((x) => (
                  <tr key={x.id_empleado}>
                    <td>{x.nombres} {x.primer_apellido}</td>
                    <td>{x.empresa}</td>
                    <td className="num">{x.asistencias}</td>
                    <td className="num">{x.retardos > 0 ? <Badge tono="warn">{x.retardos}</Badge> : 0}</td>
                    <td className="num">{x.faltas > 0 ? <Badge tono="danger">{x.faltas}</Badge> : 0}</td>
                    <td className="num">{x.justificadas}</td>
                    <td className="num">{x.horas}</td>
                  </tr>
                ))}
                {resumen.datos?.length === 0 && <tr><td colSpan="7" className="empty">Sin registros en ese rango.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
