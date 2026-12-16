import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { ImageDown, Printer } from 'lucide-react';
import { Girando, useAviso } from './UI.jsx';
import { fecha, nombreCompleto } from '../utils.js';
import { useFotoEmpleado } from './Foto.jsx';
import { iniciales } from '../utils.js';

// Credencial digital del empleado: se puede mostrar en el celular o imprimir en tamaño tarjeta
export default function Credencial({ e }) {
  const foto = useFotoEmpleado(e.id_empleado, e.foto_version);
  const [qr, setQr] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const tarjeta = useRef(null);
  const aviso = useAviso();
  const vigente = e.estatus === 'ACTIVO';
  const vigencia = !vigente ? 'Sin vigencia'
    : e.contrato?.fecha_fin ? fecha(e.contrato.fecha_fin) : `31/12/${new Date().getFullYear()}`;

  useEffect(() => {
    // El QR identifica al empleado para el control de acceso o el checador
    const texto = ['NEXORA-RH', e.empresa, e.numero_empleado, nombreCompleto(e), vigente ? 'VIGENTE' : 'BAJA'].join('|');
    QRCode.toDataURL(texto, { margin: 0, width: 220, errorCorrectionLevel: 'M', color: { dark: '#111113', light: '#ffffff' } })
      .then(setQr).catch(() => setQr(null));
  }, [e, vigente]);

  function imprimir() {
    document.body.classList.add('imprimiendo-credencial');
    const quitar = () => { document.body.classList.remove('imprimiendo-credencial'); window.removeEventListener('afterprint', quitar); };
    window.addEventListener('afterprint', quitar);
    window.print();
  }

  // Imagen PNG de la credencial para guardarla en el celular y mostrarla en la entrada
  async function descargar() {
    setGuardando(true);
    try {
      const { toPng } = await import('html-to-image');
      const opciones = { pixelRatio: 3, backgroundColor: '#ffffff' };
      // Si las tipografías web tardan (red lenta), se genera con las del sistema para no dejar esperando
      const conTiempo = (p, ms) => Promise.race([p, new Promise((_, mal) => setTimeout(() => mal(new Error('tiempo')), ms))]);
      const url = await conTiempo(toPng(tarjeta.current, opciones), 8000)
        .catch(() => toPng(tarjeta.current, { ...opciones, skipFonts: true }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `credencial-${e.numero_empleado}.png`;
      a.click();
      aviso('Credencial guardada como imagen');
    } catch { aviso('No se pudo generar la imagen; usa Imprimir y guarda como PDF', 'error'); } finally { setGuardando(false); }
  }

  return (
    <section className="card credencial-card">
      <div className="card-head">
        <h2>Credencial digital</h2>
        <div className="head-actions">
          <button className="btn small" onClick={descargar} disabled={guardando}>{guardando ? <Girando /> : <ImageDown />} Descargar imagen</button>
          <button className="btn small" onClick={imprimir}><Printer /> Imprimir</button>
        </div>
      </div>
      <div ref={tarjeta} className={`credencial ${vigente ? '' : 'inactiva'}`} aria-label={`Credencial de ${nombreCompleto(e)}`}>
        <div className="credencial-banda">
          <span className="credencial-marca">{e.empresa}</span>
          <span className="credencial-tipo">Credencial de empleado</span>
        </div>
        <div className="credencial-cuerpo">
          <div className="credencial-foto">{foto ? <img src={foto} alt="" /> : <span>{iniciales(e)}</span>}</div>
          <div className="credencial-datos">
            <strong className="credencial-nombre">{nombreCompleto(e)}</strong>
            <span className="credencial-puesto">{e.puesto}</span>
            <dl>
              <div><dt>No. empleado</dt><dd className="mono">{e.numero_empleado}</dd></div>
              <div><dt>Área</dt><dd>{e.departamento}</dd></div>
              <div><dt>Sucursal</dt><dd>{e.sucursal ?? 'Corporativo'}</dd></div>
              <div><dt>En emergencia</dt><dd className="mono">{e.contacto_emergencia_telefono || '—'}</dd></div>
            </dl>
          </div>
          <div className="credencial-qr">
            {qr && <img src={qr} alt="Código QR del empleado" />}
          </div>
        </div>
        <div className="credencial-pie">
          <span>Ingreso {fecha(e.fecha_ingreso)}</span>
          <span className={vigente ? 'vigente' : 'baja'}>{vigente ? `Vigente hasta ${vigencia}` : 'Dado de baja'}</span>
        </div>
      </div>
    </section>
  );
}
