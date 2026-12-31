'use strict';

function today(){
  const date=new Date();
  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
}
function editItem(item){
  editing=item;
  const payment=item.direction==='out';
  const isNew=!item.id;
  const incoming=item.incoming||(!isNew&&!item.target);
  categoryChosen=!isNew;
  ui('edit-title').textContent=isNew?(payment?'Add expense':incoming?'Add money received':'Add repayment'):(payment?'Edit payment':item.manual?(incoming?'Edit receipt':'Edit repayment'):'Match receipt');
  ui('save-entry').textContent=isNew?(payment?'Save expense':incoming?'Save receipt':'Save repayment'):'Save changes';
  ui('edit-info').hidden=isNew;
  ui('edit-info').textContent=isNew?'':dateText(item.date)+' · '+item.description+' · '+rupees(item.amount);
  ui('entry-fields').hidden=!item.manual;
  for(const [id,value] of [['entry-date',item.date||today()],['entry-description',item.description||''],['entry-amount',item.amount?item.amount/100:'']]){
    const input=ui(id);input.disabled=!item.manual;input.required=Boolean(item.manual);input.value=value;
  }
  ui('entry-description').setCustomValidity('');
  ui('delete-entry').hidden=!item.manual||isNew;
  ui('person-field').hidden=!payment&&!item.manual;
  ui('edit-person').value=item.person||'';
  ui('payment-fields').hidden=!payment;
  ui('receipt-fields').hidden=payment||Boolean(item.incoming);
  for(const input of ui('payment-fields').querySelectorAll('input,select')) input.disabled=!payment;
  if(payment){
    ui('edit-category').value=item.category||'Unclear';
    ui('edit-extra').value=item.extra?item.extra/100:'';ui('edit-note').value=item.note||'';ui('remember').checked=false;
    ui('linked-info').textContent=item.linked?.length?'Linked receipts: '+item.linked.map(p=>p.description+' ('+rupees(p.allocated)+')').join(', '):'';
  }else{
    const sorted=payments.filter(p=>p.category!=='Transfers').sort((a,b)=>b.date.localeCompare(a.date));
    ui('edit-target').replaceChildren(option('','Keep unmatched'),...sorted.map(p=>option(p.id,dateText(p.date)+' · '+p.description+' · '+rupees(p.amount))));
    ui('edit-target').value=item.target?.id||'';
  }
  suggestCategory();
  ui('editor').showModal();
  if(isNew) ui('entry-description').focus();
}
function suggestCategory(){
  if(!editing) return;
  const description=ui('entry-description').value.trim();
  const person=normalize(ui('edit-person').value);
  const transfers=/^transfers?$/.test(person)||/\btransfers?\b/i.test(description);
  if(editing.direction==='in'){
    ui('edit-target').disabled=transfers||Boolean(editing.incoming);
    ui('receipt-note').textContent=transfers?'This repayment will count toward the transfer balance.':'Repayments reduce a payment up to the amount paid. Any excess stays visible on the Receipts tab.';
  }else if(!categoryChosen){
    const key=digest(normalize(description));
    ui('edit-category').value=transfers?'Transfers':prefs.rules[key]||defaultCategory({description,key});
  }
}
function saveEdit(event){
  event.preventDefault();
  const isNew=!editing.id;
  if(editing.manual){
    const description=ui('entry-description').value.trim();
    if(!description){
      ui('entry-description').setCustomValidity('Enter a description.');
      ui('entry-description').reportValidity();return;
    }
    const item={id:editing.id||'manual-'+crypto.randomUUID(),key:digest(normalize(description)),
      date:ui('entry-date').value,description,amount:asMoney(ui('entry-amount').value),
      direction:editing.direction,manual:true};
    if(isNew) prefs.manual.push(item);
    else prefs.manual=prefs.manual.map(old=>old.id===item.id?item:old);
    editing={...editing,...item};
  }
  if(editing.direction==='out'){
    const category=ui('edit-category').value;
    const person=ui('edit-person').value.trim();
    prefs.edits[editing.id]={category,person:editing.manual&&!person?undefined:person,extra:asMoney(ui('edit-extra').value),note:ui('edit-note').value.trim()};
    if(ui('remember').checked) prefs.rules[editing.key]=category;
  }else {
    if(editing.manual) prefs.edits[editing.id]={person:ui('edit-person').value.trim()||undefined};
    prefs.links[editing.id]=ui('edit-target').disabled?'':ui('edit-target').value;
  }
  persist(true);ui('editor').close();paintDashboard();
  if(isNew) setTab(editing.direction==='out'?'payments':editing.incoming?'money':'receipts');
}
