'use strict';

function xml(str){
  const doc=new DOMParser().parseFromString(str,'application/xml');
  if(doc.getElementsByTagName('parsererror').length) throw Error('One of the workbook’s XML files could not be read.');
  return doc;
}
const tags=(el,tag)=>Array.from(el.getElementsByTagNameNS('*',tag));
function zipReader(buffer){
  const view=new DataView(buffer), bytes=new Uint8Array(buffer);
  let end=-1;
  for(let p=view.byteLength-22;p>=Math.max(0,view.byteLength-65557);p--){
    if(view.getUint32(p,true)===0x06054b50 && p+22+view.getUint16(p+20,true)===view.byteLength){end=p;break;}
  }
  if(end<0) throw Error('Choose an Excel .xlsx workbook. Password-protected workbooks must be saved as an unlocked copy first.');
  const list=new Map();
  const centralStart=view.getUint32(end+16,true);
  let p=centralStart;
  for(let i=0;i<view.getUint16(end+10,true);i++){
    if(p+46>view.byteLength || view.getUint32(p,true)!==0x02014b50) throw Error('This workbook archive could not be read.');
    const nameSize=view.getUint16(p+28,true);
    const name=decoder.decode(bytes.subarray(p+46,p+46+nameSize));
    const next=p+46+nameSize+view.getUint16(p+30,true)+view.getUint16(p+32,true);
    if(next>view.byteLength) throw Error('The workbook archive has an incomplete directory.');
    list.set(name,{name,method:view.getUint16(p+10,true),packed:view.getUint32(p+20,true),size:view.getUint32(p+24,true),offset:view.getUint32(p+42,true),central:bytes.subarray(p,next)});
    p=next;
  }
  return {
    has:name=>list.has(name),
    names:Array.from(list.keys()),
    rewrite:changes=>rewriteZip(bytes,centralStart,list,changes),
    async read(name){
      const entry=list.get(name);
      if(!entry || entry.offset+30>view.byteLength || entry.size>32000000) throw Error('A workbook part is missing or too large.');
      const start=entry.offset+30+view.getUint16(entry.offset+26,true)+view.getUint16(entry.offset+28,true);
      if(view.getUint32(entry.offset,true)!==0x04034b50 || start+entry.packed>view.byteLength) throw Error('A workbook part is damaged.');
      const data=bytes.subarray(start,start+entry.packed);
      if(entry.method===0) return decoder.decode(data);
      if(entry.method!==8 || !globalThis.DecompressionStream) throw Error('Open this organizer in a recent version of Edge, Chrome or Firefox.');
      const reader=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      let output='', total=0;
      const textDecoder=new TextDecoder();
      while(true){
        const {value,done}=await reader.read();
        if(done) break;
        total+=value.length;
        if(total>32000000){await reader.cancel();throw Error('A workbook part is too large.');}
        output+=textDecoder.decode(value,{stream:true});
      }
      return output+textDecoder.decode();
    }
  };
}
async function openWorkbook(file){
  if(file.size>32000000) throw Error('This workbook is over 32 MB.');
  const zip=zipReader(await file.arrayBuffer());
  const [book,relations,strings]=await Promise.all([
    zip.read('xl/workbook.xml').then(xml),zip.read('xl/_rels/workbook.xml.rels').then(xml),
    zip.has('xl/sharedStrings.xml')?zip.read('xl/sharedStrings.xml').then(xml):null]);
  const targets=new Map(tags(relations,'Relationship').map(r=>[r.getAttribute('Id'),r.getAttribute('Target')]));
  const shared=strings?tags(strings,'si').map(si=>tags(si,'t').map(t=>t.textContent).join('')):[];
  const sheets=tags(book,'sheet').filter(s=>s.getAttribute('state')!=='veryHidden').map(s=>{
    const relation=Array.from(s.attributes).find(a=>a.localName==='id');
    const target=targets.get(relation?.value)||'';
    return {name:s.getAttribute('name'),path:target.startsWith('/')?target.slice(1):'xl/'+target};
  }).filter(s=>zip.has(s.path));
  const uses1904=['1','true'].includes(tags(book,'workbookPr')[0]?.getAttribute('date1904'));
  return {sheets,uses1904,shared,zip,book,relations};
}
function iso(y,m,d){
  const value=new Date(Date.UTC(y,m-1,d));
  return value.getUTCFullYear()===y&&value.getUTCMonth()===m-1&&value.getUTCDate()===d?value.toISOString().slice(0,10):'';
}
function parseDate(value,last,uses1904){
  if(typeof value==='number'&&value>0&&value<100000){
    const date=new Date(Date.UTC(uses1904?1904:1899,uses1904?0:11,uses1904?1:30)+Math.floor(value)*MS_DAY);
    const actual=date.toISOString().slice(0,10);
    const swapped=iso(date.getUTCFullYear(),date.getUTCDate(),date.getUTCMonth()+1);
    const gap=(Date.parse(swapped)-Date.parse(last))/MS_DAY;
    return swapped&&Date.parse(last)-Date.parse(actual)>31*MS_DAY&&gap>=0&&gap<=31?{date:swapped,adjusted:true}:{date:actual};
  }
  const str=String(value??'').trim();
  const yearFirst=/^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/.exec(str);
  if(yearFirst) return {date:iso(+yearFirst[1],+yearFirst[2],+yearFirst[3])};
  const dmy=/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2}|\d{4})$/.exec(str);
  return {date:dmy?iso(dmy[3].length===2?2000+Number(dmy[3]):Number(dmy[3]),+dmy[2],+dmy[1]):''};
}
async function readTransactions(book,sheet){
  const doc=xml(await book.zip.read(sheet.path));
  const transactions=[], counts=new Map();
  let columns, currentDate='', adjusted=0, missing=0;
  for(const row of tags(doc,'row')){
    const values=new Map();
    for(const cell of tags(row,'c')){
      const col=cell.getAttribute('r')?.replace(/\d+/g,'');
      const type=cell.getAttribute('t');
      const value=tags(cell,'v')[0]?.textContent;
      if(!col) continue;
      if(type==='s') values.set(col,book.shared[Number(value)]??'');
      else if(type==='inlineStr') values.set(col,tags(cell,'t').map(t=>t.textContent).join(''));
      else if(type==='str'||type==='d') values.set(col,value??'');
      else if(value!==undefined && type!=='e'&&type!=='b') values.set(col,Number(value));
    }
    if(!columns){
      const header=new Map(Array.from(values,([col,label])=>[normalize(label),col]));
      const find=(...names)=>names.map(name=>header.get(name)).find(Boolean);
      const match={date:find('date','transaction date','txn date'),reason:find('reason','narration','description','particulars'),out:find('paid','debit','withdrawal amt.'),in:find('received','recieved','credit','deposit amt.')};
      if(Object.values(match).every(Boolean)) columns=match;
      continue;
    }
    const rawDate=values.get(columns.date);
    const parsed=parseDate(rawDate,currentDate,book.uses1904);
    if(parsed.date) currentDate=parsed.date;
    if(parsed.adjusted) adjusted++;
    const description=String(values.get(columns.reason)??'').trim();
    if(/statement summary|end of statement/i.test(String(rawDate??'')+' '+description)) break;
    for(const direction of ['out','in']){
      const amount=asMoney(values.get(columns[direction]));
      if(!amount) continue;
      if(!description && !parsed.date && rawDate) continue;
      if(!description && !currentDate){missing++;continue;}
      const actualDirection=amount<0?(direction==='out'?'in':'out'):direction;
      const reason=description||'(No description)';
      const base=[currentDate,normalize(reason),actualDirection,Math.abs(amount)].join('|');
      const occurrence=(counts.get(base)||0)+1;
      counts.set(base,occurrence);
      transactions.push({id:digest(base+'|'+occurrence),key:digest(normalize(reason)),date:currentDate,description:reason,direction:actualDirection,amount:Math.abs(amount)});
    }
  }
  if(!columns) throw Error('This sheet needs Date, Reason (or Narration), Paid and Received column headers.');
  if(!transactions.length) throw Error('No payments or receipts were found under those headings.');
  return {transactions,adjusted,missing};
}
