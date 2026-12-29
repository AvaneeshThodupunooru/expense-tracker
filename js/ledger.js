'use strict';

const storageKey='local-expense-organizer-v1';
let prefs={edits:{},rules:{},links:{},manual:[],baseline:null,syncRevision:''};
try {const saved=localStorage.getItem(storageKey);if(saved) prefs={...prefs,...JSON.parse(saved)};}
catch {ui('storage').hidden=false;}
function persist(sync=false){
  try {localStorage.setItem(storageKey,JSON.stringify(prefs));}
  catch {ui('storage').hidden=false;}
  if(sync) requestExcelSync();
}
let entries=[], payments=[], receipts=[], byId=new Map();
function recalculate(){
  const imported=prefs.baseline?.transactions??[];
  entries=[...imported,...prefs.manual].map(item=>{
    const edit=prefs.edits[item.id]||{};
    return {...item,category:edit.category||prefs.rules[item.key]||defaultCategory(item),
      person:edit.person??item.person??personFrom(item.description), extra:edit.extra??preset.extra[item.id]?.amount??0,
      note:edit.note??preset.extra[item.id]?.note??'', linked:[], allocated:0};
  }).sort((a,b)=>a.date.localeCompare(b.date));
  byId=new Map(entries.map(item=>[item.id,item]));
  payments=entries.filter(item=>item.direction==='out');
  receipts=entries.filter(item=>item.direction==='in');
  for(const payment of payments){
    payment.repaid=payment.category==='Transfers'?0:Math.min(payment.amount,payment.extra);
  }
  for(const receipt of receipts){
    receipt.transfers=/\btransfers?\b/i.test(receipt.description)||/^transfers?$/.test(normalize(receipt.person));
    const id=prefs.links[receipt.id]??preset.links[receipt.id]??'';
    const target=byId.get(id);
    if(receipt.transfers||!target||target.direction!=='out'||target.category==='Transfers') continue;
    receipt.target=target;
    receipt.allocated=Math.min(receipt.amount,Math.max(0,target.amount-target.repaid));
    target.repaid+=receipt.allocated;
    target.linked.push(receipt);
  }
  for(const payment of payments) payment.net=payment.amount-payment.repaid;
}
function totals(){
  const spending=payments.filter(item=>!excluded.has(item.category));
  const transfersOut=sum(payments.filter(item=>item.category==='Transfers'),item=>item.amount);
  const transfersIn=sum(receipts.filter(item=>item.transfers),item=>item.amount);
  const netSpend=sum(spending,item=>item.net);
  return {netSpend,transfersOut,transfersIn,surplus:transfersIn-transfersOut,adjusted:netSpend-transfersIn+transfersOut,
    unclear:sum(spending.filter(item=>item.category==='Unclear'),item=>item.net)};
}
