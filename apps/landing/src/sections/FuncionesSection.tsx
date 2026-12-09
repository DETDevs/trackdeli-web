import React from 'react';
import type { ResolvedTheme } from '../hooks/useTheme';

interface FeatureCardItem {
  id: string;
  tag: string;
  title: string;
  description: string;
  lightSrc: string;
  darkSrc: string;
  lightSize: { width: number; height: number };
  darkSize: { width: number; height: number };
  alt: string;
  /** 'cover' para 16:10 (2880x1800), 'contain' para 2048x1400 y evitar recortes */
  fit: 'cover' | 'contain';
  /** Fondo del marco cuando fit='contain', para fundirse con la captura */
  frameBgLight?: string;
  frameBgDark?: string;
  /** Fuerza variante oscura independientemente del tema de la landing */
  forceDark?: boolean;
}

const FEATURES: FeatureCardItem[] = [
  {
    id: 'sucursales',
    tag: 'Multi-sucursal',
    title: 'Varias sucursales, un solo control',
    description:
      'El dueño ve y cambia entre sus sucursales desde una sola cuenta. Cada una lleva su inventario y su caja, y pueden compartir el catálogo con precio propio por sucursal si lo necesitan.',
    lightSrc: '/screens/nexol-pos-sucursales-claro.webp',
    darkSrc: '/screens/nexol-pos-sucursales-oscuro.webp',
    lightSize: { width: 2880, height: 1800 },
    darkSize: { width: 2880, height: 1800 },
    alt: 'Selector de sucursales en NEXOL POS mostrando El Roble Centro y El Roble Norte sobre el resumen del día',
    fit: 'cover',
  },
  {
    id: 'traslados',
    tag: 'Traslados',
    title: 'Traslados entre sucursales',
    description:
      'Una sucursal envía y la otra confirma lo que recibió. Si llega menos, la diferencia queda registrada con su motivo.',
    lightSrc: '/screens/nexol-pos-traslados-claro.webp',
    darkSrc: '/screens/nexol-pos-traslados-oscuro.webp',
    lightSize: { width: 2880, height: 1800 },
    darkSize: { width: 2880, height: 1800 },
    alt: 'Lista de traslados entre sucursales en NEXOL POS con estados En tránsito, Recibido y Recibido con diferencia',
    fit: 'cover',
  },
  {
    id: 'inventario-lotes',
    tag: 'Trazabilidad',
    title: 'Inventario con rastro',
    description:
      'Cada entrada, salida, ajuste o traslado queda en el kárdex. Los productos con lote y vencimiento se cuadran desde una sola pantalla.',
    lightSrc: '/screens/nexol-pos-inventario-lotes-claro.webp',
    darkSrc: '/screens/nexol-pos-inventario-lotes-oscuro.webp',
    lightSize: { width: 2880, height: 1800 },
    darkSize: { width: 2880, height: 1800 },
    alt: 'Pantalla de lotes y vencimientos en NEXOL POS con alertas de próximos a vencer y regularización de diferencias',
    fit: 'cover',
  },
  {
    id: 'roles',
    tag: 'Permisos',
    title: 'Cada persona con su rol',
    description:
      'Dueño, encargado y cajero ven solo lo que les toca. El cajero no ve costos.',
    lightSrc: '/screens/nexol-pos-roles-claro.webp',
    darkSrc: '/screens/nexol-pos-roles-oscuro.webp',
    lightSize: { width: 2880, height: 1800 },
    darkSize: { width: 2880, height: 1800 },
    alt: 'Gestión de personal en NEXOL POS con roles diferenciados de dueño, encargado y cajero',
    fit: 'cover',
  },
  {
    id: 'cierre-ciego',
    tag: 'Control de caja',
    title: 'Cierre de caja ciego',
    description:
      'El cajero cuenta efectivo, vouchers y transferencias sin ver lo que espera el sistema. Si hay diferencia, el encargado autoriza con su PIN.',
    lightSrc: '/screens/nexol-pos-cierre-ciego-claro.webp',
    darkSrc: '/screens/nexol-pos-cierre-ciego-oscuro.webp',
    lightSize: { width: 2048, height: 1400 },
    darkSize: { width: 2048, height: 1400 },
    alt: 'Ventana de cierre ciego de turno en NEXOL POS con conteo por billetes, monedas, vouchers y transferencias',
    fit: 'contain',
    frameBgLight: '#D8DCE0',
    frameBgDark: '#0B0D10',
  },
  {
    id: 'modo-oscuro',
    tag: 'Apariencia',
    title: 'Modo oscuro',
    description:
      'Claro, oscuro o según el equipo. Los comprobantes impresos siempre salen en blanco.',
    lightSrc: '/screens/nexol-pos-modo-oscuro.webp',
    darkSrc: '/screens/nexol-pos-modo-oscuro.webp',
    lightSize: { width: 2048, height: 1400 },
    darkSize: { width: 2048, height: 1400 },
    alt: 'Configuración de apariencia en NEXOL POS mostrando las opciones Claro, Oscuro y Sistema en tema oscuro',
    fit: 'contain',
    frameBgLight: '#0E1012',
    frameBgDark: '#0E1012',
    forceDark: true,
  },
];

export interface FuncionesSectionProps {
  resolvedTheme: ResolvedTheme;
}

export const FuncionesSection: React.FC<FuncionesSectionProps> = ({ resolvedTheme }) => {
  const isDark = resolvedTheme === 'dark';
  const heroPosSrc = isDark
    ? '/screens/nexol-pos-punto-de-venta-oscuro.webp'
    : '/screens/nexol-pos-punto-de-venta-claro.webp';
  const heroPosSize = isDark
    ? { width: 2048, height: 1400 }
    : { width: 2880, height: 1800 };

  return (
    <section
      id="funciones"
      aria-labelledby="funciones-titulo"
      className="relative py-20 sm:py-28 bg-[var(--lp-bg)] border-y border-[var(--lp-line)] scroll-mt-16"
    >
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8">
        {/* Cabecera de sección */}
        <div className="max-w-3xl text-left">
          <p className="text-xs font-semibold tracking-wider uppercase text-[var(--lp-lima-ink)]">
            Lo que ya hace NEXOL POS
          </p>
          <div className="overflow-hidden pb-2 mt-3">
            <h2
              id="funciones-titulo"
              className="zara-reveal-h2 font-serif text-[clamp(38px,6.5vw,92px)] leading-[1.02] tracking-[-0.02em] text-[var(--lp-ink)]"
            >
              Control real de mostrador a sucursales
            </h2>
          </div>
          <p className="mt-4 text-base sm:text-lg leading-[1.6] text-[var(--lp-muted)] max-w-[60ch]">
            Punto de venta en Windows y panel web sincronizados. Así se ve el sistema trabajando con varias sucursales, inventario con lotes y cierre de caja.
          </p>
        </div>

        {/* Vista destacada del punto de venta */}
        <figure className="mt-10 sm:mt-12 rounded-2xl border border-[var(--lp-line)] bg-[var(--lp-surface)] overflow-hidden shadow-xs">
          <div className="h-9 px-4 bg-[var(--lp-soft)] border-b border-[var(--lp-line)] flex items-center justify-between gap-3">
            <div className="flex items-center gap-1.5" aria-hidden="true">
              <span className="w-2.5 h-2.5 rounded-full bg-[var(--lp-line-strong)]" />
              <span className="w-2.5 h-2.5 rounded-full bg-[var(--lp-line-strong)]" />
              <span className="w-2.5 h-2.5 rounded-full bg-[var(--lp-line-strong)]" />
            </div>
            <figcaption className="text-xs font-medium text-[var(--lp-muted)] truncate">
              NEXOL POS en Windows · Punto de venta
            </figcaption>
            <span className="w-9 shrink-0" aria-hidden="true" />
          </div>
          <div
            className="w-full aspect-[16/10] overflow-hidden"
            style={{ backgroundColor: isDark ? '#0E1012' : '#FFFFFF' }}
          >
            <img
              src={heroPosSrc}
              width={heroPosSize.width}
              height={heroPosSize.height}
              loading="lazy"
              decoding="async"
              alt="Pantalla principal de punto de venta de NEXOL POS en Windows con catálogo de productos y orden lista para cobrar"
              className={`block w-full h-full ${
                isDark ? 'object-contain object-center' : 'object-cover object-top'
              }`}
            />
          </div>
        </figure>

        {/* Grilla de las 6 funciones nuevas */}
        <div className="mt-10 sm:mt-12 grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8">
          {FEATURES.map((item) => {
            const useDark = item.forceDark ? true : isDark;
            const src = useDark ? item.darkSrc : item.lightSrc;
            const size = useDark ? item.darkSize : item.lightSize;
            const frameBg =
              item.fit === 'contain'
                ? useDark
                  ? item.frameBgDark ?? '#0E1012'
                  : item.frameBgLight ?? '#F2F2EF'
                : undefined;

            return (
              <article
                key={item.id}
                className="rounded-2xl border border-[var(--lp-line)] bg-[var(--lp-surface)] overflow-hidden flex flex-col text-left"
              >
                <div
                  className="w-full aspect-[16/10] overflow-hidden border-b border-[var(--lp-line)] bg-[var(--lp-soft)]"
                  style={frameBg ? { backgroundColor: frameBg } : undefined}
                >
                  <img
                    src={src}
                    width={size.width}
                    height={size.height}
                    loading="lazy"
                    decoding="async"
                    alt={item.alt}
                    className={`block w-full h-full ${
                      item.fit === 'contain'
                        ? 'object-contain object-center'
                        : 'object-cover object-top'
                    }`}
                  />
                </div>

                <div className="p-5 sm:p-6 flex-1 flex flex-col">
                  <span className="text-xs font-semibold text-[var(--lp-lima-ink)]">
                    {item.tag}
                  </span>
                  <h3 className="mt-1.5 font-serif text-2xl sm:text-[28px] leading-[1.15] tracking-[-0.01em] text-[var(--lp-ink)]">
                    {item.title}
                  </h3>
                  <p className="mt-2.5 text-sm sm:text-[15px] leading-[1.6] text-[var(--lp-ink-2)]">
                    {item.description}
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
};
