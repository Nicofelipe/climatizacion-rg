import { normalizeAiReading, RawAiReading } from '../utils/receiptAiReading';

/*
 * Lectura de boletas con Google Gemini (plan gratuito de Google AI Studio).
 * Se activa con GEMINI_API_KEY; sin ella la app sigue leyendo en el equipo como siempre.
 * La clave nunca sale del servidor y la foto solo viaja a Google para esta lectura.
 */
const endpoint = (model: string) => `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
export const aiReaderEnabled = () => Boolean(process.env.GEMINI_API_KEY);

const prompt = `Eres un asistente contable chileno. Lee la foto de una boleta o factura chilena y extrae sus datos.
Reglas:
- Montos en pesos chilenos enteros. En Chile el punto separa miles: "$12.345" es 12345.
- total: el monto final pagado (TOTAL, TOTAL A PAGAR, MONTO TOTAL). Nunca un subtotal, el efectivo entregado, el vuelto, la propina ni el pago con tarjeta.
- net: monto neto o afecto, si aparece. vat: el IVA impreso (19%), si aparece; si el documento es exento, 0.
- exempt: monto exento, si aparece. specificTax: impuesto específico de combustibles (Imp. Esp., Impto. Específico, IEC), si aparece.
- folio: el número del documento (Folio, N°, Boleta Electrónica N°). Nunca un RUT, un código de autorización, de caja, de terminal ni de resolución del SII.
- Voucher de tarjeta que dice "Válido como boleta" (Transbank, Getnet, SumUp, Mercado Pago u otro): es una boleta electrónica. documentType BOLETA; folio el "N° Boleta" si aparece, si no el "N° de operación"; supplierName y supplierRut del comercio.
- date: fecha de emisión en formato AAAA-MM-DD. En Chile se escribe día/mes/año: "02/12/26" es el 2 de diciembre de 2026 (2026-12-02), nunca el 12 de febrero.
- supplierName y supplierRut: el comercio EMISOR (arriba del documento, junto a "R.U.T."), no el cliente.
- Tipos de documento que vas a ver y de dónde sale cada dato:
  · Boleta electrónica (afecta) y ticket de supermercado o farmacia: el total ya incluye IVA; vat solo si está impreso ("IVA", "IVA incluido", "El IVA de esta boleta es"). Folio: "Boleta Electrónica N°" o "Folio".
  · Boleta o factura EXENTA (dice "exenta" o "no afecta"): vat 0 y exempt igual al total.
  · Factura electrónica: trae neto, IVA 19% y total; el emisor es quien la emite (arriba), no el cliente ("Señor(es)"). Folio: "Factura Electrónica N°".
  · Boleta de papel (talonario timbrado por el SII): el folio suele estar impreso en rojo o arriba a la derecha.
  · Combustible: puede traer impuesto específico; no lo sumes al IVA.
  · Estacionamiento, peaje o TAG: muchas veces exenta; si no hay IVA impreso, vat null.
- documentType: FACTURA solo si dice factura; BOLETA para boletas, boletas electrónicas y vouchers "válido como boleta"; OTRO si es un voucher de tarjeta que no dice "válido como boleta", una cotización, nota de venta, guía de despacho, nota de crédito, boleta de honorarios u otro papel.
- category: el tipo de gasto más probable. summary: qué se compró, en pocas palabras (máximo 12).
- Si un dato no se ve o no estás seguro, usa null y explícalo en doubts. Nunca inventes ni calcules un dato que no esté impreso.
- legibility: qué tan legible es la foto.`;

const schema = {
  type: 'OBJECT',
  properties: {
    isReceipt: { type: 'BOOLEAN' },
    documentType: { type: 'STRING', enum: ['BOLETA', 'FACTURA', 'OTRO'] },
    folio: { type: 'STRING', nullable: true },
    date: { type: 'STRING', nullable: true },
    supplierName: { type: 'STRING', nullable: true },
    supplierRut: { type: 'STRING', nullable: true },
    total: { type: 'INTEGER', nullable: true },
    net: { type: 'INTEGER', nullable: true },
    vat: { type: 'INTEGER', nullable: true },
    exempt: { type: 'INTEGER', nullable: true },
    specificTax: { type: 'INTEGER', nullable: true },
    category: { type: 'STRING', enum: ['COLACION', 'COMBUSTIBLE', 'MATERIALES', 'INSUMOS', 'ESTACIONAMIENTO', 'OTROS'] },
    summary: { type: 'STRING', nullable: true },
    legibility: { type: 'STRING', enum: ['BUENA', 'REGULAR', 'MALA'] },
    doubts: { type: 'ARRAY', items: { type: 'STRING' } },
  },
  required: ['isReceipt', 'documentType', 'category', 'legibility', 'doubts'],
};

export class AiReaderError extends Error {
  constructor(public code: 'AI_DISABLED' | 'AI_BUSY' | 'AI_FAILED') { super(code); }
}

/** Modelos en orden de preferencia. Google retira modelos con frecuencia: si uno no existe o está saturado, se prueba el siguiente. */
export const DEFAULT_MODELS = 'gemini-3.5-flash-lite,gemini-flash-lite-latest,gemini-flash-latest';
export function geminiModels(value = process.env.GEMINI_MODEL) {
  const list = (value || DEFAULT_MODELS).split(',').map(item => item.trim()).filter(item => /^[\w.-]{3,60}$/.test(item));
  return list.length ? list.slice(0, 4) : DEFAULT_MODELS.split(',');
}

type GeminiBody = { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] } | null;

export async function readReceiptWithAi(image: Buffer, mimeType: string, fetchImpl: typeof fetch = fetch) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new AiReaderError('AI_DISABLED');
  const body = JSON.stringify({
    contents: [{ role: 'user', parts: [{ inline_data: { mime_type: mimeType, data: image.toString('base64') } }, { text: prompt }] }],
    generationConfig: { temperature: 0, responseMimeType: 'application/json', responseSchema: schema },
  });
  let busy = false;
  for (const model of geminiModels()) {
    const response = await fetchImpl(endpoint(model), {
      method: 'POST', body, signal: AbortSignal.timeout(20_000),
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    }).catch(() => null);
    // Sin respuesta, modelo retirado (404), cuota (429) o saturado (5xx): se intenta con el siguiente.
    if (!response) { console.error(`Gemini ${model}: sin respuesta`); continue; }
    if (!response.ok) { busy ||= response.status === 429; console.error(`Gemini ${model} respondió`, response.status); continue; }
    const result = await response.json().catch(() => null) as GeminiBody;
    // Los modelos que "piensan" pueden devolver partes de razonamiento: solo vale la respuesta final.
    const output = result?.candidates?.[0]?.content?.parts?.filter(part => !part.thought).map(part => part.text ?? '').join('') ?? '';
    let raw: RawAiReading;
    try { raw = JSON.parse(output); } catch { console.error(`Gemini ${model}: respuesta sin JSON`); continue; }
    if (raw && typeof raw === 'object') return normalizeAiReading(raw);
  }
  throw new AiReaderError(busy ? 'AI_BUSY' : 'AI_FAILED');
}
