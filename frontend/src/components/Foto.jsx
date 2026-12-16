import { useEffect, useRef, useState } from 'react';
import { Camera } from 'lucide-react';
import { api } from '../services/api.js';
import { iniciales } from '../utils.js';
import { Girando, useAviso } from './UI.jsx';

// Las fotos se piden con la sesión (no son públicas); se guardan en memoria mientras dure la página
const cache = new Map();

export function useFotoEmpleado(id, version) {
  const clave = `${id}:${version ?? ''}`;
  const [url, setUrl] = useState(cache.get(clave) ?? null);
  useEffect(() => {
    // version === null: se sabe que no tiene foto, no hace falta pedirla
    if (!id || version === null) { setUrl(null); return undefined; }
    if (cache.has(clave)) { setUrl(cache.get(clave)); return undefined; }
    let vivo = true;
    api.fotoEmpleado(id).then((u) => { cache.set(clave, u); if (vivo) setUrl(u); }).catch(() => vivo && setUrl(null));
    return () => { vivo = false; };
  }, [id, clave]);
  return url;
}

export function AvatarEmpleado({ id, version, persona, className = 'avatar' }) {
  const url = useFotoEmpleado(id, version);
  return (
    <span className={`${className}${url ? ' con-foto' : ''}`}>
      {url ? <img src={url} alt="" /> : (typeof persona === 'string' ? persona : iniciales(persona))}
    </span>
  );
}

// Recorta al centro en cuadrado y reduce a 480 px antes de subir (las fotos del celular pesan mucho)
async function prepararImagen(archivo) {
  const bitmap = await createImageBitmap(archivo);
  const lado = Math.min(bitmap.width, bitmap.height);
  const canvas = Object.assign(document.createElement('canvas'), { width: 480, height: 480 });
  canvas.getContext('2d').drawImage(bitmap, (bitmap.width - lado) / 2, (bitmap.height - lado) / 2, lado, lado, 0, 0, 480, 480);
  const blob = await new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', 0.86));
  return new File([blob], 'foto.jpg', { type: 'image/jpeg' });
}

export function CambiarFoto({ idEmpleado, onCambio, texto = 'Cambiar foto' }) {
  const aviso = useAviso();
  const ref = useRef(null);
  const [subiendo, setSubiendo] = useState(false);
  async function elegir(e) {
    const archivo = e.target.files?.[0];
    e.target.value = '';
    if (!archivo) return;
    if (!archivo.type.startsWith('image/')) { aviso('Elige una imagen (JPG, PNG o WEBP)', 'error'); return; }
    setSubiendo(true);
    try {
      await api.subirFoto(idEmpleado, await prepararImagen(archivo));
      aviso('Foto actualizada');
      onCambio?.();
    } catch (err) { aviso(err.message, 'error'); } finally { setSubiendo(false); }
  }
  return (
    <label className={`btn small ${subiendo ? 'deshabilitado' : ''}`}>
      {subiendo ? <Girando /> : <Camera />} {texto}
      <input ref={ref} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={elegir} />
    </label>
  );
}
