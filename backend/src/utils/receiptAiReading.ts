import { includedVat } from './receiptTax';
import { normalizeRut } from './rut';

/** Lo que devuelve el modelo, tal cual. Nada de esto se usa sin pasar por `normalizeAiReading`. */
export interface RawAiReading {
  isReceipt?: unknown; documentType?: unknown; folio?: unknown; date?: unknown;
  supplierName?: unknown; supplierRut?: unknown;
  total?: unknown; net?: unknown; vat?: unknown; exempt?: unknown; specificTax?: unknown;
  category?: unknown; summary?: unknown; legibility?: unknown; doubts?: unknown;
}

export type AiVatSource = 'CALCULATED' | 'RECEIPT' | 'EXEMPT' | 'FUEL' | null;

/** Lectura validada, con los mismos nombres y formato (texto) que el formulario de la app. */
export interface AiReading {
  isReceipt: boolean;
  documentType: 'BOLETA' | 'FACTURA';
  receiptNumber: string; expenseDate: string; supplierName: string; supplierRut: string;
  totalAmount: string; netAmount: string; vatAmount: string; exemptAmount: string; specificTaxAmount: string;
  vatSource: AiVatSource;
  suggestedType: number | null;
  description: string;
  /** neto + IVA + exento + impuesto específico = total (con $2 de tolerancia por redondeo). */
  consistent: boolean;
  legibility: 'BUENA' | 'REGULAR' | 'MALA';
  warnings: string[];
}

// Identificadores del catálogo de tipos de gasto (database/seeds y migración 020).
const categories: Record<string, number> = { COLACION: 1, COMBUSTIBLE: 2, MATERIALES: 3, INSUMOS: 4, OTROS: 5, ESTACIONAMIENTO: 6 };
const MAX_AMOUNT = 999_999_999;

const text = (value: unknown, max: number) => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';

/** Monto en pesos enteros. Acepta número o texto chileno ("$12.345"); descarta decimales sospechosos y valores imposibles. */
export function aiAmount(value: unknown): number | null {
  let amount: number;
  if (typeof value === 'number') amount = value;
  else if (typeof value === 'string' && /^\s*\$?\s*\d{1,3}(?:[.\s]\d{3})*(?:,0+)?\s*$|^\s*\$?\s*\d+\s*$/.test(value)) amount = Number(value.replace(/[^\d,]/g, '').split(',')[0]);
  else return null;
  return Number.isSafeInteger(amount) && amount > 0 && amount <= MAX_AMOUNT ? amount : null;
}

/** Fecha real AAAA-MM-DD, no futura (se admite un día por zona horaria). */
export function aiDate(value: unknown, now = new Date()): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
  const date = new Date(`${value}T12:00:00Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return '';
  if (date.getTime() > now.getTime() + 36 * 3600_000 || date.getUTCFullYear() < 2000) return '';
  return value;
}

/** Folio: solo dígitos (y letras en casos raros), sin el "N°" ni ceros sobrantes de formato. */
export function aiFolio(value: unknown): string {
  const raw = text(value, 40).replace(/^(?:N[°ºo.]?|FOLIO|NRO\.?|NUMERO)\s*:?\s*/i, '');
  if (!/^[A-Z0-9-]{1,30}$/i.test(raw)) return '';
  // Un RUT no es un folio.
  return normalizeRut(raw) && /-/.test(raw) ? '' : raw;
}

export function normalizeAiReading(raw: RawAiReading, now = new Date()): AiReading {
  const warnings: string[] = Array.isArray(raw.doubts)
    ? raw.doubts.map(item => text(item, 160)).filter(Boolean).slice(0, 4) : [];
  const total = aiAmount(raw.total);
  let net = aiAmount(raw.net), vat = typeof raw.vat === 'number' && raw.vat === 0 ? 0 : aiAmount(raw.vat);
  const exempt = aiAmount(raw.exempt) ?? 0;
  let specific = aiAmount(raw.specificTax) ?? 0;
  if (total !== null && specific >= total) specific = 0;

  // El IVA nunca supera el 19% incluido en la parte afecta; si lo hace, se leyó mal.
  if (vat !== null && total !== null && vat > includedVat(Math.max(total - specific, 1)) + 1) {
    vat = null; net = null;
    warnings.push('El IVA leído no es posible para ese total. Revísalo en la foto.');
  }
  const consistent = total !== null && net !== null && vat !== null && Math.abs(net + vat + exempt + specific - total) <= 2;
  if (total !== null && net !== null && vat !== null && !consistent) warnings.push('Neto, IVA y total no cuadran entre sí. Revisa los montos.');

  const rutText = text(raw.supplierRut, 20);
  const supplierRut = normalizeRut(rutText) ?? '';
  if (rutText && !supplierRut) warnings.push('El RUT leído no tiene un dígito verificador válido.');

  const category = typeof raw.category === 'string' ? categories[raw.category] ?? null : null;
  let vatSource: AiVatSource = null;
  if (specific > 0 && total !== null) vatSource = 'FUEL';
  else if (vat === 0 || (vat === null && exempt > 0 && total !== null && exempt === total)) vatSource = 'EXEMPT';
  else if (vat !== null && total !== null) vatSource = Math.abs(vat - includedVat(total)) <= 1 ? 'CALCULATED' : 'RECEIPT';

  const legibility = raw.legibility === 'BUENA' || raw.legibility === 'REGULAR' || raw.legibility === 'MALA' ? raw.legibility : 'REGULAR';
  const isReceipt = raw.isReceipt !== false;
  if (!isReceipt) warnings.unshift('La foto no parece una boleta o factura. Revisa que sea el documento correcto.');
  else if (raw.documentType === 'OTRO') warnings.unshift('Parece un documento que no sirve de respaldo tributario (voucher sin «Válido como boleta», cotización, guía de despacho, nota de crédito u honorarios): pide la boleta o factura al comercio, porque sin ella el gasto no sirve como respaldo ante el SII.');
  if (legibility === 'MALA') warnings.unshift('La foto se ve poco legible: compara cada dato con el papel.');

  const show = (value: number | null) => value === null ? '' : String(value);
  return {
    isReceipt,
    documentType: raw.documentType === 'FACTURA' ? 'FACTURA' : 'BOLETA',
    receiptNumber: aiFolio(raw.folio),
    expenseDate: aiDate(raw.date, now),
    supplierName: text(raw.supplierName, 120),
    supplierRut,
    totalAmount: show(total), netAmount: show(net), vatAmount: vat === 0 ? '0' : show(vat), exemptAmount: exempt ? String(exempt) : '',
    specificTaxAmount: specific ? String(specific) : '',
    vatSource, suggestedType: category, description: text(raw.summary, 200),
    consistent, legibility, warnings: [...new Set(warnings)],
  };
}
