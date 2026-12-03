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
- folio: el número del documento (Folio, N°, Boleta Electrónica N°). Nunca un RUT, un número de autorización, de caja, de transacción ni de resolución del SII.
- date: fecha de emisión en formato AAAA-MM-DD.
- supplierName y supplierRut: el comercio EMISOR (arriba del documento, junto a "R.U.T."), no el cliente.
- documentType: FACTURA solo si dice factura; BOLETA para boletas y boletas electrónicas; OTRO si es un voucher de tarjeta u otro papel.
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

export async function readReceiptWithAi(image: Buffer, mimeType: string, fetchImpl: typeof fetch = fetch) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new AiReaderError('AI_DISABLED');
  const response = await fetchImpl(endpoint(process.env.GEMINI_MODEL || 'gemini-2.5-flash'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    signal: AbortSignal.timeout(30_000),
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ inline_data: { mime_type: mimeType, data: image.toString('base64') } }, { text: prompt }] }],
      generationConfig: { temperature: 0, responseMimeType: 'application/json', responseSchema: schema },
    }),
  }).catch(() => { throw new AiReaderError('AI_FAILED'); });
  if (response.status === 429) throw new AiReaderError('AI_BUSY');
  if (!response.ok) { console.error('Gemini respondió', response.status); throw new AiReaderError('AI_FAILED'); }
  const body = await response.json().catch(() => null) as { candidates?: { content?: { parts?: { text?: string }[] } }[] } | null;
  const output = body?.candidates?.[0]?.content?.parts?.map(part => part.text ?? '').join('') ?? '';
  let raw: RawAiReading;
  try { raw = JSON.parse(output); } catch { throw new AiReaderError('AI_FAILED'); }
  if (!raw || typeof raw !== 'object') throw new AiReaderError('AI_FAILED');
  return normalizeAiReading(raw);
}
