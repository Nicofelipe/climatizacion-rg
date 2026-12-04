require('tsx/cjs');
const {test}=require('node:test'),assert=require('node:assert/strict');
const {normalizeAiReading,aiAmount,aiDate,aiFolio}=require('../src/utils/receiptAiReading.ts');
const {readReceiptWithAi,AiReaderError,geminiModels}=require('../src/services/receiptAi.service.ts');
const now=new Date('2026-12-03T15:00:00Z');

test('boleta afecta: neto + IVA cuadran y se propone 19% incluido',()=>{
  const r=normalizeAiReading({isReceipt:true,documentType:'BOLETA',folio:'N° 004512',date:'2026-12-01',supplierName:' Ferretería  El Tornillo ',supplierRut:'76.123.456-0',total:11900,net:10000,vat:1900,category:'MATERIALES',summary:'Tornillos y tarugos',legibility:'BUENA',doubts:[]},now);
  assert.deepEqual([r.receiptNumber,r.expenseDate,r.supplierName,r.totalAmount,r.vatAmount,r.vatSource,r.suggestedType,r.consistent],['004512','2026-12-01','Ferretería El Tornillo','11900','1900','CALCULATED',3,true]);
  assert.equal(r.supplierRut,'76123456-0');
  const bad=normalizeAiReading({supplierRut:'76.123.456-9',category:'OTROS',legibility:'BUENA',doubts:[]},now);
  assert.equal(bad.supplierRut,'');assert.ok(bad.warnings.some(w=>/RUT/.test(w)),'dígito verificador inválido');
});

test('combustible: impuesto específico, IVA sobre el resto y tipo Combustible',()=>{
  const r=normalizeAiReading({isReceipt:true,documentType:'BOLETA',folio:'990001',date:'2026-12-02',total:30000,net:21429,vat:4071,specificTax:4500,category:'COMBUSTIBLE',legibility:'BUENA',doubts:[]},now);
  assert.deepEqual([r.vatSource,r.specificTaxAmount,r.vatAmount,r.suggestedType,r.consistent],['FUEL','4500','4071',2,true]);
});

test('lo imposible se descarta: IVA mayor al posible, fecha futura o inexistente, RUT como folio',()=>{
  const r=normalizeAiReading({total:10000,vat:5000,net:5000,date:'2027-01-15',folio:'76.086.428-5',category:'OTROS',legibility:'REGULAR',doubts:[]},now);
  assert.deepEqual([r.vatAmount,r.netAmount,r.expenseDate,r.receiptNumber,r.vatSource],['','','','',null]);
  assert.ok(r.warnings.some(w=>/IVA/.test(w)));
  assert.equal(aiDate('2026-02-30',now),'');
  assert.equal(aiDate('2026-12-04',now),'2026-12-04','un día de margen por zona horaria');
  assert.equal(aiDate('2026-12-06',now),'');
});

test('montos chilenos y números raros',()=>{
  assert.equal(aiAmount('$12.345'),12345);assert.equal(aiAmount('12345'),12345);assert.equal(aiAmount(12345),12345);
  assert.equal(aiAmount('12,5'),null);assert.equal(aiAmount(12.5),null);assert.equal(aiAmount(-1),null);assert.equal(aiAmount(0),null);
  assert.equal(aiAmount(1e12),null);assert.equal(aiAmount('$1.234,00'),1234);
  assert.equal(aiFolio('Folio: 778899'),'778899');assert.equal(aiFolio('N° 12'),'12');assert.equal(aiFolio('abc def'),'');
});

test('cuando no cuadran se avisa; exento y vouchers',()=>{
  const r=normalizeAiReading({total:12000,net:10000,vat:1900,category:'OTROS',legibility:'BUENA',doubts:['El total está borroso']},now);
  assert.equal(r.consistent,false);assert.ok(r.warnings.some(w=>/no cuadran/.test(w)));assert.ok(r.warnings.includes('El total está borroso'));
  assert.equal(normalizeAiReading({total:5000,vat:0,category:'OTROS',legibility:'BUENA',doubts:[]},now).vatSource,'EXEMPT');
  const v=normalizeAiReading({isReceipt:false,documentType:'OTRO',total:5000,category:'OTROS',legibility:'MALA',doubts:[]},now);
  assert.equal(v.isReceipt,false);assert.match(v.warnings[0],/poco legible|no parece/);
  const otro=normalizeAiReading({isReceipt:true,documentType:'OTRO',total:5000,category:'OTROS',legibility:'BUENA',doubts:[]},now);
  assert.equal(otro.documentType,'BOLETA');assert.match(otro.warnings[0],/respaldo tributario/);
  assert.equal(normalizeAiReading({total:5000,vat:'mucho',category:'XX',legibility:'?',doubts:'no'},now).suggestedType,null);
});

test('el servicio llama a Gemini con la clave en cabecera y valida la respuesta',async()=>{
  const prev={k:process.env.GEMINI_API_KEY,m:process.env.GEMINI_MODEL};process.env.GEMINI_API_KEY='test-only-key';delete process.env.GEMINI_MODEL;
  try{
    let seen;
    const fake=async(url,init)=>{seen={url,init};return new Response(JSON.stringify({candidates:[{content:{parts:[{text:JSON.stringify({isReceipt:true,documentType:'BOLETA',folio:'123',date:'2026-12-01',total:1190,vat:190,net:1000,category:'COLACION',legibility:'BUENA',doubts:[]})}]}}]}),{status:200});};
    const r=await readReceiptWithAi(Buffer.from('img'),'image/jpeg',fake);
    assert.equal(r.totalAmount,'1190');assert.equal(r.suggestedType,1);
    assert.match(seen.url,/gemini-3\.5-flash-lite:generateContent$/);
    assert.equal(seen.init.headers['x-goog-api-key'],'test-only-key');
    assert.equal(seen.url.includes('test-only-key'),false,'la clave no va en la URL');
    const body=JSON.parse(seen.init.body);assert.equal(body.contents[0].parts[0].inline_data.mime_type,'image/jpeg');
    await assert.rejects(readReceiptWithAi(Buffer.from('x'),'image/jpeg',async()=>new Response('{}',{status:429})),e=>e instanceof AiReaderError&&e.code==='AI_BUSY');
    // Si el primer modelo fue retirado o está saturado, se usa el siguiente.
    const tried=[];const ok=JSON.stringify({candidates:[{content:{parts:[{text:'pensando…',thought:true},{text:JSON.stringify({isReceipt:true,documentType:'BOLETA',total:5000,category:'OTROS',legibility:'BUENA',doubts:[]})}]}}]});
    const fallback=await readReceiptWithAi(Buffer.from('x'),'image/jpeg',async url=>{tried.push(url.split('/models/')[1]);return tried.length===1?new Response('{}',{status:404}):tried.length===2?new Response('{}',{status:503}):new Response(ok,{status:200});});
    assert.equal(fallback.totalAmount,'5000');assert.equal(tried.length,3,'probó tres modelos');
    assert.deepEqual(geminiModels('modelo-a, modelo-b'),['modelo-a','modelo-b']);assert.deepEqual(geminiModels('mal modelo!'),geminiModels(''));
    await assert.rejects(readReceiptWithAi(Buffer.from('x'),'image/jpeg',async()=>new Response('{"candidates":[{"content":{"parts":[{"text":"no es json"}]}}]}',{status:200})),e=>e.code==='AI_FAILED');
    await assert.rejects(readReceiptWithAi(Buffer.from('x'),'image/jpeg',async()=>{throw new Error('red caída');}),e=>e.code==='AI_FAILED');
    delete process.env.GEMINI_API_KEY;
    await assert.rejects(readReceiptWithAi(Buffer.from('x'),'image/jpeg',fake),e=>e.code==='AI_DISABLED');
  }finally{if(prev.k===undefined)delete process.env.GEMINI_API_KEY;else process.env.GEMINI_API_KEY=prev.k;if(prev.m!==undefined)process.env.GEMINI_MODEL=prev.m;}
});
