'use strict';

function defaultCategory(item){
  const text=normalize(item.description);
  if(/\btransfers?\b/.test(text)) return 'Transfers';
  if(preset.rowCategories[item.id]) return preset.rowCategories[item.id];
  if(preset.categories[item.key]) return preset.categories[item.key];
  if(/^uber\b/.test(text)){
    if(/(?:college|\bclg\b).*\b(?:home|house|ghar)\b|from (?:college|clg)/.test(text)) return 'Uber from';
    return /college|\bclg\b/.test(text)?'Uber to':'Uber other';
  }
  if(/^canteen\b/.test(text)){
    if(/noodles.*curd/.test(text)) return 'Canteen mixed';
    if(/\b(tiffin|meal|meals|biryani|puri|lunch|noodles|dosa|idli)\b/.test(text)) return 'Canteen meals';
    if(/\b(snack|snacks|chips|munch|chocolate|biscuit|biscuits|perk)\b/.test(text)) return 'Canteen snacks';
    if(/\b(juice|tea|coffee)\b/.test(text)) return 'Canteen juice';
    return /\bcurd\b/.test(text)?'Canteen curd':'Canteen unknown';
  }
  const rules=[
    [/\b(petrol|fuel)\b/,'Petrol'],[/\b(parking|valet)\b/,'Parking'],[/badminton|badmintion|\bshuttle\b/,'Badminton'],
    [/pickleball/,'Pickleball'],[/\bexam fees\b|condonation/,'Education'],[/stationery|sationary|\bprint\b|\bpens?\b/,'Stationery'],
    [/spotify/,'Spotify'],[/chatgpt/,'ChatGPT'],[/samay raina/,'Samay Raina'],
    [/bookmyshow|\bmovie\b/,'Cinema'],[/\bdandiya\b/,'Events'],[/haircut/,'Personal care'],
    [/pharmacy|\bapollo\b|medicine/,'Medicine'],[/^flowers?\b/,'Flowers'],
    [/\b(juice|lemon tea|iced tea)\b/,'Drinks'],[/\b(cake|cakes|cheesecake|dessert|desserts|bakery|chocolava|mirchi|ice cream|chocolate|pani puri)\b/,'Desserts'],
    [/grocer|ratnadeep|pure o natural|kirana|blinkit|instamart|dmart/,'Groceries'],
    [/restaurant|caf[eé]|domino|zomato|swiggy|momos|tiffin|biryani|mandi|fried rice|burger|pizza|kefi?|roast ccx|radaar/,'Dining'],
    [/^axis\b/,'Axis'],[/^groww\b/,'Investment'],[/gave cash.*sent online/,'Cash exchange'],[/to be paid/,'Pending transfer']
  ];
  return rules.find(([pattern])=>pattern.test(text))?.[1]||'Unclear';
}
function personFrom(description){
  const clean=normalize(description).replace(/^upi\s*-\s*/,'');
  return preset.people.find(name=>clean===normalize(name)||clean.startsWith(normalize(name)+' ')||clean.startsWith(normalize(name)+'-'))||'';
}
