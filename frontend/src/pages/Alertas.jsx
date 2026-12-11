import { ShieldCheck } from 'lucide-react';
import { Vacio } from '../components/UI.jsx';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../services/api.js';
import { useCarga } from '../hooks.js';
import { useAuth } from '../context/AuthContext.jsx';
import SelectEmpresa from '../components/SelectEmpresa.jsx';
import AlertaItem from '../components/AlertaItem.jsx';

export default function Alertas() {
  const { puede } = useAuth();
  const [f, setF] = useState({ revisada: 'false', id_empresa: '' });
  const { datos: alertas, error, recargar } = useCarga(() => api.alertas(f), [f.revisada, f.id_empresa]);
  const cambiar = (e) => setF({ ...f, [e.target.name]: e.target.value });

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Alertas de auditoría</h1>
          <p className="sub">Hallazgos de la auditoría de nómina. Revisa las de severidad ALTA antes de pagar.</p>
        </div>
      </header>
      <section className="card">
        <div className="filters">
          <select name="revisada" value={f.revisada} onChange={cambiar}>
            <option value="false">Sin revisar</option>
            <option value="true">Revisadas</option>
            <option value="">Todas</option>
          </select>
          <SelectEmpresa value={f.id_empresa} onChange={cambiar} />
        </div>
        {error && <div className="alert-box">{error}</div>}
        <div className="alert-list">
          {alertas?.map((a) => (
            <AlertaItem key={a.id_alerta} alerta={a} puedeRevisar={puede('SUPER_ADMIN', 'CONTADOR')} onCambio={recargar}
              extra={<Link to={`/nominas/${a.id_nomina}`} className="muted-link">{a.empresa} · {a.periodo_nombre}</Link>} />
          ))}
          {alertas?.length === 0 && <Vacio icono={ShieldCheck} titulo={f.revisada === 'false' ? 'Nada pendiente por revisar' : 'Sin alertas'}>Las alertas aparecen al auditar una nómina desde su detalle.</Vacio>}
        </div>
      </section>
    </>
  );
}
