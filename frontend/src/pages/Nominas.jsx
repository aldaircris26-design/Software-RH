import { Plus, Banknote } from 'lucide-react';
import { Vacio } from '../components/UI.jsx';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../services/api.js';
import { useCarga } from '../hooks.js';
import { useAuth } from '../context/AuthContext.jsx';
import Badge from '../components/Badge.jsx';
import SelectEmpresa from '../components/SelectEmpresa.jsx';
import { dinero, fecha, hoyISO, sumarDias } from '../utils.js';

const nuevaNomina = () => {
  const inicio = hoyISO();
  return { id_empresa: '', periodo_nombre: '', tipo_periodo: 'QUINCENAL', fecha_inicio: inicio, fecha_fin: sumarDias(inicio, 14), fecha_pago: sumarDias(inicio, 14) };
};

export default function Nominas() {
  const navigate = useNavigate();
  const { puede } = useAuth();
  const [idEmpresa, setIdEmpresa] = useState('');
  const { datos: nominas, error } = useCarga(() => api.nominas({ id_empresa: idEmpresa }), [idEmpresa]);
  const [form, setForm] = useState(null);
  const [errorForm, setErrorForm] = useState('');

  const cambiar = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  async function crear(e) {
    e.preventDefault();
    setErrorForm('');
    try {
      const n = await api.crearNomina({ ...form, id_empresa: Number(form.id_empresa) });
      navigate(`/nominas/${n.id_nomina}`);
    } catch (err) { setErrorForm(err.message); }
  }

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Nómina</h1>
          <p className="sub">Periodos de pago por empresa con su neto y alertas de auditoría</p>
        </div>
        {puede('SUPER_ADMIN', 'CONTADOR') && !form && (
          <button className="btn primary" onClick={() => setForm(nuevaNomina())}><Plus /> Nueva nómina</button>
        )}
      </header>

      {form && (
        <form className="card" onSubmit={crear}>
          <h2>Nueva nómina</h2>
          <div className="form-grid">
            <label className="field"><span>Empresa *</span>
              <SelectEmpresa value={form.id_empresa} onChange={cambiar} todas="Selecciona…" required />
            </label>
            <label className="field"><span>Nombre del periodo *</span>
              <input name="periodo_nombre" value={form.periodo_nombre} onChange={cambiar} placeholder="Segunda Quincena Octubre 2026" required />
            </label>
            <label className="field"><span>Tipo *</span>
              <select name="tipo_periodo" value={form.tipo_periodo} onChange={cambiar}>
                {['SEMANAL', 'CATORCENAL', 'QUINCENAL', 'MENSUAL'].map((t) => <option key={t}>{t}</option>)}
              </select>
            </label>
            <label className="field"><span>Del *</span><input type="date" name="fecha_inicio" value={form.fecha_inicio} onChange={cambiar} required /></label>
            <label className="field"><span>Al *</span><input type="date" name="fecha_fin" value={form.fecha_fin} onChange={cambiar} required /></label>
            <label className="field"><span>Fecha de pago *</span><input type="date" name="fecha_pago" value={form.fecha_pago} onChange={cambiar} required /></label>
          </div>
          {errorForm && <div className="alert-box top">{errorForm}</div>}
          <div className="actions inline">
            <button type="button" className="btn" onClick={() => setForm(null)}>Cancelar</button>
            <button className="btn primary">Crear y capturar</button>
          </div>
        </form>
      )}

      <section className="card">
        <div className="filters"><SelectEmpresa value={idEmpresa} onChange={(e) => setIdEmpresa(e.target.value)} /></div>
        {error && <div className="alert-box">{error}</div>}
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Periodo</th><th>Empresa</th><th>Pago</th><th className="num">Empleados</th><th className="num">Percepciones</th><th className="num">Deducciones</th><th className="num">Neto</th><th>Estatus</th></tr>
            </thead>
            <tbody>
              {nominas?.map((n) => (
                <tr key={n.id_nomina} className="clic" onClick={() => navigate(`/nominas/${n.id_nomina}`)}>
                  <td><strong>{n.periodo_nombre}</strong><small className="block">{fecha(n.fecha_inicio)} – {fecha(n.fecha_fin)}</small></td>
                  <td>{n.empresa}</td>
                  <td>{fecha(n.fecha_pago)}</td>
                  <td className="num">{n.empleados}</td>
                  <td className="num">{dinero(n.percepciones)}</td>
                  <td className="num">{dinero(n.deducciones)}</td>
                  <td className="num"><strong>{dinero(n.neto)}</strong></td>
                  <td>
                    <Badge>{n.estatus}</Badge>
                    {n.alertas_pendientes > 0 && <Badge tono="danger">{n.alertas_pendientes} alerta(s)</Badge>}
                  </td>
                </tr>
              ))}
              {nominas?.length === 0 && <tr><td colSpan="8"><Vacio icono={Banknote} titulo="No hay nóminas todavía">Crea el primer periodo con “Nueva nómina”.</Vacio></td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
