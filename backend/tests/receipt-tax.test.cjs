require('tsx/cjs');
const {test}=require('node:test'),assert=require('node:assert/strict');
const {receiptTax,includedVat,parseSpecificTax,parseVat}=require('../src/utils/receiptTax.ts');

test('19% incluido: neto redondeado y el IVA es el resto',()=>{
  assert.deepEqual(receiptTax(11900,'CALCULATED'),{source:'CALCULATED',taxRate:19,vat:1900,net:10000,specificTax:0});
  assert.equal(includedVat(1000),160); // 1000/1,19 = 840,34 → neto 840, IVA 160
  const r=receiptTax(12345,'CALCULATED');assert.equal(r.net+r.vat,12345);
});

test('IVA impreso: se copia y no puede superar 19/119 del total (+$1)',()=>{
  assert.equal(receiptTax(11900,'RECEIPT',1500).net,10400);
  assert.equal(receiptTax(11900,'RECEIPT',1901).vat,1901);
  assert.throws(()=>receiptTax(11900,'RECEIPT',1902),/VAT_INVALID/);
  assert.throws(()=>receiptTax(11900,'RECEIPT',0),/VAT_INVALID/);
});

test('combustible: el 19% se calcula sobre el total menos el impuesto específico',()=>{
  // 50.000 con $8.500 de impuesto específico: base 41.500 → neto afecto 34.874, IVA 6.626.
  const r=receiptTax(50000,'FUEL',null,8500);
  assert.deepEqual(r,{source:'FUEL',taxRate:19,vat:6626,net:43374,specificTax:8500});
  assert.equal(r.net+r.vat,50000);
  assert.equal(r.vat,includedVat(50000-8500));
  // Sin impuesto específico equivale al 19% incluido.
  assert.equal(receiptTax(50000,'FUEL',null,0).vat,includedVat(50000));
  // El IVA de combustible siempre es menor que el 19% del total completo.
  assert.ok(r.vat<includedVat(50000));
});

test('combustible: el impuesto específico es obligatorio, entero y menor que el total',()=>{
  assert.throws(()=>receiptTax(50000,'FUEL',null,null),/SPECIFIC_TAX_INVALID/);
  assert.throws(()=>receiptTax(50000,'FUEL',null,50000),/SPECIFIC_TAX_INVALID/);
  assert.throws(()=>receiptTax(50000,'FUEL',null,-1),/SPECIFIC_TAX_INVALID/);
  assert.throws(()=>receiptTax(50000,'FUEL',null,10.5),/SPECIFIC_TAX_INVALID/);
  assert.equal(parseSpecificTax('FUEL','8500'),8500);
  assert.equal(parseSpecificTax('CALCULATED','8500'),null);
  assert.throws(()=>parseSpecificTax('FUEL',''),/SPECIFIC_TAX_INVALID/);
});

test('exento y no informado: IVA cero; las otras opciones no guardan impuesto específico',()=>{
  assert.deepEqual(receiptTax(5000,'EXEMPT'),{source:'EXEMPT',taxRate:0,vat:0,net:5000,specificTax:0});
  assert.equal(receiptTax(5000,'NOT_STATED').vat,0);
  assert.equal(receiptTax(5000,'CALCULATED',null,999).specificTax,0);
  assert.deepEqual(parseVat('FUEL',undefined,'CALCULATED'),{source:'FUEL',vat:null});
});
