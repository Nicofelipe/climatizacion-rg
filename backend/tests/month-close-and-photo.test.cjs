require('tsx/cjs');
const {test}=require('node:test'),assert=require('node:assert/strict');
const {photoLink}=require('../src/services/expenseReport.service.ts');
const {closingMonth}=require('../../mobile/src/utils/monthClose.ts');

test('el Excel enlaza la foto en Drive o el detalle en la app, nunca texto ajeno',()=>{
  process.env.APP_URL='https://boletas.clepit.cl';
  assert.equal(photoLink({Id:7,FileProvider:'GOOGLE_DRIVE',FileProviderFileId:'1AbC_def-123456789'}),'https://drive.google.com/file/d/1AbC_def-123456789/view');
  assert.equal(photoLink({Id:7,FileProvider:'LOCAL',FileProviderFileId:'7/x.jpg'}),'https://boletas.clepit.cl/expenses/7');
  assert.equal(photoLink({Id:7,FileProvider:'GOOGLE_DRIVE',FileProviderFileId:'"><script>'}),'https://boletas.clepit.cl/expenses/7');
  assert.equal(photoLink({Id:7,FileProvider:null,FileProviderFileId:null}),null);
  delete process.env.APP_URL;
});

test('recordatorio de cierre: desde el 25 el mes en curso; del 1 al 5 el anterior (hora de Chile)',()=>{
  assert.deepEqual(closingMonth(new Date('2026-11-25T15:00:00Z')),{period:'2026-11',daysLeft:5,ended:false});
  assert.deepEqual(closingMonth(new Date('2026-11-30T15:00:00Z')),{period:'2026-11',daysLeft:0,ended:false});
  assert.deepEqual(closingMonth(new Date('2027-01-03T15:00:00Z')),{period:'2026-12',daysLeft:0,ended:true});
  assert.equal(closingMonth(new Date('2026-12-15T15:00:00Z')),null);
  // 1 de diciembre 01:00 UTC todavía es 30 de noviembre en Chile.
  assert.equal(closingMonth(new Date('2026-12-01T01:00:00Z')).period,'2026-11');
});
