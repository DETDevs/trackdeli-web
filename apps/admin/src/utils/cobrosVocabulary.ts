import type { CobrosLateFeeAppliesTo, CobrosVertical } from 'api-client';

export interface CobrosVocabulary {
  vertical: CobrosVertical;
  verticalName: string;
  homeBadgeLabel: string;
  entitySingular: string;
  entityPlural: string;
  groupSingular: string;
  groupPlural: string;
  guardian: string;
  feeSingular: string;
  feePlural: string;
  enrollment: string;
  /** Muestra la opción "Descuento por hermanos" */
  showSiblingDiscount: boolean;
  /** Muestra la opción "Becas por alumno" */
  showScholarships: boolean;
  /** Muestra la opción "Mensualidades y matrícula" en mora */
  showEnrollmentInLateFee: boolean;
  /** Opciones válidas para "A qué cargos aplica" en mora */
  lateFeeAppliesOptions: Array<{
    value: CobrosLateFeeAppliesTo;
    label: string;
  }>;
  /** Sustantivo para el ejemplo en vivo de mora (minúscula / capitalizado) */
  liveExampleChargeLower: string;
  liveExampleChargeCapitalized: string;
  /** Subtítulo de la sección Descuentos */
  discountsSubtitle: string;
  /** Etiqueta de "Orden de los meses" / "Orden de las cuotas" */
  chargeSelectionLabel: string;
  chargeSelectionOldestLabel: string;
  chargeSelectionHelp: string;
}

const COLEGIO_VOCABULARY: CobrosVocabulary = {
  vertical: 'COLEGIO',
  verticalName: 'Colegio',
  homeBadgeLabel: 'Colegio',
  entitySingular: 'Alumno',
  entityPlural: 'Alumnos',
  groupSingular: 'Grado',
  groupPlural: 'Grados',
  guardian: 'Tutor',
  feeSingular: 'Mensualidad',
  feePlural: 'Mensualidades',
  enrollment: 'Matrícula',
  showSiblingDiscount: true,
  showScholarships: true,
  showEnrollmentInLateFee: true,
  lateFeeAppliesOptions: [
    { value: 'TUITION_ONLY', label: 'Solo mensualidades' },
    { value: 'TUITION_AND_ENROLLMENT', label: 'Mensualidades y matrícula' },
    { value: 'ALL', label: 'Todos los cargos' },
  ],
  liveExampleChargeLower: 'una mensualidad',
  liveExampleChargeCapitalized: 'Una mensualidad',
  discountsSubtitle:
    'Configurá becas individuales y beneficios para familias con varios hijos.',
  chargeSelectionLabel: 'Orden de los meses',
  chargeSelectionOldestLabel: 'Siempre el más atrasado primero',
  chargeSelectionHelp:
    'Establece si el sistema exige cancelar primero el mes más antiguo.',
};

const AGUA_VOCABULARY: CobrosVocabulary = {
  vertical: 'AGUA',
  verticalName: 'Comité de agua',
  homeBadgeLabel: 'Agua',
  entitySingular: 'Cliente',
  entityPlural: 'Clientes',
  groupSingular: 'Grupo',
  groupPlural: 'Grupos',
  guardian: 'Responsable',
  feeSingular: 'Cuota',
  feePlural: 'Cuotas',
  enrollment: 'Inscripción',
  showSiblingDiscount: false,
  showScholarships: false,
  showEnrollmentInLateFee: false,
  lateFeeAppliesOptions: [
    { value: 'TUITION_ONLY', label: 'Solo cuotas' },
    { value: 'ALL', label: 'Todos los cargos' },
  ],
  liveExampleChargeLower: 'una cuota',
  liveExampleChargeCapitalized: 'Una cuota',
  discountsSubtitle: 'Reglas de descuentos aplicables a esta unidad.',
  chargeSelectionLabel: 'Orden de las cuotas',
  chargeSelectionOldestLabel: 'Siempre la más atrasada primero',
  chargeSelectionHelp:
    'Establece si el sistema exige cancelar primero la cuota más antigua.',
};

const GENERICO_VOCABULARY: CobrosVocabulary = {
  vertical: 'GENERICO',
  verticalName: 'Genérico',
  homeBadgeLabel: 'Cobros recurrentes',
  entitySingular: 'Cliente',
  entityPlural: 'Clientes',
  groupSingular: 'Grupo',
  groupPlural: 'Grupos',
  guardian: 'Responsable',
  feeSingular: 'Cuota',
  feePlural: 'Cuotas',
  enrollment: 'Inscripción',
  showSiblingDiscount: false,
  showScholarships: false,
  showEnrollmentInLateFee: false,
  lateFeeAppliesOptions: [
    { value: 'TUITION_ONLY', label: 'Solo cuotas' },
    { value: 'ALL', label: 'Todos los cargos' },
  ],
  liveExampleChargeLower: 'una cuota',
  liveExampleChargeCapitalized: 'Una cuota',
  discountsSubtitle: 'Reglas de descuentos aplicables a esta unidad.',
  chargeSelectionLabel: 'Orden de las cuotas',
  chargeSelectionOldestLabel: 'Siempre la más atrasada primero',
  chargeSelectionHelp:
    'Establece si el sistema exige cancelar primero la cuota más antigua.',
};

export function getCobrosVocabulary(
  vertical?: CobrosVertical | string | null,
): CobrosVocabulary {
  switch (vertical) {
    case 'AGUA':
      return AGUA_VOCABULARY;
    case 'GENERICO':
      return GENERICO_VOCABULARY;
    case 'COLEGIO':
    default:
      return COLEGIO_VOCABULARY;
  }
}
