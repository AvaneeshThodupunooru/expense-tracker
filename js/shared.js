'use strict';

const preset = {rowCategories:{},categories:{},links:{},extra:{},people:['Transfers']};
const categories = {
  'Dining':'Restaurants, cafés and takeaway','Desserts':'Outside snacks, desserts and cakes',
  'Groceries':'Groceries and household food','Drinks':'Outside drinks and juice',
  'Canteen meals':'Canteen tiffin and lunch','Canteen snacks':'Canteen snacks',
  'Canteen juice':'Canteen juice','Canteen curd':'Canteen curd','Canteen mixed':'Canteen noodles and curd','Canteen unknown':'Canteen purchases with no item listed',
  'Uber to':'Uber to college','Uber from':'Uber from college','Uber other':'Other Uber',
  'Petrol':'Petrol','Parking':'Metro parking and valet','Education':'Education fees','Stationery':'College printing and stationery',
  'Badminton':'Badminton','Pickleball':'Pickleball','Cinema':'Cinema','Events':'Events','Personal care':'Personal care','Medicine':'Medicine',
  'Flowers':'Flowers','Miscellaneous':'Miscellaneous purchases','ChatGPT':'ChatGPT','Spotify':'Spotify','Samay Raina':'Samay Raina membership',
  'Unclear':'Unclear expenses','Transfers':'Transfers','Axis':'Axis / bank payment','Investment':'Investments',
  'Cash exchange':'Cash exchanges','Pending transfer':'Pending personal transfers'
};
const excluded = new Set(['Transfers','Axis','Investment','Cash exchange','Pending transfer']);
const categoryGroups={'all-canteen':['Canteen','Canteen total'],'all-uber':['Uber','Uber total']};
const money = new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'});
const ui = id => document.getElementById(id);
const rupees = cents => money.format(cents/100);
const sum = (items, select) => items.reduce((total,item)=>total+select(item),0);
const normalize = str => String(str).trim().toLowerCase().replace(/\s+/g,' ');
const decoder = new TextDecoder();
const encoder = new TextEncoder();
const MS_DAY = 86400000;
function digest(value){
  let hash = 2166136261;
  for(const byte of encoder.encode(value)) hash = Math.imul(hash ^ byte,16777619);
  return (hash >>> 0).toString(16).padStart(8,'0');
}
function dateText(date){
  return new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z'));
}
function node(tag,text,cls){
  const el=document.createElement(tag);
  if(text!==undefined) el.textContent=text;
  if(cls) el.className=cls;
  return el;
}
function option(value,label){const el=node('option',label);el.value=value;return el;}
function asMoney(value){
  if(typeof value==='number') return Number.isFinite(value)?Math.round(value*100):0;
  const str=String(value??'').replace(/[₹,\s]/g,'');
  return /^[-+]?\d+(\.\d+)?$/.test(str)?Math.round(Number(str)*100):0;
}
