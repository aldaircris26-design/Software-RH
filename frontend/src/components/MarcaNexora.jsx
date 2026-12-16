// Isotipo de Nexora: una "N" hecha con tres trazos (dos columnas y la diagonal que las une)
export function IsotipoNexora({ size = 36, className = '' }) {
  return (
    <svg className={`isotipo-nexora ${className}`} width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <rect width="48" height="48" rx="12" fill="var(--marca-fondo, #0b6e52)" />
      <path d="M13 35V13h5.2l11.6 15.6V13H35v22h-5.2L18.2 19.4V35z" fill="var(--marca-trazo, #ffffff)" />
      <circle cx="35" cy="13" r="3.2" fill="var(--marca-punto, #7be0b9)" />
    </svg>
  );
}

export function MarcaNexora({ compacta = false }) {
  return (
    <span className="marca-nexora">
      <IsotipoNexora size={compacta ? 32 : 40} />
      {!compacta && (
        <span className="marca-texto">
          <strong>Nexora</strong>
          <small>Systems RH</small>
        </span>
      )}
    </span>
  );
}
