'use strict';

ui('open').addEventListener('click',()=>ui('file').click());
ui('file').addEventListener('change',async()=>{
  const file=ui('file').files[0];
  ui('file').value='';
  if(!file) return;
  if(excelWriting||excelLinking){showSync('Wait for the current Excel operation to finish before opening another workbook.');return;}
  if(excelLink){
    if(!confirm('Disconnect the linked workbook and open this file read-only?')) return;
    disconnectExcel();
  }
  ui('open').disabled=true;ui('open').textContent='Opening…';ui('error').hidden=true;
  try{
    workbook=await openWorkbook(file);
    fileName=file.name;
    ui('sheet').replaceChildren(...workbook.sheets.map((sheet,i)=>option(String(i),sheet.name)));
    ui('sheet-label').hidden=workbook.sheets.length<2;
    let lastError=Error('This workbook contains no readable sheets.');
    for(let i=0;i<workbook.sheets.length;i++){
      try {await importSheet(i);ui('sheet').value=String(i);return;}
      catch(error){lastError=error;}
    }
    throw lastError;
  }catch(error){showError(error);}
  finally{ui('open').disabled=false;ui('open').textContent='Open Excel workbook';}
});
ui('sheet').addEventListener('change',async()=>{
  try {await importSheet(Number(ui('sheet').value));}
  catch(error){showError(error);}
});
for(const btn of document.querySelectorAll('[data-tab]')) btn.addEventListener('click',()=>setTab(btn.dataset.tab));
ui('search').addEventListener('input',()=>{query=ui('search').value;paintView();});
ui('sort-payments').addEventListener('change',paintView);
ui('filter').addEventListener('change',()=>{categoryFilter=ui('filter').value;paintView();});
ui('edit-category').replaceChildren(...Object.entries(categories).map(([val,label])=>option(val,label)));
ui('add-expense').addEventListener('click',()=>editItem({direction:'out',manual:true}));
ui('add-money').addEventListener('click',()=>editItem({direction:'in',manual:true,incoming:true}));
ui('add-repayment').addEventListener('click',()=>editItem({direction:'in',manual:true}));
ui('edit-category').addEventListener('change',()=>{categoryChosen=true;});
ui('entry-description').addEventListener('input',()=>{
  ui('entry-description').setCustomValidity('');
  suggestCategory();
});
ui('edit-person').addEventListener('input',suggestCategory);
ui('delete-entry').addEventListener('click',()=>{
  if(!editing.manual||!editing.id||!confirm('Delete this entry from the organizer?')) return;
  prefs.manual=prefs.manual.filter(item=>item.id!==editing.id);
  delete prefs.edits[editing.id];
  delete prefs.links[editing.id];
  for(const [receipt,target] of Object.entries(prefs.links)){
    if(target===editing.id) delete prefs.links[receipt];
  }
  persist(true);ui('editor').close();paintDashboard();
});
ui('cancel').addEventListener('click',()=>ui('editor').close());
ui('edit-form').addEventListener('submit',saveEdit);
paintDashboard();
restoreExcelLink();
