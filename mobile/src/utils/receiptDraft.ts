import type { ReceiptReading } from './receiptOcrParser';

/**
 * Fotos ya leídas que esperan ser completadas en el formulario (carga de varias boletas).
 * Viven solo en memoria mientras la app está abierta: así el formulario no vuelve a leer la foto.
 */
export interface ReceiptDraft { uri: string; mimeType: string | null; reading: ReceiptReading | null }
const drafts = new Map<string, ReceiptDraft>();
let next = 0;

export function putDraft(draft: ReceiptDraft) {
  const key = `d${Date.now().toString(36)}${(next++).toString(36)}`;
  drafts.set(key, draft);
  return key;
}

export function takeDraft(key: string | undefined) {
  if (!key) return null;
  const draft = drafts.get(key) ?? null;
  drafts.delete(key);
  return draft;
}

/** Resultado de un borrador completado en el formulario, para que «Subir varias» lo marque como guardado. */
const finished = new Map<string, number>();
export function finishDraft(key: string, expenseId: number) { finished.set(key, expenseId); }
export function draftResult(key: string) { return finished.get(key) ?? null; }
