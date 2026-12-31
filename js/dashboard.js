'use strict';

let workbook, fileName='', activeTab='categories', categoryFilter='', query='', editing, categoryChosen=false;
function paintMetrics(payments, incoming){
  const {netSpend,unclear}=totals(payments);
  ui('metrics').replaceChildren(...[
    ['Spending after repayments',netSpend,'With unclear payments included'],
    ['Money received',sum(incoming,r=>r.amount),incoming.length+' receipts without a linked expense'],
    ['Unclear expenses',unclear,payments.filter(p=>p.category==='Unclear').length+' payments to review']
  ].map(([label,value,detail])=>{
    const el=node('div',undefined,'metric');
    el.append(node('div',label),node('strong',rupees(value)),node('small',detail));
    return el;
  }));
}
function action(text,callback,css='link-button'){
  const el=node('button',text,css);el.type='button';el.addEventListener('click',callback);return el;
}
function row(table,items,classes=[],header=false,rowClass){
  const tr=node('tr',undefined,rowClass);
  items.forEach((value,i)=>{
    const cell=node(header?'th':'td',undefined,classes[i]);
    if(header) cell.scope='col';
    if(value instanceof Node) cell.append(value);
    else cell.textContent=value;
    tr.append(cell);
  });
  table.append(tr);
}
function tableParts(headers,classes){
  const head=node('thead'), body=node('tbody');
  row(head,headers,classes,true);
  ui('table').replaceChildren(head,body);
  return body;
}
function showEmpty(body,text,cols){
  const tr=node('tr'),td=node('td',text,'muted');td.colSpan=cols;tr.append(td);body.append(tr);
}
function setTab(tab,category=''){
  activeTab=tab;categoryFilter=category;query='';ui('search').value='';paintView();
}
function paintView(){
  const start=ui('from-date').value, end=ui('to-date').value;
  const matches=item=> (!start || item.date>=start) && (!end || item.date<=end);
  const visiblePayments=payments.filter(matches);
  const visibleReceipts=receipts.filter(matches);
  paintMetrics(visiblePayments,visibleReceipts.filter(r=>!r.target));
  ui('range-info').textContent=start && end && start>end ? 'End date precedes start date' :
    (start||end) ? visiblePayments.length+' payments · Includes later repayments' : '';
  renderTable(visiblePayments,visibleReceipts,entries.filter(matches));
}
ui('month').addEventListener('change',()=>{
  const month=ui('month').value;
  ui('from-date').value=month?month+'-01':'';
  const [year,number]=month.split('-').map(Number);
  ui('to-date').value=month?month+'-'+new Date(year,number,0).getDate():'';
  paintView();
});
for(const id of ['from-date','to-date']) ui(id).addEventListener('change',()=>{
  ui('month').value='';
  paintView();
});
ui('all-dates').addEventListener('click',()=>{
  for(const id of ['month','from-date','to-date']) ui(id).value='';
  paintView();
});
function renderTable(payments,receipts,entries){
  ui('table').parentElement.scrollTop=0;
  for(const btn of document.querySelectorAll('[data-tab]')) btn.setAttribute('aria-pressed',String(btn.dataset.tab===activeTab));
  ui('filters').hidden=!['payments','receipts','money'].includes(activeTab);
  ui('filter').hidden=activeTab!=='payments';
  const sort=ui('sort-payments');
  const amountLabel=activeTab==='payments'?'Paid':'Received';
  sort.setAttribute('aria-label',activeTab==='payments'?'Sort payments':'Sort receipts');
  sort.options[2].textContent=amountLabel+' · High to low';
  sort.options[3].textContent=amountLabel+' · Low to high';
  const order = {
    oldest: (a,b) => a.date.localeCompare(b.date),
    newest: (a,b) => b.date.localeCompare(a.date),
    high: (a,b) => b.amount-a.amount,
    low: (a,b) => a.amount-b.amount
  };

  const notes={
    categories:'Select a category to see each payment. Transfers, investments and cash exchanges are shown below spending.',
    payments:'Open a payment to change its category or add cash received. Match an incoming transfer from the Receipts tab.',
    money:'Includes transfers and other receipts without a linked expense. Open a receipt to match it to a payment.',
    receipts:'Open a receipt to match it to a payment. Unmatched receipts are recorded here and may include income or family funding.',
    people:'Paid and received are the amounts listed under each name. Matched back is the portion linked to payments tagged with that person. The difference can include shared bills or other transfers.'
  };
  ui('view-note').textContent=notes[activeTab];
  const title={categories:'Spending by category',payments:'Payments',money:'Money received',receipts:'All receipts',people:'Payments by person'};
  ui('view-title').textContent=title[activeTab];
  if(activeTab==='categories'){
    const cls=['','num','num','num','num'];
    const body=tableParts(['Category','Payments','Paid','Repaid / credited','Net'],cls);
    const present=Object.keys(categories).filter(cat=>payments.some(p=>p.category===cat));
    const ordered=[...present.filter(cat=>!excluded.has(cat)),...present.filter(cat=>excluded.has(cat))];
    if(!ordered.includes('Transfers')&&receipts.some(p=>p.transfers)) ordered.push('Transfers');
    if(!ordered.length) showEmpty(body,'No payments in this period.',cls.length);
    for(const cat of ordered){
      const list=payments.filter(p=>p.category===cat);
      const paid=sum(list,p=>p.amount);
      const repaid=cat==='Transfers'?sum(receipts.filter(p=>p.transfers),p=>p.amount):sum(list,p=>p.repaid);
      const label=categories[cat]+(excluded.has(cat)?' · transfer':'');
      row(body,[action(label,()=>setTab('payments',cat),'category-button'),String(list.length),rupees(paid),rupees(repaid),rupees(paid-repaid)],cls);
      const group=Object.entries(categoryGroups).find(([, [prefix]])=>cat===ordered.filter(c=>c.startsWith(prefix)).at(-1));
      if(group){
        const [key,[prefix,name]]=group;
        const grouped=payments.filter(p=>p.category.startsWith(prefix));
        row(body,[action(name,()=>setTab('payments',key),'category-button'),String(grouped.length),
          rupees(sum(grouped,p=>p.amount)),rupees(sum(grouped,p=>p.repaid)),rupees(sum(grouped,p=>p.net))],cls,false,'subtotal');
      }
    }
    return;
  }
  const textMatches=p=>normalize(p.description+' '+p.person+' '+p.date+' '+(categories[p.category]||'')).includes(normalize(query));
  if(activeTab==='payments'){
    ui('filter').replaceChildren(option('','All categories'),...Object.entries(categoryGroups).map(([val,[,label]])=>option(val,label)),...Object.entries(categories).map(([val,label])=>option(val,label)));
    ui('filter').value=categoryFilter;
    const cls=['date','','','num','num','num'];
    const body=tableParts(['Date','Description','Category','Paid','Repaid','Your cost'],cls);
    const group=categoryGroups[categoryFilter];
    const list=payments.filter(p=>(!categoryFilter||p.category===categoryFilter||(group&&p.category.startsWith(group[0])))&&textMatches(p));
    list.sort(order[sort.value]);
    for(const p of list){
      const label=p.category==='Unclear'?node('span','Unclear expenses','badge'):categories[p.category];
      row(body,[dateText(p.date),action(p.description,()=>editItem(p)),label,rupees(p.amount),p.repaid?rupees(p.repaid):'—',excluded.has(p.category)?'—':rupees(p.net)],cls);
    }
    if(!list.length) showEmpty(body,'No matching payments.',cls.length);
    return;
  }
  if(activeTab==='receipts'||activeTab==='money'){
    const cls=['date','','','num',''];
    const body=tableParts(['Date','Description','From','Received','Applied to'],cls);
    const list=receipts.filter(r=>(activeTab!=='money'||!r.target)&&textMatches(r));
    list.sort(order[sort.value]);
    for(const p of list){
      let status=p.transfers?'Transfer':'Money received';
      if(p.target) status=p.target.description+(p.allocated!==p.amount?' ('+rupees(p.allocated)+' applied)':'');
      row(body,[dateText(p.date),p.transfers&&!p.manual?p.description:action(p.description,()=>editItem(p)),p.person||'—',rupees(p.amount),status],cls);
    }
    if(!list.length) showEmpty(body,'No matching receipts.',cls.length);
    return;
  }
  const cls=['','num','num','num','num'];
  const body=tableParts(['Person','You paid','You received','Matched back','Net sent'],cls);
  const names=[...new Set(entries.map(p=>p.person).filter(Boolean))];
  if(entries.some(p=>p.category==='Transfers'||p.transfers)&&!names.includes('Transfers')) names.push('Transfers');
  for(const name of names.sort((a,b)=>a.localeCompare(b))){
    const going=payments.filter(p=>name==='Transfers'?p.category==='Transfers':p.person===name&&p.category!=='Transfers');
    const coming=receipts.filter(p=>name==='Transfers'?p.transfers:p.person===name&&!p.transfers);
    const paid=sum(going,p=>p.amount), received=sum(coming,p=>p.amount), matched=sum(going,p=>p.repaid);
    row(body,[name,rupees(paid),rupees(received),name==='Transfers'?'—':rupees(matched),rupees(paid-received)],cls);
  }
  if(!names.length) showEmpty(body,'No named people found. Add a person by opening a payment.',cls.length);
}
function showError(error){ui('error').textContent=error.message||String(error);ui('error').hidden=false;}
function paintDashboard(){
  recalculate();
  ui('welcome').hidden=entries.length>0;
  ui('dashboard').hidden=!entries.length;
  if(!entries.length) return;
  const dates=entries.map(item=>item.date).filter(Boolean).sort();
  const period=dates.length?dateText(dates[0])+' – '+dateText(dates.at(-1)):'Dates unavailable';
  const base=prefs.baseline;
  const extra=base?.adjusted?' · '+base.adjusted+' dates interpreted day-first':'';
  ui('file-info').textContent=(base?.name||'Local ledger')+' · '+period+' · '+entries.length+' entries'+extra;
  if(prefs.manual.length) ui('file-info').textContent+=' · '+prefs.manual.length+' added here';
  if(base?.missing) ui('file-info').textContent+=' · '+base.missing+' rows need a date or description';
  paintView();
}
async function importSheet(index){
  ui('error').hidden=true;
  const loaded=await readTransactions(workbook,workbook.sheets[index]);
  prefs.baseline={...loaded,name:fileName,sourceSheet:workbook.sheets[index].name};
  persist();paintDashboard();setTab('categories');
}
