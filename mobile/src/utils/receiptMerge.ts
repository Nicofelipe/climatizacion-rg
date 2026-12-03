import type { Confidence, ReadingField, ReceiptReading } from './receiptOcrParser';
import { validRut } from './receiptText';

/** Lectura del servidor (Gemini), ya validada allá: backend/src/utils/receiptAiReading.ts. */
export interface AiReading {
  isReceipt: boolean;
  documentType: 'BOLETA' | 'FACTURA';
  receiptNumber: string; expenseDate: string; supplierName: string; supplierRut: string;
  totalAmount: string; netAmount: string; vatAmount: string; exemptAmount: string; specificTaxAmount: string;
  vatSource: 'CALCULATED' | 'RECEIPT' | 'EXEMPT' | 'FUEL' | null;
  suggestedType: number | null;
  description: string;
  consistent: boolean;
  legibility: 'BUENA' | 'REGULAR' | 'MALA';
  warnings: string[];
}

const fields: ReadingField[] = ['receiptNumber', 'expenseDate', 'totalAmount', 'vatAmount', 'supplierName', 'supplierRut'];
const money: ReadingField[] = ['totalAmount', 'vatAmount'];
const labels: Record<ReadingField, string> = {
  receiptNumber: 'el número', expenseDate: 'la fecha', totalAmount: 'el total', vatAmount: 'el IVA', supplierName: 'el comercio', supplierRut: 'el RUT',
};

const same = (field: ReadingField, a: string, b: string) => {
  if (field === 'supplierRut') return validRut(a) === validRut(b);
  if (field === 'receiptNumber') return a.replace(/^0+/, '') === b.replace(/^0+/, '');
  if (field === 'supplierName') return a.trim().toLowerCase() === b.trim().toLowerCase();
  return a === b;
};

/**
 * Une la lectura del equipo con la del servidor.
 * - Lo que viene del timbre del SII (exacto) nunca se reemplaza.
 * - Si la lectura avanzada trae un dato, manda; si el equipo leyó otra cosa, queda «Revisar».
 * - Montos que no cuadran entre sí (si la boleta trae neto e IVA), o una foto poco legible, también quedan para revisar.
 */
export function mergeReadings(local: ReceiptReading | null, ai: AiReading): ReceiptReading {
  const confidence = {} as Record<ReadingField, Confidence>;
  const value = {} as Record<ReadingField, string>;
  const disagreements: string[] = [];
  for (const field of fields) {
    const mine = local?.[field] ?? '', theirs = ai[field] ?? '';
    const known = local?.confidence[field];
    if (known === 'exact' && mine) { value[field] = mine; confidence[field] = 'exact'; continue; }
    if (theirs) {
      value[field] = theirs;
      const conflict = Boolean(mine) && !same(field, mine, theirs);
      if (conflict) disagreements.push(labels[field]);
      confidence[field] = conflict || ai.legibility === 'MALA' || (money.includes(field) && !ai.consistent && Boolean(ai.netAmount && ai.vatAmount)) ? 'review' : 'read';
    } else {
      value[field] = mine;
      confidence[field] = mine ? known ?? 'review' : 'missing';
    }
  }
  const fromTimbre = Boolean(local?.fromTimbre);
  // El IVA impreso solo cuenta si el total también es el que se usará.
  const vatSource = fromTimbre && local?.vatSource === 'EXEMPT' ? 'EXEMPT' : ai.vatSource ?? local?.vatSource ?? null;
  const warnings = [...ai.warnings];
  if (disagreements.length) warnings.push(`Las dos lecturas no coinciden en ${disagreements.join(', ')}: compáralo con la foto.`);
  const missing = fields.filter(field => !value[field] && field !== 'vatAmount' && field !== 'supplierRut').map(field => labels[field]);
  if (missing.length) warnings.push(`Completa ${missing.join(', ')}.`);
  return {
    ...value,
    specificTaxAmount: ai.specificTaxAmount || local?.specificTaxAmount || '',
    documentType: fromTimbre ? local!.documentType : ai.documentType,
    vatSource,
    suggestedType: ai.suggestedType ?? local?.suggestedType ?? null,
    description: ai.description,
    confidence, fromTimbre, warnings: [...new Set(warnings)],
    enhanced: true,
  };
}
