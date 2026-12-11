import { useState } from 'react';
import { Eye, EyeOff, Check, Circle } from 'lucide-react';

export function CampoPassword({ label, value, onChange, autoComplete = 'current-password', autoFocus, name }) {
  const [ver, setVer] = useState(false);
  return (
    <label className="field">
      <span>{label}</span>
      <span className="input-pass">
        <input type={ver ? 'text' : 'password'} name={name} value={value} onChange={(e) => onChange(e.target.value)}
               autoComplete={autoComplete} autoFocus={autoFocus} required />
        <button type="button" className="icon-btn" onClick={() => setVer(!ver)} aria-label={ver ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
          {ver ? <EyeOff /> : <Eye />}
        </button>
      </span>
    </label>
  );
}

// Las mismas reglas que valida el servidor
export const reglasPassword = (p, correo = '') => {
  const usuario = correo.split('@')[0].toLowerCase();
  return [
    ['Al menos 10 caracteres', p.length >= 10],
    ['Mayúsculas y minúsculas', /[a-z]/.test(p) && /[A-Z]/.test(p)],
    ['Al menos un número', /\d/.test(p)],
    ['No contiene tu correo', !(usuario.length >= 4 && p.toLowerCase().includes(usuario))],
  ];
};

export function ReglasPassword({ password, correo }) {
  return (
    <ul className="reglas-pass">
      {reglasPassword(password, correo).map(([texto, ok]) => (
        <li key={texto} className={ok ? 'ok' : ''}>{ok ? <Check /> : <Circle />}{texto}</li>
      ))}
    </ul>
  );
}
