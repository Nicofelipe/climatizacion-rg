require('tsx/cjs');
const {test}=require('node:test'),assert=require('node:assert/strict');
let storage=null,token=null;
function stub(relativePath,exports){const filename=require.resolve(relativePath);require.cache[filename]={id:filename,filename,loaded:true,exports};}
stub('../src/services/storage.service.ts',{getCompanyStorage:async()=>storage});
stub('../src/services/storageCredential.service.ts',{getStorageRefreshToken:async()=>token});
stub('../src/services/googleDrive.service.ts',{});
const {receiptDestination}=require('../src/services/receiptStorage.service.ts');

test('las fotos van al servidor hasta que la empresa conecta Drive, y después a Drive',async()=>{
  const previous=process.env.RECEIPT_STORAGE;delete process.env.RECEIPT_STORAGE;
  try{
    storage=null;token=null;assert.equal(await receiptDestination(1),'LOCAL','sin conexión');
    storage={Id:1,IsActive:true,RootFolderId:null};assert.equal(await receiptDestination(1),'LOCAL','sin carpeta');
    storage={Id:1,IsActive:true,RootFolderId:'folder'};assert.equal(await receiptDestination(1),'LOCAL','sin permiso guardado');
    token='refresh';assert.equal(await receiptDestination(1),'GOOGLE_DRIVE','conectado');
    storage={Id:1,IsActive:false,RootFolderId:'folder'};assert.equal(await receiptDestination(1),'LOCAL','desactivado');
    storage={Id:1,IsActive:true,RootFolderId:'folder'};process.env.RECEIPT_STORAGE='local';
    assert.equal(await receiptDestination(1),'LOCAL','RECEIPT_STORAGE=local manda');
  }finally{if(previous===undefined)delete process.env.RECEIPT_STORAGE;else process.env.RECEIPT_STORAGE=previous;}
});
