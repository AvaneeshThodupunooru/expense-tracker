'use strict';

const SHEET_NS='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL_NS='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const ARCHIVE_TYPE='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const STATE_MARKER='Expense Organizer data v1';
const serializer=new XMLSerializer();
const crcTable=Uint32Array.from({length:256},(_,i)=>{
  for(let k=0;k<8;k++) i=(i>>>1)^((i&1)?0xedb88320:0);
  return i;
});
function crc32(bytes){
  let crc=0xffffffff;
  for(const byte of bytes) crc=(crc>>>8)^crcTable[(crc^byte)&255];
  return (crc^0xffffffff)>>>0;
}
function newZipEntry(name,content,offset){
  const filename=encoder.encode(name), data=encoder.encode(content), crc=crc32(data);
  const local=new Uint8Array(30+filename.length), central=new Uint8Array(46+filename.length);
  const l=new DataView(local.buffer), c=new DataView(central.buffer);
  l.setUint32(0,0x04034b50,true);
  l.setUint16(4,20,true);
  l.setUint16(6,2048,true);
  l.setUint16(12,33,true);
  l.setUint32(14,crc,true);
  l.setUint32(18,data.length,true);
  l.setUint32(22,data.length,true);
  l.setUint16(26,filename.length,true);
  local.set(filename,30);
  c.setUint32(0,0x02014b50,true);
  c.setUint16(4,20,true);
  central.set(local.subarray(4,28),6);
  c.setUint32(42,offset,true);
  central.set(filename,46);
  return {local:[local,data],central,size:local.length+data.length};
}
function rewriteZip(bytes,centralStart,entries,changes){
  const local=[], central=[];
  let offset=0;
  const ordered=[...entries.values()].sort((a,b)=>a.offset-b.offset);
  for(const [i,entry] of ordered.entries()){
    const end=ordered[i+1]?.offset??centralStart;
    if(entry.offset>=end||end>centralStart) throw Error('This workbook uses an unsupported archive layout.');
    if(changes.has(entry.name)) continue;
    const record=entry.central.slice();
    new DataView(record.buffer).setUint32(42,offset,true);
    local.push(bytes.subarray(entry.offset,end));central.push(record);
    offset+=end-entry.offset;
  }
  for(const [name,content] of changes){
    const record=newZipEntry(name,content,offset);
    local.push(...record.local);central.push(record.central);offset+=record.size;
  }
  const end=new Uint8Array(22), footer=new DataView(end.buffer);
  if(central.length>=65535) throw Error('This workbook has too many archive entries.');
  footer.setUint32(0,0x06054b50,true);
  footer.setUint16(8,central.length,true);
  footer.setUint16(10,central.length,true);
  footer.setUint32(12,sum(central,record=>record.length),true);
  footer.setUint32(16,offset,true);
  return new Blob([...local,...central,end],{type:ARCHIVE_TYPE});
}
function escapeXml(value){
  return String(value??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'')
    .replace(/[&<>]/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[char]));
}
function packState(state){
  const bytes=encoder.encode(JSON.stringify(state));
  let binary='';
  for(let i=0;i<bytes.length;i+=12000) binary+=String.fromCharCode(...bytes.subarray(i,i+12000));
  return btoa(binary).match(/.{1,20000}/g);
}
function sheetXml(current, state){
  const rows=[['Date','Reason','Paid','Received','Category','Person','Repaid','Your cost','Repayment details',STATE_MARKER]];
  for(const item of current){
    const outgoing=item.direction==='out';
    const label=item.transfers?'Transfers':outgoing?categories[item.category]:'';
    const detail=outgoing?item.note:!item.target?'':item.target.description+(item.allocated!==item.amount?' ('+rupees(item.allocated)+' applied)':'');
    rows.push([item.date,item.description,outgoing?item.amount/100:'',outgoing?'':item.amount/100,label,item.person,
      outgoing&&item.repaid?item.repaid/100:'',outgoing&&!excluded.has(item.category)?item.net/100:'',detail]);
  }
  for(const [index,chunk] of packState(state).entries()){
    rows[index+1]??=[];
    rows[index+1][9]=chunk;
  }
  const content=rows.map((cells,index)=>{
    const row=index+1;
    return '<row r="'+row+'">'+cells.map((value,col)=>{
      const address=String.fromCharCode(65+col)+row;
      if(typeof value==='number') return '<c r="'+address+'"><v>'+value+'</v></c>';
      if(!value) return '';
      return '<c r="'+address+'" t="inlineStr"><is><t xml:space="preserve">'+escapeXml(value)+'</t></is></c>';
    }).join('')+'</row>';
  }).join('');
  return '<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="'+SHEET_NS+'"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews><cols><col min="1" max="1" width="14" customWidth="1"/><col min="2" max="2" width="43" customWidth="1"/><col min="3" max="4" width="15" customWidth="1"/><col min="5" max="5" width="36" customWidth="1"/><col min="6" max="6" width="20" customWidth="1"/><col min="7" max="8" width="15" customWidth="1"/><col min="9" max="9" width="44" customWidth="1"/><col min="10" max="10" hidden="1"/></cols><sheetData>'+content+'</sheetData><autoFilter ref="A1:I'+(current.length+1)+'"/></worksheet>';
}
async function storedLedger(book){
  for(const sheet of book.sheets.filter(sheet=>/^Organizer Ledger(?: \d+)?$/.test(sheet.name))){
    const doc=xml(await book.zip.read(sheet.path));
    const hidden=tags(doc,'c').filter(cell=>/^J\d+$/.test(cell.getAttribute('r')));
    const values=hidden.map(cell=>tags(cell,'t').map(t=>t.textContent).join('')||book.shared[Number(tags(cell,'v')[0]?.textContent)]||'');
    if(values[0]!==STATE_MARKER) continue;
    try {
      const data=Uint8Array.from(atob(values.slice(1).join('')),char=>char.charCodeAt(0));
      const state=JSON.parse(decoder.decode(data));
      if(typeof state.revision==='string'&&Array.isArray(state.manual)&&state.edits&&state.links&&state.rules) return {sheet,state};
    }catch {}
    throw Error('The Organizer Ledger data in this workbook could not be restored.');
  }
  return null;
}
async function writeLedger(book,existing,current,state){
  const changes=new Map();
  let path=existing?.sheet.path;
  if(!path){
    const relationships=book.relations.documentElement;
    const sheets=tags(book.book,'sheets')[0];
    const root=sheets.namespaceURI;
    const usedIds=new Set(tags(relationships,'Relationship').map(rel=>rel.getAttribute('Id')));
    const usedNames=new Set(tags(sheets,'sheet').map(sheet=>normalize(sheet.getAttribute('name'))));
    let relId=1, part=1, suffix=2, name='Organizer Ledger';
    while(usedIds.has('rId'+relId)) relId++;
    while(book.zip.has('xl/worksheets/organizer-ledger'+part+'.xml')) part++;
    while(usedNames.has(normalize(name))) name='Organizer Ledger '+suffix++;
    path='xl/worksheets/organizer-ledger'+part+'.xml';
    const rel=book.relations.createElementNS(relationships.namespaceURI,'Relationship');
    rel.setAttribute('Id','rId'+relId);
    rel.setAttribute('Type',REL_NS+'/worksheet');
    rel.setAttribute('Target',path.slice(3));
    relationships.append(rel);
    const tab=book.book.createElementNS(root,'sheet');
    tab.setAttribute('name',name);
    tab.setAttribute('sheetId',String(Math.max(0,...tags(sheets,'sheet').map(sheet=>Number(sheet.getAttribute('sheetId'))))+1));
    tab.setAttributeNS(REL_NS,'r:id','rId'+relId);
    sheets.append(tab);
    const types=xml(await book.zip.read('[Content_Types].xml'));
    const override=types.createElementNS(types.documentElement.namespaceURI,'Override');
    override.setAttribute('PartName','/'+path);
    override.setAttribute('ContentType','application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml');
    types.documentElement.append(override);
    changes.set('[Content_Types].xml',serializer.serializeToString(types));
    changes.set('xl/workbook.xml',serializer.serializeToString(book.book));
    changes.set('xl/_rels/workbook.xml.rels',serializer.serializeToString(book.relations));
  }
  changes.set(path,sheetXml(current,state));
  return book.zip.rewrite(changes);
}
async function fingerprint(file){
  const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer()));
  return Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');
}
function excelHandleStore(method,handle){
  return new Promise(resolve=>{
    if(!globalThis.indexedDB){resolve(null);return;}
    const request=indexedDB.open('expense-organizer-excel',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('links');
    request.onerror=()=>resolve(null);
    request.onsuccess=()=>{
      const db=request.result;
      try{
        const tx=db.transaction('links',method==='get'?'readonly':'readwrite');
        const store=tx.objectStore('links');
        const result=method==='put'?store.put(handle,'workbook'):store[method]('workbook');
        tx.oncomplete=()=>{db.close();resolve(result.result);};
        tx.onerror=tx.onabort=()=>{db.close();resolve(null);};
      }catch{db.close();resolve(null);}
    };
  });
}
let excelLink=null, rememberedExcel=null, excelWriting=false, excelPending=false, excelLinking=false;
function showSync(message){
  ui('sync-status').hidden=!message;
  ui('sync-status').textContent=message;
}
function disconnectExcel(){
  excelLink=null;rememberedExcel=null;excelPending=false;
  excelHandleStore('delete');
  ui('link-excel').textContent='Link Excel workbook';
  showSync('Excel link disconnected. Your ledger is still saved in this browser.');
}
async function linkExcelHandle(handle,{restore=false}={}){
  if(excelLinking) return;
  excelLinking=true;
  ui('link-excel').disabled=true;
  try{
    if(!/\.xlsx$/i.test(handle.name)) throw Error('Link an .xlsx workbook. Other formats can still be opened read-only.');
    if(!restore&&await handle.requestPermission({mode:'readwrite'})!=='granted') return;
    const file=await handle.getFile();
    const book=await openWorkbook(file);
    if(book.zip.names.some(name=>name.startsWith('_xmlsignatures/'))) throw Error('Digitally signed workbooks can be opened read-only.');
    const existing=await storedLedger(book);
    if(restore&&existing?.state.revision!==prefs.syncRevision){
      rememberedExcel=handle;
      ui('link-excel').textContent='Reconnect Excel';
      showSync('The linked workbook changed. Reconnect it to review the latest version.');
      return;
    }
    let loaded=null, sourceSheet='';
    const originalSheets=book.sheets.filter(s=>s.path!==existing?.sheet.path);
    const preferred=originalSheets.find(s=>s.name===(existing?.state.sourceSheet||prefs.baseline?.sourceSheet));
    for(const sheet of preferred?[preferred,...originalSheets.filter(s=>s!==preferred)]:originalSheets){
      try{loaded=await readTransactions(book,sheet);sourceSheet=sheet.name;break;}catch{}
    }
    if(!loaded&&originalSheets.length===0) throw Error('This workbook has no source worksheet.');
    if(!loaded&&!prefs.manual.length&&!existing) throw Error('No expense rows were found. Add an expense first or link your existing expense workbook.');
    if(existing&&existing.state.revision!==prefs.syncRevision){
      if(prefs.manual.length&&!confirm('Open the ledger saved in this workbook? It will replace browser-only entries in the current organizer.')) return;
      const {manual,edits,rules,links,revision}=existing.state;
      Object.assign(prefs,{manual,edits,rules,links,syncRevision:revision});
    }
    prefs.baseline={...(loaded||{transactions:[],adjusted:0,missing:0}),name:file.name,sourceSheet};
    excelLink={handle,fingerprint:await fingerprint(file),sourceSheet};
    rememberedExcel=handle;
    excelHandleStore('put',handle);
    ui('sheet-label').hidden=true;
    ui('link-excel').textContent='Excel linked';
    persist();paintDashboard();
    requestExcelSync();
  }catch(error){showSync(error.message||String(error));}
  finally{excelLinking=false;ui('link-excel').disabled=false;}
}
async function requestExcelSync(){
  if(!excelLink) return;
  excelPending=true;
  if(excelWriting) return;
  excelWriting=true;
  const currentLink=excelLink;
  ui('link-excel').disabled=true;
  try{
    while(excelPending&&excelLink===currentLink){
      excelPending=false;
      showSync('Saving to '+currentLink.handle.name+'…');
      const revision=crypto.randomUUID();
      const state=JSON.parse(JSON.stringify({revision,sourceSheet:currentLink.sourceSheet,
        edits:prefs.edits,rules:prefs.rules,links:prefs.links,manual:prefs.manual}));
      recalculate();
      const snapshot=entries;
      const file=await currentLink.handle.getFile();
      if(await fingerprint(file)!==currentLink.fingerprint) throw Error('The workbook changed outside the organizer. Reconnect before saving.');
      const book=await openWorkbook(file);
      const updated=await writeLedger(book,await storedLedger(book),snapshot,state);
      const expected=await fingerprint(updated);
      const stream=await currentLink.handle.createWritable({mode:'exclusive'});
      try{
        if(await fingerprint(await currentLink.handle.getFile())!==currentLink.fingerprint) throw Error('The workbook changed while saving. Reconnect before retrying.');
        await stream.write(updated);
        await stream.close();
      }catch(error){try{await stream.abort();}catch{}throw error;}
      currentLink.fingerprint=expected;
      prefs.syncRevision=revision;
      persist();
      showSync('Saved to '+currentLink.handle.name+' · Organizer Ledger');
      ui('link-excel').textContent='Excel linked';
    }
  }catch(error){
    const conflict=/workbook changed/.test(error.message);
    if(conflict){excelLink=null;ui('link-excel').textContent='Reconnect Excel';}
    else ui('link-excel').textContent='Retry Excel save';
    showSync((conflict?error.message:'Excel save failed. Close the workbook in Excel if it is open, then retry.')+' Your changes are saved in this browser.');
  }finally{excelWriting=false;ui('link-excel').disabled=false;}
}
ui('link-excel').addEventListener('click',async()=>{
  if(excelWriting||excelLinking) return;
  if(excelLink&&ui('link-excel').textContent==='Retry Excel save'){requestExcelSync();return;}
  if(!globalThis.showOpenFilePicker){
    showSync('Workbook write access needs desktop Microsoft Edge or Google Chrome. Open the organizer there to link the workbook.');return;
  }
  try{
    if(rememberedExcel&&ui('link-excel').textContent==='Reconnect Excel'){
      await linkExcelHandle(rememberedExcel);return;
    }
    const [handle]=await showOpenFilePicker({id:'expenseWorkbook',types:[{description:'Excel workbook',accept:{[ARCHIVE_TYPE]:['.xlsx']}}],excludeAcceptAllOption:true});
    await linkExcelHandle(handle);
  }catch(error){
    if(error.name!=='AbortError') showSync('This browser could not open the workbook for writing. Try opening the organizer in desktop Edge or Chrome.');
  }
});
async function restoreExcelLink(){
  const handle=await excelHandleStore('get');
  if(!handle||excelLink||excelLinking) return;
  rememberedExcel=handle;
  try{
    if(await handle.queryPermission({mode:'readwrite'})==='granted'){await linkExcelHandle(handle,{restore:true});return;}
  }catch{}
  ui('link-excel').textContent='Reconnect Excel';
  showSync('Reconnect the workbook to continue saving to Excel. The ledger is available in this browser.');
}
