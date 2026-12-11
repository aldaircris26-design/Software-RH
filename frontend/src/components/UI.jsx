import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { CheckCircle2, AlertTriangle, X, Inbox, Loader2 } from 'lucide-react';

/* ---------- Avisos breves (toasts) ---------- */
const ToastContext = createContext(() => {});

export function ToastProvider({ children }) {
  const [lista, setLista] = useState([]);
  const quitar = (id) => setLista((l) => l.filter((t) => t.id !== id));
  const avisar = useCallback((texto, tipo = 'ok') => {
    const id = Math.random().toString(36).slice(2);
    setLista((l) => [...l.slice(-2), { id, texto, tipo }]);
    setTimeout(() => quitar(id), tipo === 'error' ? 7000 : 4000);
  }, []);
  return (
    <ToastContext.Provider value={avisar}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {lista.map((t) => (
          <div key={t.id} className={`toast ${t.tipo}`}>
            {t.tipo === 'error' ? <AlertTriangle /> : <CheckCircle2 />}
            <span>{t.texto}</span>
            <button onClick={() => quitar(t.id)} aria-label="Cerrar aviso"><X size={16} /></button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
export const useAviso = () => useContext(ToastContext);

/* ---------- Diálogo ---------- */
export function Modal({ titulo, onCerrar, children, pie, ancho }) {
  const ref = useRef(null);
  useEffect(() => {
    const tecla = (e) => e.key === 'Escape' && onCerrar?.();
    document.addEventListener('keydown', tecla);
    ref.current?.querySelector('input, select, button.primary, button')?.focus();
    return () => document.removeEventListener('keydown', tecla);
  }, [onCerrar]);
  return (
    <div className="modal-fondo" onMouseDown={(e) => e.target === e.currentTarget && onCerrar?.()}>
      <div className={`modal ${ancho ? 'ancho' : ''}`} role="dialog" aria-modal="true" aria-label={titulo} ref={ref}>
        <div className="modal-head">
          <h2>{titulo}</h2>
          {onCerrar && <button className="icon-btn" onClick={onCerrar} aria-label="Cerrar"><X /></button>}
        </div>
        <div className="modal-body">{children}</div>
        {pie && <div className="modal-foot">{pie}</div>}
      </div>
    </div>
  );
}

/* ---------- Confirmación (reemplaza a window.confirm) ---------- */
const ConfirmContext = createContext(async () => false);

export function ConfirmProvider({ children }) {
  const [pregunta, setPregunta] = useState(null);
  const confirmar = useCallback((opts) => new Promise((resolver) => setPregunta({ ...opts, resolver })), []);
  const responder = (valor) => { pregunta?.resolver(valor); setPregunta(null); };
  return (
    <ConfirmContext.Provider value={confirmar}>
      {children}
      {pregunta && (
        <Modal titulo={pregunta.titulo} onCerrar={() => responder(false)}
          pie={<>
            <button className="btn" onClick={() => responder(false)}>Cancelar</button>
            <button className={`btn ${pregunta.peligro ? 'danger' : 'primary'}`} onClick={() => responder(true)}>{pregunta.accion}</button>
          </>}>
          <p>{pregunta.texto}</p>
        </Modal>
      )}
    </ConfirmContext.Provider>
  );
}
export const useConfirmar = () => useContext(ConfirmContext);

/* ---------- Estados vacíos y de carga ---------- */
export function Vacio({ icono: Icono = Inbox, titulo, children, accion }) {
  return (
    <div className="vacio">
      <Icono />
      <strong>{titulo}</strong>
      {children && <p>{children}</p>}
      {accion}
    </div>
  );
}

export function Cargando({ filas = 4 }) {
  return (
    <div aria-busy="true" aria-label="Cargando" style={{ padding: '8px 0' }}>
      {Array.from({ length: filas }, (_, i) => <div key={i} className="esqueleto" style={{ width: `${92 - i * 9}%` }} />)}
    </div>
  );
}

export const Girando = () => <Loader2 className="spin" />;

export function ErrorCarga({ error, reintentar }) {
  return (
    <div className="alert-box">
      <AlertTriangle />
      <span>{error}{reintentar && <> · <button className="btn small ghost" onClick={reintentar}>Reintentar</button></>}</span>
    </div>
  );
}
