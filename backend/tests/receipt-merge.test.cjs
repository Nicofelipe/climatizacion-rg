require('tsx/cjs');
const {test}=require('node:test'),assert=require('node:assert/strict');
const {mergeReadings}=require('../../mobile/src/utils/receiptMerge.ts');
const {parseReceiptText}=require('../../mobile/src/utils/receiptOcrParser.ts');
const ai=(extra={})=>({isReceipt:true,documentType:'BOLETA',receiptNumber:'4512',expenseDate:'2026-12-01',supplierName:'Ferretería El Tornillo',supplierRut:'76123456-0',
  totalAmount:'11900',netAmount:'10000',vatAmount:'1900',exemptAmount:'',specificTaxAmount:'',vatSource:'CALCULATED',suggestedType:3,description:'Tornillos',consistent:true,legibility:'BUENA',warnings:[],...extra});

test('sin lectura del equipo, la avanzada completa todo como «Leído»',()=>{
  const r=mergeReadings(null,ai());
  assert.deepEqual([r.receiptNumber,r.expenseDate,r.totalAmount,r.vatAmount,r.supplierRut,r.suggestedType,r.description,r.enhanced],['4512','2026-12-01','11900','1900','76123456-0',3,'Tornillos',true]);
  assert.ok(Object.values(r.confidence).every(c=>c==='read'));
  assert.deepEqual(r.warnings,[]);
});

test('la avanzada completa lo que el equipo no leyó; si difieren, queda «Revisar»',()=>{
  const local=parseReceiptText('FERRETERIA EL TORNILLO\nTOTAL $11.000');
  const r=mergeReadings(local,ai());
  assert.equal(r.totalAmount,'11900');assert.equal(r.confidence.totalAmount,'review');
  assert.equal(r.receiptNumber,'4512');assert.equal(r.confidence.receiptNumber,'read');
  assert.ok(r.warnings.some(w=>/no coinciden en el total/.test(w)));
});

test('el timbre del SII manda sobre la lectura avanzada',()=>{
  const local={receiptNumber:'777',expenseDate:'2026-11-30',totalAmount:'5000',vatAmount:'',supplierName:'',supplierRut:'76086428-5',specificTaxAmount:'',
    documentType:'FACTURA',vatSource:null,suggestedType:null,fromTimbre:true,warnings:[],
    confidence:{receiptNumber:'exact',expenseDate:'exact',totalAmount:'exact',vatAmount:'missing',supplierName:'missing',supplierRut:'exact'}};
  const r=mergeReadings(local,ai());
  assert.deepEqual([r.receiptNumber,r.expenseDate,r.totalAmount,r.supplierRut,r.documentType],['777','2026-11-30','5000','76086428-5','FACTURA']);
  assert.equal(r.confidence.totalAmount,'exact');
  assert.equal(r.supplierName,'Ferretería El Tornillo');assert.equal(r.confidence.supplierName,'read');
});

test('foto poco legible o montos que no cuadran: todo a revisar; faltantes se piden',()=>{
  const r=mergeReadings(null,ai({legibility:'MALA',warnings:['La foto se ve poco legible: compara cada dato con el papel.']}));
  assert.ok(Object.values(r.confidence).every(c=>c==='review'));
  const m=mergeReadings(null,ai({consistent:false,receiptNumber:'',expenseDate:''}));
  assert.equal(m.confidence.totalAmount,'review');assert.equal(m.confidence.receiptNumber,'missing');
  assert.ok(m.warnings.some(w=>/Completa el número, la fecha/.test(w)));
});

test('combustible: la avanzada aporta el impuesto específico y la opción de IVA',()=>{
  const r=mergeReadings(null,ai({vatSource:'FUEL',specificTaxAmount:'4500',totalAmount:'30000',vatAmount:'4071',suggestedType:2}));
  assert.deepEqual([r.vatSource,r.specificTaxAmount,r.suggestedType],['FUEL','4500',2]);
  // RUT y folio iguales con otro formato no cuentan como diferencia.
  const local=parseReceiptText('R.U.T.: 76.123.456-0\nBOLETA ELECTRONICA N° 004512\nTOTAL $11.900');
  const same=mergeReadings(local,ai());
  assert.equal(same.confidence.supplierRut,'read');assert.equal(same.confidence.receiptNumber,'read');
});

test('sin neto impreso no se puede comprobar la suma: no se marca para revisar',()=>{
  const r=mergeReadings(null,ai({netAmount:'',consistent:false,totalAmount:'21300',vatAmount:'3401'}));
  assert.equal(r.confidence.totalAmount,'read');assert.equal(r.confidence.vatAmount,'read');
});
