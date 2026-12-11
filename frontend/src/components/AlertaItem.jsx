import { Sparkles, ListChecks, Check, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { api } from '../services/api.js';
import Badge from './Badge.jsx';

export const TIPOS = {
  CONTRATO_VENCIDO: 'Contrato vencido',
  BONO_CON_RETARDOS: 'Bono con retardos',
  MONTO_ATIPICO: 'Monto atípico',
  DUPLICADO: 'Duplicado',
  OTRO: 'Revisión',
};
const TONO = { ALTA: 'danger', MEDIA: 'warn', BAJA: 'muted' };

export default function AlertaItem({ alerta: a, puedeRevisar, onCambio, extra }) {
  const [guardando, setGuardando] = useState(false);
  async function alternar() {
    setGuardando(true);
    try { await api.revisarAlerta(a.id_alerta, !a.revisada); onCambio?.(); } finally { setGuardando(false); }
  }
  return (
    <article className={`alerta sev-${a.severidad.toLowerCase()} ${a.revisada ? 'revisada' : ''}`}>
      <div className="alerta-head">
        <Badge tono={TONO[a.severidad]}>{a.severidad}</Badge>
        <strong>{TIPOS[a.tipo]}</strong>
        {a.nombres && <span>· {a.nombres} {a.primer_apellido}</span>}
        <span className={`origen ${a.origen === 'IA' ? 'ia' : ''}`}>{a.origen === 'IA' ? <><Sparkles /> Explicada por IA</> : <><ListChecks /> Regla automática</>}</span>
      </div>
      <p>{a.descripcion}</p>
      <div className="alerta-foot">
        {extra}
        {puedeRevisar && (
          <button className="btn small" onClick={alternar} disabled={guardando}>
            {a.revisada ? <><RotateCcw /> Marcar como pendiente</> : <><Check /> Marcar como revisada</>}
          </button>
        )}
      </div>
    </article>
  );
}
