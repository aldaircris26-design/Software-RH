import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Check, CircleAlert, FileUp, PartyPopper, Send, Sparkles, Trash2 } from 'lucide-react';
import { api } from '../services/api.js';
import { fecha } from '../utils.js';
import { Girando, useAviso } from '../components/UI.jsx';
import { MarcaNexora } from '../components/MarcaNexora.jsx';

// Página pública del enlace de bienvenida: la persona contratada aún no tiene cuenta.
// Llena sus datos y sube sus documentos una sola vez; RH los revisa y la activa como empleado.
const CAMPOS = [
  ['nombres', 'Nombre(s)', { autoComplete: 'given-name' }],
  ['primer_apellido', 'Primer apellido', { autoComplete: 'family-name' }],
  ['segundo_apellido', 'Segundo apellido (si tienes)', { opcional: true }],
  ['curp', 'CURP', { maxLength: 18, mayus: true, placeholder: '18 caracteres' }],
  ['rfc', 'RFC', { maxLength: 13, mayus: true, placeholder: '13 caracteres, viene en tu Constancia de Situación Fiscal' }],
  ['nss', 'Número de Seguridad Social (NSS)', { maxLength: 11, inputMode: 'numeric', placeholder: '11 dígitos' }],
  ['telefono', 'Teléfono celular', { inputMode: 'tel', autoComplete: 'tel', placeholder: '10 dígitos' }],
  ['correo_personal', 'Correo personal', { opcional: true, type: 'email', autoComplete: 'email' }],
  ['domicilio', 'Domicilio (calle, número, colonia, municipio)', { ancho: true, autoComplete: 'street-address' }],
  ['codigo_postal', 'Código postal', { maxLength: 5, inputMode: 'numeric', autoComplete: 'postal-code' }],
  ['contacto_emergencia_nombre', 'En caso de emergencia avisar a', {}],
  ['contacto_emergencia_parentesco', 'Parentesco', { opcional: true, placeholder: 'Mamá, esposo(a), hermano(a)…' }],
  ['contacto_emergencia_telefono', 'Teléfono de emergencia', { inputMode: 'tel' }],
];
const LEIBLES = ['curp', 'rfc', 'nss', 'domicilio', 'codigo_postal', 'nombres', 'primer_apellido', 'segundo_apellido'];
const NOMBRE_CAMPO = Object.fromEntries(CAMPOS.map(([k, l]) => [k, l.split(' (')[0]]));

export default function Bienvenida() {
  const { token } = useParams();
  const aviso = useAviso();
  const [inv, setInv] = useState(null);
  const [error, setError] = useState(null);
  const [f, setF] = useState({});
  const [docs, setDocs] = useState([]);
  const [subiendo, setSubiendo] = useState('');
  const [rellenados, setRellenados] = useState([]);
  const [privacidad, setPrivacidad] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [errores, setErrores] = useState([]);
  const [listo, setListo] = useState(false);

  useEffect(() => {
    api.bienvenida(token).then((r) => { setInv(r); setDocs(r.documentos ?? []); setF((x) => ({ ...(r.datos ?? {}), ...x, nombres: x.nombres ?? '' })); })
      .catch((e) => setError(e.message));
  }, [token]);

  const set = (k, mayus) => (e) => setF({ ...f, [k]: mayus ? e.target.value.toUpperCase() : e.target.value });

  async function subir(tipo, archivo) {
    if (archivo.size > 5 * 1024 * 1024) { aviso('El archivo no puede pesar más de 5 MB', 'error'); return; }
    setSubiendo(tipo);
    try {
      const r = await api.bienvenidaSubir(token, tipo, archivo);
      setDocs(r.documentos);
      // Lo que se pudo leer del documento llena los campos que aún están vacíos
      if (r.datos_leidos) {
        const nuevos = {}; const llenos = [];
        for (const k of LEIBLES) {
          const v = r.datos_leidos[k];
          if (v && !String(f[k] ?? '').trim()) { nuevos[k] = k === 'nombres' || k.includes('apellido') ? v.charAt(0) + v.slice(1).toLowerCase().replace(/ (\S)/g, (m) => m.toUpperCase()) : v; llenos.push(NOMBRE_CAMPO[k]); }
        }
        if (llenos.length) { setF((x) => ({ ...x, ...nuevos })); setRellenados(llenos); }
      }
    } catch (e) { aviso(e.message, 'error'); } finally { setSubiendo(''); }
  }
  async function quitar(tipo) {
    try { const r = await api.bienvenidaQuitar(token, tipo); setDocs(r.documentos); } catch (e) { aviso(e.message, 'error'); }
  }
  async function enviar(e) {
    e.preventDefault();
    setEnviando(true); setErrores([]);
    try { await api.bienvenidaEnviar(token, { ...f, aviso_privacidad: privacidad }); setListo(true); window.scrollTo(0, 0); } catch (err) {
      setErrores(err.errores ?? [err.message]);
    } finally { setEnviando(false); }
  }

  const subidos = docs.filter((d) => d.subido).length;
  const cerrado = inv && inv.estado !== 'ABIERTA';

  return (
    <div className="bienvenida">
      <header className="bienvenida-barra"><MarcaNexora /></header>
      <main className="bienvenida-cuerpo">
        {error && <section className="card bienvenida-aviso"><CircleAlert aria-hidden="true" /><h1>No se puede abrir este enlace</h1><p>{error}</p></section>}
        {!error && !inv && <section className="card"><Girando /> Cargando…</section>}
        {listo && (
          <section className="card bienvenida-aviso ok"><PartyPopper aria-hidden="true" /><h1>¡Listo, {f.nombres?.split(' ')[0]}!</h1>
            <p>Recibimos tus datos y {subidos} documento(s). Recursos Humanos de {inv.empresa} los revisará y te avisará cuando quede tu alta. Ya puedes cerrar esta página.</p></section>
        )}
        {inv && !listo && cerrado && (
          <section className="card bienvenida-aviso"><CircleAlert aria-hidden="true" /><h1>{inv.estado === 'VENCIDA' ? 'El enlace venció' : inv.estado === 'CANCELADA' ? 'El enlace se canceló' : 'Ya enviaste tu información'}</h1>
            <p>{inv.estado === 'VENCIDA' || inv.estado === 'CANCELADA' ? `Pide un enlace nuevo a Recursos Humanos de ${inv.empresa}.` : `Recursos Humanos de ${inv.empresa} ya la tiene y te contactará.`}</p></section>
        )}
        {inv && !listo && !cerrado && (
          <form onSubmit={enviar}>
            <section className="bienvenida-intro">
              <h1>Hola, {inv.nombre.split(' ')[0]}. Bienvenida(o) a {inv.empresa}</h1>
              <p>Para tu alta{inv.puesto ? ` como ${inv.puesto.toLowerCase()}` : ''} necesitamos tus datos y tus documentos. Te toma unos 10 minutos.
                Este enlace es solo tuyo, sirve una vez y vence el <strong>{fecha(inv.expira_en)}</strong>.</p>
            </section>

            <section className="card">
              <h2>1. Tus documentos <span className="muted">({subidos} de {docs.length})</span></h2>
              <p className="sub">Foto clara o PDF de cada uno. Si subes primero tu Constancia de Situación Fiscal o tu CURP, llenamos varios datos por ti.</p>
              <ul className="lista-expediente">
                {docs.map((d) => (
                  <li key={d.tipo} className={d.subido ? 'hecho' : 'falta'}>
                    <span className="check" aria-hidden="true">{d.subido ? <Check /> : <CircleAlert />}</span>
                    <div className="doc-info"><strong>{d.nombre}</strong><small>{d.subido ? `Subido: ${d.archivo_nombre}` : 'Pendiente'}</small></div>
                    <div className="doc-acciones">
                      <label className={`btn small ${d.subido ? 'ghost' : ''} ${subiendo ? 'deshabilitado' : ''}`}>
                        {subiendo === d.tipo ? <Girando /> : <FileUp />} {subiendo === d.tipo ? 'Subiendo…' : d.subido ? 'Cambiar' : 'Subir'}
                        <input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" capture={undefined} hidden
                          onChange={(ev) => { const a = ev.target.files?.[0]; ev.target.value = ''; if (a) subir(d.tipo, a); }} />
                      </label>
                      {d.subido && <button type="button" className="btn small ghost" onClick={() => quitar(d.tipo)} aria-label={`Quitar ${d.nombre}`}><Trash2 /></button>}
                    </div>
                  </li>
                ))}
              </ul>
            </section>

            <section className="card">
              <h2>2. Tus datos</h2>
              {rellenados.length > 0 && <div className="info-texto"><Sparkles aria-hidden="true" /><span>Llenamos <strong>{rellenados.join(', ')}</strong> con lo que leímos de tu documento. Revisa que esté bien.</span></div>}
              <div className="form-grid">
                {CAMPOS.map(([k, label, o]) => (
                  <label key={k} className="field" style={o.ancho ? { gridColumn: '1 / -1' } : undefined}>
                    <span>{label}</span>
                    <input value={f[k] ?? ''} onChange={set(k, o.mayus)} required={!o.opcional} maxLength={o.maxLength ?? (k === 'domicilio' ? 250 : 120)}
                      inputMode={o.inputMode} type={o.type ?? 'text'} autoComplete={o.autoComplete} placeholder={o.placeholder} />
                  </label>
                ))}
              </div>
            </section>

            <section className="card">
              <h2>3. Enviar</h2>
              <label className="check-linea"><input type="checkbox" checked={privacidad} onChange={(e) => setPrivacidad(e.target.checked)} />
                Acepto que {inv.empresa} use estos datos y documentos solo para mi alta, la nómina y las obligaciones con el IMSS, el SAT y el INFONAVIT (Ley Federal de Protección de Datos Personales).</label>
              {errores.length > 0 && <div className="alerta-saldo" role="alert"><ul>{errores.map((x) => <li key={x}>{x}</li>)}</ul></div>}
              {subidos < docs.length && <p className="muted nota">Te faltan {docs.length - subidos} documento(s). Puedes enviar así y entregarlos después, pero tu expediente quedará incompleto.</p>}
              <div className="actions inline">
                <button className="btn primary" disabled={enviando || !privacidad}>{enviando ? <Girando /> : <Send />} Enviar mis datos</button>
              </div>
              <p className="muted nota">Después de enviar ya no podrás cambiar nada desde este enlace.</p>
            </section>
          </form>
        )}
      </main>
    </div>
  );
}
