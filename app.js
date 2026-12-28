/* ===================== SALMAN BANGALI SHOP POS — APP LOGIC ===================== */


let currentScreenId = 'dashboard'; // [ফিক্স #26] ফাইলের শুরুতে — show() আগে ডাকা হলেও ReferenceError হবে না
let reportCalTarget = 'from';
let reportCalYear = new Date().getFullYear();
let reportCalMonth = new Date().getMonth();
let reportStartDate = '';
let reportEndDate = '';

function todayStr(){
  const d = new Date();
  return d.toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'});
}
function dateStrFor(d){
  return d.toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'});
}
function nowTime(){
  return new Date().toLocaleTimeString('en-US',{hour:'2-digit',minute:'2-digit'});
}
function fmt(n){
  // whole taka are shown without decimals; if there are paisa they are shown too (৳298.50), so the screen never
  // hides part of an amount (it used to round 298.50 to ৳299 while 298.50 was stored)
  n = r2(n || 0);
  const hasPaisa = Math.abs(n - Math.round(n)) > 0.004;
  const sym = (state && state.settings && state.settings.currencySymbol) || '৳';
  const val = n.toLocaleString('en-IN', {minimumFractionDigits: hasPaisa ? 2 : 0, maximumFractionDigits: 2});
  const placement = (state && state.settings && state.settings.currencyPlacement) || 'before';
  return placement === 'before' ? sym + val : val + sym;
}
function uid(){ return Date.now().toString(36) + Math.random().toString(36).slice(2,7); }

// ===== SUPER ADMIN UID (আপনার নিজের Firebase UID) =====
const SUPER_ADMIN_UID = 'xQn7OHwRa1eKl96IaSROwiv3P8E3';

/* ===================== PREMIUM DIALOG SYSTEM (replaces alert/confirm/prompt) ===================== */
function escapeHtml(s){ return String(s==null?'':s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
// ===== SECURITY HELPERS =====
// CSV/Excel formula-injection guard: a text cell that starts with = + - @ (or tab/CR) is shown as plain text, never run as a formula.
function csvFormulaSafe(v){
  v = String(v === undefined || v === null ? '' : v);
  return /^[=+\-@\t\r]/.test(v) ? "'" + v : v;
}
function csvCell(v){
  v = csvFormulaSafe(v);
  return '"' + v.replace(/"/g, '""') + '"';
}
// Cryptographically random temporary password (instead of Math.random)
function secureTempPassword(){
  const a = new Uint32Array(4);
  (window.crypto || window.msCrypto).getRandomValues(a);
  return Array.from(a, n => n.toString(36)).join('').slice(0, 14) + 'Aa1';
}
// A product icon may only be a short plain text/emoji — never markup.
function sanitizeEmoji(v){
  v = String(v == null ? '' : v).replace(/[<>&"'`\\]/g, '').trim();
  return Array.from(v).slice(0, 8).join('') || '📦';
}
// Runs on EVERY state load (login, live sync, restore, Super Admin "view shop"). Data written straight to Firestore by a
// hostile user can then never put markup or non-numbers into fields that are drawn on screen.
function sanitizeState(s){
  if(!s || typeof s !== 'object') return;
  const BAD = {'__proto__':1, 'constructor':1, 'prototype':1};
  const clean = (o, depth) => {
    if(!o || typeof o !== 'object' || depth > 12) return;
    if(Array.isArray(o)){
      for(let i=0;i<o.length;i++){
        const v = o[i];
        if(typeof v === 'string'){ if(v.indexOf('<') !== -1 || v.indexOf('>') !== -1) o[i] = v.replace(/</g,'＜').replace(/>/g,'＞'); }
        else clean(v, depth+1);
      }
      return;
    }
    Object.keys(o).forEach(k=>{
      if(BAD[k]){ delete o[k]; return; }
      const v = o[k];
      if(typeof v === 'string'){ if(v.indexOf('<') !== -1 || v.indexOf('>') !== -1) o[k] = v.replace(/</g,'＜').replace(/>/g,'＞'); }
      else clean(v, depth+1);
    });
  };
  clean(s, 0);
  const num = (o, keys) => { if(!o || typeof o !== 'object') return; keys.forEach(k=>{ if(k in o && !(typeof o[k] === 'number' && isFinite(o[k]))){ const n = parseFloat(o[k]); o[k] = isFinite(n) ? n : 0; } }); };
  const each = (arr, fn) => { if(Array.isArray(arr)) arr.forEach(x=>{ if(x && typeof x === 'object') fn(x); }); };
  each(s.products, p=>{
    num(p, ['purchase','sell','stock','lowStockAlert','autoDiscountValue']);
    if('emoji' in p) p.emoji = sanitizeEmoji(p.emoji);
    each(p.variations, v=> num(v, ['purchase','sell','stock']));
  });
  each(s.customers, c=> num(c, ['totalPurchase','due','points']));
  each(s.sales, x=>{
    num(x, ['subtotal','discount','vat','vatPercent','total','due','paidCash','paidBkash']);
    each(x.items, it=> num(it, ['price','qty','cost','disc']));
    num(x, ['pointsUsed','pointsDiscount','pointValue']);
    if(x.orig && typeof x.orig === 'object'){ num(x.orig, ['subtotal','discount','vat','vatPercent','total']); each(x.orig.items, it=> num(it, ['price','qty','cost','disc'])); }
    if(x.paid && typeof x.paid === 'object') Object.keys(x.paid).forEach(k=> num(x.paid, [k]));
  });
  each(s.ledger, l=> num(l, ['debit','credit','balance']));
  each(s.cash, c=>{ num(c, ['amount']); if(c.type !== 'in' && c.type !== 'out') c.type = 'out'; });
  each(s.purchases, x=> num(x, ['items','total','paid','due','unitCost']));
  each(s.suppliers, x=> num(x, ['due']));
  each(s.purchaseReturns, x=> num(x, ['qty','amount']));
  each(s.returns, x=> num(x, ['qty','amount','vat','discount','cost']));
  each(s.stockAdjustments, x=> num(x, ['qty']));
  each(s.voidedSales, x=>{ num(x, ['total','due']); each(x.items, it=> num(it, ['qty','price'])); });
  each(s.heldOrders, h=> each(h && h.items, it=> num(it, ['price','qty','cost','disc'])));
  if(Array.isArray(s.paymentMethods)){
    s.paymentMethods.forEach(m=>{
      if(!m || typeof m !== 'object') return;
      m.key = String(m.key == null ? '' : m.key).replace(/[^A-Za-z0-9_]/g, '').slice(0, 30);
      m.label = String(m.label == null ? '' : m.label).replace(/[<>"'`&]/g, '').slice(0, 30);
      m.icon = sanitizeEmoji(m.icon);
    });
    s.paymentMethods = s.paymentMethods.filter(m => m && m.key);
  }
  ['invoiceCounter','purchaseCounter'].forEach(k=>{ if(k in s && !(typeof s[k] === 'number' && isFinite(s[k]))) s[k] = parseInt(s[k]) || 0; });
}

// JS string-এর ভেতরে inject করার জন্য নিরাপদ escape (অ্যাট্রিবিউটে HTML-escape ব্যবহার করা ভুল)
function escapeJsStr(s){
  return String(s == null ? '' : s)
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r');
}
// inline onclick="fn('...')" অ্যাট্রিবিউটের জন্য: আগে JS-escape, তারপর HTML-escape
// (শুধু JS-escape করলে ডাবল-কোট `"` অ্যাট্রিবিউট ভেঙে বেরিয়ে যেতে পারে)
function escapeJsAttr(s){ return escapeHtml(escapeJsStr(s)); }
// [ফিক্স #27] inline onclick-এর জন্য একটাই helper: jsArg(x) → সম্পূর্ণ quoted ও নিরাপদ JS স্ট্রিং আর্গুমেন্ট
// ব্যবহার: onclick="doThing(${jsArg(name)}, ${jsArg(id)})"   (হাতে ' বা escape লিখতে হবে না)
function jsArg(v){ return "'" + escapeJsAttr(v) + "'"; }
// payment-method নাম/আইকনে HTML-ভাঙা ক্যারেক্টার ঢুকতে না দেওয়ার জন্য
function stripUnsafeChars(v){ return String(v == null ? '' : v).replace(/[<>"'&`\\]/g, '').trim(); }
function ensureDialogRoot(){
  if(document.getElementById('customDialogRoot')) return;
  const style = document.createElement('style');
  style.textContent = `
  #customDialogRoot{position:fixed;inset:0;background:#28251f6e;display:none;align-items:center;justify-content:center;z-index:999;padding:20px;backdrop-filter:blur(2px)}
  #customDialogRoot.show{display:flex}
  .cd-box{background:var(--card,#fffdf9);border-radius:18px;box-shadow:0 20px 55px #3a30224d;width:380px;max-width:100%;padding:24px 24px 20px;font-family:Inter,Segoe UI,"Noto Sans Bengali",sans-serif;animation:cdPop .16s ease-out}
  @keyframes cdPop{from{transform:translateY(10px) scale(.98);opacity:0}to{transform:translateY(0) scale(1);opacity:1}}
  .cd-icon{width:46px;height:46px;border-radius:13px;background:#edf3ef;color:var(--green,#174d42);display:grid;place-items:center;font-size:21px;margin-bottom:14px}
  .cd-icon.warn{background:#fbeceb;color:var(--red,#b34d45)}
  .cd-title{font-size:16px;font-weight:800;margin-bottom:6px;color:var(--ink,#292823)}
  .cd-msg{font-size:13.5px;color:var(--ink,#292823);line-height:1.6;margin-bottom:16px;white-space:pre-line}
  .cd-input{width:100%;padding:12px 13px;border:1.5px solid var(--line,#e7e1d6);border-radius:10px;background:#fff;font-size:14.5px;margin-bottom:18px;outline:none;font-family:inherit}
  .cd-input:focus{border-color:var(--green,#174d42)}
  .cd-hint{font-size:11px;color:var(--muted,#8b877e);margin:-13px 0 16px}
  .cd-btns{display:flex;gap:8px}
  .cd-btns button{flex:1;border:0;border-radius:11px;padding:12px;font-size:13.5px;cursor:pointer;font-weight:700;font-family:inherit;transition:transform .05s}
  .cd-btns button:active{transform:scale(.97)}
  .cd-btn-primary{background:var(--green,#174d42);color:#fff}
  .cd-btn-danger{background:var(--red,#b34d45);color:#fff}
  .cd-btn-soft{background:#eee9df;color:var(--ink,#292823)}
  `;
  document.head.appendChild(style);
  const root = document.createElement('div');
  root.id = 'customDialogRoot';
  root.innerHTML = `<div class="cd-box" id="cdBox"></div>`;
  document.body.appendChild(root);
}
function showAlertDialog(message, opts={}){
  ensureDialogRoot();
  return new Promise(resolve=>{
    const root = document.getElementById('customDialogRoot');
    const box = document.getElementById('cdBox');
    box.innerHTML = `
      <div class="cd-icon">${opts.icon||'ℹ️'}</div>
      ${opts.title?`<div class="cd-title">${escapeHtml(opts.title)}</div>`:''}
      <div class="cd-msg">${escapeHtml(message)}</div>
      <div class="cd-btns"><button class="cd-btn-primary" id="cdOk">${opts.okLabel||'OK'}</button></div>
    `;
    root.classList.add('show');
    const finish = ()=>{ root.classList.remove('show'); root.onclick=null; document.removeEventListener('keydown', onKey); resolve(); };
    document.getElementById('cdOk').onclick = finish;
    root.onclick = (e)=>{ if(e.target===root) finish(); };
    function onKey(e){ if(e.key==='Enter'||e.key==='Escape') finish(); }
    document.addEventListener('keydown', onKey);
    setTimeout(()=>document.getElementById('cdOk')?.focus(), 30);
  });
}
function showConfirmDialog(message, opts={}){
  ensureDialogRoot();
  return new Promise(resolve=>{
    const root = document.getElementById('customDialogRoot');
    const box = document.getElementById('cdBox');
    const danger = !!opts.danger;
    box.innerHTML = `
      <div class="cd-icon ${danger?'warn':''}">${opts.icon || (danger?'⚠️':'❓')}</div>
      ${opts.title?`<div class="cd-title">${escapeHtml(opts.title)}</div>`:''}
      <div class="cd-msg">${escapeHtml(message)}</div>
      <div class="cd-btns"><button class="cd-btn-soft" id="cdCancel">${opts.cancelLabel||'Cancel'}</button><button class="${danger?'cd-btn-danger':'cd-btn-primary'}" id="cdOk">${opts.okLabel||'Yes'}</button></div>
    `;
    root.classList.add('show');
    const finish = (val)=>{ root.classList.remove('show'); root.onclick=null; document.removeEventListener('keydown', onKey); resolve(val); };
    document.getElementById('cdOk').onclick = ()=>finish(true);
    document.getElementById('cdCancel').onclick = ()=>finish(false);
    root.onclick = (e)=>{ if(e.target===root) finish(false); };
    function onKey(e){ if(e.key==='Escape') finish(false); if(e.key==='Enter') finish(true); }
    document.addEventListener('keydown', onKey);
    setTimeout(()=>document.getElementById('cdOk')?.focus(), 30);
  });
}
function showPromptDialog(message, defaultValue='', opts={}){
  ensureDialogRoot();
  return new Promise(resolve=>{
    const root = document.getElementById('customDialogRoot');
    const box = document.getElementById('cdBox');
    box.innerHTML = `
      <div class="cd-icon">${opts.icon||'✏️'}</div>
      ${opts.title?`<div class="cd-title">${escapeHtml(opts.title)}</div>`:''}
      <div class="cd-msg">${escapeHtml(message)}</div>
      <input type="${opts.type||'text'}" class="cd-input" id="cdInput" value="${escapeHtml(defaultValue)}" ${opts.min!==undefined?`min="${opts.min}"`:''} ${opts.max!==undefined?`max="${opts.max}"`:''}>
      ${opts.hint?`<div class="cd-hint">${escapeHtml(opts.hint)}</div>`:''}
      <div class="cd-btns"><button class="cd-btn-soft" id="cdCancel">Cancel</button><button class="cd-btn-primary" id="cdOk">${opts.okLabel||'Confirm'}</button></div>
    `;
    root.classList.add('show');
    const input = document.getElementById('cdInput');
    setTimeout(()=>{ input.focus(); input.select(); }, 30);
    const finish = (val)=>{ root.classList.remove('show'); root.onclick=null; document.removeEventListener('keydown', onKey); resolve(val); };
    document.getElementById('cdOk').onclick = ()=>finish(input.value);
    document.getElementById('cdCancel').onclick = ()=>finish(null);
    root.onclick = (e)=>{ if(e.target===root) finish(null); };
    function onKey(e){ if(e.key==='Enter') finish(input.value); if(e.key==='Escape') finish(null); }
    document.addEventListener('keydown', onKey);
  });
}

/* ===================== STAFF ROLES & PERMISSIONS ===================== */
const STAFF_ROLES = [
  {key:'Manager',    label:'Manager'},
  {key:'Cashier',    label:'Cashier'},
  {key:'Salesman',   label:'Salesman'},
  {key:'Accountant', label:'Accountant'},
  {key:'DeliveryMan',label:'Delivery Man'},
];
const PERMISSION_SCREENS = [
  {key:'dashboard',    label:'Dashboard'},
  {key:'pos',          label:'New Sale / POS'},
  {key:'products',     label:'Products & Stock'},
  {key:'barcodePrint', label:'Barcode Print'},
  {key:'customers',    label:'Customers'},
  {key:'ledger',       label:'Due / Ledger'},
  {key:'cash',         label:'Cash Flow'},
  {key:'expense',      label:'Expense Ledger'},
  {key:'purchases',    label:'Purchases'},
  {key:'returns',      label:'Sales Return'},
  {key:'history',      label:'Sales History'},
  {key:'reports',      label:'Reports'},
  {key:'settings',     label:'Settings'},
];
const ROLE_DEFAULT_PERMISSIONS = {
  Manager:     ['dashboard','pos','products','barcodePrint','customers','ledger','cash','expense','purchases','returns','history','reports'],
  Cashier:     ['dashboard','pos','customers','ledger'],
  Salesman:    ['dashboard','pos','customers'],
  Accountant:  ['dashboard','ledger','cash','expense','purchases','history','reports'],
  DeliveryMan: ['dashboard','customers','ledger'],
};

/* ===================== PAYMENT METHODS ===================== */
let _payAuto = true; // true = POS auto-fills the full bill as Cash until the cashier edits payment manually
let PAYMENT_METHODS = [
  {key:'cash',  label:'Cash',  icon:'💵', inputId:'payCash'},
  {key:'bkash', label:'bKash', icon:'📱', inputId:'payBkash'},
  {key:'nagad', label:'Nagad', icon:'📲', inputId:'payNagad'},
  {key:'bank',  label:'Bank',  icon:'🏦', inputId:'payBank'},
  {key:'card',  label:'Card',  icon:'💳', inputId:'payCard'},
];
const BUILTIN_PAY_INPUT_IDS = {cash:'payCash', bkash:'payBkash', nagad:'payNagad', bank:'payBank', card:'payCard'};
function defaultPaymentMethods(){
  return [
    {id:uid(), key:'cash',  label:'Cash',  icon:'💵', enabled:true, builtin:true},
    {id:uid(), key:'bkash', label:'bKash', icon:'📱', enabled:true, builtin:true},
    {id:uid(), key:'nagad', label:'Nagad', icon:'📲', enabled:true, builtin:true},
    {id:uid(), key:'bank',  label:'Bank',  icon:'🏦', enabled:true, builtin:true},
    {id:uid(), key:'card',  label:'Card',  icon:'💳', enabled:true, builtin:true},
  ];
}
function defaultTaxRates(){
  return [
    {id:uid(), name:'No Tax', rate:0, isDefault:true},           // নতুন ডিফল্ট: কোনো ট্যাক্স নাই
    {id:uid(), name:'VAT 0%', rate:0, isDefault:false},
    {id:uid(), name:'VAT 5%', rate:5, isDefault:false},
    {id:uid(), name:'VAT 10%', rate:10, isDefault:false},
    {id:uid(), name:'VAT 15%', rate:15, isDefault:false},
  ];
}
function syncPaymentMethods(){
  const list = (state.paymentMethods && state.paymentMethods.length) ? state.paymentMethods : [];
  PAYMENT_METHODS = list.filter(m=>m.enabled!==false).map(m=>({
    key:m.key, label:m.label, icon:m.icon,
    inputId: BUILTIN_PAY_INPUT_IDS[m.key] || ('payCustom_' + m.key)
  }));
  if(!PAYMENT_METHODS.length){
    // নিরাপত্তার জন্য — POS-এ কখনোই শূন্য পেমেন্ট ফিল্ড থাকা উচিত নয়
    PAYMENT_METHODS = [{key:'cash', label:'Cash', icon:'💵', inputId:'payCash'}];
  }
}

/* ===================== PRODUCT PHOTO / ICON HELPER ===================== */
function productIconHTML(p, size){
  // Product images are removed from the system — only a small emoji/category icon is shown.
  size = size || 32;
  return `<span style="font-size:${Math.round(size*0.62)}px;line-height:1;vertical-align:middle">${escapeHtml(String((p && p.emoji) || '📦'))}</span>`;
}

let state = emptyState(); // এখন আর ডেমো ডেটা থাকবে না — real data loads from Firestore after login
let unsubscribeState = null;
let isRemoteUpdate = false;
let currentUid = null;
let currentShopId = null;
let currentRole = 'Admin';
let currentPermissions = null; // null = Admin/full access, or an array of allowed screen keys for staff
let isImpersonating = false;
let originalShopId = null;
let _sizeAlertShownAt = 0;
// ===== OFFLINE-FIRST: the shop is also kept on this device =====
// After the first login (needs internet) everything works without internet: every change is written to this device first
// (IndexedDB) and uploaded when the internet is there. If the software is closed before the upload, the work is still on the
// device and is merged with the server's data (safely, 3-way) the next time it opens.
let _localOK = true;          // false only if this browser cannot store data locally (then closing the tab is risky)
let _persistTimer = null;
let _netDown = false;         // the last upload failed / no internet — do not make every save wait for a network timeout
let _localDirty = false;      // changes exist that the server does not have yet
let _offlineStart = false;    // the software was opened without internet
function idbOpen(){
  return new Promise((resolve, reject)=>{
    if(typeof indexedDB === 'undefined' || !indexedDB){ reject(new Error('IndexedDB not available')); return; }
    const r = indexedDB.open('sbpos', 1);
    r.onupgradeneeded = () => { try{ r.result.createObjectStore('kv'); }catch(e){} };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error || new Error('IndexedDB open failed'));
  });
}
function idbReq(mode, fn){
  return idbOpen().then(db => new Promise((resolve, reject)=>{
    const tx = db.transaction('kv', mode);
    const req = fn(tx.objectStore('kv'));
    tx.oncomplete = () => resolve(req && req.result);
    tx.onerror = tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction failed'));
  }));
}
function idbGet(key){ return idbReq('readonly', st => st.get(key)); }
function idbSet(key, val){ return idbReq('readwrite', st => st.put(val, key)); }
function idbDel(key){ return idbReq('readwrite', st => st.delete(key)); }
function withTimeout(promise, ms){
  return new Promise((resolve, reject)=>{
    const t = setTimeout(()=>reject(Object.assign(new Error('timeout'), {code:'deadline-exceeded'})), ms);
    promise.then(v=>{ clearTimeout(t); resolve(v); }, e=>{ clearTimeout(t); reject(e); });
  });
}
function isNetworkError(e){
  const c = (e && e.code) || '', m = String((e && e.message) || '');
  return (typeof navigator !== 'undefined' && navigator.onLine === false)
    || ['unavailable','deadline-exceeded','auth/network-request-failed','failed-precondition','cancelled'].indexOf(c) !== -1
    || /offline|network|timeout|Failed to fetch|Could not reach/i.test(m);
}
function persistLocalNow(){
  if(!currentShopId || isImpersonating || !state || !window.Firebase) return Promise.resolve(false);
  const snap = window.Firebase.getBaseSnapshot ? window.Firebase.getBaseSnapshot() : null;
  return idbSet('shop:' + currentShopId, { v:1, shopId:currentShopId, uid:currentUid, state, base:snap, dirty:_localDirty, savedAt:Date.now() })
    .then(()=>{ _localOK = true; return true; })
    .catch(e=>{ _localOK = false; console.warn('Saving on this device failed', e); return false; });
}
function persistLocalSoon(urgent){
  if(urgent){ clearTimeout(_persistTimer); _persistTimer = null; return persistLocalNow(); }
  if(!_persistTimer) _persistTimer = setTimeout(()=>{ _persistTimer = null; persistLocalNow(); }, 250);
  return Promise.resolve(true);
}
window.addEventListener('pagehide', () => { if(_persistTimer){ clearTimeout(_persistTimer); _persistTimer = null; persistLocalNow(); } });

// ===== UNSAVED-DATA PROTECTION =====
// While there is no internet (or an upload failed) a bar tells the cashier that everything is safe on this device and will upload
// by itself. The software retries every 15 seconds and immediately when the internet returns.
let _unsaved = false, _unsavedTimer = null;
function markUnsaved(){
  _unsaved = true; _localDirty = true;
  const offlineNow = (typeof navigator !== 'undefined' && navigator.onLine === false);
  let b = document.getElementById('unsavedBanner');
  if(!offlineNow && !b){   // when the browser is offline the red "no internet" bar already says it — only show this one if online but upload failing
    b = document.createElement('div');
    b.id = 'unsavedBanner';
    b.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:199;box-sizing:border-box;background:#c77b1a;color:#fff;padding:8px 12px;text-align:center;font-weight:700;font-size:13px';
    b.textContent = _localOK
      ? '⏳ আপনার কাজ এই ডিভাইসে সেভ আছে, সার্ভারে আপলোড হচ্ছে… (Saved on this device — uploading to the server.)'
      : '⚠️ ডেটা সার্ভারে সেভ হয়নি এবং এই ডিভাইসেও রাখা যায়নি — ট্যাব বন্ধ করবেন না। (Not saved yet — do not close this tab.)';
    document.body.appendChild(b);
  }
  if(offlineNow && b) b.remove();
  syncBanners();
  if(!_unsavedTimer) _unsavedTimer = setInterval(()=>{ if(_unsaved && navigator.onLine !== false){ _netDown = false; save(); } }, 15000);
}
function markSaved(){
  _unsaved = false;
  const b = document.getElementById('unsavedBanner');
  if(b) b.remove();
  syncBanners();
  if(_unsavedTimer){ clearInterval(_unsavedTimer); _unsavedTimer = null; }
}
window.addEventListener('beforeunload', e => { if(_unsaved && !_localOK){ e.preventDefault(); e.returnValue = ''; return ''; } });
window.addEventListener('online', () => { onBackOnline(); });

// internet is back: upload what was done offline (merged with other devices' work), then go live again
async function onBackOnline(){
  try{
    _netDown = false;
    if(typeof updateOnlineBanner === 'function') updateOnlineBanner();
    flushPendingLogs();
    if(!currentShopId || isImpersonating || !window.Firebase) return;
    if(_offlineStart && !unsubscribeState){
      if(_localDirty){
        const r = await save();                       // 3-way merge with the server's data, using the base kept on the device
        if(!r || !r.ok) return;
      } else {
        const remote = await withTimeout(window.Firebase.loadState(currentShopId), 15000);
        if(remote){ isRemoteUpdate = true; state = remote; hydrateStateDefaults(state); renderAll(); isRemoteUpdate = false; persistLocalSoon(true); }
      }
      _offlineStart = false;
      startStateWatcher();
      loadAppPolicy();
    } else if(_unsaved || _localDirty){
      await save();
    }
    refillInvoicePool();
  }catch(e){ console.warn('Back-online sync failed, will retry', e); }
}

function save(){
  const skipped = { ok:false, skipped:true };
  if(isRemoteUpdate || !currentShopId) return Promise.resolve(skipped); // avoid re-saving remote data, or saving before login
  if(isImpersonating) return Promise.resolve(skipped); // Super Admin viewing a shop cannot alter that shop's data
  if(readOnlyMode){ showToast('View-only: your plan has expired. Please renew.', 'error'); return Promise.resolve(skipped); }
  if(!window.Firebase) return Promise.resolve(skipped);

  // 1) the change is written to THIS device first, so it is safe even if the internet is gone or the window is closed
  // (with internet: a quarter of a second later, so the receipt prints first; without internet: right now, nothing else will save it)
  _localDirty = true;
  persistLocalSoon(_netDown || navigator.onLine === false);
  // 2) no internet (or the last upload just failed): do not wait for a network timeout — the retry timer / "online" event uploads it
  if(_netDown || navigator.onLine === false){ markUnsaved(); return Promise.resolve({ ok:false, offline:true }); }

  // [ফিক্স #3] সেভের সময় লাইভ state নেওয়া হয়; অন্য ডিভাইসের পরিবর্তন থাকলে সার্ভার-সাইডে merge হয়, overwrite নয়
  return withTimeout(window.Firebase.saveState(currentShopId, () => state), 25000).then(res => {
    if(!res.ok){
      _netDown = true; _localDirty = true;
      markUnsaved();
      return res;
    }
    _netDown = false; _localDirty = false;
    markSaved();
    if(res.conflict){
      if(res.merged){
        // merge করা চূড়ান্ত ডেটা এখন থেকে আমাদের state (যাতে অন্য ডিভাইসের পরিবর্তনও এখানে দেখা যায়)
        isRemoteUpdate = true;
        state = res.merged;
        hydrateStateDefaults(state);
        renderAll();
        isRemoteUpdate = false;
      }
      showToast('ℹ️ অন্য ডিভাইসের পরিবর্তনের সাথে আপনার পরিবর্তন মার্জ করা হয়েছে।', 'info');
    }
    if(res.sizeWarning){
      // [ফিক্স #5.3] ছোট toast সহজে চোখ এড়িয়ে যায় — তাই ৭০০KB পার হলে বড় popup (৩০ মিনিটে একবার), মাঝের সময়ে toast
      const kb = Math.round(res.sizeBytes/1024);
      const now = Date.now();
      if(now - _sizeAlertShownAt > 30*60*1000){
        _sizeAlertShownAt = now;
        showAlertDialog('আপনার দোকানের ডেটা এখন ' + kb + 'KB হয়েছে। Firestore-এর সীমা প্রায় 1024KB — সীমা পার হলে নতুন ডেটা আর সেভ হবে না এবং ডেটা হারাতে পারে।\n\nএখনই করুন:\n১) Settings → "Backup JSON" দিয়ে ব্যাকআপ নিন\n২) অপ্রয়োজনীয় পুরনো ডেটা কমানোর ব্যবস্থা নিন', {icon:'⚠️', title:'ডেটা সাইজ সতর্কতা'});
      } else {
        showToast('⚠️ ডেটা সাইজ বড় হচ্ছে (' + kb + 'KB)। Backup JSON নিয়ে রাখুন।', 'warning');
      }
    }
    persistLocalSoon();
    return res;
  }).catch(err => {
    console.error('save failed', err);
    _netDown = true; _localDirty = true;
    markUnsaved();
    return { ok:false, error:err };
  });
}
function emptyState(){
  return {
    invoiceCounter: 1,
    products: [],
    categories: [],
    brands: [],
    units: [{id:uid(), name:'Pieces (Pcs)'}],
    customers: [],
    ledger: [],
    cash: [],
    purchases: [],
    suppliers: [],
    returns: [],
    purchaseReturns: [],
    sales: [],
    users: [],
    settings: {storeName:'SB POS SYSTEM', phone:'', address:'', receiptSize:'80mm Thermal', receiptFontSize:13, vatPercent:0, logo:'', ownerName:'', footerNote:'Thank you • Visit Again', storeCode:'ST0001', storeEmail:'info@myshop.com', website:'', taxId:'', showSignature:true, invoicePrefix:'INV-', defaultDiscount:0, currencySymbol:'৳', currencyPlacement:'before', termsConditions:'যেকোনো পণ্য ফেরত নেওয়ার সময় অবশ্যই রিসিট দেখাতে হবে।', showChange:true},
    paymentMethods: defaultPaymentMethods(),
    taxRates: defaultTaxRates(),
    _hydratedTaxRates: true,
    heldOrders: [],
    stockAdjustments: [],
    voidedSales: [],
    expenseCategories: ['General', 'Market', 'Rent', 'Bills', 'Transport', 'Tea'],
    offers: [],
  };
}
// পুরনো ডেটা (আপডেটের আগের) লোড হলে নতুন ফিল্ডগুলো (heldOrders, stockAdjustments) মিসিং থাকতে পারে — এখানে সেফলি ডিফল্ট বসিয়ে দেওয়া হচ্ছে
// Dates come from this device's clock. If the clock was moved BACK, new sales would be dated before older ones — warn.
let _clockWarned = false;
function checkDeviceClock(){
  try{
    if(_clockWarned || !state || !Array.isArray(state.sales) || !state.sales.length) return;
    let latest = 0;
    state.sales.forEach(x=>{ const t = new Date(x.date).getTime(); if(isFinite(t) && t > latest) latest = t; });
    const now = Date.now();
    if(latest > now + 24*3600*1000){
      _clockWarned = true;
      showAlertDialog('এই কম্পিউটার/ফোনের তারিখ আগের বিক্রির তারিখের চেয়ে পিছনে আছে। ভুল তারিখে বিক্রি সেভ হলে রিপোর্ট ও হিসাব ভুল হবে। অনুগ্রহ করে ডিভাইসের তারিখ-সময় ঠিক করুন।\n\n(This device’s date is earlier than your latest sale. Please correct the date and time of this device.)', {icon:'🕒', title:'Wrong Device Date'});
    }
  }catch(e){ console.error(e); }
}
function hydrateStateDefaults(s){
  if(!s) return;
  sanitizeState(s);
  if(reconcileInvoiceDues(s) && !isImpersonating){ setTimeout(()=>{ try{ save(); }catch(e){} }, 1500); }   // save the repaired data once
  if(!Array.isArray(s.heldOrders)) s.heldOrders = [];
  if(!Array.isArray(s.stockAdjustments)) s.stockAdjustments = [];
  if(!Array.isArray(s.voidedSales)) s.voidedSales = [];
  if(!Array.isArray(s.expenseCategories) || !s.expenseCategories.length) s.expenseCategories = ['General', 'Market', 'Rent', 'Bills', 'Transport', 'Tea'];
  if(!Array.isArray(s.offers)) s.offers = [];
  // [ফিক্স #5.2] ট্যাক্স ডিফল্ট migration শুধু একবার চলবে (flag দিয়ে) — যাতে ইউজারের বেছে নেওয়া default রিলোডে রিসেট না হয়
  if(!s._hydratedTaxRates){
    if(s.taxRates && s.taxRates.length && !s.taxRates.some(t => t.name === 'No Tax')) {
      s.taxRates.unshift({id:uid(), name:'No Tax', rate:0, isDefault:true});
      s.taxRates.forEach(t => { if(t.name !== 'No Tax') t.isDefault = false; });
    }
    if(s.taxRates && s.taxRates.length) s._hydratedTaxRates = true;
  }
  // [ফিক্স #2.2] পুরনো cash entry-তে date না থাকলে Expense Ledger-এ অদৃশ্য হয়ে যেত — এখানে date বসানো হচ্ছে (idempotent: date থাকলে ছোঁয়া হয় না)
  // Purchase / Return Refund হলে আসল Purchase/Return-এর তারিখ ধরা হয়; না পেলে আজকের তারিখ
  if(Array.isArray(s.cash)){
    const purchases = Array.isArray(s.purchases) ? s.purchases : [];
    const returns = Array.isArray(s.returns) ? s.returns : [];
    s.cash.forEach(c=>{
      if(!c || c.date) return;
      let d = '';
      const desc = String(c.desc || '');
      const mp = /^Purchase (.+) \(/.exec(desc);
      const mr = /^Return Refund (.+) \(/.exec(desc);
      if(mp){ const p = purchases.find(x=>String(x.invoice)===mp[1]); if(p && p.date) d = p.date; }
      else if(mr){ const r = returns.find(x=>String(x.invoice)===mr[1]); if(r && r.date) d = r.date; }
      c.date = d || todayStr();
    });
  }
}
async function resetDemoData(){
  if(!needFeature('settings.reset')) return;
  const ok = await showConfirmDialog('Delete all data and start fresh with an empty shop? This action cannot be undone.', {danger:true, icon:'⚠️', okLabel:'Yes, delete everything', title:'Delete All Data'});
  if(!ok) return;
  state = emptyState();
  save();
  renderAll();
}

/* ===================== NAVIGATION ===================== */
let cart = [];

function show(id, el){
  // সুরক্ষা: অনুমতি ছাড়া কোনো স্ক্রিন খোলা যাবে না (ধীর নেটে বাটন আগে দেখা গেলেও)
  if(!canOpenScreen(id)){
    const eff = getEffectiveScreens();
    const fb = eff.includes('dashboard') ? 'dashboard' : (eff[0] || 'dashboard');
    if(id === fb) { /* allow the fallback itself */ } else { return show(fb); }
  }
  currentScreenId = id;
  document.querySelectorAll('.screen').forEach(x=>x.classList.remove('active'));
  document.getElementById(id).classList.add('active');
  document.querySelectorAll('nav button').forEach(x=>x.classList.remove('active'));
  document.querySelectorAll('.mobile button').forEach(x=>x.classList.remove('active'));
  if(el) el.classList.add('active');
  else {
    document.querySelectorAll('nav button, .mobile button').forEach(b=>{
      if(b.getAttribute('onclick') && b.getAttribute('onclick').includes(`'${id}'`)) b.classList.add('active');
    });
  }
  const titles = {dashboard:'Dashboard', pos:'New Sale · POS Billing', products:'Products & Inventory', barcodePrint:'Barcode Print', customers:'Customers', ledger:'Due / Customer Ledger', cash:'Daily Cash Flow', expense:'Expense Ledger', purchases:'Purchases / Stock In', returns:'Sales Return / Exchange', history:'Sales History', reports:'Reports', settings:'Settings'};
  document.getElementById('pageTitle').textContent = titles[id] || id;
  if(id==='dashboard') renderDashboard();
  if(id==='pos') {
    if(cart.length) renderCart(); else resetPOSExtras();   // coming back to a sale in progress keeps it exactly as it was
    // POS স্ক্রিনে ঢোকা মাত্রই সার্চ বক্সে ফোকাস চলে যাবে
    setTimeout(() => {
      const searchBox = document.getElementById('search');
      if (searchBox) searchBox.focus();
    }, 100);
  }
  if(id==='barcodePrint'){
    // every visit starts with a clean list (nothing ticked) — except when the Products screen just pre-selected products
    if(_labelKeepPreselect){ _labelKeepPreselect = false; }
    else { labelSelection = {}; labelQtyDraft = {}; const _ls = document.getElementById('labelProductSearch'); if(_ls) _ls.value = ''; }
    renderBarcodePrintScreen();
  }
  if(id==='settings'){ renderUsersList(); renderPaymentMethodsList(); renderTaxRatesList(); renderOffersList(); }
  if(id==='admin') renderAdminPanel();
  if(id==='expense') renderExpenseLedger();
  if(id==='history') renderSalesHistory(true);
  { const sc = document.getElementById(id); if(sc) sc.scrollTop = 0; }   // the screen (not the page) scrolls now
  window.scrollTo(0,0);
}
// A sale that is being entered (bill discount, VAT, payment boxes, customer, points) must survive any screen redraw — a live update
// from another device, adding a customer, etc. Only a NEW sale (after payment, empty cart, login) starts from the defaults.
let _posResetPending = true;
function snapshotPOSInputs(){
  const g = id => { const e = document.getElementById(id); return e ? e.value : undefined; };
  const snap = { discountValue:g('discountValue'), discountType:g('discountType'), vatPercent:g('vatPercent'), posPointsUse:g('posPointsUse'), posCustomer:g('posCustomer'), pay:{}, payAuto:_payAuto, pointsFor:_pointsForCustomer };
  PAYMENT_METHODS.forEach(m => { snap.pay[m.inputId] = g(m.inputId); });
  return snap;
}
function restorePOSInputs(snap){
  if(!snap) return;
  const set = (id, v) => { if(v === undefined) return; const e = document.getElementById(id); if(e) e.value = v; };
  set('discountValue', snap.discountValue); set('discountType', snap.discountType); set('vatPercent', snap.vatPercent); set('posPointsUse', snap.posPointsUse);
  PAYMENT_METHODS.forEach(m => set(m.inputId, snap.pay[m.inputId]));
  const sel = document.getElementById('posCustomer');
  if(sel && snap.posCustomer !== undefined && Array.from(sel.options || []).some(o => o.value === snap.posCustomer)) sel.value = snap.posCustomer;
  _payAuto = snap.payAuto; _pointsForCustomer = snap.pointsFor;
}
function resetPOSExtras(){
  const dv = document.getElementById('discountValue');
  const dt = document.getElementById('discountType');
  const vp = document.getElementById('vatPercent');
  if(dv) dv.value = state.settings.defaultDiscount || 0;
  if(dt) dt.value = 'amount';
  if(vp) vp.value = state.settings.vatPercent || 0;
  const _pu = document.getElementById('posPointsUse'); if(_pu) _pu.value = '';
  _pointsForCustomer = '';
  const _pc = document.getElementById('posCustomer'); if(_pc) _pc.value = 'Walk-in Customer';   // every new sale starts as Walk-in
  _payAuto = true;
  PAYMENT_METHODS.forEach(m=>{
    const el = document.getElementById(m.inputId);
    if(el) el.value = 0;
  });
  renderCart();
}
// ক্যাশিয়ার নিজে কোনো পেমেন্ট ঘরে লিখলে অটো Full Cash বন্ধ হয়
function payInputChanged(){ _payAuto = false; renderCart(); }
function applyAutoFullPayment(total){
  total = r2(total);
  if(!_payAuto || !PAYMENT_METHODS.length) return;
  const primary = PAYMENT_METHODS.find(m=>m.key==='cash') || PAYMENT_METHODS[0];
  PAYMENT_METHODS.forEach(m=>{
    const el = document.getElementById(m.inputId);
    if(el) el.value = (m.key === primary.key && cart.length && total > 0) ? (Math.round(total*100)/100) : 0;
  });
}

/* ===================== PAYMENT METHODS MANAGEMENT ===================== */
function renderPaymentMethodsList(){
  const box = document.getElementById('paymentMethodsList');
  if(!box) return;
  const methods = state.paymentMethods || [];
  box.innerHTML = methods.length ? methods.map(m=>`
    <div class="row">
      <div class="rowleft">
        <span style="font-size:20px">${escapeHtml(m.icon)}</span>
        <div><b>${escapeHtml(m.label)}</b><div class="sub">${escapeHtml(m.key)}${m.builtin ? ' • built-in' : ''}</div></div>
      </div>
      <div style="display:flex;gap:8px;align-items:center">
        <button class="link" onclick="togglePaymentMethod('${m.id}')">${m.enabled!==false ? '✅' : '⛔'}</button>
        <button class="link danger" onclick="deletePaymentMethod('${m.id}')">✕</button>
      </div>
    </div>
  `).join('') : '<div class="sub" style="padding:10px 0">No payment methods added.</div>';
}
async function openAddPaymentMethod(){
  if(!needFeature('settings.paymentMethods')) return;
  const data = await showPromptDialog('Payment method details (format: Label|Icon|Key)', 'Rocket|🚀|rocket', {
    title: 'Add Payment Method',
    hint: 'Example: Rocket|🚀|rocket'
  });
  if(!data) return;
  const parts = data.split('|').map(s=>s.trim());
  if(parts.length !== 3 || !parts[0] || !parts[2]){
    showAlertDialog('Please use the format: Label|Icon|Key (e.g. Rocket|🚀|rocket)');
    return;
  }
  const label = stripUnsafeChars(parts[0]);
  const icon = stripUnsafeChars(parts[1]);
  const keyRaw = parts[2];
  if(!label){ showAlertDialog('Label-এ অন্তত একটি সাধারণ অক্ষর থাকতে হবে।'); return; }
  const key = keyRaw.toLowerCase().replace(/[^a-z0-9]/g, '');
  if(!key){ showAlertDialog('Key must contain letters or numbers.'); return; }
  ensureMetaLists();
  if(state.paymentMethods.some(m=>m.key === key)){
    showAlertDialog('A method with this key already exists.');
    return;
  }
  state.paymentMethods.push({id: uid(), key, label, icon: icon || '💰', enabled: true, builtin:false});
  save();
  syncPaymentMethods();
  renderPaymentMethodsList();
  renderPaymentFields();
  resetPOSExtras();
  showAlertDialog('Payment method added successfully.', {icon:'✅'});
}
async function deletePaymentMethod(id){
  const method = (state.paymentMethods||[]).find(m=>m.id === id);
  if(!method) return;
  if((state.paymentMethods||[]).length <= 1){
    showAlertDialog('At least one payment method must remain.', {icon:'⚠️'});
    return;
  }
  const ok = await showConfirmDialog(`Delete "${method.label}"?${method.builtin ? ' (built-in method — you can add it again later with Add Method)' : ''} Old sales keep their records.`, {danger:true, title:'Delete Payment Method'});
  if(!ok) return;
  state.paymentMethods = state.paymentMethods.filter(m=>m.id !== id);
  save();
  syncPaymentMethods();
  renderPaymentMethodsList();
  renderPaymentFields();
  resetPOSExtras();
}
function togglePaymentMethod(id){
  const method = (state.paymentMethods||[]).find(m=>m.id === id);
  if(!method) return;
  method.enabled = method.enabled===false ? true : false;
  save();
  syncPaymentMethods();
  renderPaymentMethodsList();
  renderPaymentFields();
  resetPOSExtras();
}

/* ===================== TAX RATES MANAGEMENT ===================== */
function renderTaxRatesList(){
  const box = document.getElementById('taxRatesList');
  if(!box) return;
  const rates = state.taxRates || [];
  box.innerHTML = rates.length ? rates.map(t=>`
    <div class="row">
      <div class="rowleft">
        <span style="font-size:16px">${t.isDefault ? '⭐' : '⬜'}</span>
        <div><b>${escapeHtml(t.name)}</b><div class="sub">${t.rate}%</div></div>
      </div>
      <div style="display:flex;gap:8px;align-items:center">
        <button class="link" onclick="setDefaultTaxRate('${t.id}')">${t.isDefault ? 'Default' : 'Set Default'}</button>
        <button class="link danger" onclick="deleteTaxRate('${t.id}')">✕</button>
      </div>
    </div>
  `).join('') : '<div class="sub" style="padding:10px 0">No tax rates added.</div>';
}
async function openAddTaxRate(){
  const name = await showPromptDialog('Tax rate name:', 'VAT 15%', {title:'Add Tax Rate'});
  if(!name || !name.trim()) return;
  const rateStr = await showPromptDialog('Tax rate percentage:', '15', {title:'Tax Rate %'});
  if(rateStr === null) return;
  const rate = Math.max(0, Math.min(100, parseFloat(rateStr) || 0));
  ensureMetaLists();
  if(state.taxRates.some(t=>t.name.toLowerCase() === name.trim().toLowerCase())){
    showAlertDialog('A tax with this name already exists.');
    return;
  }
  state.taxRates.push({id: uid(), name: name.trim(), rate: rate, isDefault: false});
  save();
  renderTaxRatesList();
  fillTaxSelect(document.getElementById('pf_tax') ? document.getElementById('pf_tax').value : '');
}
async function deleteTaxRate(id){
  const rate = (state.taxRates||[]).find(t=>t.id === id);
  if(!rate) return;
  if(rate.isDefault){
    showAlertDialog('Cannot delete the default tax rate. Set another as default first.');
    return;
  }
  const ok = await showConfirmDialog(`Delete "${rate.name}"?`, {danger:true, title:'Delete Tax Rate'});
  if(!ok) return;
  state.taxRates = state.taxRates.filter(t=>t.id !== id);
  save();
  renderTaxRatesList();
  fillTaxSelect(document.getElementById('pf_tax') ? document.getElementById('pf_tax').value : '');
}
function setDefaultTaxRate(id){
  state.taxRates.forEach(t=>t.isDefault = (t.id === id));
  save();
  renderTaxRatesList();
  const defaultTax = state.taxRates.find(t=>t.isDefault);
  if(defaultTax){
    const vp = document.getElementById('settingVatPercent');
    if(vp) vp.value = defaultTax.rate;
    state.settings.vatPercent = defaultTax.rate;
    save();
  }
  showAlertDialog('Default tax rate updated.', {icon:'✅'});
}
function fillTaxSelect(selectedId){
  const taxSel = document.getElementById('pf_tax');
  if(!taxSel) return;
  const rates = state.taxRates || [];
  taxSel.innerHTML = rates.length ? rates.map(t=>`<option value="${t.id}">${escapeHtml(t.name)} (${t.rate}%)</option>`).join('') : '<option value="">No taxes configured</option>';
  const def = rates.find(t=>t.isDefault);
  taxSel.value = selectedId || (def ? def.id : '');
}

/* ===================== GENERIC MODAL FORM ===================== */
let _modalSubmitFn = null;

function openFormModal(title, fields, onSubmit){
  document.getElementById('formModalTitle').textContent = title;
  const box = document.getElementById('formModalFields');
  box.innerHTML = fields.map(f=>{
    const hint = f.hint ? `<small class="sub" style="margin-top:3px;display:block">${f.hint}</small>` : '';
    if(f.type==='select'){
      const opts = f.options.map(o=>`<option value="${escapeHtml(o.value)}" ${o.value===f.value?'selected':''}>${escapeHtml(o.label)}</option>`).join('');
      return `<div class="field"><label>${escapeHtml(f.label)}</label><select id="fm_${f.id}">${opts}</select>${hint}</div>`;
    }
    return `<div class="field"><label>${escapeHtml(f.label)}</label><input id="fm_${f.id}" type="${f.type||'text'}" value="${escapeHtml(f.value!==undefined?f.value:'')}" placeholder="${escapeHtml(f.placeholder||'')}">${hint}</div>`;
  }).join('');
  _modalSubmitFn = onSubmit;
  document.getElementById('formModal').classList.add('show');
}
function closeFormModal(){
  document.getElementById('formModal').classList.remove('show');
  _modalSubmitFn = null;
}
function submitFormModal(){
  if(!_modalSubmitFn) return;
  const inputs = document.querySelectorAll('#formModalFields [id^="fm_"]');
  const values = {};
  inputs.forEach(inp=>{ values[inp.id.replace('fm_','')] = inp.value; });
  Promise.resolve(_modalSubmitFn(values)).then(ok=>{
    if(ok !== false){ closeFormModal(); }
  });
}

/* ===================== DASHBOARD ===================== */
/* ===== One set of accounting rules, used by the dashboard, reports and exports =====
   Sales            = what the customers were billed (after discounts, VAT included) — returns already deducted from the bill.
   Revenue (net)    = Sales − VAT   (VAT belongs to the government, it is not your income).
   Cost of goods    = Σ saved purchase price × quantity of the items sold (the price at the moment of sale).
   Profit           = Revenue − Cost of goods  (so every discount reduces profit).
   Expenses         = money you spent on running the shop. Stock purchases (already in the cost of goods) and refunds
                      to customers (already deducted from sales) are NOT expenses — counting them would count them twice.
   Net profit       = Profit − Expenses. */
function isOperatingExpense(c){
  return !!c && c.type === 'out' && c.category !== 'Purchase' && c.category !== 'Supplier Payment' && c.category !== 'Return Refund';   // paying a supplier is not an expense (the goods are already in the cost of goods)
}
function saleNetRevenue(sale){ return r2((+sale.total || 0) - (+sale.vat || 0)); }
function saleCostOf(sale){
  let estimated = false, missing = 0;
  const cost = (sale.items || []).reduce((a, i) => {
    let c;
    if(i.cost !== undefined && i.cost !== null){
      c = +i.cost || 0;
      if(c <= 0 && (+i.price || 0) > 0) missing++;       // sold without a purchase price: the whole price would count as profit
    } else {   // very old sales saved no cost: estimate from today's purchase price
      estimated = true;
      const p = state.products.find(x => x.id === i.id) || state.products.find(x => x.name === i.name);
      c = p ? (+p.purchase || 0) : i.price * 0.85;
    }
    return a + c * i.qty;
  }, 0);
  return {cost: r2(cost), estimated, missing};
}
// ===== RETURN-DATE ACCOUNTING =====
// A sale is counted on the day it was made. A return is counted on the day the goods came back (it appears as a deduction
// in that day's / month's report). To make that possible the FIRST return of a sale keeps a copy of the bill as it was
// (`sale.orig`), and every return stores its own money details (vat, discount, cost). Returns made before this update
// (no `v:2`) were already folded into the original bill and stay exactly as they were.
function saleReportView(s){ return (s && s.orig) ? s.orig : s; }
function returnsV2(){ return (state.returns || []).filter(r => r && r.v === 2); }
function salesTotalOnDate(dstr){
  const gross = state.sales.filter(s => s.date === dstr).reduce((a, s) => a + (+saleReportView(s).total || 0), 0);
  const ret = returnsV2().filter(r => r.date === dstr).reduce((a, r) => a + (+r.amount || 0), 0);
  return r2(gross - ret);
}
function itemUnitCostOf(i){
  if(i.cost !== undefined && i.cost !== null) return +i.cost || 0;
  const p = state.products.find(x => x.id === i.id) || state.products.find(x => x.name === i.name);
  return p ? (+p.purchase || 0) : (+i.price || 0) * 0.85;
}
function saleProfitOf(sale){
  const c = saleCostOf(sale);
  return {profit: r2(saleNetRevenue(sale) - c.cost), cost: c.cost, estimated: c.estimated, missing: c.missing};
}
function expenseInRange(e, from, to){
  const d = new Date(e.date);
  if(isNaN(d)) return !from && !to;
  if(from && d < from) return false;
  if(to && d > to) return false;
  return true;
}

/* ===================== DASHBOARD FILTERS + STOCK FILTER ===================== */
// Preferences are remembered on this device only.
function _prefsLoad(key, def){ try{ const v = JSON.parse(localStorage.getItem(key) || 'null'); return Object.assign({}, def, v || {}); }catch(e){ return Object.assign({}, def); } }
function _prefsSave(key, obj){ try{ localStorage.setItem(key, JSON.stringify(obj)); }catch(e){} }
const DASH_DEFAULTS = { topCustBy:'money', topCustRange:'30', topProdRange:'0', dueSort:'amount' };
function getDashPrefs(){ return _prefsLoad('sbpos_dash_prefs', DASH_DEFAULTS); }
function onDashPref(key, val){ const p = getDashPrefs(); p[key] = String(val); _prefsSave('sbpos_dash_prefs', p); renderDashboard(); }
function parseSaleDate(str){ const d = new Date(str); return isFinite(d.getTime()) ? d : null; }
function startOfToday(){ const d = new Date(); d.setHours(0,0,0,0); return d; }
// sales made in the last `days` days (today counts as day 1); days = 0 means all time
function salesInLastDays(days){
  days = +days || 0;
  if(!days) return state.sales || [];
  const cutoff = startOfToday(); cutoff.setDate(cutoff.getDate() - days + 1);
  return (state.sales || []).filter(s => { const d = parseSaleDate(s.date); return d && d >= cutoff; });
}
// since when does this customer owe? = date of his oldest invoice that is still unpaid (falls back to the first credit line in the ledger)
function dueSinceOf(c){
  const open = (state.sales || []).find(s => s.customer === c.name && (+s.due || 0) > 0);
  let d = open ? parseSaleDate(open.date) : null;
  let label = open ? open.date : '';
  if(!d){
    const l = (state.ledger || []).find(x => x.customer === c.name && (+x.debit || 0) > (+x.credit || 0));
    if(l){ d = parseSaleDate(l.date); label = l.date; }
  }
  if(!d) return { days:null, label:'' };
  const days = Math.max(0, Math.round((startOfToday() - d) / 86400000));
  return { days, label };
}
function daysLabel(n){ return n === 0 ? 'Today' : (n === 1 ? '1 day' : n + ' days'); }

// ---- stock filter on the Products screen (Low Stock "View all" opens it) ----
function productTotalStock(p){
  return (p.productType==='variable' && Array.isArray(p.variations) && p.variations.length) ? p.variations.reduce((a,v)=>a+(+v.stock||0),0) : (+p.stock||0);
}
function getStockPrefs(){ return _prefsLoad('sbpos_stock_filter', { mode:'all', limit:'' }); }
// "low" = stock at or below the limit typed in the Products screen; empty limit = each product's own Low Stock Alert (default 5)
function lowThresholdOf(p){
  const lim = getStockPrefs().limit;
  if(lim !== '' && lim !== null && isFinite(+lim)) return +lim;
  return (p.lowStockAlert !== undefined && p.lowStockAlert !== null) ? +p.lowStockAlert : 5;
}
function productPassesStockFilter(p){
  if(!featureOn('products.stockFilter')) return true;
  const mode = getStockPrefs().mode, t = productTotalStock(p);
  if(mode === 'out') return t <= 0;
  if(mode === 'low') return t <= lowThresholdOf(p);
  return true;
}
function getVisibleProducts(){
  const mode = featureOn('products.stockFilter') ? getStockPrefs().mode : 'all';
  const list = (state.products || []).filter(productPassesStockFilter);
  if(mode !== 'all') list.sort((a,b)=> productTotalStock(a) - productTotalStock(b));   // emptiest first
  return list;
}
function syncStockFilterUI(){
  const pr = getStockPrefs();
  const sel = document.getElementById('stockFilter'); if(sel) sel.value = pr.mode;
  const wrap = document.getElementById('stockLimitWrap'); if(wrap) wrap.style.display = pr.mode === 'low' ? '' : 'none';
  const lim = document.getElementById('stockLimit'); if(lim && document.activeElement !== lim) lim.value = pr.limit;
  setText('stockFilterCount', pr.mode === 'all' ? '' : 'Showing ' + getVisibleProducts().length + ' of ' + (state.products || []).length + ' products');
}
function onStockFilterChange(){
  const pr = getStockPrefs(); const sel = document.getElementById('stockFilter');
  pr.mode = sel ? sel.value : 'all'; _prefsSave('sbpos_stock_filter', pr);
  renderProductsTable(); renderDashboard();
}
function onStockLimitChange(){
  const pr = getStockPrefs(); const el = document.getElementById('stockLimit');
  pr.limit = (el && el.value !== '' && isFinite(+el.value) && +el.value >= 0) ? String(Math.floor(+el.value)) : '';
  _prefsSave('sbpos_stock_filter', pr);
  renderProductsTable(); renderDashboard();
}
// Dashboard → Low Stock → "View all": the Products screen showing only the products that are running low
function openLowStock(){
  const pr = getStockPrefs(); pr.mode = 'low'; _prefsSave('sbpos_stock_filter', pr);
  const ps = document.getElementById('productSearch'); if(ps) ps.value = '';
  show('products');
  renderProductsTable();
}
function renderDashboard(){
  const today = todayStr();
  const todaySales = salesTotalOnDate(today);   // today's sales minus goods returned today
  // a credit bill is saved as debit = bill, credit = paid now → the new due is the difference (payments received later are not "new due")
  const todayDueAdded = r2(state.ledger.filter(l=>l.date===today && (l.debit||0) > 0).reduce((a,l)=>a+Math.max(0, (l.debit||0) - (l.credit||0)),0));
  // [ফিক্স #1] আজকের খরচ — শুধু আজকের তারিখের 'out' এন্ট্রি
  const todayOutEntries = state.cash.filter(c=>isOperatingExpense(c) && c.date===today);
  const todayExpense = r2(todayOutEntries.reduce((a,c)=>a+c.amount,0));
  const cashIn = state.cash.filter(c=>c.type==='in').reduce((a,c)=>a+c.amount,0);
  const cashOut = state.cash.filter(c=>c.type==='out').reduce((a,c)=>a+c.amount,0);
  const cashBalance = cashIn - cashOut;
  const dueCustomers = state.customers.filter(c=>c.due>0);

  setText('statTodaySales', fmt(todaySales));
  setText('statTodayDue', fmt(todayDueAdded));
  // [ফিক্স #29] আজ যাদের নামে বাকি যোগ হয়েছে তাদের সংখ্যা (মোট বাকি গ্রাহক নয়)
  const todayDueCustomers = new Set(state.ledger.filter(l=>l.date===today && (l.debit||0)>0).map(l=>l.customer)).size;
  setText('statTodayDueSub', todayDueCustomers + ' customers today · ' + dueCustomers.length + ' total with due');
  setText('statTodayExpense', fmt(todayExpense));
  setText('statTodayExpenseSub', todayOutEntries.length + ' transactions');
  setText('statCashBalance', fmt(cashBalance));

  const withTotalStock = state.products.map(p=>({p, total: (p.productType==='variable' && Array.isArray(p.variations) && p.variations.length) ? p.variations.reduce((a,v)=>a+(+v.stock||0),0) : (+p.stock||0)}));
  const lowAll = withTotalStock.filter(x=>x.total<=lowThresholdOf(x.p)).sort((a,b)=>a.total-b.total);
  setText('lowStockCount', lowAll.length ? '(' + lowAll.length + ')' : '');
  const lowStock = lowAll.slice(0,5);
  document.getElementById('lowStockRows').innerHTML = lowStock.length ? lowStock.map(x=>
    `<div class="row"><div class="rowleft"><div class="ico">${productIconHTML(x.p, 22)}</div><div><b>${escapeHtml(x.p.name)}</b><div class="sub">Only ${x.total} pcs</div></div></div><span class="danger">${x.total}</span></div>`
  ).join('') : `<div class="sub" style="padding:15px 0">No low-stock products</div>`;

  const recent = [...state.sales].slice(-3).reverse();
  document.getElementById('recentSalesRows').innerHTML = recent.length ? recent.map(s=>
    `<div class="row"><div><b>${escapeHtml(s.invoice)} · ${escapeHtml(s.customer)}</b><div class="sub">${escapeHtml(s.time)} · ${s.items.reduce((a,i)=>a+i.qty,0)} items</div></div><b>${fmt(s.total)}</b></div>`
  ).join('') : `<div class="sub" style="padding:15px 0">No sales yet</div>`;

  const dp = getDashPrefs();
  const dueSel = document.getElementById('dueSort'); if(dueSel) dueSel.value = dp.dueSort;
  const dueRows = dueCustomers.map(c=>({ c, due: +c.due || 0, since: dueSinceOf(c) }));
  dueRows.sort(dp.dueSort === 'oldest'
    ? (a,b)=> ((b.since.days === null ? -1 : b.since.days) - (a.since.days === null ? -1 : a.since.days)) || (b.due - a.due)
    : (a,b)=> b.due - a.due);
  const dueTotal = r2(dueRows.reduce((a,x)=>a+x.due,0));
  document.getElementById('dueCustomersRows').innerHTML = dueRows.length
    ? `<div class="sub" style="padding:2px 0 8px">Total due <b class="danger">${fmt(dueTotal)}</b> · ${dueRows.length} customer(s)</div>` + dueRows.slice(0,10).map(x=>{
        const d = x.since.days;
        const tone = d === null ? '' : (d >= 60 ? 'color:#b42318' : (d >= 30 ? 'color:#c2620a' : 'color:var(--muted)'));
        return `<div class="row" style="cursor:pointer" onclick="openCustomerDetail('${escapeJsAttr(x.c.id)}')"><div><b>${escapeHtml(x.c.name)}</b><div class="sub" style="${tone}">${d === null ? 'since —' : '⏳ ' + daysLabel(d) + ' · since ' + escapeHtml(x.since.label)}</div></div><b class="danger">${fmt(x.due)}</b></div>`;
      }).join('')
    : `<div class="sub" style="padding:15px 0">No dues</div>`;

  const prodAgg = {};
  const tpSel = document.getElementById('topProdRange'); if(tpSel) tpSel.value = dp.topProdRange;
  salesInLastDays(dp.topProdRange).forEach(s=>{
    s.items.forEach(i=>{
      const k = i.id || ('name:' + i.name); // [ফিক্স #9] ID দিয়ে group — একই নামের ভিন্ন পণ্য মিশে যাবে না
      if(!prodAgg[k]) prodAgg[k] = {name:i.name, qty:0};
      prodAgg[k].qty += i.qty;
    });
  });
  const topProducts = Object.values(prodAgg).sort((a,b)=>b.qty-a.qty).slice(0,10);
  document.getElementById('topProductsRows').innerHTML = topProducts.length ? topProducts.map((p,i)=>
    `<div class="row"><div class="rowleft"><div class="ico">${i+1}</div><div><b>${escapeHtml(p.name)}</b></div></div><b>${p.qty} pcs</b></div>`
  ).join('') : `<div class="sub" style="padding:15px 0">No sales yet</div>`;

  const custAgg = {};
  salesInLastDays(dp.topCustRange).forEach(s=>{
    if(!s.customer || s.customer === 'Walk-in Customer') return;
    const g = custAgg[s.customer] || (custAgg[s.customer] = {name:s.customer, money:0, qty:0, invoices:0});
    g.money += (+s.total || 0);
    g.qty += (s.items || []).reduce((a,i)=>a+(+i.qty||0), 0);
    g.invoices++;
  });
  const byQty = dp.topCustBy === 'qty';
  const cbSel = document.getElementById('topCustBy'); if(cbSel) cbSel.value = dp.topCustBy;
  const crSel = document.getElementById('topCustRange'); if(crSel) crSel.value = dp.topCustRange;
  const topCustomers = Object.values(custAgg).filter(c=> byQty ? c.qty > 0 : c.money > 0)
    .sort((a,b)=> byQty ? (b.qty - a.qty) || (b.money - a.money) : (b.money - a.money) || (b.qty - a.qty)).slice(0,10);
  const custIdByName = {}; state.customers.forEach(c=>{ custIdByName[c.name] = c.id; });
  document.getElementById('topCustomersRows').innerHTML = topCustomers.length ? topCustomers.map((c,i)=>{
    const main = byQty ? c.qty + ' pcs' : fmt(r2(c.money));
    const sub = (byQty ? fmt(r2(c.money)) : c.qty + ' pcs') + ' · ' + c.invoices + ' invoice(s)';
    const id = custIdByName[c.name];
    return `<div class="row" ${id ? `style="cursor:pointer" onclick="openCustomerDetail('${escapeJsAttr(id)}')"` : ''}><div class="rowleft"><div class="ico">${i+1}</div><div><b>${escapeHtml(c.name)}</b><div class="sub">${escapeHtml(sub)}</div></div></div><b>${main}</b></div>`;
  }).join('') : `<div class="sub" style="padding:15px 0">No customer purchases in this period</div>`;

  renderSalesOverviewChart();
}
function renderSalesOverviewChart(){
  const chartEl = document.getElementById('salesOverviewChart');
  if(!chartEl) return;
  const labelsEl = document.getElementById('salesOverviewLabels');
  const days = currentChartRange; // এখন কাস্টম ভ্যালু ব্যবহার হবে

  const dayTotals = [];
  for(let i=days-1;i>=0;i--){
    const d = new Date();
    d.setDate(d.getDate()-i);
    const dstr = dateStrFor(d);
    const total = Math.max(0, salesTotalOnDate(dstr));
    dayTotals.push({label: d.toLocaleDateString('en-GB',{day:'2-digit',month:'short'}), total});
  }
  const max = Math.max(1, ...dayTotals.map(x=>x.total));
  const hasAny = dayTotals.some(x=>x.total>0);

  if(!hasAny){
    chartEl.style.alignItems = 'center';
    chartEl.style.justifyContent = 'center';
    chartEl.innerHTML = `<div class="sub" style="text-align:center;width:100%">No sales in this period yet</div>`;
    if(labelsEl) labelsEl.innerHTML = '';
    return;
  }
  chartEl.style.alignItems = 'end';
  chartEl.style.justifyContent = '';
  chartEl.innerHTML = dayTotals.map((x,i)=>{
    const pct = x.total>0 ? Math.max(4, Math.round((x.total/max)*100)) : 1;
    const isToday = i === dayTotals.length-1;
    return `<i title="${x.label}: ${fmt(x.total)}" style="height:${pct}%;flex:1;background:${isToday?'var(--gold)':'var(--green)'};border-radius:6px 6px 0 0"></i>`;
  }).join('');
  if(labelsEl){
    labelsEl.innerHTML = days<=14
      ? dayTotals.map(x=>`<span style="flex:1;text-align:center;font-size:9px;color:var(--muted)">${x.label}</span>`).join('')
      : '';
  }
}
function setText(id, val){ const el = document.getElementById(id); if(el) el.textContent = val; }

/* ===================== POS ===================== */
function renderPOSGrid(){
  const grid = document.getElementById('productGrid');
  const items = getSellableItems();
  grid.innerHTML = items.map(p=>{
    const displayName = p.variationValue ? `${p.name} (${p.variationValue})` : p.name;
    // [ফিক্স #5] নাম/SKU escape — `"` বা `<` থাকলেও attribute ভাঙবে না, XSS হবে না
    return `<button class="product" data-id="${escapeHtml(p.key)}" data-name="${escapeHtml(displayName)}" data-sku="${escapeHtml(p.sku)}" onclick="addToCart('${escapeJsAttr(p.key)}')">
      <span class="emoji">${productIconHTML(p, 40)}</span><b>${escapeHtml(displayName)}</b><small>${fmt(p.sell)} · Stock ${p.stock}</small>
    </button>`;
  }).join('');
  // সার্চ বক্সে লেখা থাকলে ফিল্টার ধরে রাখা
  const sb = document.getElementById('search');
  if(sb && sb.value) filterProducts();
}
// [ফিক্স #22] একাধিক জায়গা থেকে একসাথে ডাকলেও পরের frame-এ মাত্র একবার রেন্ডার হবে
let _posGridRaf = null;
function renderPOSGridSoon(){
  if(_posGridRaf) return;
  _posGridRaf = requestAnimationFrame(()=>{ _posGridRaf = null; renderPOSGrid(); });
}
function renderPOSCustomers(){
  const sel = document.getElementById('posCustomer');
  if(!sel) return;
  const current = sel.value;
  sel.innerHTML = '<option value="Walk-in Customer">Walk-in Customer</option>' + state.customers.map(c=>`<option value="${escapeHtml(c.name)}">${escapeHtml(c.name)}</option>`).join('');
  if([...sel.options].some(o=>o.value===current)) sel.value = current;
}
function addToCart(key){
  const p = findSellable(key);
  if(!p) return;
  const displayName = p.variationValue ? `${p.name} (${p.variationValue})` : p.name;
  if(p.stock<=0){ showAlertDialog('Out of stock: ' + displayName, {icon:'📦'}); return; }
  let x = cart.find(i=>i.id===key);
  if(x){
    if(x.qty>=p.stock){ showAlertDialog('Cannot add more than available stock.', {icon:'📦'}); return; }
    x.qty++;
    recalcLineDisc(x);
  } else {
    // মূল প্রোডাক্ট থেকে অটো ডিসকাউন্টের মান নেওয়া হচ্ছে
    const basePrice = p.sell;
    let finalPrice = basePrice;
    if (featureOn('discount.offers') && p.autoDiscountType === 'percent') {
      finalPrice = basePrice * (1 - (p.autoDiscountValue / 100));
    } else if (featureOn('discount.offers') && p.autoDiscountType === 'amount') {
      finalPrice = Math.max(0, basePrice - p.autoDiscountValue);
    }

    // গ্লোবাল অফার (Settings > Offers & Discounts থেকে, সব পণ্যে প্রযোজ্য)
    const activeOffer = featureOn('discount.offers') ? getActiveOfferForDate() : null;
    if (activeOffer && activeOffer.type) {
      if (activeOffer.type === 'percent') {
        finalPrice = finalPrice * (1 - (activeOffer.value / 100));
      } else if (activeOffer.type === 'amount') {
        finalPrice = Math.max(0, finalPrice - activeOffer.value);
      }
    }

    finalPrice = Math.max(0, r2(finalPrice));

    cart.push({
      id: key,
      name: displayName,
      price: finalPrice, // এই দামটাই কার্টে অটো বসবে
      qty: 1,
      emoji: p.emoji,
      disc: 0, // ম্যানুয়াল পার-আইটেম ডিসকাউন্টের জন্য (আলাদা ফিচার)
      basePrice: basePrice, // আসল দাম রাখা হল যাতে রিসিটে প্রমাণ থাকে
      discApplied: r2(basePrice - finalPrice),
      cost: r2(+p.purchase || 0) // [নতুন] বিক্রির মুহূর্তের Purchase Price স্ন্যাপশট — পরে Purchase Price বদলালেও পুরনো বিক্রির Profit হিসাব সঠিক থাকবে
    });
  }
  _cartFlashKey = key;
  renderCart();
}
// Money is kept in whole paisa: every amount that is stored or added is rounded to 2 decimals, so tiny float errors
// (0.1 + 0.2 = 0.30000000000000004) can never build up into wrong totals, fake dues or mismatched reports.
function r2(n){ return Math.round((+n || 0) * 100 + (n < 0 ? -1e-9 : 1e-9)) / 100; }
// an item discount can never be bigger than the item's own amount (a line must not go negative)
function lineDisc(x){
  if(!featureOn('discount')) return 0;   // discounts switched off for this shop: totals, cart and receipt all agree (no hidden discount)
  return Math.min(Math.max(0, +x.disc || 0), r2(x.price * x.qty));
}
// A line discount entered as a percent (x.discPct) is converted to taka again whenever the quantity changes,
// so 10% stays 10% of the whole line. The saved sale still stores only the taka amount (items[].disc).
function recalcLineDisc(x){
  const pct = Math.min(100, Math.max(0, +x.discPct || 0));
  if(pct > 0){
    x.discPct = pct;
    x.disc = lineDisc({price:x.price, qty:x.qty, disc: r2(x.price * x.qty * pct / 100)});
  } else {
    x.discPct = 0;
    x.disc = lineDisc(x);
  }
}
// ===== LOYALTY POINTS =====
// A registered customer earns 1 point per ৳100 of the bill. Points can be used as a discount on a later bill:
// 1 point = `settings.loyaltyPointValue` taka (default ৳1; 0 switches using points off). Used points are part of the bill's
// discount (so VAT, returns and reports stay consistent) and are also saved on the sale (pointsUsed / pointsDiscount).
let _pointsForCustomer = '';
function loyaltyPointValue(){
  const v = state && state.settings ? state.settings.loyaltyPointValue : undefined;
  return (v === undefined || v === null || v === '') ? 1 : Math.max(0, +v || 0);
}
function posPointsCustomer(){
  const el = document.getElementById('posCustomer');
  const name = el ? el.value : '';
  if(!name || name === 'Walk-in Customer') return null;
  return state.customers.find(c => c.name === name) || null;
}
function onPosCustomerChanged(){
  const inp = document.getElementById('posPointsUse'); if(inp) inp.value = '';
  _pointsForCustomer = '';
  renderCart();
}
function onPointsInput(){
  const c = posPointsCustomer();
  _pointsForCustomer = c ? c.name : '';
  renderCart();
}
function useAllPoints(){
  const c = posPointsCustomer(); if(!c) return;
  const inp = document.getElementById('posPointsUse'); if(!inp) return;
  inp.value = Math.floor(+c.points || 0);
  _pointsForCustomer = c.name;
  renderCart();
}
function updatePointsBox(t){
  const box = document.getElementById('posPointsBox'); if(!box) return;
  const c = posPointsCustomer(), pv = loyaltyPointValue();
  const pts = c ? Math.floor(+c.points || 0) : 0;
  if(!c || pv <= 0 || pts <= 0){ box.style.display = 'none'; return; }
  box.style.display = 'block';
  setText('posPointsInfo', `${c.name}: ${pts} points (worth ${fmt(r2(pts * pv))})` + (t.pointsUsed > 0 ? ` — using ${t.pointsUsed} = −${fmt(t.pointsDiscount)}` : ''));
}
function computeTotals(){
  const subtotal = r2(cart.reduce((a,x)=>a + r2(x.price*x.qty - lineDisc(x)), 0));
  const discType = (document.getElementById('discountType')||{}).value || 'amount';
  let discVal = featureOn('discount.bill') ? (+((document.getElementById('discountValue')||{}).value) || 0) : 0;
  if(discVal<0) discVal = 0;
  let discountAmt = r2(discType==='percent' ? subtotal*discVal/100 : discVal);
  discountAmt = Math.max(0, Math.min(discountAmt, subtotal));
  const billDiscountAmt = discountAmt;
  // loyalty points used on this bill (only for the customer they were typed for, never more than he has or than the bill)
  let pointsUsed = 0, pointsDiscount = 0;
  const _pc = posPointsCustomer(), _pv = loyaltyPointValue();
  if(_pc && _pv > 0 && _pointsForCustomer === _pc.name && featureOn('customers.points')){
    const wanted = Math.floor(+((document.getElementById('posPointsUse') || {}).value) || 0);
    pointsUsed = Math.max(0, Math.min(wanted, Math.floor(+_pc.points || 0), Math.floor(r2(subtotal - discountAmt) / _pv)));
    pointsDiscount = r2(pointsUsed * _pv);
  }
  discountAmt = r2(discountAmt + pointsDiscount);
  const afterDiscount = r2(subtotal - discountAmt);
  let vatPercent = featureOn('vat') ? (+((document.getElementById('vatPercent')||{}).value) || 0) : 0;
  if(vatPercent<0) vatPercent = 0;
  const vatAmt = r2(afterDiscount * vatPercent / 100);
  const total = r2(afterDiscount + vatAmt);          // always = subtotal − discount + VAT, to the paisa
  return {subtotal, discountAmt, billDiscountAmt, pointsUsed, pointsDiscount, vatPercent, vatAmt, total};
}
function getPaymentSplit(total){
  const amounts = {};
  let paid = 0;
  PAYMENT_METHODS.forEach(m=>{
    let v = r2(+((document.getElementById(m.inputId)||{}).value) || 0);
    if(v<0) v = 0;
    amounts[m.key] = v;
    paid = r2(paid + v);
  });
  const due = r2(Math.max(0, total - paid));
  const overpaid = r2(Math.max(0, paid - total));
  // cashAmt/bkashAmt kept for backward compatibility with any older code paths
  return {amounts, cashAmt:amounts.cash, bkashAmt:amounts.bkash, paid, due, overpaid};
}
let _cartFlashKey = null;
function renderCart(){
  const box = document.getElementById('cart');
  if(!cart.length){
    box.innerHTML = '<div class="sub" style="padding:25px 0;text-align:center">Cart is empty<br>Select a product</div>';
  } else {
    box.innerHTML = cart.map((x,i)=>`<div class="cartline${x.id===_cartFlashKey?' flash':''}" data-cid="${escapeHtml(String(x.id))}">
      <div class="cl-main">
        <div class="cl-name">${productIconHTML(x,20)} ${escapeHtml(x.name)}</div>
        <div class="cl-sub">${fmt(x.price)} each</div>
        ${(x.cost||0) <= 0 ? '<div class="cl-sub" style="color:var(--red)">⚠ no purchase price saved — profit will look too high</div>' : ''}
        ${x.discApplied > 0 ? `<div class="cl-sub" style="color:var(--gold)">Auto Discount: -${fmt(x.discApplied)}</div>` : ''}${x.disc > 0 ? `<div class="cl-sub" style="color:var(--red)">Discount${x.discPct > 0 ? ' (' + x.discPct + '%)' : ''}: -${fmt(x.disc)}</div>` : ''}
        <button type="button" class="disc-chip${x.disc > 0 ? ' on' : ''}" data-feat="discount" onclick="addDiscountToCart(${i})" title="Give a discount on this item">🏷 ${x.disc > 0 ? ('Discount ' + (x.discPct > 0 ? '−' + x.discPct + '%' : '−' + fmt(x.disc))) : 'Discount'}</button>
      </div>
      <div class="qty"><button onclick="changeQty(${i},-1)">−</button><b>${x.qty}</b><button onclick="changeQty(${i},1)">+</button></div>
      <div class="cl-total">${fmt(x.price*x.qty - (x.disc||0))}</div>
    </div>`).join('');
    if(_cartFlashKey){
      const fl = box.querySelector('.cartline.flash');
      if(fl) fl.scrollIntoView({block:'nearest', behavior:'smooth'});
      _cartFlashKey = null;
    }
  }
  const cc = document.getElementById('cartCount');
  if(cc){ const n = cart.reduce((a,x)=>a+x.qty,0); cc.textContent = n; cc.style.display = n ? '' : 'none'; }
  const t = computeTotals();
  // VAT / bill discount that differ from the shop's defaults are shown in orange, so a wrong value is noticed before paying
  { const _vpEl = document.getElementById('vatPercent'), _dvEl = document.getElementById('discountValue');
    if(_vpEl && _vpEl.classList) _vpEl.classList.toggle('attn', (+_vpEl.value || 0) !== (+state.settings.vatPercent || 0));
    if(_dvEl && _dvEl.classList) _dvEl.classList.toggle('attn', (+_dvEl.value || 0) !== (+state.settings.defaultDiscount || 0)); }
  updatePointsBox(t);
  applyAutoFullPayment(t.total);
  setText('subtotal', fmt(t.subtotal));
  setText('discountShow', '− ' + fmt(t.discountAmt));
  setText('vatPercentShow', t.vatPercent);
  setText('vatShow', fmt(t.vatAmt));
  setText('total', fmt(t.total));
  const p = getPaymentSplit(t.total);
  setText('paidShow', fmt(p.paid));
  const dueEl = document.getElementById('dueShow');
  if(dueEl){
    if(p.overpaid>0){ dueEl.textContent = 'Extra: ' + fmt(p.overpaid); }
    else { dueEl.textContent = fmt(p.due); }
  }
}
function quickPay(mode){
  if(!needFeature('pos.quickPay')) return;
  _payAuto = false;
  const t = computeTotals();
  PAYMENT_METHODS.forEach(m=>{
    const el = document.getElementById(m.inputId);
    if(!el) return;
    el.value = (mode===m.key) ? t.total : 0;
  });
  renderCart();
}
function changeQty(i,d){
  const p = findSellable(cart[i].id);
  if(d>0 && p && cart[i].qty>=p.stock){ showAlertDialog('Cannot add more than available stock.', {icon:'📦'}); return; }
  cart[i].qty += d;
  if(cart[i].qty<=0) cart.splice(i,1); else { recalcLineDisc(cart[i]); _cartFlashKey = cart[i].id; }
  renderCart();
}
function filterProducts(){
  const q = document.getElementById('search').value.toLowerCase();
  document.querySelectorAll('#productGrid .product').forEach(x=>{
    const match = x.dataset.name.toLowerCase().includes(q) || (x.dataset.sku||'').toLowerCase().includes(q);
    x.style.display = match ? 'block' : 'none';
  });
}
function handleScanEnter(e){
  if(e.key !== 'Enter') return;
  e.preventDefault();
  const box = document.getElementById('search');
  const code = box.value.trim();
  if(!code) return;

  const p = findSellableBySku(code);
  if(p){
    _lastScanAt = Date.now();
    addToCart(p.key);
    box.value = ''; // স্ক্যান করা কোড মুছে ফেলা হচ্ছে
    filterProducts();
    box.focus(); // আবার ফোকাস ফিরিয়ে আনা হচ্ছে
  } else {
    // Not a barcode/SKU: treat it as a normal search. The list is filtered (kept on screen, nothing is cleared); when exactly
    // one product matches it is added to the cart, like a scan.
    const q = code.toLowerCase();
    const hits = getSellableItems().filter(x => String(x.name||'').toLowerCase().includes(q) || String(x.sku||'').toLowerCase().includes(q) || String(x.variationValue||'').toLowerCase().includes(q));
    filterProducts();
    if(hits.length === 1){
      _lastScanAt = Date.now();
      addToCart(hits[0].key);
      box.value = ''; filterProducts();
    } else if(hits.length === 0){
      showToast('No product found for "' + code + '"', 'warning');
    }
    box.focus();
  }
}
async function openReceipt(){
  if(readOnlyMode){ showAlertDialog('Your plan has expired — selling is turned off until you renew.', {icon:'⛔', title:'View-only mode'}); return; }
  if(isImpersonating){
    showAlertDialog('সুপার অ্যাডমিন মোডে আপনি বিক্রি করতে পারবেন না। এটি শুধু দেখার জন্য।', {icon:'🚫', title:'Not Allowed'});
    return;
  }
  // A barcode scanner's Enter can reach the Pay button (it keeps the focus after a mouse click). A scan never means "pay":
  // ignore a Pay press that arrives within 0.8 s of a scan. The cashier's own click/Enter comes much later.
  if(Date.now() - _lastScanAt < 800) return;
  if(!cart.length){ showAlertDialog('Add at least one product to the cart first.', {icon:'🛒'}); return; }
  const customer = document.getElementById('posCustomer').value || 'Walk-in Customer';
  cart.forEach(x=>{ x.price = r2(x.price); x.disc = lineDisc(x); });   // cleaned once, so the saved sale can never hold a negative line
  const t = computeTotals(); // {subtotal, discountAmt, vatPercent, vatAmt, total}
  const p = getPaymentSplit(t.total); // {amounts:{cash,bkash,nagad,bank,card}, paid, due, overpaid}
  if(p.due > 0.005 && customer === 'Walk-in Customer'){ showAlertDialog('A sale on credit (due) needs a customer. Please choose or add the customer, or take the full payment.', {icon:'👤', title:'Customer needed'}); return; }
  if(!featureOn('ledger') && p.due > 0.005){ showAlertDialog('Please take the full payment. Credit (due) sales are turned off for this shop.', {icon:'💰'}); return; }
  // [ফিক্স #2.3 — Option A] গ্রাহক বেশি টাকা দিলে Change ফেরত; ক্যাশে শুধু বিলের সমান টাকা জমা হবে।
  // Change আগে Cash থেকে কাটা হয়, তারপর বাকি মেথড থেকে (শেষ থেকে)
  const recorded = {...p.amounts};
  let overLeft = p.overpaid;
  if(overLeft > 0){
    const order = ['cash'].concat(PAYMENT_METHODS.map(m=>m.key).filter(k=>k!=='cash').reverse());
    order.forEach(k=>{
      if(overLeft <= 0 || !(recorded[k] > 0)) return;
      const cut = Math.min(recorded[k], overLeft);
      recorded[k] = r2(recorded[k] - cut); overLeft = r2(overLeft - cut);
    });
  }

  // [সংশোধিত] Invoice নম্বর এখন Firestore transaction দিয়ে atomic ভাবে তৈরি হয়,
  // যাতে একাধিক staff একই সময়ে বিক্রি করলেও কখনো একই Invoice নম্বর না হয়
  const payBtn = document.querySelector('.pos .print');
  if(payBtn) payBtn.disabled = true; // ডাবল-ক্লিকে ডাবল-সেল হওয়া প্রতিরোধ
  let invoiceNumber;
  try{
    // [স্পিড ফিক্স] নম্বর আগে থেকেই রিজার্ভ করা থাকে (pool) — তাই সাধারণত নেটওয়ার্কের জন্য অপেক্ষা করতে হয় না
    invoiceNumber = await takeInvoiceNumber();
  }catch(e){
    console.error('Invoice number generation failed', e);
    if(payBtn) payBtn.disabled = false;
    showAlertDialog('ইনভয়েস নম্বর তৈরি করতে সমস্যা হয়েছে। ইন্টারনেট সংযোগ চেক করে আবার চেষ্টা করুন।', {icon:'⚠️'});
    return;
  }
  if(payBtn) payBtn.disabled = false;
  const invoice = state.settings.invoicePrefix + invoiceNumber;

  // reduce stock
  cart.forEach(item=>{
    adjustStock(item.id, -item.qty);
  });

  const usedMethods = PAYMENT_METHODS.filter(m=>recorded[m.key]>0);
  let paymentLabel = usedMethods.map(m=>m.label).join('+') || 'Due';
  if(usedMethods.length && p.due>0) paymentLabel += '+Due';
  if(!usedMethods.length) paymentLabel = 'Due';

  const saleRecord = {
    invoice, customer, time: nowTime(), date: todayStr(),
    items: cart.map(c=>({id:c.id, name:c.name, price:c.price, qty:c.qty, cost:c.cost||0, disc:c.disc||0})), // [সংশোধিত] disc-ও সেভ করা হলো
    subtotal: t.subtotal, discount: t.discountAmt, vatPercent: t.vatPercent, vat: t.vatAmt,
    total: t.total, paid: {...recorded}, paidCash: recorded.cash||0, paidBkash: recorded.bkash||0, due: p.due, payment: paymentLabel
  };
  if(t.pointsUsed > 0){ saleRecord.pointsUsed = t.pointsUsed; saleRecord.pointsDiscount = t.pointsDiscount; saleRecord.pointValue = loyaltyPointValue(); }
  state.sales.push(saleRecord);

  if(customer !== 'Walk-in Customer'){
    let cust = state.customers.find(c=>c.name===customer);
    if(!cust){ cust = {id:uid(), name:customer, mobile:'-', address:'', totalPurchase:0, due:0, lastPurchase:'Today'}; state.customers.push(cust); }
    cust.totalPurchase = r2((cust.totalPurchase||0) + t.total);
    cust.due = r2((cust.due||0) + p.due);
    cust.lastPurchase = 'Today';
  }
  if(p.due>0){
    const bal = customer!=='Walk-in Customer' ? (state.customers.find(c=>c.name===customer)||{due:p.due}).due : p.due;
    state.ledger.push({date: todayStr(), customer, invoice, debit:t.total, credit:p.paid, balance:bal});
  }
  PAYMENT_METHODS.forEach(m=>{
    if(recorded[m.key]>0){
      state.cash.push({time: nowTime(), date: todayStr(), desc:'Sale '+invoice+' ('+m.label+')', type:'in', amount:recorded[m.key]});
    }
  });
  // ===== Loyalty points: 1 point per ৳100 of the bill, for registered customers; points used on this bill are taken off first =====
  // (done BEFORE save(), so the points are saved together with the sale)
  let _pointsBalance = null;
  ensureCustomerPoints();
  if(customer !== 'Walk-in Customer'){
    const custForPoints = state.customers.find(c=>c.name===customer);
    if(custForPoints && featureOn('customers.points')){
      custForPoints.points = Math.max(0, (+custForPoints.points || 0) - (t.pointsUsed || 0)) + Math.floor(t.total / 100);
      _pointsBalance = custForPoints.points;
    }
  }
  save();
  logRegularAction('Sale Completed', `Invoice: ${invoice}, Total: ${fmt(t.total)}`);

  const _dmode = receiptDiscountMode();
  document.getElementById('receiptItems').innerHTML = receiptItemsHTML(cart, _dmode);
  const metaEl = document.getElementById('receiptMeta');
  if(metaEl){
    let metaHtml = `Invoice: ${invoice}<br>Date: ${todayStr()} ${nowTime()}<br>Customer: ${escapeHtml(customer)}`;
    if(t.pointsUsed > 0) metaHtml += `<br>Points used: ${t.pointsUsed} (−${fmt(t.pointsDiscount)})`;
    if(_pointsBalance !== null && customer !== 'Walk-in Customer') metaHtml += `<br>Points balance: ${_pointsBalance}`;
    if(state.settings.storeCode) metaHtml += `<br>Store: ${escapeHtml(state.settings.storeCode)}`;
    if(state.settings.storeEmail) metaHtml += `<br>Email: ${escapeHtml(state.settings.storeEmail)}`;
    if(state.settings.website) metaHtml += `<br>Web: ${escapeHtml(state.settings.website)}`;
    if(state.settings.taxId) metaHtml += `<br>Tax ID: ${escapeHtml(state.settings.taxId)}`;
    metaEl.innerHTML = metaHtml;
  }
  const rLogo = document.getElementById('receiptLogo');
  if(rLogo){ if(state.settings.logo){ rLogo.src = state.settings.logo; rLogo.style.display='block'; } else { rLogo.style.display='none'; } }
  setText('receiptStoreName', state.settings.storeName || 'SB POS SYSTEM');
  setText('receiptAddress', state.settings.address || '');
  setText('receiptPhone', state.settings.phone || '');
  setText('receiptFooterNote', state.settings.footerNote || 'Thank you • Visit Again');
  const termsEl = document.getElementById('receiptTerms');
  if(termsEl){
    termsEl.textContent = state.settings.termsConditions || '';
    termsEl.style.display = state.settings.termsConditions ? 'block' : 'none';
  }
  const sigEl = document.getElementById('receiptSignature');
  if(sigEl){
    if(state.settings.showSignature && state.settings.ownerName){
      sigEl.textContent = 'Signature: ' + state.settings.ownerName;
      sigEl.style.display = 'block';
    } else {
      sigEl.style.display = 'none';
    }
  }
  setText('rsub', fmt(t.subtotal));
  setText('rdiscount', t.discountAmt > 0 ? discountLabel(t.discountAmt, t.subtotal, 0, _dmode) : fmt(0));
  { // "You saved": every discount together (items + bill + points) — shown the way the shop chose
    const gross = r2(cart.reduce((a,x)=>a + (+x.price||0)*(+x.qty||0), 0));
    const saved = r2(cart.reduce((a,x)=>a + lineDisc(x), 0) + t.discountAmt);
    const row = document.getElementById('rsavedRow');
    if(row){ row.style.display = saved > 0 ? '' : 'none'; setText('rsaved', saved > 0 ? discountLabel(saved, gross, 0, _dmode).replace(/^−/, '') : ''); }
  }
  setText('rvatLabel', `VAT (${t.vatPercent}%)`);
  setText('rvat', fmt(t.vatAmt));
  setText('rtotal', fmt(t.total));
  const wordsEl = document.getElementById('rwords');
  if(wordsEl){
    wordsEl.textContent = amountInWords(t.total);
    wordsEl.style.display = 'block';
  }
  const breakdownParts = PAYMENT_METHODS.filter(m=>p.amounts[m.key]>0).map(m=>`<div class="rline"><span>Paid (${escapeHtml(m.icon)} ${escapeHtml(m.label)})</span><span>${fmt(p.amounts[m.key])}</span></div>`);
  if(!breakdownParts.length) breakdownParts.push(`<div class="rline"><span>Paid</span><span>${fmt(0)}</span></div>`);
  document.getElementById('rpaidBreakdown').innerHTML = breakdownParts.join('');
  setText('rdue', fmt(p.due));
  const changeEl = document.getElementById('rchange');
  if(changeEl){
    const changeAmt = Math.max(0, p.paid - t.total);
    if(state.settings.showChange !== false && changeAmt > 0){
      changeEl.textContent = 'Change: ' + fmt(changeAmt);
      changeEl.style.display = 'block';
    } else {
      changeEl.style.display = 'none';
    }
  }
  applyReceiptStyle();
  // Auto-print (a module: OFF until the Super Admin switches it on for the shop): no receipt page — the print window opens right after the sale; "🧾 Last receipt" reopens it
  const autoPrint = featureOn('autoPrint') && state.settings.autoPrintReceipt !== false;
  if(!autoPrint) document.getElementById('receiptModal').classList.add('show');

  // ===== Save this sale for the WhatsApp receipt button =====
  _lastSaleData = {
    storeName: state.settings.storeName || 'SB POS SYSTEM',
    invoice, date: todayStr(), time: nowTime(), customer,
    items: saleRecord.items,
    subtotal: t.subtotal, discount: t.discountAmt, vat: t.vatAmt,
    total: t.total, paid: p.paid, due: p.due
  };

  playSuccessBeep();
  showToast('✅ Sale Completed & Receipt Generated!');

  const soldKeys = cart.map(c=>c.id);
  cart = [];
  renderCart();
  resetPOSExtras();
  if(autoPrint) focusScanBox();   // no receipt page: ready for the next customer's first scan
  // [স্পিড ফিক্স] রিসিট আগে স্ক্রিনে আসবে; ভারী টেবিল/ড্যাশবোর্ড রিফ্রেশ তার পরে, ব্যাকগ্রাউন্ডে
  requestAnimationFrame(()=>setTimeout(()=>{
    try{
      updatePOSGridStock(soldKeys);
      renderPOSCustomers();
      renderProductsTable();
      renderCustomersTable();
      renderLedgerTable();
      renderCashTable();
      renderDashboard();
    }catch(e){ console.warn('Refresh after sale failed', e); }
    if(autoPrint){ printElement('receipt'); focusScanBox(); }   // the sale is already saved; the print window opens now
  }, 0));
}
// শুধু বিক্রি হওয়া পণ্যগুলোর Stock লেখা আপডেট — পুরো grid নতুন করে বানানো হয় না
function updatePOSGridStock(keys){
  const grid = document.getElementById('productGrid');
  if(!grid || !grid.children.length){ renderPOSGrid(); return; }
  const byId = new Map();
  grid.querySelectorAll('.product').forEach(b=>byId.set(b.getAttribute('data-id'), b));
  keys.forEach(k=>{
    const it = findSellable(k), btn = byId.get(k);
    if(!it || !btn){ return; }
    const small = btn.querySelector('small');
    if(small) small.textContent = fmt(it.sell) + ' · Stock ' + it.stock;
  });
}

/* ===================== [স্পিড ফিক্স] INVOICE NUMBER POOL ===================== */
// একসাথে ৩টা নম্বর রিজার্ভ করে রাখা হয়; পুল প্রায় খালি হলে ব্যাকগ্রাউন্ডে আবার ভরা হয়।
// নম্বরগুলো Firestore transaction দিয়ে রিজার্ভ হয়, তাই দুই ডিভাইসে কখনো একই নম্বর আসবে না।
// (পেজ রিলোড করলে পুলের অব্যবহৃত ১-২টা নম্বর বাদ যেতে পারে — ইনভয়েসে ছোট gap হবে, কিন্তু duplicate হবে না)
let _invoicePool = [];
let _invoicePoolShop = null;
let _invoiceRefilling = null;
const INVOICE_BLOCK = 50;       // numbers reserved from the server at a time
const INVOICE_REFILL_AT = 10;   // top up in the background when this few are left
// The unused numbers are remembered on this device, so closing/reopening the software wastes none (no gaps in the numbering).
function _poolKey(shop){ return 'sbpos_invpool_' + shop; }
function _loadStoredPool(shop){
  try{
    const arr = JSON.parse(localStorage.getItem(_poolKey(shop)) || '[]');
    return Array.isArray(arr) ? arr.filter(n => Number.isInteger(n) && n > 0) : [];
  }catch(e){ return []; }
}
function _storePool(){
  try{ if(_invoicePoolShop) localStorage.setItem(_poolKey(_invoicePoolShop), JSON.stringify(_invoicePool)); }catch(e){}
}
function _usedInvoice(n){
  const inv = (state.settings.invoicePrefix || '') + n;
  return (state.sales || []).some(x => x.invoice === inv) || (state.voidedSales || []).some(x => x.invoice === inv);
}
function _ensurePoolShop(){
  if(_invoicePoolShop !== currentShopId){
    _invoicePoolShop = currentShopId;
    _invoicePool = _loadStoredPool(currentShopId).filter(n => !_usedInvoice(n));
  }
}
function refillInvoicePool(){
  if(_invoiceRefilling) return _invoiceRefilling;
  const shop = currentShopId;
  if(!shop || !window.Firebase) return Promise.resolve();
  if(typeof navigator !== 'undefined' && navigator.onLine === false) return Promise.resolve();   // offline: use what is already reserved
  _ensurePoolShop();
  _invoiceRefilling = (async ()=>{
    let start, count = INVOICE_BLOCK;
    try{
      start = await window.Firebase.reserveInvoiceNumbers(shop, count, state.invoiceCounter || 1);
    }catch(e){
      if(e && e.code === 'permission-denied'){
        // posCounters-এর Firestore rule এখনো যোগ করা হয়নি → পুরনো (ধীর কিন্তু নিরাপদ) পদ্ধতি
        console.warn('posCounters rule missing — falling back to slow invoice counter');
        start = await window.Firebase.getNextInvoiceNumber(shop); count = 1;
      } else { throw e; }
    }
    if(shop !== currentShopId) return;       // এর মধ্যে দোকান বদলে গেছে — এই নম্বরগুলো ব্যবহার হবে না
    _ensurePoolShop();
    for(let i=0;i<count;i++) _invoicePool.push(start+i);
    _storePool();
    state.invoiceCounter = Math.max(state.invoiceCounter || 1, start + count);
  })().catch(e=>{ console.warn('Invoice pool refill failed', e); }).finally(()=>{ _invoiceRefilling = null; });
  return _invoiceRefilling;
}
// Last resort (no internet AND the reserved numbers are used up): continue after the highest invoice number this shop knows.
function fallbackInvoiceNumber(){
  const prefix = String(state.settings.invoicePrefix || '');
  let max = Math.max(0, (+state.invoiceCounter || 1) - 1);
  [(state.sales || []), (state.voidedSales || [])].forEach(list => list.forEach(x=>{
    const inv = String(x && x.invoice || '');
    if(inv.indexOf(prefix) === 0){ const n = parseInt(inv.slice(prefix.length), 10); if(isFinite(n) && n > max) max = n; }
  }));
  const n = max + 1;
  state.invoiceCounter = Math.max(+state.invoiceCounter || 1, n + 1);
  return n;
}
async function takeInvoiceNumber(){
  _ensurePoolShop();
  if(!_invoicePool.length) await refillInvoicePool();   // normally never waits: the pool is topped up in the background
  let n;
  if(_invoicePool.length){ n = _invoicePool.shift(); _storePool(); }
  else n = fallbackInvoiceNumber();
  if(_invoicePool.length <= INVOICE_REFILL_AT) refillInvoicePool();
  return n;
}
function closeReceipt(){ document.getElementById('receiptModal').classList.remove('show'); focusScanBox(); }

/* ===================== CATEGORIES / BRANDS / UNITS (master data) ===================== */
/* ===== Receipt: item table and how a discount is shown =====
   Setting "Show discount on the receipt as": amount (৳ saved) / percent (%) / both. The numbers themselves never change. */
function fmtPct(p){ return String(+(Math.round((+p || 0) * 100) / 100)); }
function receiptDiscountMode(){ const m = state.settings.receiptDiscountMode; return (m === 'percent' || m === 'both') ? m : 'amount'; }
// text for a discount of `amount` taka taken off `base` taka (exactPct = the % the cashier typed, if any)
function discountLabel(amount, base, exactPct, mode){
  amount = r2(amount);
  if(amount <= 0) return '';
  const pct = (exactPct && exactPct > 0) ? exactPct : (base > 0 ? amount / base * 100 : 0);
  if(mode === 'percent') return '−' + fmtPct(pct) + '%';
  if(mode === 'both') return '−' + fmt(amount) + ' (' + fmtPct(pct) + '%)';
  return '−' + fmt(amount);
}
function receiptItemsHTML(items, mode){
  const cell = (al, extra) => 'style="text-align:' + al + ';padding:2px 0 0;' + (extra || '') + '"';
  const rows = (items || []).map(x => {
    const gross = r2((+x.price || 0) * (+x.qty || 0)), d = r2(x.disc || 0);
    let html = '<tr><td ' + cell('left', 'padding-right:4px;word-break:break-word') + '>' + escapeHtml(x.name) + '</td>'
      + '<td ' + cell('center') + '>' + escapeHtml(String(x.qty)) + '</td>'
      + '<td ' + cell('right') + '>' + fmt(+x.price || 0) + '</td>'
      + '<td ' + cell('right') + '>' + fmt(gross) + '</td></tr>';
    if(d > 0) html += '<tr><td colspan="3" ' + cell('left', 'padding-left:10px;font-size:.92em') + '>Discount</td><td ' + cell('right', 'font-size:.92em') + '>' + escapeHtml(discountLabel(d, gross, +x.discPct, mode)) + '</td></tr>';
    return html;
  }).join('');
  const th = al => 'style="text-align:' + al + ';padding:2px 0;border-bottom:1px dashed #111;font-weight:bold"';
  return '<table style="width:100%;border-collapse:collapse;table-layout:fixed;font-size:inherit">'
    + '<colgroup><col style="width:40%"><col style="width:12%"><col style="width:23%"><col style="width:25%"></colgroup>'
    + '<thead><tr><th ' + th('left') + '>Product</th><th ' + th('center') + '>Qty</th><th ' + th('right') + '>Price</th><th ' + th('right') + '>Total</th></tr></thead>'
    + '<tbody>' + rows + '</tbody></table>';
}
function ensureMetaLists(){
  if(!Array.isArray(state.categories)) state.categories = [];
  if(!Array.isArray(state.brands)) state.brands = [];
  if(!Array.isArray(state.units)) state.units = [];
  if(!Array.isArray(state.suppliers)) state.suppliers = [];
  if(!Array.isArray(state.paymentMethods) || !state.paymentMethods.length) state.paymentMethods = defaultPaymentMethods();
  if(!Array.isArray(state.taxRates) || !state.taxRates.length) state.taxRates = defaultTaxRates();
  syncPaymentMethods();
}
function metaOptions(listName){
  ensureMetaLists();
  return [{value:'', label:'— None —'}].concat(state[listName].map(x=>({value:x.name, label:x.name})));
}
async function quickAddMeta(listName, selectElId){
  ensureMetaLists();
  const labels = {categories:'Category', brands:'Brand', units:'Unit'};
  const name = await showPromptDialog(`New ${labels[listName]} name:`, '', {icon:'✚', title:'Add ' + labels[listName]});
  if(!name || !name.trim()) return;
  if(!state[listName].some(x=>x.name.toLowerCase()===name.trim().toLowerCase())){
    state[listName].push({id:uid(), name:name.trim()});
    save();
  }
  const sel = document.getElementById(selectElId);
  if(sel){
    sel.innerHTML = metaOptions(listName).map(o=>`<option value="${escapeHtml(o.value)}">${escapeHtml(o.label)}</option>`).join('');
    sel.value = name.trim();
  }
}
function renderMetaManageLists(){
  ensureMetaLists();
  ['categories','brands','units'].forEach(listName=>{
    const box = document.getElementById('meta_'+listName+'_rows');
    if(!box) return;
    box.innerHTML = state[listName].length ? state[listName].map(x=>`<div class="row"><b>${escapeHtml(x.name)}</b><button class="link danger" onclick="deleteMetaItem('${listName}','${x.id}')">Delete</button></div>`).join('') : `<div class="sub" style="padding:10px 0">None yet</div>`;
  });
}
async function addMetaItem(listName){
  const inputId = 'metaNew_' + listName;
  const input = document.getElementById(inputId);
  const name = (input?.value || '').trim();
  if(!name) return;
  ensureMetaLists();
  if(state[listName].some(x=>x.name.toLowerCase()===name.toLowerCase())){ showAlertDialog('This already exists.'); return; }
  state[listName].push({id:uid(), name});
  input.value = '';
  save();
  renderMetaManageLists();
}
async function deleteMetaItem(listName, id){
  const ok = await showConfirmDialog('Delete this entry? Products already using it will keep the name as plain text.', {danger:true, title:'Delete'});
  if(!ok) return;
  state[listName] = state[listName].filter(x=>x.id!==id);
  save();
  renderMetaManageLists();
}
function openManageMeta(){
  if(!featureOn('catalog')) return;
  renderMetaManageLists();
  document.getElementById('metaManageModal').classList.add('show');
}
function closeManageMeta(){
  document.getElementById('metaManageModal').classList.remove('show');
  renderProductsTable(); renderPOSGrid(); // in case category/brand/unit lists changed dropdown data elsewhere
}

/* ===================== SELLABLE ITEMS (flattens variable-product variations for POS/Purchases/Barcode) ===================== */
function getSellableItems(){
  const list = [];
  state.products.forEach(p=>{
    if(p.productType==='variable' && Array.isArray(p.variations) && p.variations.length){
      p.variations.forEach(v=>{
        list.push({
          key: p.id+'::'+v.id, refId:p.id, variationId:v.id,
          name: p.name, variationValue:v.value, emoji:p.emoji,
          sku:v.sku||'', purchase:+v.purchase||0, sell:+v.sell||0, stock:+v.stock||0,
          category:p.category||'', brand:p.brand||'', unit:p.unit||'',
          autoDiscountType: p.autoDiscountType || 'none', autoDiscountValue: +p.autoDiscountValue || 0
        });
      });
    } else {
      list.push({
        key: p.id, refId:p.id, variationId:null,
        name: p.name, variationValue:'', emoji:p.emoji,
        sku:p.sku||'', purchase:+p.purchase||0, sell:+p.sell||0, stock:+p.stock||0,
        category:p.category||'', brand:p.brand||'', unit:p.unit||'',
        autoDiscountType: p.autoDiscountType || 'none', autoDiscountValue: +p.autoDiscountValue || 0
      });
    }
  });
  return list;
}
// [ফিক্স #21] একটা পণ্য খুঁজতে এখন পুরো লিস্ট rebuild হয় না — সরাসরি ঐ পণ্যটাই বের করে আনা হয়
function _sellableFrom(p, v){
  const common = { refId:p.id, emoji:p.emoji, category:p.category||'', brand:p.brand||'', unit:p.unit||'',
    autoDiscountType: p.autoDiscountType || 'none', autoDiscountValue: +p.autoDiscountValue || 0 };
  if(v){
    return Object.assign({ key: p.id+'::'+v.id, variationId:v.id, name:p.name, variationValue:v.value,
      sku:v.sku||'', purchase:+v.purchase||0, sell:+v.sell||0, stock:+v.stock||0 }, common);
  }
  return Object.assign({ key:p.id, variationId:null, name:p.name, variationValue:'',
    sku:p.sku||'', purchase:+p.purchase||0, sell:+p.sell||0, stock:+p.stock||0 }, common);
}
function findSellable(key){
  if(!key) return undefined;
  const idx = key.indexOf('::');
  const refId = idx===-1 ? key : key.slice(0,idx);
  const variationId = idx===-1 ? null : key.slice(idx+2);
  const p = state.products.find(x=>x.id===refId);
  if(!p) return undefined;
  const isVar = p.productType==='variable' && Array.isArray(p.variations) && p.variations.length;
  if(variationId){
    if(!isVar) return undefined;
    const v = p.variations.find(x=>x.id===variationId);
    return v ? _sellableFrom(p, v) : undefined;
  }
  return isVar ? undefined : _sellableFrom(p, null);
}
function _findSellableExact(code){
  const c = String(code||'').toLowerCase();
  if(!c) return undefined;
  for(const p of state.products){
    if(p.productType==='variable' && Array.isArray(p.variations) && p.variations.length){
      for(const v of p.variations){ if((v.sku||'').toLowerCase()===c || (v.barcode||'')===code || (v.barcodeOld||'')===code || (v.barcode8||'')===code) return _sellableFrom(p, v); }
    } else if((p.sku||'').toLowerCase()===c || (p.barcode||'')===code || (p.barcodeOld||'')===code || (p.barcode8||'')===code){
      return _sellableFrom(p, null);
    }
  }
  return undefined;
}
// Scanner / camera lookups. Scanners differ: the same UPC-A barcode may arrive as 12 digits or as 13 digits with a leading 0,
// and some add spaces — so these variants are tried too.
function findSellableBySku(code){
  const raw = String(code||'').trim();
  if(!raw) return undefined;
  let hit = _findSellableExact(raw);
  if(hit) return hit;
  if(/^\d+$/.test(raw)){
    if(raw.length === 13 && raw[0] === '0') hit = _findSellableExact(raw.slice(1));
    else if(raw.length === 12) hit = _findSellableExact('0' + raw);
  }
  return hit;
}
// রিটার্ন: পণ্য পাওয়া গেলে true, না পেলে false (ডিলিট হওয়া পণ্য চেনার জন্য)
// Stock can never go below 0, but when a sale needs more than the recorded stock (e.g. two devices sold the last piece)
// the missing amount is no longer hidden: it is written to the Stock Adjustment log and the user is warned.
function logStockShortfall(name, missingQty){
  try{
    if(!Array.isArray(state.stockAdjustments)) state.stockAdjustments = [];
    state.stockAdjustments.push({ id: uid(), date: todayStr(), time: nowTime(), product: name, qty: 0,
      reason: 'WARNING: stock was ' + missingQty + ' pcs short — recorded stock was lower than the quantity processed. Please recount.' });
    showToast('⚠️ ' + name + ': recorded stock was ' + missingQty + ' short. Please recount this product.', 'warning');
  }catch(e){ console.error(e); }
}
function adjustStock(key, delta){
  if(!key) return false;
  const idx = key.indexOf('::');
  const refId = idx===-1 ? key : key.slice(0,idx);
  const variationId = idx===-1 ? null : key.slice(idx+2);
  const p = state.products.find(x=>x.id===refId);
  if(!p) return false;
  if(variationId){
    const v = (p.variations||[]).find(x=>x.id===variationId);
    if(!v) return false;
    const raw = (+v.stock||0) + delta;
    v.stock = Math.max(0, raw);
    if(raw < 0) logStockShortfall(p.name + (v.value ? ' (' + v.value + ')' : ''), -raw);
  } else {
    const raw = (+p.stock||0) + delta;
    p.stock = Math.max(0, raw);
    if(raw < 0) logStockShortfall(p.name, -raw);
  }
  return true;
}

/* ===================== PRODUCTS & STOCK ===================== */
function renderProductsTable(){
  const body = document.getElementById('productsTableBody');
  if(!body) return;
  const view = getProductView();
  const wrap = document.getElementById('productsTableWrap'), grid = document.getElementById('productsCardGrid');
  document.querySelectorAll('#productViewSwitch button').forEach(b=>b.classList.toggle('active', b.dataset.view === view));
  if(view !== 'list'){
    if(wrap) wrap.style.display = 'none';
    if(grid) grid.style.display = '';
    renderProductCards();
    const q0 = document.getElementById('productSearch'); if(q0 && q0.value) filterProductsTable();
    return;
  }
  if(wrap) wrap.style.display = '';
  if(grid) grid.style.display = 'none';
  syncStockFilterUI();
  body.innerHTML = getVisibleProducts().map(p=>{
    const isVariable = p.productType==='variable' && Array.isArray(p.variations) && p.variations.length;
    const totalStock = isVariable ? p.variations.reduce((a,v)=>a+(+v.stock||0),0) : p.stock;
    const lowThreshold = lowThresholdOf(p);
    const statusHtml = totalStock<=lowThreshold ? `<span class="danger">Low stock</span>` : `<span class="pill">In stock</span>`;
    const metaBits = [p.category, p.brand, p.unit].filter(Boolean).join(' · ');
    const nameCell = `${productIconHTML(p, 26)} ${escapeHtml(p.name)}${isVariable?` <span class="pill">${p.variations.length} variants</span>`:''}${metaBits?`<div class="sub">${escapeHtml(metaBits)}</div>`:''}`;
    const skuCell = isVariable ? 'Multiple' : escapeHtml(p.sku);
    const noCost = isVariable ? p.variations.some(v=>!(+v.purchase > 0)) : !(+p.purchase > 0);
    const purchaseCell = (isVariable ? (fmt(Math.min(...p.variations.map(v=>+v.purchase||0))) + '–' + fmt(Math.max(...p.variations.map(v=>+v.purchase||0)))) : fmt(p.purchase)) + (noCost ? ' <span class="pill red" title="No purchase price: profit on this product will look too high">no cost</span>' : '');
    const sellCell = isVariable ? (fmt(Math.min(...p.variations.map(v=>+v.sell||0))) + '–' + fmt(Math.max(...p.variations.map(v=>+v.sell||0)))) : fmt(p.sell);
    return `<tr>
      <td>${nameCell}</td><td>${skuCell}</td><td>${purchaseCell}</td><td>${sellCell}</td><td>${totalStock}</td><td>${statusHtml}</td>
      <td style="white-space:nowrap"><button class="link" onclick="openEditProduct('${p.id}')">Edit</button> <button class="link" data-feat="barcodePrint" onclick="printBarcodeLabel('${p.id}')">🏷️ Label</button> <button class="link danger" onclick="deleteProduct('${p.id}')">Delete</button></td>
    </tr>`;
  }).join('') || `<tr><td colspan="7" class="sub" style="text-align:center;padding:22px 0">${getStockPrefs().mode === 'all' ? 'No products yet.' : 'No products match this stock filter. 🎉'}</td></tr>`;
}
function filterProductsTable(){
  const q = document.getElementById('productSearch').value.toLowerCase();
  document.querySelectorAll('#productsTableBody tr').forEach(tr=>{
    tr.style.display = tr.textContent.toLowerCase().includes(q) ? '' : 'none';
  });
  document.querySelectorAll('#productsCardGrid .pcard').forEach(card=>{
    card.style.display = (card.dataset.search || '').includes(q) ? '' : 'none';
  });
}
/* ---- Products view: List / Small / Medium / Large boxes (remembered in settings) ---- */
function getProductView(){
  const v = state && state.settings && state.settings.productView;
  return ['list','small','medium','large'].includes(v) ? v : 'list';
}
function setProductView(v){
  if(!['list','small','medium','large'].includes(v)) return;
  if(!isImpersonating && state && state.settings){ state.settings.productView = v; save(); }
  renderProductsTable();
}
function renderProductCards(){
  const grid = document.getElementById('productsCardGrid');
  if(!grid) return;
  const view = getProductView();
  grid.className = 'pcard-grid pv-' + view;
  syncStockFilterUI();
  grid.innerHTML = getVisibleProducts().map(p=>{
    const isVariable = p.productType==='variable' && Array.isArray(p.variations) && p.variations.length;
    const totalStock = isVariable ? p.variations.reduce((a,v)=>a+(+v.stock||0),0) : p.stock;
    const low = lowThresholdOf(p);
    const isLow = totalStock <= low;
    const sell = isVariable ? (fmt(Math.min(...p.variations.map(v=>+v.sell||0))) + '–' + fmt(Math.max(...p.variations.map(v=>+v.sell||0)))) : fmt(p.sell);
    const purchase = isVariable ? '' : fmt(p.purchase);
    const meta = [p.category, p.brand, p.unit].filter(Boolean).join(' · ');
    const search = escapeHtml((p.name + ' ' + (p.sku||'') + ' ' + meta).toLowerCase());
    return `<div class="pcard${isLow?' low':''}" data-search="${search}" onclick="openEditProduct('${escapeJsAttr(p.id)}')" title="Click to edit">
      <div class="pcard-ico">${productIconHTML(p, view==='large'?54:(view==='medium'?40:30))}</div>
      <div class="pcard-body">
        <div class="pcard-name">${escapeHtml(p.name)}</div>
        <div class="pcard-sku">${isVariable ? p.variations.length + ' variants' : escapeHtml(p.sku||'')}</div>
        <div class="pcard-price">${sell}</div>
        ${view!=='small' ? `<div class="pcard-meta">${purchase ? 'Buy ' + purchase + ' · ' : ''}Stock <b>${totalStock}</b></div>` : ''}
        ${view==='large' && meta ? `<div class="pcard-meta">${escapeHtml(meta)}</div>` : ''}
      </div>
      <div class="pcard-stock ${isLow?'low':'ok'}">${view==='small' ? totalStock : (isLow ? 'Low stock' : 'In stock')}</div>
      ${view==='large' ? `<div class="pcard-actions" onclick="event.stopPropagation()"><button class="link" onclick="openEditProduct('${escapeJsAttr(p.id)}')">Edit</button><button class="link" data-feat="barcodePrint" onclick="printBarcodeLabel('${escapeJsAttr(p.id)}')">🏷️ Label</button><button class="link danger" onclick="deleteProduct('${escapeJsAttr(p.id)}')">Delete</button></div>` : ''}
    </div>`;
  }).join('') || `<div class="sub" style="padding:20px">${getStockPrefs().mode === 'all' ? 'No products yet.' : 'No products match this stock filter. 🎉'}</div>`;
}
let _editingProductId = null;
let _variationRowSeq = 0;
// [সাইজ ফিক্স] ছবি ছোট (প্রায় ১০-২০KB) করে সেভ হয়। আগে ১.৫MB পর্যন্ত আসল ছবি ডেটাবেসে ঢুকতো —
// একটা ছবিতেই Firestore-এর ১MB সীমা পার হয়ে যেত।
function compressDataUrl(dataUrl, maxSide, quality){
  return new Promise((resolve, reject)=>{
    const img = new Image();
    img.onload = ()=>{
      const sc = Math.min(1, maxSide / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * sc));
      c.height = Math.max(1, Math.round(img.height * sc));
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL('image/jpeg', quality));
    };
    img.onerror = reject;
    img.src = dataUrl;
  });
}
function compressImageFile(file, maxSide, quality){
  return new Promise((resolve, reject)=>{
    const r = new FileReader();
    r.onload = ()=> compressDataUrl(r.result, maxSide, quality).then(resolve, reject);
    r.onerror = reject;
    r.readAsDataURL(file);
  });
}
async function optimizeStoredImages(){
  // Only the shop logo is optimised now (product images no longer exist).
  if(isImpersonating || currentRole !== 'Admin' || !state) return;
  if(state.settings && state.settings.logo && state.settings.logo.length > 60000){
    try{
      const small = await compressDataUrl(state.settings.logo, 300, 0.8);
      if(small.length < state.settings.logo.length){
        state.settings.logo = small;
        save(); applyBranding();
        showToast('🗜️ Shop logo optimised — data size reduced.', 'success');
      }
    }catch(e){}
  }
}
function fillMetaSelect(selectId, listName, selectedValue){
  const sel = document.getElementById(selectId);
  if(!sel) return;
  sel.innerHTML = metaOptions(listName).map(o=>`<option value="${escapeHtml(o.value)}">${escapeHtml(o.label)}</option>`).join('');
  sel.value = selectedValue || '';
}
function productTypeChanged(){
  const type = document.getElementById('pf_type').value;
  document.getElementById('pf_simpleSection').style.display = type==='variable' ? 'none' : 'block';
  document.getElementById('pf_variableSection').style.display = type==='variable' ? 'block' : 'none';
}
function getVariantCode(){
  const el = document.getElementById('pf_variantCode');
  return el ? el.value.trim().replace(/\s+/g,'').toUpperCase() : '';
}
// কোড থাকলে CODE-ভ্যালু, না থাকলে শুধু ভ্যালু
function variantSkuFor(value){
  const v = String(value||'').trim();
  if(!v) return '';
  const code = getVariantCode();
  return code ? (code + '-' + v) : v;
}
// প্রোডাক্টের নামের ইংরেজি অংশ থেকে ছোট কোডের প্রস্তাব (বাংলা নাম হলে ফাঁকা)
function suggestVariantCode(name){
  const words = String(name||'').split(/\s+/);
  for(const w of words){
    const t = w.replace(/[^A-Za-z0-9]/g,'').toUpperCase();
    if(t.length >= 2) return t.slice(0,5);
  }
  return '';
}
function productNameTyped(){
  const codeEl = document.getElementById('pf_variantCode');
  if(!codeEl || codeEl.dataset.touched === '1') return;
  codeEl.value = suggestVariantCode(document.getElementById('pf_name').value);
  variantCodeChanged(false);
}
// কোড বদলালে যেসব SKU নিজে হাতে বদলানো হয়নি সেগুলো নতুন কোডসহ আপডেট হয়
function variantCodeChanged(byUser){
  const codeEl = document.getElementById('pf_variantCode');
  if(byUser && codeEl) codeEl.dataset.touched = '1';
  document.querySelectorAll('#pf_variationRows tr').forEach(tr=>{
    const valEl = tr.querySelector('[data-f="value"]'), skuEl = tr.querySelector('[data-f="sku"]');
    const cur = (skuEl.value||'').trim();
    if(!cur || cur === tr.dataset.autoSku){
      const n = variantSkuFor(valEl.value);
      skuEl.value = n; tr.dataset.autoSku = n;
    }
  });
}
function addVariationRow(data, opts){
  data = data || {value:'', sku:'', purchase:0, sell:0, stock:0};
  const rowId = 'vr' + (++_variationRowSeq);
  const tbody = document.getElementById('pf_variationRows');
  const tr = document.createElement('tr');
  tr.id = rowId;
  // [ফিক্স #2.1] পুরনো variation ID ধরে রাখা — নইলে এডিটে সব ID বদলে পুরনো সেলের রিটার্নে স্টক ফেরত যেত না
  tr.dataset.vid = data.id || uid();
  // Value-ই সাধারণত SKU — SKU খালি থাকলে নিজে থেকে Value বসে যায়
  const value = data.value || '';
  const sku = (data.sku && String(data.sku).trim()) ? data.sku : variantSkuFor(value);
  tr.dataset.autoSku = (sku === value || sku === variantSkuFor(value)) ? sku : '';
  const st = 'padding:8px;border:1px solid var(--line);border-radius:8px;box-sizing:border-box';
  tr.innerHTML = `
    <td style="width:44px"><button type="button" class="link danger" title="Remove this variant" onclick="removeVariationRow('${rowId}')" style="font-size:16px">🗑</button></td>
    <td><input data-f="value" value="${escapeHtml(value)}" oninput="variationValueChanged(this)" placeholder="e.g. 16cm" style="width:100%;min-width:90px;${st}"></td>
    <td><input data-f="sku" value="${escapeHtml(sku)}" style="width:100%;min-width:100px;${st}"></td>
    <td><input data-f="purchase" type="number" value="${data.purchase}" style="width:80px;${st}"></td>
    <td><input data-f="sell" type="number" value="${data.sell}" style="width:80px;${st}"></td>
    <td><input data-f="stock" type="number" value="${data.stock}" style="width:70px;${st}"></td>`;
  tbody.appendChild(tr);
  return tr;
}
// Value বদলালে, SKU যদি নিজে হাতে বদলানো না হয়ে থাকে তবে SKU-ও সাথে সাথে বদলে যায়
function variationValueChanged(inp){
  const tr = inp.closest('tr');
  if(!tr) return;
  const skuEl = tr.querySelector('[data-f="sku"]');
  const cur = (skuEl.value || '').trim();
  if(!cur || cur === tr.dataset.autoSku){
    const n = variantSkuFor(inp.value);
    skuEl.value = n;
    tr.dataset.autoSku = n;
  }
}
async function removeVariationRow(rowId){
  const tr = document.getElementById(rowId);
  if(!tr) return;
  const val = tr.querySelector('[data-f="value"]').value.trim();
  const stock = +tr.querySelector('[data-f="stock"]').value || 0;
  if(val && stock > 0){
    const ok = await showConfirmDialog(`Remove variant "${val}" (stock ${stock})? It is removed when you press Save.`, {danger:true, title:'Remove Variant'});
    if(!ok) return;
  }
  tr.remove();
}
// নতুন ভ্যালুগুলো পুরনো সারির নিচে যোগ হয় — আগের কোনো ভ্যারিয়েন্ট মোছে না, একই ভ্যালু দ্বিতীয়বার আসে না
function generateVariationRows(){
  const inputEl = document.getElementById('pf_variationValues');
  const raw = inputEl.value || '';
  const values = raw.split(',').map(s=>s.trim()).filter(Boolean);
  if(!values.length){ showAlertDialog('Enter at least one variation value, comma-separated (e.g. 100gm,150gm,200gm).'); return; }
  const existing = new Set([...document.querySelectorAll('#pf_variationRows [data-f="value"]')].map(i=>i.value.trim().toLowerCase()));
  let added = 0, skipped = 0, lastRow = null;
  values.forEach(v=>{
    const k = v.toLowerCase();
    if(existing.has(k)){ skipped++; return; }
    existing.add(k);
    lastRow = addVariationRow({value:v, sku:variantSkuFor(v), purchase:0, sell:0, stock:0});
    added++;
  });
  inputEl.value = '';
  if(lastRow) lastRow.scrollIntoView({block:'nearest'});
  if(skipped) showToast(`${added} added, ${skipped} already existed`, added ? 'success' : 'warning');
}
function addSingleVariationRow(){
  const tr = addVariationRow({value:'', sku:'', purchase:0, sell:0, stock:0});
  const f = tr.querySelector('[data-f="value"]');
  if(f) f.focus();
  tr.scrollIntoView({block:'nearest'});
}
function readVariationRows(){
  const rows = [...document.querySelectorAll('#pf_variationRows tr')];
  return rows.map(tr=>{
    const get = f=>tr.querySelector(`[data-f="${f}"]`).value;
    return {id: tr.dataset.vid || uid(), value:get('value').trim(), sku:(get('sku').trim() || variantSkuFor(get('value'))), purchase:+get('purchase')||0, sell:+get('sell')||0, stock:+get('stock')||0};
  }).filter(v=>v.value);
}
function openAddProduct(){
  if(!needFeature('products.add')) return;
  ensureMetaLists();
  _editingProductId = null;
  document.getElementById('productFormTitle').textContent = 'Add New Product';
  document.getElementById('pf_name').value = '';
  document.getElementById('pf_sku').value = '';
  document.getElementById('pf_purchase').value = 0;
  document.getElementById('pf_sell').value = 0;
  document.getElementById('pf_stock').value = 0;
  document.getElementById('pf_lowStockAlert').value = 5;
  if(document.getElementById('pf_autoDiscType')) document.getElementById('pf_autoDiscType').value = 'none';
  if(document.getElementById('pf_autoDiscValue')) document.getElementById('pf_autoDiscValue').value = 0;
  document.getElementById('pf_variationValues').value = '';
  document.getElementById('pf_variationRows').innerHTML = '';
  { const ce = document.getElementById('pf_variantCode'); if(ce){ ce.value = ''; ce.dataset.touched = ''; } }
  document.getElementById('pf_type').value = 'simple';
  fillMetaSelect('pf_category', 'categories', '');
  fillMetaSelect('pf_brand', 'brands', '');
  fillMetaSelect('pf_unit', 'units', '');
  fillTaxSelect('');
  productTypeChanged();
  document.getElementById('productFormModal').classList.add('show');
}
function openEditProduct(id){
  if(!needFeature('products.edit', true)) return;
  const p = state.products.find(x=>x.id===id);
  if(!p) return;
  ensureMetaLists();
  _editingProductId = id;
  document.getElementById('productFormTitle').textContent = 'Edit Product';
  document.getElementById('pf_name').value = p.name;
  document.getElementById('pf_sku').value = p.sku || '';
  document.getElementById('pf_purchase').value = p.purchase || 0;
  document.getElementById('pf_sell').value = p.sell || 0;
  document.getElementById('pf_stock').value = p.stock || 0;
  document.getElementById('pf_lowStockAlert').value = (p.lowStockAlert!==undefined && p.lowStockAlert!==null) ? p.lowStockAlert : 5;
  if(document.getElementById('pf_autoDiscType')) document.getElementById('pf_autoDiscType').value = p.autoDiscountType || 'none';
  if(document.getElementById('pf_autoDiscValue')) document.getElementById('pf_autoDiscValue').value = p.autoDiscountValue || 0;
  document.getElementById('pf_variationValues').value = '';
  document.getElementById('pf_variationRows').innerHTML = '';
  { const ce = document.getElementById('pf_variantCode'); if(ce){ ce.value = p.variantCode || ''; ce.dataset.touched = '1'; } } // পুরনো প্রোডাক্টে কোড নিজে থেকে বদলায় না
  if(p.productType==='variable' && Array.isArray(p.variations)){
    p.variations.forEach(v=>addVariationRow(v));
  }
  document.getElementById('pf_type').value = p.productType==='variable' ? 'variable' : 'simple';
  fillMetaSelect('pf_category', 'categories', p.category || '');
  fillMetaSelect('pf_brand', 'brands', p.brand || '');
  fillMetaSelect('pf_unit', 'units', p.unit || '');
  fillTaxSelect(p.taxId || '');
  productTypeChanged();
  document.getElementById('productFormModal').classList.add('show');
}
function closeProductFormModal(savedProductId, productType){
  document.getElementById('productFormModal').classList.remove('show');
  _editingProductId = null;
  if(_pendingPurchaseRestore){
    const restore = _pendingPurchaseRestore;
    _pendingPurchaseRestore = null;
    if(savedProductId && productType==='simple') restore.selectProductKey = savedProductId;
    document.getElementById('purchaseFormModal').classList.add('show');
    populatePurchaseFormModal(restore);
  }
}
function stockSnapshotOf(p){
  const out = {};
  if(!p) return out;
  if(p.productType === 'variable' && Array.isArray(p.variations) && p.variations.length){
    p.variations.forEach(v=>{ out[p.id + '::' + v.id] = {label: p.name + (v.value ? ' (' + v.value + ')' : ''), stock: +v.stock || 0}; });
  } else {
    out[p.id] = {label: p.name, stock: +p.stock || 0};
  }
  return out;
}
function logStockChanges(before, after, reason){
  if(!Array.isArray(state.stockAdjustments)) state.stockAdjustments = [];
  new Set([...Object.keys(before), ...Object.keys(after)]).forEach(k=>{
    const b = before[k] ? before[k].stock : 0, a = after[k] ? after[k].stock : 0;
    if(r2(a - b) !== 0){
      state.stockAdjustments.push({ id: uid(), date: todayStr(), time: nowTime(), product: (after[k] || before[k]).label, qty: r2(a - b), reason });
    }
  });
}
async function saveProductForm(){
  if(!_editingProductId && checkLimit('products', state.products.length)) return;
  const name = document.getElementById('pf_name').value.trim();
  if(!name){ showAlertDialog('Please enter the product name.'); return; }
  const type = document.getElementById('pf_type').value;
  const category = document.getElementById('pf_category').value;
  const brand = document.getElementById('pf_brand').value;
  const unit = document.getElementById('pf_unit').value;
  let payload = {emoji:'📦', name, category, brand, unit, productType:type, lowStockAlert: Math.max(0, +document.getElementById('pf_lowStockAlert').value || 0), taxId: document.getElementById('pf_tax') ? document.getElementById('pf_tax').value : '',
    // অটো ডিসকাউন্ট
    autoDiscountType: document.getElementById('pf_autoDiscType') ? document.getElementById('pf_autoDiscType').value : 'none',
    autoDiscountValue: document.getElementById('pf_autoDiscValue') ? parseFloat(document.getElementById('pf_autoDiscValue').value) || 0 : 0
  };
  if(type==='variable'){
    const variations = readVariationRows();
    if(!variations.length){ showAlertDialog('Add at least one variation row (or use Generate Rows).'); return; }
    payload.variations = variations;
    payload.variantCode = getVariantCode();
    payload.sku = payload.sku || '';
    payload.purchase = 0; payload.sell = 0; payload.stock = 0;
  } else {
    const sku = document.getElementById('pf_sku').value.trim();
    payload.sku = sku || ('SKU-'+Math.floor(Math.random()*9000+1000));
    payload.purchase = +document.getElementById('pf_purchase').value || 0;
    payload.sell = +document.getElementById('pf_sell').value || 0;
    payload.stock = +document.getElementById('pf_stock').value || 0;
    payload.variations = [];
  }
  // একই SKU আরেক প্রোডাক্টে (বা এই প্রোডাক্টেই দুইবার) থাকলে স্ক্যানে ভুল পণ্য ধরা পড়ে — আগে সতর্ক করা
  const mySkus = (type==='variable') ? payload.variations.map(v=>v.sku) : [payload.sku];
  const seen = new Set(), dups = [];
  mySkus.forEach(k=>{ const l = String(k||'').toLowerCase(); if(!l) return; if(seen.has(l)) dups.push(k); seen.add(l); });
  state.products.forEach(o=>{
    if(o.id === _editingProductId) return;
    const others = (o.productType==='variable' && Array.isArray(o.variations) && o.variations.length) ? o.variations.map(v=>v.sku) : [o.sku];
    others.forEach(k=>{ const l = String(k||'').toLowerCase(); if(l && seen.has(l) && !dups.includes(k)) dups.push(k); });
  });
  if(dups.length){
    const ok = await showConfirmDialog(`These SKUs already exist: ${dups.slice(0,6).join(', ')}${dups.length>6?' …':''}. Barcode scanning may pick the wrong product. Tip: add a Product Code (e.g. KIAM) to make them unique. Save anyway?`, {icon:'⚠️', title:'Duplicate SKU', okLabel:'Save anyway'});
    if(!ok) return;
  }
  let newId;
  if(_editingProductId){
    const p = state.products.find(x=>x.id===_editingProductId);
    const _stockBefore = stockSnapshotOf(p);
    Object.assign(p, payload);
    logStockChanges(_stockBefore, stockSnapshotOf(p), 'Edited in product form');
    delete p.image; // product images are no longer supported
    newId = p.id;
  } else {
    newId = uid();
    state.products.push({id:newId, ...payload});
  }
  save(); renderProductsTable(); renderPOSGridSoon(); renderDashboard();
  closeProductFormModal(newId, payload.productType);
}
async function deleteProduct(id){
  if(!needFeature('products.delete')) return;
  const hasHistory = state.sales.some(s=>s.items.some(i=>i.id && (i.id===id || String(i.id).startsWith(id+'::'))));
  const msg = hasHistory
    ? 'এই পণ্যটি আগে বিক্রি হয়েছে। ডিলিট করলে পুরনো সেলসের রিটার্নে এর স্টক আর ফেরত যাবে না। তবুও ডিলিট করবেন?'
    : 'Delete this product?';
  const ok = await showConfirmDialog(msg, {danger:true, title:'Delete Product'});
  if(!ok) return;
  state.products = state.products.filter(x=>x.id!==id);
  // [ফিক্স #22] পুরো গ্রিড rebuild না করে শুধু এই পণ্যের বাটন DOM থেকে সরানো
  document.querySelectorAll('#productGrid .product').forEach(b=>{
    const k = b.getAttribute('data-id') || '';
    if(k===id || k.startsWith(id+'::')) b.remove();
  });
  // কার্টে এই পণ্যের (বা তার কোনো variation-এর) আইটেম থাকলে সরিয়ে ফেলা
  cart = cart.filter(c => {
    const refId = c.id && c.id.includes('::') ? c.id.split('::')[0] : c.id;
    return refId !== id;
  });
  save();
  renderProductsTable(); renderDashboard(); renderCart();
}

/* ===================== CUSTOMERS ===================== */
/* ===================== CUSTOMER DETAIL ===================== */
// Click a customer (anywhere on the row) to see everything: totals, due, points, every invoice by date with each product
// separately, returns, payments received and the ledger.
function openCustomerDetail(id){
  if(!needFeature('customers.detail', true)) return;
  const c = state.customers.find(x=>x.id === id);
  const body = document.getElementById('customerDetailBody');
  if(!c || !body) return;
  const sales = (state.sales||[]).filter(s=>s.customer === c.name);
  const returns = (state.returns||[]);
  const ledger = (state.ledger||[]).filter(l=>l.customer === c.name);
  const payments = ledger.filter(l=>l.invoice === 'Payment');
  const invCount = sales.length;
  const lastDate = sales.length ? sales[sales.length-1].date : '-';
  const firstDate = sales.length ? sales[0].date : '-';
  // group invoices by date, newest first
  const byDate = [];
  sales.slice().reverse().forEach(s=>{
    let g = byDate.find(x=>x.date === s.date);
    if(!g){ g = {date:s.date, list:[]}; byDate.push(g); }
    g.list.push(s);
  });
  const daysHtml = byDate.length ? byDate.map(g=>{
    const dayTotal = r2(g.list.reduce((a,s)=>a+(+s.total||0),0));
    const invs = g.list.map(s=>{
      const rets = returns.filter(r=>r.invoice === s.invoice);
      const itemsHtml = (s.items||[]).map(i=>{
        const line = r2((+i.price||0)*(+i.qty||0) - (+i.disc||0));
        return `<tr><td>${escapeHtml(i.name)}</td><td>${escapeHtml(String(i.qty))}</td><td>${fmt(+i.price||0)}</td><td>${(+i.disc||0) > 0 ? '−' + fmt(+i.disc) : '-'}</td><td><b>${fmt(line)}</b></td></tr>`;
      }).join('');
      return `<div class="cd-inv">
        <div class="top"><span><b>${escapeHtml(s.invoice)}</b> · ${escapeHtml(s.time||'')}</span>
          <span>Total <b>${fmt(+s.total||0)}</b> · Paid ${fmt(r2((+s.total||0)-(+s.due||0)))} · Due <b class="${(+s.due||0)>0?'danger':''}">${fmt(+s.due||0)}</b> · ${escapeHtml(s.payment||'')}</span></div>
        <table><thead><tr><th>Product</th><th>Qty</th><th>Price</th><th>Discount</th><th>Amount</th></tr></thead><tbody>${itemsHtml || '<tr><td colspan="5" class="sub">All items of this invoice were returned</td></tr>'}</tbody></table>
        ${(+s.vat||0) > 0 || (+s.discount||0) > 0 ? `<div class="sub" style="margin-top:4px">${(+s.discount||0) > 0 ? 'Bill discount −' + fmt(+s.discount) + ' ' : ''}${(+s.vat||0) > 0 ? '· VAT ' + fmt(+s.vat) : ''}</div>` : ''}
        ${rets.map(r=>`<div class="cd-ret">↩ Returned on ${escapeHtml(r.date)}: ${escapeHtml(r.product)} × ${escapeHtml(String(r.qty))} (${fmt(+r.amount||0)})</div>`).join('')}
      </div>`;
    }).join('');
    return `<div class="cd-day"><div class="dh"><span>📅 ${escapeHtml(g.date)}</span><span>${g.list.length} invoice(s) · ${fmt(dayTotal)}</span></div>${invs}</div>`;
  }).join('') : '<div class="sub" style="padding:14px 0">This customer has not bought anything yet.</div>';
  const payHtml = payments.length ? `<table class="table" style="margin-top:6px"><thead><tr><th>Date</th><th>Amount received</th><th>Due after</th></tr></thead><tbody>${payments.slice().reverse().map(p=>`<tr><td>${escapeHtml(p.date)}</td><td><b>${fmt(+p.credit||0)}</b></td><td>${fmt(+p.balance||0)}</td></tr>`).join('')}</tbody></table>` : '<div class="sub">No payment received yet.</div>';
  const ledHtml = ledger.length ? `<table class="table" style="margin-top:6px"><thead><tr><th>Date</th><th>Invoice</th><th>Debit</th><th>Credit</th><th>Balance</th></tr></thead><tbody>${ledger.slice().reverse().slice(0,200).map(l=>`<tr><td>${escapeHtml(l.date)}</td><td>${escapeHtml(l.invoice)}</td><td>${l.debit?fmt(l.debit):'—'}</td><td>${l.credit?fmt(l.credit):'—'}</td><td>${fmt(+l.balance||0)}</td></tr>`).join('')}</tbody></table>` : '<div class="sub">No ledger entries.</div>';
  body.innerHTML = `
    <div class="cd-head">
      <div><h2>${escapeHtml(c.name)}</h2>
        <div class="sub">📞 ${escapeHtml(c.mobile||'-')} &nbsp;·&nbsp; 📍 ${escapeHtml(c.address||'-')}</div></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        ${(+c.due||0) > 0 ? `<button class="btn primary" onclick="closeCustomerDetail();openReceivePayment('${escapeJsAttr(c.name)}')">💰 Receive Payment</button>` : ''}
        <button class="btn" onclick="closeCustomerDetail();openEditCustomer('${escapeJsAttr(c.id)}')">✏️ Edit</button>
      </div>
    </div>
    <div class="cd-stats">
      <div class="cd-stat"><div class="k">Total purchase</div><div class="v">${fmt(+c.totalPurchase||0)}</div></div>
      <div class="cd-stat"><div class="k">Due</div><div class="v ${(+c.due||0)>0?'danger':''}">${fmt(+c.due||0)}</div></div>
      <div class="cd-stat"><div class="k">⭐ Points</div><div class="v">${Math.floor(+c.points||0)}</div></div>
      <div class="cd-stat"><div class="k">Invoices</div><div class="v">${invCount}</div></div>
      <div class="cd-stat"><div class="k">First purchase</div><div class="v" style="font-size:14px">${escapeHtml(firstDate)}</div></div>
      <div class="cd-stat"><div class="k">Last purchase</div><div class="v" style="font-size:14px">${escapeHtml(lastDate)}</div></div>
    </div>
    <h3 style="margin:6px 0 0">🧾 Purchases (by date)</h3>
    ${daysHtml}
    <h3 style="margin:18px 0 0">💰 Payments received</h3>${payHtml}
    <details style="margin-top:14px"><summary style="cursor:pointer;font-weight:700">📒 Full ledger</summary>${ledHtml}</details>`;
  document.getElementById('customerDetailModal').classList.add('show');
}
function closeCustomerDetail(){ const m = document.getElementById('customerDetailModal'); if(m) m.classList.remove('show'); }
function renderCustomersTable(){
  const body = document.getElementById('customersTableBody');
  if(!body) return;
  body.innerHTML = state.customers.map(c=>`<tr class="cust-row" onclick="openCustomerDetail('${escapeJsAttr(c.id)}')" title="Click to see everything about this customer">
    <td>${escapeHtml(c.name)}</td><td>${escapeHtml(c.mobile)}</td><td>${escapeHtml(c.address||'-')}</td><td>${fmt(c.totalPurchase)}</td><td class="danger">${fmt(c.due)}</td><td>${escapeHtml(c.lastPurchase)}</td><td class="col-points">${Math.floor(+c.points || 0)}</td>
    <td style="white-space:nowrap"><button class="link" onclick="event.stopPropagation();openEditCustomer('${escapeJsAttr(c.id)}')">Edit</button> <button class="link danger" onclick="event.stopPropagation();deleteCustomer('${escapeJsAttr(c.id)}')">Delete</button></td>
  </tr>`).join('');
  applyRowFilter('customerSearch', 'customersTableBody', true);
}
// ===== CUSTOMER NAME / PHONE =====
// A customer only needs a name OR a phone number. Customers are tracked by name inside the software, so when only a phone
// number is given, that number is used as the name (it can be renamed later and everything follows the new name).
function customerNameFrom(v){
  const nm = String((v && v.name) || '').trim();
  const ph = String((v && v.mobile) || '').trim();
  return { name: nm || ph, phone: ph, usedPhoneAsName: !nm && !!ph };
}
function openAddCustomer(){
  if(!needFeature('customers.add')) return;
  openFormModal('Add New Customer', [
    {id:'name', label:'Customer Name (or give a phone number)', value:''},
    {id:'mobile', label:'Phone Number (or give a name)', value:''},
    {id:'address', label:'Customer Address (optional)', value:''},
  ], (v)=>{
    const cn = customerNameFrom(v), nm = cn.name;
    if(!nm){ showAlertDialog('Please enter a name or a phone number — either one is enough.', {icon:'👤'}); return false; }
    if(nm.toLowerCase() === 'walk-in customer' || state.customers.some(x=>String(x.name).trim().toLowerCase() === nm.toLowerCase())){
      showAlertDialog('A customer with this name already exists. Customers are tracked by name, so please use a different name (for example add the area or phone).', {icon:'⚠️', title:'Duplicate Name'}); return false;
    }
    state.customers.push({id:uid(), name:nm, mobile:cn.phone||'-', address:v.address||'', totalPurchase:0, due:0, lastPurchase:'-', points:0});
    save(); renderCustomersTable(); renderPOSCustomers(); renderDashboard();
  });
}
// POS থেকেই জরুরি নতুন কাস্টমার যোগ — সেভ হলে সাথে সাথে সিলেক্ট হয়ে যায়
function openAddCustomerFromPOS(){
  if(!needFeature('customers.add')) return;
  openFormModal('Add New Customer', [
    {id:'name', label:'Customer Name (or give a phone number)', value:''},
    {id:'mobile', label:'Phone Number (or give a name)', value:''},
    {id:'address', label:'Customer Address (optional)', value:''},
  ], (v)=>{
    const cn = customerNameFrom(v), name = cn.name;
    if(!name){ showAlertDialog('Please enter a name or a phone number — either one is enough.', {icon:'👤'}); return false; }
    if(name.toLowerCase() === 'walk-in customer' || state.customers.some(c=>String(c.name).trim().toLowerCase()===name.toLowerCase())){ showAlertDialog('A customer with this name already exists.', {icon:'⚠️'}); return false; }
    state.customers.push({id:uid(), name, mobile:cn.phone||'-', address:v.address||'', totalPurchase:0, due:0, lastPurchase:'-', points:0});
    save(); renderCustomersTable(); renderPOSCustomers(); renderDashboard();
    const sel = document.getElementById('posCustomer');
    if(sel) sel.value = name;
    onPosCustomerChanged();   // refresh points box etc. — the sale keeps its items, discounts and payment boxes
    showToast('✅ Customer added: ' + name);
  });
}
function openEditCustomer(id){
  if(!needFeature('customers.edit')) return;
  const c = state.customers.find(x=>x.id===id);
  if(!c) return;
  openFormModal('Edit Customer', [
    {id:'name', label:'Customer Name (or give a phone number)', value:c.name},
    {id:'mobile', label:'Phone Number (or give a name)', value:c.mobile==='-'?'':c.mobile},
    {id:'address', label:'Customer Address (optional)', value:c.address||''},
  ], (v)=>{
    const cn = customerNameFrom(v), nm = cn.name;
    if(!nm){ showAlertDialog('Please enter a name or a phone number — either one is enough.', {icon:'👤'}); return false; }
    if(nm.toLowerCase() === 'walk-in customer' || state.customers.some(x=>x.id !== c.id && String(x.name).trim().toLowerCase() === nm.toLowerCase())){
      showAlertDialog('Another customer already has this name. Please use a different name.', {icon:'⚠️', title:'Duplicate Name'}); return false;
    }
    const oldName = c.name;
    c.name = nm; c.mobile = cn.phone||'-'; c.address = v.address||'';
    // customers are linked to sales / ledger / held orders by NAME, so a rename must follow everywhere or the history is lost
    if(oldName !== nm){
      (state.sales||[]).forEach(x=>{ if(x.customer === oldName) x.customer = nm; });
      (state.ledger||[]).forEach(x=>{ if(x.customer === oldName) x.customer = nm; });
      (state.heldOrders||[]).forEach(x=>{ if(x && x.customer === oldName) x.customer = nm; });
    }
    save(); renderCustomersTable(); renderPOSCustomers(); renderDashboard();
  });
}
async function deleteCustomer(id){
  if(!needFeature('customers.delete')) return;
  const dueCust = state.customers.find(x=>x.id===id);
  if(dueCust && (+dueCust.due || 0) > 0.005){ showAlertDialog(`${dueCust.name} still owes ${fmt(dueCust.due)}. Collect the due first (Due / Ledger → Receive Payment), then delete the customer — otherwise that money disappears from your accounts.`, {icon:'⚠️', title:'Customer has a due'}); return; }
  const ok = await showConfirmDialog('Delete this customer?', {danger:true, title:'Delete Customer'});
  if(!ok) return;
  state.customers = state.customers.filter(x=>x.id!==id);
  save(); renderCustomersTable(); renderPOSCustomers(); renderDashboard();
}

/* ===================== LEDGER / DUE ===================== */
function renderLedgerTable(){
  const body = document.getElementById('ledgerTableBody');
  if(!body) return;
  body.innerHTML = state.ledger.map(l=>`<tr>
    <td>${escapeHtml(l.date)}</td><td>${escapeHtml(l.customer)}</td><td>${escapeHtml(l.invoice)}</td><td>${l.debit?fmt(l.debit):'—'}</td><td>${l.credit?fmt(l.credit):'—'}</td><td class="danger">${fmt(l.balance)}</td>
  </tr>`).join('');
  const total = state.customers.reduce((a,c)=>a+c.due,0);
  setText('totalOutstanding', fmt(total));
  setText('outstandingCount', 'Across ' + state.customers.filter(c=>c.due>0).length + ' customers');
  applyRowFilter('ledgerSearch', 'ledgerTableBody', true);
}
// A collected payment is now applied to the customer's oldest unpaid invoices first, so every invoice's `due` always shows
// what is still unpaid (before, sale.due stayed at the original amount forever).
function allocateDueToInvoices(customerName, amount){
  let left = r2(amount);
  (state.sales||[]).forEach(x=>{
    if(left <= 0 || !x || x.customer !== customerName) return;
    const d = +x.due || 0;
    if(d <= 0) return;
    const take = Math.min(d, left);
    x.due = r2(d - take);
    left = r2(left - take);
  });
  return left;
}
// One-time repair of old data: payments received earlier were never applied to invoices. If a customer's invoices still
// show more due than the customer owes, the difference was already paid — apply it to the oldest invoices.
function reconcileInvoiceDues(s){
  if(!s || s._dueAllocV1 || !Array.isArray(s.sales) || !Array.isArray(s.customers)) return false;
  s._dueAllocV1 = true;
  let changed = false;
  s.customers.forEach(c=>{
    if(!c || !c.name) return;
    const mine = s.sales.filter(x=>x && x.customer === c.name && (+x.due||0) > 0);
    if(!mine.length) return;
    let excess = r2(mine.reduce((a,x)=>a+(+x.due||0), 0) - (+c.due||0));
    if(excess <= 0.004) return;
    mine.forEach(x=>{ if(excess <= 0) return; const take = Math.min(+x.due, excess); x.due = r2(x.due - take); excess = r2(excess - take); changed = true; });
  });
  return changed;
}
function openReceivePayment(prefillName){
  if(!needFeature('ledger.receive')) return;
  const dueCustomers = state.customers.filter(c=>c.due>0);
  if(!dueCustomers.length){ showAlertDialog('No customer currently has any due.', {icon:'👥'}); return; }
  openFormModal('Receive Payment', [
    {id:'customer', label:'Customer', type:'select', options: dueCustomers.map(c=>({value:c.name, label:`${c.name} (Due: ${fmt(c.due)})`})), value:(dueCustomers.some(c=>c.name===prefillName) ? prefillName : dueCustomers[0].name)},
    {id:'amount', label:'Amount Received', type:'number', value:0},
  ], (v)=>{
    const cust = state.customers.find(c=>c.name===v.customer);
    const amt = r2(+v.amount || 0);
    if(amt<=0){ showAlertDialog('Please enter a valid amount.'); return false; }
    if(!cust) return false;
    // [ফিক্স #6] বাকির চেয়ে বেশি টাকা নেওয়া যাবে না — নইলে বাড়তি টাকা হিসাব থেকে হারিয়ে গিয়ে ক্যাশ মিলবে না
    if(amt > cust.due){
      showAlertDialog(`এই গ্রাহকের মোট বাকি ${fmt(cust.due)}। এর বেশি (${fmt(amt)}) গ্রহণ করা যাবে না। সঠিক পরিমাণ লিখুন।`, {icon:'⚠️', title:'Amount Too High'});
      return false;
    }
    cust.due = r2(Math.max(0, cust.due - amt));
    allocateDueToInvoices(cust.name, amt);
    state.ledger.push({date: todayStr(), customer: cust.name, invoice:'Payment', debit:0, credit:amt, balance:cust.due});
    state.cash.push({time: nowTime(), date: todayStr(), desc:'Due Collection · '+cust.name, type:'in', amount:amt});
    save(); renderLedgerTable(); renderCustomersTable(); renderCashTable(); renderDashboard();
    openDueReceipt(cust.name, amt, cust.due);
  });
}

/* ===================== CASH FLOW ===================== */
// The Cash Flow screen always read an "Opening Cash" entry, but nothing could create it (so it was always ৳0).
// Only the shop owner can set it; setting it again replaces the old opening entry.
function openSetOpeningCash(){
  if(!needFeature('cash.opening')) return;
  if(isImpersonating){ showAlertDialog('Not available in shop-view mode.', {icon:'🚫'}); return; }
  if(currentRole !== 'Admin'){ showAlertDialog('Only the shop owner can set the opening cash.', {icon:'🚫'}); return; }
  const cur = state.cash.filter(c=>c.desc==='Opening Cash').reduce((a,c)=>a+(+c.amount||0),0);
  openFormModal('Set Opening Cash', [
    {id:'amount', label:'Opening cash balance (৳) — money already in the drawer / accounts when you start using this software', type:'number', value:cur}
  ], (v)=>{
    const amt = r2(parseFloat(v.amount));
    if(!isFinite(amt) || amt < 0){ showAlertDialog('Please enter 0 or a positive amount.'); return false; }
    state.cash = state.cash.filter(c=>c.desc !== 'Opening Cash');
    if(amt > 0) state.cash.push({id: uid(), time: nowTime(), date: todayStr(), desc:'Opening Cash', type:'in', amount: amt});
    logRegularAction('Opening Cash Set', 'Amount: ' + amt);
    save(); renderCashTable(); renderDashboard();
  });
}
function renderCashTable(){
  const body = document.getElementById('cashTableBody');
  if(!body) return;
  const opening = state.cash.filter(c=>c.desc==='Opening Cash').reduce((a,c)=>a+c.amount,0);
  const cashIn = state.cash.filter(c=>c.type==='in' && c.desc!=='Opening Cash').reduce((a,c)=>a+c.amount,0);
  const cashOut = state.cash.filter(c=>c.type==='out').reduce((a,c)=>a+c.amount,0);
  setText('statOpeningCash', fmt(opening));
  setText('statCashIn', fmt(cashIn));
  setText('statCashOut', fmt(cashOut));
  setText('statClosingCash', fmt(opening+cashIn-cashOut));
  body.innerHTML = state.cash.slice().reverse().map(c=>`<tr>
    <td>${escapeHtml(c.time)}</td><td>${escapeHtml(c.desc)}</td><td>${c.type==='in'?(c.category==='Purchase Return'?'Supplier Refund':'Cash In'):(c.category==='Purchase'?'Purchase':(c.category==='Supplier Payment'?'Supplier Payment':(c.category==='Return Refund'?'Refund':'Expense')))}</td><td class="${c.type==='out'?'danger':''}">${c.type==='in'?'+':'−'}${fmt(c.amount)}</td>
  </tr>`).join('');
}
/* ===================== SUPPLIERS ===================== */
function renderSuppliersTable(){
  const body = document.getElementById('suppliersTableBody');
  if(!body) return;
  ensureMetaLists();
  const totalDue = r2(state.suppliers.reduce((a,x)=>a+(+x.due||0), 0));
  const tdEl = document.getElementById('suppliersTotalDue');
  if(tdEl) tdEl.textContent = totalDue > 0 ? '— total payable ' + fmt(totalDue) : '';
  body.innerHTML = state.suppliers.length ? state.suppliers.map(s=>`<tr>
    <td>${escapeHtml(s.name)}</td><td>${escapeHtml(s.phone||'-')}</td><td>${escapeHtml(s.address||'-')}</td>
    <td class="${(+s.due||0) > 0 ? 'danger' : ''}">${fmt(+s.due||0)}</td>
    <td style="white-space:nowrap">${(+s.due||0) > 0 ? `<button class="link" onclick="openPaySupplier('${escapeJsAttr(s.id)}')">💸 Pay</button> ` : ''}<button class="link" onclick="openEditSupplier('${escapeJsAttr(s.id)}')">Edit</button> <button class="link danger" onclick="deleteSupplier('${escapeJsAttr(s.id)}')">Delete</button></td>
  </tr>`).join('') : `<tr><td colspan="5" class="sub" style="text-align:center;padding:16px 0">No suppliers added yet. Click "+ Add Supplier" to add one.</td></tr>`;
  applyRowFilter('supplierSearch', 'suppliersTableBody', true);
}
function supplierOptionsHTML(){
  ensureMetaLists();
  let html = `<option value="">-- No Supplier (optional) --</option>`;
  html += state.suppliers.map(s=>`<option value="${s.id}">${escapeHtml(s.phone?`${s.name} (${s.phone})`:s.name)}</option>`).join('');
  return html;
}
async function quickAddSupplierInline(selectElId){
  const name = await showPromptDialog('Supplier name:', '', {icon:'🚚', title:'Add New Supplier'});
  if(!name || !name.trim()) return;
  const phone = await showPromptDialog('Phone number (optional):', '', {icon:'📞', title:'Add New Supplier'});
  const address = await showPromptDialog('Address (optional):', '', {icon:'📍', title:'Add New Supplier'});
  ensureMetaLists();
  const supplier = {id:uid(), name:name.trim(), phone:(phone||'').trim(), address:(address||'').trim()};
  state.suppliers.push(supplier);
  save(); renderSuppliersTable();
  const sel = document.getElementById(selectElId);
  if(sel){
    sel.innerHTML = supplierOptionsHTML();
    sel.value = supplier.id;
  }
}
function openAddSupplier(){
  if(!needFeature('purchases.supplier')) return;
  openFormModal('Add New Supplier', [
    {id:'name', label:'Supplier Name', value:''},
    {id:'phone', label:'Phone Number', value:''},
    {id:'address', label:'Supplier Address', value:''},
  ], (v)=>{
    if(!v.name.trim()){ showAlertDialog('Please enter the supplier name.'); return false; }
    state.suppliers.push({id:uid(), name:v.name, phone:v.phone||'', address:v.address||''});
    save(); renderSuppliersTable();
  });
}
function openEditSupplier(id){
  if(!needFeature('purchases.supplier')) return;
  const s = state.suppliers.find(x=>x.id===id);
  if(!s) return;
  openFormModal('Edit Supplier', [
    {id:'name', label:'Supplier Name', value:s.name},
    {id:'phone', label:'Phone Number', value:s.phone||''},
    {id:'address', label:'Supplier Address', value:s.address||''},
  ], (v)=>{
    if(!v.name.trim()){ showAlertDialog('Please enter the supplier name.'); return false; }
    const nm = v.name.trim();
    const oldName = s.name;
    s.name = nm; s.phone = v.phone||''; s.address = v.address||'';
    if(oldName !== nm){   // purchases and purchase returns keep the supplier name as text, so follow the rename
      state.purchases.forEach(x=>{ if(x.supplierId === s.id) x.supplier = nm; });
      state.purchaseReturns.forEach(x=>{ if(x.supplier === oldName) x.supplier = nm; });
    }
    save(); renderSuppliersTable(); renderPurchasesTable(); renderPurchaseReturnsTable();
  });
}
async function deleteSupplier(id){
  if(!needFeature('purchases.supplier')) return;
  const sup = state.suppliers.find(x=>x.id===id);
  if(sup && (+sup.due||0) > 0){
    showAlertDialog(`You still owe ${fmt(sup.due)} to this supplier. Pay the due first (💸 Pay), then delete.`, {icon:'⚠️', title:'Supplier Has Due'});
    return;
  }
  const ok = await showConfirmDialog('Delete this supplier?', {danger:true, title:'Delete Supplier'});
  if(!ok) return;
  state.suppliers = state.suppliers.filter(x=>x.id!==id);
  save(); renderSuppliersTable();
}

// ===== PURCHASE COST (costing) =====
// 'average' = the product's cost becomes the weighted average of the stock you already had and the new purchase
//             (e.g. 10 pcs @60 + 10 pcs @80  ->  20 pcs @70). Profit stays correct when supplier prices change.
// 'last'    = the product's cost simply becomes the price of the latest purchase.
// To switch, change the word below.
let COSTING_METHOD = 'average';
function nextPurchaseCost(stockBefore, oldCost, qty, unitCost){
  stockBefore = Math.max(0, +stockBefore || 0); oldCost = +oldCost || 0;
  if(COSTING_METHOD === 'last' || stockBefore <= 0 || qty <= 0) return r2(unitCost);
  return r2((stockBefore * oldCost + qty * unitCost) / (stockBefore + qty));
}
function setProductCostByKey(key, newCost){
  const idx = key.indexOf('::');
  const prod = state.products.find(x=>x.id === (idx === -1 ? key : key.slice(0, idx)));
  if(!prod) return;
  if(idx !== -1){ const v = (prod.variations||[]).find(x=>x.id === key.slice(idx + 2)); if(v) v.purchase = newCost; }
  else prod.purchase = newCost;
}
function puProductChanged(){
  const sel = document.getElementById('pu_product'), cost = document.getElementById('pu_cost');
  if(!sel || !cost) return;
  const p = findSellable(sel.value);
  cost.value = p ? r2(p.purchase) : '';
  puUpdateTotalHint();
}
function puUpdateTotalHint(){
  const el = document.getElementById('pu_totalHint'); if(!el) return;
  const q = +document.getElementById('pu_qty').value || 0;
  const c = parseFloat(document.getElementById('pu_cost').value);
  el.textContent = (q > 0 && isFinite(c)) ? 'Purchase total: ' + fmt(r2(q * c)) : '';
}

// Money paid to a supplier is applied to that supplier's oldest unpaid purchases first.
function allocateSupplierPayment(supplierId, amount){
  let left = r2(amount);
  state.purchases.forEach(p=>{
    if(left <= 0 || !p || p.supplierId !== supplierId) return;
    const d = +p.due || 0;
    if(d <= 0) return;
    const take = Math.min(d, left);
    p.due = r2(d - take); p.paid = r2((+p.paid||0) + take);
    left = r2(left - take);
    if(p.due <= 0 && p.items > 0 && p.status !== 'Returned') p.status = 'Received';
  });
}
function openPaySupplier(id){
  if(!needFeature('purchases.credit')) return;
  if(isImpersonating){ showAlertDialog('Not available in shop-view mode.', {icon:'🚫'}); return; }
  const sup = state.suppliers.find(x=>x.id===id);
  if(!sup) return;
  const due = r2(+sup.due||0);
  if(due <= 0){ showAlertDialog('Nothing is due to this supplier.', {icon:'ℹ️'}); return; }
  openFormModal(`Pay Supplier: ${sup.name} (due ${fmt(due)})`, [
    {id:'amount', label:'Amount to pay (৳)', type:'number', value: due},
    {id:'method', label:'Paid from', type:'select', value: PAYMENT_METHODS[0] ? PAYMENT_METHODS[0].key : '', options: PAYMENT_METHODS.map(m=>({value:m.key, label:m.label}))}
  ], (v)=>{
    const amt = r2(parseFloat(v.amount));
    const cur = state.suppliers.find(x=>x.id===id);
    if(!cur) return true;
    if(!isFinite(amt) || amt <= 0){ showAlertDialog('Please enter an amount greater than 0.'); return false; }
    if(amt > r2(+cur.due||0)){ showAlertDialog(`You owe only ${fmt(cur.due)} to this supplier.`); return false; }
    const pm = PAYMENT_METHODS.find(m=>m.key===v.method) || PAYMENT_METHODS[0];
    cur.due = r2(Math.max(0, (+cur.due||0) - amt));
    allocateSupplierPayment(cur.id, amt);
    state.cash.push({id: uid(), time: nowTime(), date: todayStr(), category:'Supplier Payment',
      desc:'Supplier Payment · ' + cur.name + ' (' + (pm ? pm.label : 'Cash') + ')', type:'out', amount: amt});
    logRegularAction('Supplier Payment', cur.name + ' — ' + amt);
    save(); renderSuppliersTable(); renderPurchasesTable(); renderCashTable(); renderDashboard();
  });
}

let _pendingPurchaseRestore = null;
function populatePurchaseFormModal(preserve){
  ensureMetaLists();
  const items = getSellableItems();
  const supplierSel = document.getElementById('pu_supplier');
  supplierSel.innerHTML = supplierOptionsHTML();
  const productSel = document.getElementById('pu_product');
  productSel.innerHTML = items.length
    ? items.map(p=>`<option value="${p.key}">${escapeHtml(p.variationValue?`${p.name} (${p.variationValue})`:p.name)}</option>`).join('')
    : `<option value="">-- No products yet, click ＋ to add one --</option>`;
  const paySel = document.getElementById('pu_paymentMethod');
  paySel.innerHTML = PAYMENT_METHODS.map(m=>`<option value="${escapeHtml(m.key)}">${escapeHtml(m.icon)} ${escapeHtml(m.label)}</option>`).join('');
  // [ফিক্স #11] খালি রাখলে সেভের সময় atomic counter থেকে অটো নম্বর (P-0001...) বসবে
  const puInv = document.getElementById('pu_invoice');
  puInv.value = '';
  puInv.placeholder = 'Auto (P-0001, P-0002 ...) — খালি রাখুন বা নিজের নম্বর লিখুন';
  document.getElementById('pu_qty').value = 1;
  const _puPaid = document.getElementById('pu_paid'); if(_puPaid) _puPaid.value = '';
  if(preserve){
    if(preserve.supplier) supplierSel.value = preserve.supplier;
    if(preserve.invoice) document.getElementById('pu_invoice').value = preserve.invoice;
    if(preserve.qty) document.getElementById('pu_qty').value = preserve.qty;
    if(preserve.paymentMethod) paySel.value = preserve.paymentMethod;
    if(preserve.selectProductKey) productSel.value = preserve.selectProductKey;
  }
  puProductChanged();
}
function openNewPurchase(){
  if(!needFeature('purchases.new')) return;
  populatePurchaseFormModal();
  document.getElementById('purchaseFormModal').classList.add('show');
}
function closePurchaseFormModal(){
  document.getElementById('purchaseFormModal').classList.remove('show');
  _pendingPurchaseRestore = null;
}
function openAddProductFromPurchase(){
  _pendingPurchaseRestore = {
    supplier: document.getElementById('pu_supplier').value,
    invoice: document.getElementById('pu_invoice').value,
    qty: document.getElementById('pu_qty').value,
    paymentMethod: document.getElementById('pu_paymentMethod').value,
  };
  document.getElementById('purchaseFormModal').classList.remove('show');
  openAddProduct();
}
let _savingPurchase = false;
async function savePurchaseForm(){
  if(_savingPurchase) return;
  const supplierId = document.getElementById('pu_supplier').value;
  let invoice = document.getElementById('pu_invoice').value.trim();
  const productKey = document.getElementById('pu_product').value;
  const qty = +document.getElementById('pu_qty').value || 0;
  const paymentKey = document.getElementById('pu_paymentMethod').value;
  const p = findSellable(productKey);
  if(!p){ showAlertDialog('Please select a product (or add a new one with ＋).'); return; }
  if(qty<=0){ showAlertDialog('Please enter a valid quantity.'); return; }
  const supplier = supplierId ? state.suppliers.find(s=>s.id===supplierId) : null;
  const paymentMethod = PAYMENT_METHODS.find(m=>m.key===paymentKey) || PAYMENT_METHODS[0];
  const costRaw = (document.getElementById('pu_cost') ? document.getElementById('pu_cost').value : '').toString().trim();
  const unitCost = costRaw === '' ? r2(p.purchase) : r2(parseFloat(costRaw));
  if(!isFinite(unitCost) || unitCost < 0){ showAlertDialog('Please enter a valid unit cost (0 or more).'); return; }
  const total = r2(qty * unitCost);
  // Paid now: empty = paid in full (same as before). Less than total = the rest is owed to the supplier.
  const paidRaw = (document.getElementById('pu_paid') ? document.getElementById('pu_paid').value : '').toString().trim();
  const paidNow = paidRaw === '' ? total : r2(parseFloat(paidRaw));
  if(!isFinite(paidNow) || paidNow < 0){ showAlertDialog('Please enter a valid "Paid now" amount (0 or more).'); return; }
  if(paidNow > total){ showAlertDialog(`"Paid now" (${fmt(paidNow)}) cannot be more than the purchase total (${fmt(total)}).`); return; }
  const dueNow = r2(total - paidNow);
  if(dueNow > 0 && !supplier){ showAlertDialog('To buy on credit (pay less than the total) please select the supplier, so the due can be tracked.', {icon:'⚠️'}); return; }
  _savingPurchase = true; // সেভ শেষ না হওয়া পর্যন্ত লক — ডাবল-ক্লিকে ডাবল Purchase ঠেকাতে
  try{
    if(invoice){
      // নিজে নম্বর দিলে ডুপ্লিকেট কি না চেক
      if(state.purchases.some(x=>String(x.invoice).toLowerCase()===invoice.toLowerCase())){
        showAlertDialog(`"${invoice}" নম্বরের একটি Purchase আগেই আছে। অন্য নম্বর দিন, অথবা ঘরটি খালি রেখে অটো নম্বর নিন।`, {icon:'⚠️'});
        return;
      }
    } else {
      try{
        if(navigator.onLine === false || _netDown) throw Object.assign(new Error('offline'), {code:'unavailable'});
        const n = await withTimeout(window.Firebase.getNextPurchaseNumber(currentShopId), 8000);
        invoice = 'P-' + String(n).padStart(4, '0');
        state.purchaseCounter = n + 1;
      }catch(e){
        if(isNetworkError(e)){
          // offline: continue the numbering on this device (it is merged by the "highest counter wins" rule when uploaded)
          let n = Math.max(1, +state.purchaseCounter || 1);
          while(state.purchases.some(p => p.invoice === 'P-' + String(n).padStart(4, '0'))) n++;
          invoice = 'P-' + String(n).padStart(4, '0');
          state.purchaseCounter = n + 1;
        } else {
          console.error(e);
          showAlertDialog('Purchase নম্বর তৈরি করা যায়নি। আবার চেষ্টা করুন।', {icon:'⚠️'});
          return;
        }
      }
    }
    // new product cost (weighted average by default) — computed from the stock BEFORE this purchase is added
    setProductCostByKey(p.key, nextPurchaseCost(p.stock, p.purchase, qty, unitCost));
    adjustStock(p.key, qty);
    const productName = p.variationValue ? `${p.name} (${p.variationValue})` : p.name;
    state.purchases.push({
      id:uid(), date: todayStr(), supplier: supplier ? supplier.name : 'No Supplier', supplierId: supplier ? supplier.id : '',
      invoice, productId:p.key, productName, items:qty, unitCost, total, paid: paidNow, due: dueNow,
      status: dueNow > 0 ? (paidNow > 0 ? 'Partial' : 'Due') : 'Received', paymentMethod: paymentMethod.key
    });
    if(dueNow > 0 && supplier) supplier.due = r2((+supplier.due||0) + dueNow);
    // [ফিক্স #7] date + category যোগ — এখন Expense Ledger-এ দেখা যাবে
    if(paidNow > 0) state.cash.push({time: nowTime(), date: todayStr(), category: 'Purchase', desc:'Purchase '+invoice+' ('+paymentMethod.label+')', type:'out', amount: paidNow});
    renderSuppliersTable(); renderPurchasesTable(); renderProductsTable(); renderPOSGrid(); renderDashboard(); renderCashTable();
    closePurchaseFormModal();

    // [ফিক্স #2.4] সেভের ফলাফল দেখা — ফেল হলে একবার নিজে থেকে আবার চেষ্টা, তারপরও ফেল হলে স্পষ্ট সতর্কতা
    let res = await save();
    // Offline / upload failed: the purchase is already stored on this device and uploads by itself, so there is nothing to
    // warn about. Only if even the device could not store it (very rare) the cashier is warned.
    if(res && !res.ok && !res.skipped && !res.offline){
      await new Promise(r=>setTimeout(r, 1500));
      res = await save();
    }
    if(res && !res.ok && !res.skipped && !_localOK){
      showAlertDialog(`Purchase ${invoice} এখনো সার্ভারে সেভ হয়নি।\n\nইন্টারনেট ঠিক হলে পরের যেকোনো সেভের সাথে এটি নিজে থেকে সেভ হবে। কিন্তু তার আগে এই পেজ বন্ধ বা রিফ্রেশ করলে এই Purchase হারিয়ে যাবে এবং Purchase নম্বরে ফাঁক (gap) থেকে যাবে।\n\nনেট ঠিক হলে যেকোনো একটা কাজ করে সেভ নিশ্চিত করুন।`, {icon:'⚠️', title:'সেভ সম্পূর্ণ হয়নি'});
    }
  } finally { _savingPurchase = false; }
}

/* ===================== PURCHASES ===================== */
function renderPurchasesTable(){
  const body = document.getElementById('purchasesTableBody');
  if(!body) return;
  body.innerHTML = state.purchases.slice().reverse().map(p=>{
    const pm = PAYMENT_METHODS.find(m=>m.key===p.paymentMethod);
    const paymentLabel = pm ? `${escapeHtml(pm.icon)} ${escapeHtml(pm.label)}` : '-';
    return `<tr>
    <td>${escapeHtml(p.date)}</td><td>${escapeHtml(p.supplier)}</td><td>${escapeHtml(p.invoice)}</td><td>${p.items}</td><td>${fmt(p.total)}</td><td>${fmt(p.paid !== undefined ? p.paid : p.total)}</td><td class="${(+p.due||0) > 0 ? 'danger' : ''}">${fmt(+p.due||0)}</td><td>${paymentLabel}</td><td><span class="pill">${escapeHtml(p.status)}</span></td>
    <td>${p.id && p.items>0 ? `<button class="link danger" onclick="processPurchaseReturn('${p.id}')">↩ Return</button>` : '—'}</td>
  </tr>`;
  }).join('');
  applyRowFilter('purchaseSearch', 'purchasesTableBody', true);
}

function renderPurchaseReturnsTable(){
  const body = document.getElementById('purchaseReturnsTableBody');
  if(!body) return;
  body.innerHTML = state.purchaseReturns.length ? state.purchaseReturns.slice().reverse().map(r=>`<tr>
    <td>${escapeHtml(r.date)}</td><td>${escapeHtml(r.purchaseInvoice)}</td><td>${escapeHtml(r.supplier)}</td><td>${escapeHtml(r.product)}</td><td>${r.qty}</td><td>${fmt(r.amount)}</td>
  </tr>`).join('') : `<tr><td colspan="6" class="sub" style="text-align:center;padding:20px 0">No purchase returns yet</td></tr>`;
}
async function processPurchaseReturn(id){
  if(!needFeature('purchases.return')) return;
  const pur = state.purchases.find(x=>x.id===id);
  if(!pur) return;
  const product = findSellable(pur.productId);
  const maxQty = product ? Math.min(pur.items, product.stock) : pur.items;
  if(maxQty<=0){ showAlertDialog('Not enough stock available, so return is not possible.', {icon:'📦'}); return; }
  const qtyStr = await showPromptDialog(`How many "${pur.productName}" do you want to return to the supplier?`, maxQty, {icon:'↩️', title:'Purchase Return', type:'number', min:0, max:maxQty, hint:`You can return up to ${maxQty} pcs`, okLabel:'Confirm Return'});
  if(qtyStr===null) return;
  const qty = Math.min(maxQty, Math.max(0, parseInt(qtyStr)||0));
  if(qty<=0) return;
  const unitPrice = pur.items ? pur.total/pur.items : (product ? product.purchase : 0);
  // exact amount (paisa kept); a full return gives back exactly what is left of the purchase, so no rounding residue stays behind
  const amount = (qty === pur.items) ? r2(pur.total) : r2(qty*unitPrice);
  const pm = PAYMENT_METHODS.find(x=>x.key===pur.paymentMethod);
  const pmLabel = pm ? pm.label : (pur.paymentMethod || 'Cash');
  // If you still owe the supplier for this purchase, the returned goods first reduce that debt; only the rest can be refunded in cash.
  const dueCut = r2(Math.min(+pur.due || 0, amount));
  const cashBack = r2(amount - dueCut);
  const refundNow = cashBack > 0 ? await showConfirmDialog(
    `Return ${qty} pcs to the supplier — value ${fmt(amount)}.` + (dueCut > 0 ? `\n${fmt(dueCut)} of it reduces what you still owe this supplier.` : '') + `\n\nDid the supplier give back ${fmt(cashBack)} now (${pmLabel})? Choose "No" if it is a credit note / will be settled later — then no cash entry is made.`,
    {icon:'💰', title:'Supplier Refund', okLabel:'Yes, money received', cancelLabel:'No, not now'}) : false;
  if(dueCut > 0){
    pur.due = r2(Math.max(0, (+pur.due||0) - dueCut));
    const sup = state.suppliers.find(x=>x.id === pur.supplierId);
    if(sup) sup.due = r2(Math.max(0, (+sup.due||0) - dueCut));
    if(pur.due <= 0 && pur.items - qty > 0) pur.status = 'Received';   // nothing is owed on what is left of this purchase any more
  }
  if(product) adjustStock(pur.productId, -qty);
  state.purchaseReturns.push({date: todayStr(), purchaseInvoice:pur.invoice, supplier:pur.supplier, product:pur.productName, qty, amount, refunded: !!refundNow});
  pur.items -= qty;
  pur.total = r2(Math.max(0, pur.total - amount));
  if(pur.items<=0) pur.status = 'Returned';
  if(refundNow){
    state.cash.push({time: nowTime(), date: todayStr(), category:'Purchase Return', desc:'Purchase Return ' + pur.invoice + ' (' + pmLabel + ')', type:'in', amount: cashBack});
  }
  save();
  renderSuppliersTable(); renderPurchasesTable(); renderPurchaseReturnsTable(); renderProductsTable(); renderPOSGrid(); renderDashboard(); renderCashTable();
  showAlertDialog('Purchase return completed. Stock has been adjusted.' + (refundNow ? ' The refund (' + fmt(cashBack) + ') was added to the cash book.' : '') + (dueCut > 0 ? ' Supplier due reduced by ' + fmt(dueCut) + '.' : ''), {icon:'✅'});
}

/* ===================== SALES RETURN ===================== */
function renderReturnsTable(){
  const body = document.getElementById('returnsTableBody');
  if(!body) return;
  body.innerHTML = state.returns.length ? state.returns.slice().reverse().map(r=>`<tr>
    <td>${escapeHtml(r.date)}</td><td>${escapeHtml(r.invoice)}</td><td>${escapeHtml(r.product)}</td><td>${r.qty}</td><td>${fmt(r.amount)}</td>
  </tr>`).join('') : `<tr><td colspan="5" class="sub" style="text-align:center;padding:20px 0">No returns yet</td></tr>`;
}
function focusReturnSearch(){
  const el = document.getElementById('returnInvoiceSearch');
  if(el) el.focus();
}
function searchReturnInvoice(){
  const q = document.getElementById('returnInvoiceSearch').value.trim();
  const result = document.getElementById('returnResult');
  if(!q){ result.innerHTML = ''; return; }
  // [ফিক্স #4] Prefix-aware সার্চ: "100", "INV-100", "#100", "inv-100" — সবই কাজ করবে
  const qn = q.replace(/^#/, '').trim().toLowerCase();
  const prefix = String(state.settings.invoicePrefix || '').toLowerCase();
  const norm = s => String(s.invoice).toLowerCase();
  let sale = state.sales.find(s=>norm(s)===qn)
          || state.sales.find(s=>norm(s)===prefix+qn)
          || state.sales.find(s=>norm(s)==='#'+qn)
          || state.sales.find(s=>norm(s).replace(/^#/,'')===qn);
  if(!sale){
    // সরাসরি মিল না পেলে আংশিক মিল দেখানো
    const partial = state.sales.filter(s=>norm(s).includes(qn)).slice(-8).reverse();
    if(partial.length === 1){ sale = partial[0]; }
    else if(partial.length > 1){
      result.innerHTML = `<div class="panel" style="margin-top:12px;padding:15px"><div class="sub" style="margin-bottom:8px">একাধিক ইনভয়েস পাওয়া গেছে — একটি বেছে নিন:</div>${partial.map(s=>`<div class="row"><b>${escapeHtml(s.invoice)} · ${escapeHtml(s.customer)}</b><button class="btn soft" onclick="document.getElementById('returnInvoiceSearch').value='${escapeJsAttr(s.invoice)}';searchReturnInvoice()">Open</button></div>`).join('')}</div>`;
      return;
    }
  }
  if(!sale){
    result.innerHTML = `<p class="sub" style="margin-top:10px">${escapeHtml(q)} — No invoice found.</p>`;
    return;
  }
  result.innerHTML = `<div class="panel" style="margin-top:12px;padding:15px">
    <b>${escapeHtml(sale.invoice)} · ${escapeHtml(sale.customer)}</b>
    <div class="sub" style="margin-bottom:10px">${escapeHtml(sale.date)} · ${escapeHtml(sale.time)}</div>
    ${sale.items.map((it,i)=>`<div class="row">
      <div>
        <b>${escapeHtml(it.name)}</b>
        <div class="sub">${fmt(it.price)} × ${it.qty}</div>
      </div>
      <button class="btn soft" onclick="processReturn('${escapeJsAttr(sale.invoice)}', ${i})">↩ Return this</button>
    </div>`).join('')}
  </div>`;
}
async function processReturn(invoice, itemIndex){
  const sale = state.sales.find(s=>s.invoice===invoice);
  if(!sale) return;
  const item = sale.items[itemIndex];
  if(!item) return;
  const qtyStr = await showPromptDialog(`How many pcs of "${item.name}" to return?`, item.qty, {icon:'↩️', title:'Sales Return', type:'number', min:0, max:item.qty, hint:`You can return up to ${item.qty} pcs`, okLabel:'Confirm Return'});
  if(qtyStr===null) return;
  const qty = Math.min(item.qty, Math.max(0, parseInt(qtyStr)||0));
  if(qty<=0) return;

  // স্টক ফেরত
  // [ফিক্স #10] ID দিয়েই স্টক ফেরত; পণ্য ডিলিট হয়ে গেলে নামের মিল ধরে অন্য পণ্যের স্টক বাড়ানো হবে না
  let stockRestored = false;
  if(item.id){ stockRestored = adjustStock(item.id, qty); }
  else {
    // শুধু খুব পুরনো সেল (ID নেই) — তখনও কেবল যদি ঐ নামে ঠিক একটাই সাধারণ পণ্য থাকে
    const sameName = state.products.filter(p=>p.name===item.name && p.productType!=='variable');
    if(sameName.length === 1){ sameName[0].stock = (+sameName[0].stock||0) + qty; stockRestored = true; }
  }
  if(!stockRestored){
    showToast('⚠️ এই পণ্যটি ডিলিট করা হয়েছে, তাই স্টক আপডেট হয়নি (টাকার হিসাব ঠিকই আপডেট হবে)।', 'warning');
  }

  // [সংশোধিত] প্রোপোরশনাল হিসাব — লিস্ট প্রাইসের ভিত্তিতে ফ্র্যাকশন বের করা হচ্ছে,
  // তারপর সেই ফ্র্যাকশন ডিসকাউন্ট, VAT, total, due — সবকিছুতে সমানভাবে প্রয়োগ হবে
  // item.disc হলো পুরো লাইনের মোট ডিসকাউন্ট (per-unit নয়) — তাই ফেরত qty অনুযায়ী আনুপাতিক অংশ বাদ যাবে
  const lineDiscShare = r2(Math.min(item.disc || 0, (item.disc || 0) * qty / item.qty));
  const listAmount = r2(Math.max(0, qty * item.price - lineDiscShare));       // নেট (per-item disc সহ)
  const baseSubtotal = (sale.subtotal && sale.subtotal > 0)
    ? sale.subtotal
    : (sale.total || listAmount);                                         // বিলের সাবটোটাল (fallback)
  const fraction = Math.min(1, listAmount / baseSubtotal);                // এই আইটেম বিলের কত অংশ

  // বিলের মূল অবস্থা (রিটার্নের আগে)
  const origSubtotal = sale.subtotal || 0;
  const origDiscount = sale.discount || 0;
  const origVat      = sale.vat || 0;
  const origTotal    = sale.total || 0;
  const origDue      = sale.due || 0;

  // [ফিক্স #8] একটাই rounding নীতি: আলাদা আলাদা round না করে subtotal/discount/vat round করা হয়,
  // total = subtotal − discount + vat হিসেবে বের হয় (তাই কখনো মিসম্যাচ হয় না)।
  // পুরো বিলের শেষ আইটেমটা ফেরত দিলে হুবহু বাকি সবটুকু বাদ যায় (total ঠিক ০ হয়)।
  const isFinalReturn = (qty === item.qty && sale.items.length === 1);
  let subtotalReduction, discountReduction, vatReduction, totalReduction, dueReduction;
  if(isFinalReturn){
    subtotalReduction = origSubtotal; discountReduction = origDiscount; vatReduction = origVat;
    totalReduction = origTotal; dueReduction = origDue;
  } else {
    subtotalReduction = Math.min(origSubtotal, r2(origSubtotal * fraction));
    discountReduction = Math.min(origDiscount, r2(origDiscount * fraction));
    vatReduction      = Math.min(origVat,      r2(origVat      * fraction));
    totalReduction    = Math.min(origTotal, Math.max(0, r2(subtotalReduction - discountReduction + vatReduction))); // গ্রাহক আসলে যা দিয়েছিল
    dueReduction      = Math.min(totalReduction, r2(origDue * fraction));                                           // তার মধ্যে বাকির অংশ
  }
  const paidReduction = Math.max(0, r2(totalReduction - dueReduction));   // নগদে ফেরতযোগ্য

  // রিটার্ন রেকর্ড — amount এখন "গ্রাহক যা পাবে" (ডিসকাউন্ট ও VAT সমন্বিত)
  if(!sale.orig){
    sale.orig = { subtotal: sale.subtotal || 0, discount: sale.discount || 0, vat: sale.vat || 0, vatPercent: sale.vatPercent || 0,
                  total: sale.total || 0, items: (sale.items || []).map(i => Object.assign({}, i)) };
  }
  state.returns.push({
    id: uid(), v: 2,
    date: todayStr(),
    invoice,
    product: item.name,
    itemId: item.id || '',
    qty,
    amount: totalReduction,
    vat: vatReduction,
    discount: r2(discountReduction + lineDiscShare),
    cost: r2(itemUnitCostOf(item) * qty)
  });

  // কাস্টমারের totalPurchase ও due কমানো (প্রোপোরশনাল)
  if(sale.customer && sale.customer !== 'Walk-in Customer'){
    const cust = state.customers.find(c=>c.name===sale.customer);
    if(cust){
      cust.totalPurchase = r2(Math.max(0, (cust.totalPurchase||0) - totalReduction));
      const _ptsBack = Math.max(0, Math.floor(origTotal/100) - Math.floor(Math.max(0, origTotal - totalReduction)/100));
      cust.points = Math.max(0, (+cust.points||0) - _ptsBack);
      // points the customer used on this bill come back in proportion to what is returned (the refund is smaller by the same amount)
      const _usedPts = +sale.pointsUsed || 0;
      if(_usedPts > 0){
        const _giveBack = isFinalReturn ? _usedPts : Math.min(_usedPts, Math.floor(_usedPts * fraction));
        if(_giveBack > 0){
          cust.points = (+cust.points||0) + _giveBack;
          sale.pointsUsed = _usedPts - _giveBack;
          sale.pointsDiscount = r2(Math.max(0, (+sale.pointsDiscount||0) - _giveBack * (+sale.pointValue||1)));
        }
      }
      if(dueReduction > 0){
        cust.due = r2(Math.max(0, (cust.due||0) - dueReduction));
        state.ledger.push({
          date: todayStr(),
          customer: sale.customer,
          invoice: invoice + ' (Return)',
          debit: 0,
          credit: dueReduction,
          balance: cust.due
        });
      }
    }
  }

  // পরিশোধিত অংশ থেকে রিফান্ড — paidReduction-কে বর্তমান paid মেথডগুলোর অনুপাতে ভাগ করা
  if(paidReduction > 0){
    if(!sale.paid) sale.paid = {cash: sale.paidCash||0, bkash: sale.paidBkash||0};
    const paidTotalNow = Object.values(sale.paid).reduce((a,b)=>a+(+b||0), 0);
    if(paidTotalNow > 0){
      // শেষ পেমেন্ট মেথড বাকি সবটুকু পায় — তাই rounding-এর কারণে ১-২ টাকা কম/বেশি রিফান্ড হয় না
      const payKeys = Object.keys(sale.paid).filter(m => (sale.paid[m] || 0) > 0);
      let refundLeft = paidReduction;
      payKeys.forEach((m, idxM) => {
        const share = (sale.paid[m] || 0) / paidTotalNow;
        const wanted = (idxM === payKeys.length - 1) ? refundLeft : r2(paidReduction * share);
        const refundAmt = Math.max(0, Math.min(sale.paid[m] || 0, wanted, refundLeft));
        refundLeft = r2(refundLeft - refundAmt);
        if(refundAmt > 0){
          const pm = PAYMENT_METHODS.find(x=>x.key===m);
          state.cash.push({
            time: nowTime(),
            date: todayStr(),            // [ফিক্স #7] তারিখ ছাড়া এন্ট্রি Expense Ledger-এ আসত না
            category: 'Return Refund',
            desc: 'Return Refund ' + invoice + ' (' + (pm ? pm.label : m) + ')',
            type: 'out',
            amount: refundAmt
          });
          sale.paid[m] = r2(Math.max(0, (sale.paid[m] || 0) - refundAmt));
        }
      });
    }
  }

  // সেল রেকর্ড আপডেট (সব ক্ষেত্রেই প্রোপোরশনাল)
  if(item.disc) item.disc = r2(Math.max(0, item.disc - lineDiscShare));
  item.qty -= qty;
  if(item.qty<=0) sale.items.splice(itemIndex,1);
  sale.subtotal = r2(Math.max(0, origSubtotal - subtotalReduction));
  sale.discount = r2(Math.max(0, origDiscount - discountReduction));
  sale.vat      = r2(Math.max(0, origVat      - vatReduction));
  sale.total    = r2(Math.max(0, origTotal    - totalReduction));
  sale.due      = r2(Math.max(0, origDue      - dueReduction));

  save();
  renderReturnsTable(); renderProductsTable(); renderPOSGrid();
  renderDashboard(); renderLedgerTable(); renderCashTable(); renderCustomersTable();
  searchReturnInvoice();
  showToast('✅ রিটার্ন সম্পন্ন হয়েছে এবং হিসাব আপডেট হয়েছে।', 'success');
}

/* ===================== REPORTS ===================== */
function getReportDateRange(){
  // আগের ভ্যালু (ইনপুট) থেকে এখন গ্লোবাল ভেরিয়েবল থেকে নেওয়া হচ্ছে
  const fromStr = reportStartDate;
  const toStr = reportEndDate;
  const from = fromStr ? new Date(fromStr + 'T00:00:00') : null;
  const to = toStr ? new Date(toStr + 'T23:59:59') : null;
  return {from, to};
}
function saleInRange(s, from, to){
  const d = new Date(s.date);
  if(isNaN(d)) return true;
  if(from && d < from) return false;
  if(to && d > to) return false;
  return true;
}
// স্থানীয় (local) তারিখকে YYYY-MM-DD স্ট্রিং-এ রূপান্তর — toISOString() ব্যবহার করলে UTC+6 (বাংলাদেশ) টাইমজোনে
// রাত ১২টা থেকে ভোর ৬টার মধ্যে তারিখ একদিন পিছিয়ে যেত, তাই সেটা এড়াতে স্থানীয় ভ্যালু দিয়েই স্ট্রিং বানানো হচ্ছে
function toLocalISODate(d){
  return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
}
function setReportRange(mode){
  const now = new Date();
  const toInputDate = toLocalISODate;

  reportStartDate = '';
  reportEndDate = '';

  if(mode==='today'){
    reportStartDate = toInputDate(now);
    reportEndDate = toInputDate(now);
  } else if(mode==='week'){
    const day = now.getDay();
    const monday = new Date(now); monday.setDate(now.getDate() - ((day+6)%7));
    reportStartDate = toInputDate(monday);
    reportEndDate = toInputDate(now);
  } else if(mode==='month'){
    const first = new Date(now.getFullYear(), now.getMonth(), 1);
    reportStartDate = toInputDate(first);
    reportEndDate = toInputDate(now);
  }

  // বাটনের টেক্সট আপডেট
  const fromBtn = document.getElementById('fromDateBtn');
  const toBtn = document.getElementById('toDateBtn');

  if(reportStartDate) {
      fromBtn.textContent = '📅 ' + new Date(reportStartDate).toLocaleDateString('en-GB', {day:'2-digit', month:'short', year:'numeric'});
  } else {
      fromBtn.textContent = '📅 Select Date';
  }

  if(reportEndDate) {
      toBtn.textContent = '📅 ' + new Date(reportEndDate).toLocaleDateString('en-GB', {day:'2-digit', month:'short', year:'numeric'});
  } else {
      toBtn.textContent = '📅 Select Date';
  }

  renderReports();
}
function renderReports(){
  const {from, to} = getReportDateRange();
  const filteredSales = state.sales.filter(s=>saleInRange(s, from, to));

  let totalSales = 0, vatTotal = 0, discountTotal = 0, itemsSold = 0, profit = 0, estimatedItems = 0, missingCostItems = 0, costTotal = 0;
  filteredSales.forEach(s=>{
    const v = saleReportView(s);   // the bill as it was when sold (later returns are deducted on their own date below)
    totalSales += (+v.total || 0);
    vatTotal += (+v.vat || 0);
    discountTotal += (+v.discount || 0) + (v.items||[]).reduce((a,i)=>a+(+i.disc||0),0);
    itemsSold += (v.items||[]).reduce((a,i)=>a+i.qty,0);
    const pr = saleProfitOf(v);
    profit += pr.profit;
    costTotal += pr.cost;
    missingCostItems += pr.missing;
    if(pr.estimated) estimatedItems++;
  });
  // goods returned DURING this period are deducted here, whenever the original sale was made
  const retsInRange = returnsV2().filter(r => expenseInRange(r, from, to));
  let returnsTotal = 0;
  retsInRange.forEach(r=>{
    const amt = +r.amount || 0, vt = +r.vat || 0, ct = +r.cost || 0;
    returnsTotal += amt; totalSales -= amt; vatTotal -= vt; discountTotal -= (+r.discount || 0);
    itemsSold -= (+r.qty || 0); costTotal -= ct; profit -= (amt - vt - ct);
  });
  returnsTotal = r2(returnsTotal);
  totalSales = r2(totalSales); vatTotal = r2(vatTotal); discountTotal = r2(discountTotal); profit = r2(profit); costTotal = r2(costTotal);
  const expenses = r2(state.cash.filter(c=>isOperatingExpense(c) && expenseInRange(c, from, to)).reduce((a,c)=>a+c.amount,0));
  const netProfit = r2(profit - expenses);
  const netRevenue = r2(totalSales - vatTotal);
  const dueOutstanding = r2(state.customers.reduce((a,c)=>a+c.due,0));

  setText('statMonthlySales', fmt(totalSales));
  setText('statSalesSub', (vatTotal > 0 ? 'incl. VAT ' + fmt(vatTotal) + ' · ' : '') + 'discounts given ' + fmt(discountTotal) + (returnsTotal > 0 ? ' · returns −' + fmt(returnsTotal) : ''));
  setText('statEstProfit', fmt(profit));
  setText('statCostSold', fmt(costTotal));
  setText('statProfitSub', (vatTotal > 0 ? 'Sales without VAT ' + fmt(netRevenue) + ' − cost ' : 'Sales − cost ') + fmt(costTotal));
  setText('statExpenses', fmt(expenses));
  setText('statNetProfit', fmt(netProfit));
  const np = document.getElementById('statNetProfit'); if(np) np.classList.toggle('danger', netProfit < 0);
  setText('statItemsSold', itemsSold.toLocaleString());
  setText('statDueOutstanding', fmt(dueOutstanding));
  const note = document.getElementById('reportNote');
  if(note){
    const warn = [];
    if(missingCostItems) warn.push(`⚠️ ${missingCostItems} item(s) were sold with NO purchase price (৳0), so their whole selling price is counted as profit. Fill in the purchase price in Products & Stock (variants: in each variant row) — see the red "no cost" rows below.`);
    if(estimatedItems) warn.push(`⚠️ ${estimatedItems} old invoice(s) have no saved purchase cost, so their profit is an estimate.`);
    note.textContent = warn.length ? warn.join('  ') : 'Profit = what customers paid (without VAT, after every discount) − the purchase price of the items sold. Net profit = profit − shop expenses. Stock purchases and customer refunds are not expenses.';
    note.style.color = warn.length ? 'var(--red)' : '';
  }

  const productAgg = {};
  filteredSales.forEach(s=>{
    // the bill's own discount and VAT are shared out over its lines, so the best-seller revenue adds up to the real sales
    const v = saleReportView(s);
    const net = saleNetRevenue(v), sub = (+v.subtotal || 0);
    const factor = sub > 0 ? net / sub : 1;
    (v.items||[]).forEach(i=>{
      const k = i.id || ('name:' + i.name);
      if(!productAgg[k]) productAgg[k] = {name:i.name, qty:0, revenue:0};
      productAgg[k].qty += i.qty;
      productAgg[k].revenue += (i.price*i.qty - (i.disc||0)) * factor;
    });
  });
  // profit of every product sold in this period (discounts and VAT already taken out)
  const pp = {};
  filteredSales.forEach(s=>{
    const v = saleReportView(s);
    const net = saleNetRevenue(v), sub = (+v.subtotal || 0), factor = sub > 0 ? net / sub : 1;
    (v.items||[]).forEach(i=>{
      const k = i.id || ('name:' + i.name);
      if(!pp[k]) pp[k] = {name:i.name, qty:0, rev:0, cost:0, missing:false};
      const hasCost = i.cost !== undefined && i.cost !== null;
      const unit = hasCost ? (+i.cost || 0) : (()=>{ const p = state.products.find(x=>x.id===i.id) || state.products.find(x=>x.name===i.name); return p ? (+p.purchase||0) : i.price*0.85; })();
      pp[k].qty += i.qty;
      pp[k].rev += (i.price*i.qty - (i.disc||0)) * factor;
      pp[k].cost += unit * i.qty;
      if(hasCost && unit <= 0 && i.price > 0) pp[k].missing = true;
    });
  });
  // returns made in this period reduce the product figures too
  retsInRange.forEach(r=>{
    const k = r.itemId || ('name:' + r.product), rev = (+r.amount || 0) - (+r.vat || 0);
    if(!productAgg[k]) productAgg[k] = {name:r.product, qty:0, revenue:0};
    productAgg[k].qty -= (+r.qty || 0); productAgg[k].revenue -= rev;
    if(!pp[k]) pp[k] = {name:r.product, qty:0, rev:0, cost:0, missing:false};
    pp[k].qty -= (+r.qty || 0); pp[k].rev -= rev; pp[k].cost -= (+r.cost || 0);
  });
  const ppBox = document.getElementById('profitByProductRows');
  if(ppBox){
    const list = Object.values(pp).sort((a,b)=>(b.rev-b.cost)-(a.rev-a.cost));
    ppBox.innerHTML = list.length ? list.map(x=>`<tr><td>${escapeHtml(x.name)}${x.missing ? ' <span class="pill red" title="Sold with no purchase price">no cost</span>' : ''}</td><td>${x.qty}</td><td>${fmt(r2(x.rev))}</td><td>${fmt(r2(x.cost))}</td><td class="${x.rev-x.cost<0?'danger':''}"><b>${fmt(r2(x.rev - x.cost))}</b></td></tr>`).join('') : '<tr><td colspan="5" class="sub">No sales in this period</td></tr>';
  }
  const bestSellers = Object.values(productAgg).sort((a,b)=>b.qty-a.qty).slice(0,8);
  const bsBox = document.getElementById('bestSellersRows');
  if(bsBox){
    bsBox.innerHTML = bestSellers.length ? bestSellers.map((b,i)=>`<div class="row"><div class="rowleft"><div class="ico">${i+1}</div><div><b>${escapeHtml(b.name)}</b><div class="sub">${b.qty} pcs sold</div></div></div><b>${fmt(r2(b.revenue))}</b></div>`).join('') : `<div class="sub" style="padding:15px 0">No sales in this period</div>`;
  }
}
function exportSalesCSV(){
  if(!needFeature('reports.export')) return;
  if(!state.sales.length){ showAlertDialog('No sales data available to export.'); return; }
  const cell = v => { v = csvFormulaSafe(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const methodCols = PAYMENT_METHODS.map(m=>cell(m.label)).join(',');
  let csv = `Invoice,Date,Time,Customer,Subtotal,Discount,VAT%,VAT Amount,${methodCols},Payment,Due,Total,Cost,Profit\n`;
  state.sales.forEach(s=>{
    const paid = s.paid || {cash:s.paidCash||0, bkash:s.paidBkash||0};
    const methodVals = PAYMENT_METHODS.map(m=>paid[m.key]||0).join(',');
    const pr = saleProfitOf(s);
    csv += [cell(s.invoice), cell(s.date), cell(s.time), cell(s.customer), (s.subtotal||s.total), (s.discount||0), (s.vatPercent||0), (s.vat||0)].join(',') + ',' + methodVals + ',' + [cell(s.payment), (s.due||0), s.total, pr.cost, pr.profit].join(',') + '\n';
  });
  const blob = new Blob(['\ufeff' + csv], {type:'text/csv;charset=utf-8;'});   // BOM: Bangla names open correctly in Excel
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'sales_report.csv';
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
/* ===================== SETTINGS ===================== */
function fillSettingsForm(){
  const s = state.settings;
  const map = {settingStoreName:'storeName', settingPhone:'phone', settingAddress:'address', settingReceiptSize:'receiptSize', settingReceiptFontSize:'receiptFontSize', settingVatPercent:'vatPercent', settingLoyaltyPointValue:'loyaltyPointValue', settingOwnerName:'ownerName', settingFooterNote:'footerNote', settingStoreCode:'storeCode', settingStoreEmail:'storeEmail', settingWebsite:'website', settingTaxId:'taxId', settingInvoicePrefix:'invoicePrefix', settingDefaultDiscount:'defaultDiscount', settingTermsConditions:'termsConditions'};
  Object.keys(map).forEach(id=>{
    const el = document.getElementById(id);
    if(el) el.value = s[map[id]] !== undefined ? s[map[id]] : (id==='settingVatPercent' || id==='settingDefaultDiscount' ? 0 : '');
  });
  const _vb = document.getElementById('settingVoidBy'); if(_vb) _vb.value = s.voidBy === 'manager' ? 'manager' : 'owner';
  const _rd = document.getElementById('settingReceiptDiscount'); if(_rd) _rd.value = (s.receiptDiscountMode === 'percent' || s.receiptDiscountMode === 'both') ? s.receiptDiscountMode : 'amount';
  const symEl = document.getElementById('settingCurrencySymbol');
  if(symEl) symEl.value = s.currencySymbol || '৳';
  const placeEl = document.getElementById('settingCurrencyPlacement');
  if(placeEl) placeEl.value = s.currencyPlacement || 'before';
  const toggle = document.getElementById('settingSignatureToggle');
  if(toggle){
    if(s.showSignature) toggle.classList.add('active');
    else toggle.classList.remove('active');
  }
  const chgToggle = document.getElementById('settingChangeToggle');
  if(chgToggle) chgToggle.classList.toggle('active', s.showChange !== false);
  const apToggle = document.getElementById('settingAutoPrintToggle');
  if(apToggle) apToggle.classList.toggle('active', s.autoPrintReceipt !== false);
}
function toggleSignatureSetting(){
  const toggle = document.getElementById('settingSignatureToggle');
  toggle.classList.toggle('active');
  state.settings.showSignature = toggle.classList.contains('active');
  save();
}
function toggleAutoPrintSetting(){
  if(!featureOn('autoPrint')) return;
  const toggle = document.getElementById('settingAutoPrintToggle');
  toggle.classList.toggle('active');
  state.settings.autoPrintReceipt = toggle.classList.contains('active');
  save();
}
// reopen the last receipt (to print again or send on WhatsApp) — needed because auto-print does not show the receipt page
function showLastReceipt(){
  if(!needFeature('pos.lastReceipt')) return;
  if(!_lastSaleData){ showToast('No receipt yet in this session.', 'info'); return; }
  applyReceiptStyle();
  document.getElementById('receiptModal').classList.add('show');
}
function toggleChangeSetting(){
  const toggle = document.getElementById('settingChangeToggle');
  toggle.classList.toggle('active');
  state.settings.showChange = toggle.classList.contains('active');
  save();
}

/* ===================== CHANGE PASSWORD ===================== */
function openChangePassword(){
  document.getElementById('passwordModal').classList.add('show');
  document.getElementById('cp_current').value = '';
  document.getElementById('cp_new').value = '';
  document.getElementById('cp_confirm').value = '';
  document.getElementById('cp_error').style.display = 'none';
}
function closePasswordModal(){
  document.getElementById('passwordModal').classList.remove('show');
}
async function submitPasswordChange(){
  const current = document.getElementById('cp_current').value;
  const newPass = document.getElementById('cp_new').value;
  const confirmVal = document.getElementById('cp_confirm').value;
  const errorEl = document.getElementById('cp_error');
  const showErr = (msg)=>{ errorEl.textContent = msg; errorEl.style.display = 'block'; };

  if(!current || !newPass || !confirmVal){ showErr('Please fill in all fields.'); return; }
  if(newPass.length < 6){ showErr('New password must be at least 6 characters.'); return; }
  if(newPass !== confirmVal){ showErr('Passwords do not match.'); return; }

  try{
    await window.Firebase.changePassword(current, newPass);
    closePasswordModal();
    showAlertDialog('Password updated successfully!', {icon:'✅'});
  }catch(e){
    console.error(e);
    let msg = 'Failed to update password. ';
    if(e.code === 'auth/wrong-password' || e.code === 'auth/invalid-credential') msg += 'Current password is incorrect.';
    else if(e.code === 'auth/requires-recent-login') msg += 'Please log out, log in again, and retry.';
    else if(e.code === 'auth/weak-password') msg += 'New password is too weak.';
    else msg += 'Please try again.';
    showErr(msg);
  }
}
function getShopInitials(name){
  const words = (name||'').trim().split(/\s+/).filter(Boolean);
  if(words.length===0) return 'SB';
  if(words.length===1) return words[0].slice(0,2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}
function applyBranding(){
  applyReceiptStyle();
  const s = state.settings;
  const logoImg = document.getElementById('brandLogoImg');
  const nameText = document.getElementById('brandNameText');
  const avatarBtn = document.getElementById('avatarBtn');
  if(logoImg){ if(s.logo){ logoImg.src = s.logo; logoImg.style.display = 'block'; } else { logoImg.style.display = 'none'; } }
  if(nameText) nameText.textContent = s.storeName || 'SB POS SYSTEM';
  if(avatarBtn) avatarBtn.textContent = getShopInitials(s.storeName);
  updateHeaderDate();
}
function saveSettings(){
  state.settings.storeName = document.getElementById('settingStoreName').value;
  state.settings.phone = document.getElementById('settingPhone').value;
  state.settings.address = document.getElementById('settingAddress').value;
  state.settings.receiptSize = document.getElementById('settingReceiptSize').value;
  state.settings.receiptFontSize = clampReceiptFont(document.getElementById('settingReceiptFontSize').value);
  state.settings.vatPercent = +document.getElementById('settingVatPercent').value || 0;
  { const _lp = (document.getElementById('settingLoyaltyPointValue') || {}).value;
    state.settings.loyaltyPointValue = (_lp === undefined || _lp === '') ? 1 : Math.max(0, parseFloat(_lp) || 0); }
  { const _vb = document.getElementById('settingVoidBy'), _rd = document.getElementById('settingReceiptDiscount');
    state.settings.voidBy = (_vb && _vb.value === 'manager') ? 'manager' : 'owner';
    state.settings.receiptDiscountMode = (_rd && (_rd.value === 'percent' || _rd.value === 'both')) ? _rd.value : 'amount'; }
  state.settings.ownerName = document.getElementById('settingOwnerName').value;
  state.settings.footerNote = document.getElementById('settingFooterNote').value;
  state.settings.storeCode = document.getElementById('settingStoreCode').value;
  state.settings.storeEmail = document.getElementById('settingStoreEmail').value;
  state.settings.website = document.getElementById('settingWebsite').value;
  state.settings.taxId = document.getElementById('settingTaxId').value;
  state.settings.invoicePrefix = document.getElementById('settingInvoicePrefix').value || 'INV-';
  state.settings.defaultDiscount = Math.min(100, Math.max(0, +document.getElementById('settingDefaultDiscount').value || 0));
  state.settings.termsConditions = document.getElementById('settingTermsConditions').value;
  state.settings.currencySymbol = document.getElementById('settingCurrencySymbol').value;
  state.settings.currencyPlacement = document.getElementById('settingCurrencyPlacement').value;
  save();
  applyBranding();
  showAlertDialog('Settings saved.', {icon:'✅'});
}
/* ===================== PROFILE PANEL (avatar icon) ===================== */
function toggleProfileMenu(){
  fillProfileForm();
  document.getElementById('profileModal').classList.add('show');
}
function closeProfileMenu(){
  document.getElementById('profileModal').classList.remove('show');
}
function livePreviewProfileName(){
  const nameEl = document.getElementById('profileDisplayName');
  const val = document.getElementById('profileStoreName').value;
  if(nameEl) nameEl.textContent = val || 'SB POS SYSTEM';
}
async function confirmLogout(){
  const ok = await showConfirmDialog('Do you want to log out?', {icon:'🚪', title:'Logout', okLabel:'Yes, log out', cancelLabel:'No'});
  if(ok) doLogout();
}
function fillProfileForm(){
  const s = state.settings;
  const emailEl = document.getElementById('loggedInEmail');
  const profEmail = document.getElementById('profileEmail');
  if(profEmail) profEmail.textContent = emailEl ? emailEl.textContent : '';
  const nameEl = document.getElementById('profileDisplayName');
  if(nameEl) nameEl.textContent = s.storeName || 'SB POS SYSTEM';
  // [ফিক্স #18] সাবটাইটেল: মালিকের নাম · স্টোর কোড (যা আছে সেটুকু)
  const subEl = document.getElementById('profileStoreSubtitle');
  if(subEl) subEl.textContent = [s.ownerName, s.storeCode].filter(Boolean).join(' · ');
  const map = {profileStoreName:'storeName', profileOwnerName:'ownerName', profilePhone:'phone', profileAddress:'address', profileFooterNote:'footerNote', profileReceiptSize:'receiptSize', profileReceiptFontSize:'receiptFontSize'};
  Object.keys(map).forEach(id=>{
    const el = document.getElementById(id);
    if(el) el.value = s[map[id]] !== undefined ? s[map[id]] : '';
  });
  const preview = document.getElementById('profileLogoPreview');
  const placeholder = document.getElementById('profileLogoPlaceholder');
  const removeBtn = document.getElementById('profileRemoveLogoBtn');
  if(preview){
    if(s.logo){
      preview.src = s.logo; preview.style.display = 'block';
      if(placeholder) placeholder.style.display = 'none';
      if(removeBtn) removeBtn.style.display = 'inline';
    } else {
      preview.style.display = 'none';
      if(placeholder) placeholder.style.display = 'flex';
      if(removeBtn) removeBtn.style.display = 'none';
    }
  }
}
function handleProfileLogoUpload(e){
  const file = e.target.files && e.target.files[0];
  if(!file) return;
  if(file.size > 10*1024*1024){ showAlertDialog('Image size must be under 10MB. Please choose a smaller image.', {icon:'⚠️'}); e.target.value=''; return; }
  compressImageFile(file, 300, 0.8).then(data=>{
    state.settings.logo = data;
    save();
    fillProfileForm();
    fillSettingsForm();
    applyBranding();
  }).catch(()=>{ showAlertDialog('ছবিটি পড়া যায়নি। অন্য একটি ছবি দিন।', {icon:'⚠️'}); e.target.value=''; });
}
function removeProfileLogo(){
  state.settings.logo = '';
  save();
  fillProfileForm();
  fillSettingsForm();
  applyBranding();
}
function saveProfileSettings(){
  state.settings.storeName = document.getElementById('profileStoreName').value;
  state.settings.ownerName = document.getElementById('profileOwnerName').value;
  state.settings.phone = document.getElementById('profilePhone').value;
  state.settings.address = document.getElementById('profileAddress').value;
  state.settings.footerNote = document.getElementById('profileFooterNote').value;
  state.settings.receiptSize = document.getElementById('profileReceiptSize').value;
  state.settings.receiptFontSize = clampReceiptFont(document.getElementById('profileReceiptFontSize').value);
  save();
  fillSettingsForm();
  applyBranding();
  showAlertDialog('Profile saved.', {icon:'✅'});
  closeProfileMenu();
}
let _staffListCache = [];
let _editingStaffUid = null;
const PERMISSION_ICONS = {
  dashboard:'⌂', pos:'🛒', products:'▣', barcodePrint:'🏷️',
  customers:'♙', ledger:'৳', cash:'◈', purchases:'＋',
  returns:'↩', reports:'⌁', settings:'⚙'
};
function permissionCardsHTML(checkedKeys){
  checkedKeys = checkedKeys || [];
  return PERMISSION_SCREENS.map(s => {
    const checked = checkedKeys.includes(s.key);
    return `
      <div class="permission-card" data-key="${s.key}" onclick="togglePermissionCard(this)">
        <span class="label"><span class="icon">${PERMISSION_ICONS[s.key] || '📌'}</span> ${s.label}</span>
        <div class="toggle-switch ${checked?'active':''}">
          <div class="thumb"></div>
        </div>
      </div>
    `;
  }).join('');
}
function togglePermissionCard(card){
  const toggle = card.querySelector('.toggle-switch');
  toggle.classList.toggle('active');
}
function getSelectedPermissions(){
  const cards = document.querySelectorAll('#uf_permissionsBox .permission-card');
  const perms = [];
  cards.forEach(card => {
    if(card.querySelector('.toggle-switch.active')) {
      perms.push(card.dataset.key);
    }
  });
  return perms;
}
function applyRoleDefaultsToPermissionChecks(){
  const role = document.getElementById('uf_role').value;
  const defaults = ROLE_DEFAULT_PERMISSIONS[role] || [];
  const cards = document.querySelectorAll('#uf_permissionsBox .permission-card');
  cards.forEach(card => {
    const toggle = card.querySelector('.toggle-switch');
    if(defaults.includes(card.dataset.key)) toggle.classList.add('active');
    else toggle.classList.remove('active');
  });
}
async function renderUsersList(){
  const box = document.getElementById('usersListRows');
  if(!box || !currentShopId) return;
  box.innerHTML = '<div class="sub" style="padding:12px 0">Loading staff list...</div>';
  try {
    const [staff, invites] = await Promise.all([
      window.Firebase.listStaffForOwner(currentShopId),
      window.Firebase.listInvitesForOwner(currentShopId)
    ]);
    _staffListCache = staff;
    let rows = '';
    staff.forEach((s,i)=>{
      const phoneBit = s.phone ? ` · ${escapeHtml(s.phone)}` : '';
      const permCount = Array.isArray(s.permissions) && s.permissions.length ? `${s.permissions.length} permissions` : 'Default role permissions';
      rows += `<div class="row">
        <div>
          <b>${escapeHtml(s.name || s.email)}</b>
          <div class="sub">${escapeHtml(s.role)} · ${escapeHtml(s.email)}${phoneBit} · ${permCount}</div>
        </div>
        <div style="white-space:nowrap">
          <button class="link" onclick="openEditUser(${i})">Edit</button>
          <button class="link danger" onclick="removeStaffUser('${escapeJsAttr(s.uid)}')">Remove</button>
        </div>
      </div>`;
    });
    invites.forEach(inv=>{
      const phoneBit = inv.phone ? ` · ${inv.phone}` : '';
      rows += `<div class="row"><div><b>${escapeHtml(inv.name || inv.email)}</b><div class="sub">${escapeHtml(inv.role)} · ${escapeHtml(inv.email)}${escapeHtml(phoneBit)} · <span style="color:var(--gold)">Waiting for login</span></div></div><button class="link danger" onclick="cancelInvite('${escapeJsAttr(inv.email)}')">Cancel</button></div>`;
    });
    box.innerHTML = rows || '<div class="sub" style="padding:10px 0">No staff added yet.</div>';
  } catch(e) {
    console.error(e);
    box.innerHTML = '<div class="sub" style="padding:10px 0">Error loading staff list.</div>';
  }
}
function openAddUser(){
  if(!featureOn('staff')) return;
  if(checkLimit('staff', _staffListCache.length)) return;
  if(currentRole !== 'Admin'){ showAlertDialog('Only Admin can add new staff.'); return; }
  _editingStaffUid = null;
  document.getElementById('userFormTitle').textContent = 'Add New Staff';
  document.getElementById('uf_name').value = '';
  document.getElementById('uf_email').value = '';
  document.getElementById('uf_email').disabled = false;
  document.getElementById('uf_phone').value = '';
  document.getElementById('uf_address').value = '';
  document.getElementById('uf_role').value = 'Cashier';
  document.getElementById('uf_permissionsBox').innerHTML = permissionCardsHTML(ROLE_DEFAULT_PERMISSIONS['Cashier']);
  document.getElementById('userFormModal').classList.add('show');
}
function openEditUser(i){
  const s = _staffListCache[i];
  if(!s) return;
  _editingStaffUid = s.uid;
  document.getElementById('userFormTitle').textContent = 'Edit Staff Permissions';
  document.getElementById('uf_name').value = s.name || '';
  document.getElementById('uf_email').value = s.email || '';
  document.getElementById('uf_email').disabled = true;
  document.getElementById('uf_phone').value = s.phone || '';
  document.getElementById('uf_address').value = s.address || '';
  document.getElementById('uf_role').value = s.role || 'Cashier';
  document.getElementById('uf_permissionsBox').innerHTML = permissionCardsHTML(Array.isArray(s.permissions) && s.permissions.length ? s.permissions : (ROLE_DEFAULT_PERMISSIONS[s.role]||[]));
  document.getElementById('userFormModal').classList.add('show');
}
function closeUserFormModal(){
  document.getElementById('userFormModal').classList.remove('show');
  _editingStaffUid = null;
}
async function saveUserForm(){
  const name = document.getElementById('uf_name').value.trim();
  const email = document.getElementById('uf_email').value.trim();
  const phone = document.getElementById('uf_phone').value.trim();
  const address = document.getElementById('uf_address').value.trim();
  const role = document.getElementById('uf_role').value;
  const permissions = getSelectedPermissions();
  if(!name){ showAlertDialog('Please enter the name.'); return; }
  if(!email || !email.includes('@')){ showAlertDialog('Please enter a valid email.'); return; }
  if(!permissions.length){ showAlertDialog('Please select at least one permission for this staff member.'); return; }
  try{
    if(_editingStaffUid){
      await window.Firebase.updateStaffPermissions(_editingStaffUid, role, name, phone, address, permissions);
      showAlertDialog('Staff permissions updated.', {icon:'✅'});
    } else {
      await window.Firebase.createInvite(email, currentShopId, role, name, phone, address, permissions);
      try{
        await window.Firebase.createStaffAccount(email);
      }catch(accErr){
        // [ফিক্স #12] অ্যাকাউন্ট তৈরি ব্যর্থ হলে ইনভাইটও মুছে ফেলা — নইলে "Waiting for login" হয়ে orphan থেকে যায়
        await window.Firebase.deleteInvite(email);
        throw accErr;
      }
      showAlertDialog(`A password-setup email has been sent to "${email}". Once they set their password via that link and log in, they'll automatically be added to your shop — no Firebase Console needed.`, {icon:'✅', title:'Staff Added'});
    }
    closeUserFormModal();
    await renderUsersList();
  }catch(e){
    console.error(e);
    let msg = 'Could not save staff. Please try again.';
    if(e && e.code === 'auth/email-already-in-use') msg = 'An account already exists with this email.';
    else if(e && e.code === 'auth/invalid-email') msg = 'সঠিক ইমেইল ঠিকানা দিন।';
    else if(e && e.code === 'auth/weak-password') msg = 'Could not create the account (password rejected). Please try again.';
    showAlertDialog(msg);
  }
}
async function removeStaffUser(staffUid){
  const ok = await showConfirmDialog('Remove this staff member? Their access to this shop will be revoked.', {danger:true, icon:'⚠️', title:'Remove Staff', okLabel:'Yes, remove'});
  if(!ok) return;
  await window.Firebase.unlinkStaff(staffUid);
  renderUsersList();
}
async function cancelInvite(email){
  // [ফিক্স #15] ভুল ক্লিকে ইনভাইট মুছে যাওয়া ঠেকাতে কনফার্মেশন
  const ok = await showConfirmDialog(`"${email}" এর pending ইনভাইট বাতিল করবেন?`, {danger:true, icon:'⚠️', title:'Cancel Invite', okLabel:'Yes, cancel invite'});
  if(!ok) return;
  await window.Firebase.deleteInvite(email);
  renderUsersList();
}

/* ===================== SUPER ADMIN PANEL (all-shops overview) ===================== */
// [ফিক্স #14] সার্চ/ফিল্টার বদলালে নতুন করে Firestore read হয় না — আগে লোড করা ডেটা থেকেই ফিল্টার (৩০০ms debounce)
let _adminShopsRaw = null;
let _adminFilterTimer = null;
function onAdminFilterChange(){
  clearTimeout(_adminFilterTimer);
  _adminFilterTimer = setTimeout(()=>{ renderAdminPanel({useCache:true}); }, 300);
}
async function renderAdminPanel(opts){
  const useCache = !!(opts && opts.useCache && _adminShopsRaw);
  if(currentUid !== SUPER_ADMIN_UID) return;
  const tbody = document.getElementById('adminShopsTableBody');
  if(!tbody) return;

  const searchTerm = (document.getElementById('adminSearch')?.value || '').toLowerCase();
  const planFilter = (document.getElementById('adminPlanFilter')?.value || '');
  const paymentFilter = (document.getElementById('adminPaymentFilter')?.value || '');
  const specialFilter = (document.getElementById('adminSpecialFilter')?.value || '');

  if(!useCache){
    tbody.innerHTML = '<tr><td colspan="13"><div class="skeleton skeleton-row"></div><div class="skeleton skeleton-row"></div><div class="skeleton skeleton-row"></div></td></tr>';
  }

  try {
    const shopsRaw = useCache ? _adminShopsRaw : await loadAdminShopsWithStaff();
    _adminShopsRaw = shopsRaw;
    if(!useCache) await loadAdminExtras();      // plans/rules + private notes & payments

    let shops = shopsRaw.filter(s => {
      const stateData = s.data || {};
      const shopName = (stateData.settings?.storeName || '').toLowerCase();
      const email = (s.ownerEmail || '').toLowerCase();
      
      // নতুন ফিল্টার লজিক
      const planMatch = planFilter ? s.planType === planFilter : true;
      const paymentMatch = paymentFilter ? s.paymentStatus === paymentFilter : true;

      return (shopName.includes(searchTerm) || email.includes(searchTerm)) && planMatch && paymentMatch && adminSpecialMatch(s, specialFilter);
    });

    _adminShopsCache = shops;

    let totalRevenue = 0;
    let totalStaff = 0;
    let totalPaidShops = 0;
    shops.forEach(s => {
      const stateData = s.data || {};
      if (stateData.sales) {
        stateData.sales.forEach(sale => totalRevenue += (sale.total || 0));
      }
      totalStaff += (s.staffCount || 0); // [ফিক্স #2.5] staffLinks থেকে আসা আসল সংখ্যা
      if (s.paymentStatus === 'Paid') totalPaidShops++;
    });

    const totalShopsEl = document.getElementById('adminTotalShops');
    if(totalShopsEl) totalShopsEl.textContent = shops.length;
    const totalStaffEl = document.getElementById('adminTotalStaff');
    if(totalStaffEl) totalStaffEl.textContent = totalStaff;
    const totalRevenueEl = document.getElementById('adminTotalRevenue');
    if(totalRevenueEl) totalRevenueEl.textContent = fmt(totalRevenue);

    const totalInvitesEl = document.getElementById('adminTotalInvites');
    if(totalInvitesEl && !useCache) {
      try {
        const count = await window.Firebase.countInvites();
        totalInvitesEl.textContent = count;
      } catch(e) { totalInvitesEl.textContent = '?'; }
    }

    updateAdminSummaryCards(shopsRaw);
    if(!useCache) adminAutoBlockSweep(shopsRaw);

    if (!shops.length) {
      tbody.innerHTML = '<tr><td colspan="13" class="sub">No shops found.</td></tr>';
      return;
    }

    const todayIso = toLocalISODate(new Date());
    tbody.innerHTML = shops.map(s => {
      const stateData = s.data || {};
      const shopName = stateData.settings?.storeName || s.id.slice(0, 10) + '...';
      const productCount = stateData.products ? stateData.products.length : 0;
      const salesCount = stateData.sales ? stateData.sales.length : 0;
      const staffCount = s.staffCount || 0;
      const updated = s.updatedAt ? new Date(s.updatedAt).toLocaleString() : 'Never';
      const isBlocked = s.status === 'blocked';

      const daysLeft = s.expiryDate ? daysBetweenISO(todayIso, s.expiryDate) : null;
      let expiryChip = '';
      if(daysLeft !== null){
        if(daysLeft < 0) expiryChip = ' <span class="pill red">Expired</span>';
        else if(daysLeft <= 7) expiryChip = ` <span class="pill" style="background:#fff3cd;color:#856404">${daysLeft}d left</span>`;
      }
      const planBadge = s.planType === 'Premium' ? '<span class="pill" style="background:#fff3cd;color:#856404">Premium</span>' : `<span class="pill">${escapeHtml(s.planType || 'Free')}</span>`;
      const paymentBadge = s.paymentStatus === 'Due' ? '<span class="pill red">Due</span>' : '<span class="pill">Paid</span>';
      const pct = Math.round((s.sizeBytes || 0) / ADMIN_DOC_LIMIT * 100);
      const sizeBadge = `<span class="pill${pct >= 90 ? ' red' : ''}" ${pct >= 70 && pct < 90 ? 'style="background:#fff3cd;color:#856404"' : ''} title="${Math.round((s.sizeBytes||0)/1024)} KB of the ~1000 KB a shop can hold">${pct}%</span>`;
      const note = (_adminNotes[s.id] || {});
      const followDue = note.followUp && note.followUp <= todayIso ? ' <span title="Follow-up due: ' + escapeHtml(note.followUp) + '">📌</span>' : '';

      return `
        <tr>
          <td><input type="checkbox" ${_adminSelected.has(s.id) ? 'checked' : ''} onchange="adminToggleSel('${escapeJsAttr(s.id)}', this.checked)"></td>
          <td><strong>${escapeHtml(shopName)}</strong>${followDue}</td>
          <td>${escapeHtml(s.ownerEmail || 'N/A')}</td>
          <td><span class="pill${isBlocked ? ' red' : ''}">${isBlocked ? 'Blocked' : 'Active'}</span></td>
          <td>${planBadge}${featureCountBadge(s)}</td>
          <td>${escapeHtml(s.expiryDate || 'No Expiry')}${expiryChip}</td>
          <td>${paymentBadge}</td>
          <td>${productCount}</td>
          <td>${salesCount}</td>
          <td>${staffCount}</td>
          <td>${sizeBadge}</td>
          <td title="Last data change: ${escapeHtml(updated)}">${s.lastLoginAt ? agoText(s.lastLoginAt) : 'Never'}</td>
          <td style="white-space:nowrap">
            <button class="link" onclick="viewShopByAdmin('${escapeJsAttr(s.id)}')" title="View the shop as its owner sees it">👁</button>
            <button class="link" onclick="openShopManager('${escapeJsAttr(s.id)}')" title="Manage: plan, payments, modules, notes, block, backup">🛠</button>
            <button class="link" onclick="toggleBlockShopByAdmin('${escapeJsAttr(s.id)}','${s.status}')" title="${isBlocked ? 'Unblock this shop' : 'Block this shop'}">${isBlocked ? '🔓' : '🔒'}</button>
            <button class="link" onclick="resetPasswordByAdmin('${escapeJsAttr(s.ownerEmail||'')}')" title="Send password reset email">✉️</button>
            <button class="link danger" onclick="deleteShopByAdmin('${escapeJsAttr(s.id)}')" title="Delete (kept 30 days in Deleted Shops)">🗑️</button>
          </td>
        </tr>
      `;
    }).join('');
    adminUpdateBulkBar();

    // Step 3: Calls the chart rendering function with the filtered shops
    renderAdminCharts(shops);
    const lu = document.getElementById('adminLastUpdated');
    if(lu && !useCache) lu.textContent = 'Last refreshed: ' + new Date().toLocaleTimeString();
    if(!useCache && !(opts && opts.shopsOnly)){
      renderAdminInvites();
      renderAdminLogs();
      renderAdminNotifications();
    }

  } catch(e) {
    console.error(e);
    tbody.innerHTML = '<tr><td colspan="13" class="danger">Error loading data. Press Refresh to try again.</td></tr>';
    if(opts && opts.rethrow) throw e;
  }
}

let _adminShopsCache = [];

// [ফিক্স #2.5] দোকানের তালিকা + প্রতিটা দোকানের staff সংখ্যা (staffLinks থেকে, একটাই query-তে)
async function loadAdminShopsWithStaff(){
  const shops = await window.Firebase.listAllShops();
  let counts = {};
  try{ counts = await window.Firebase.countStaffForShops(shops.map(s=>s.id)); }
  catch(e){ console.warn('Staff count failed', e); }
  shops.forEach(s=>{
    s.staffCount = counts[s.id] || 0;
    try{ s.sizeBytes = new Blob([JSON.stringify(s.data || {})]).size; }catch(e){ s.sizeBytes = 0; }   // how full the shop's 1 MB document is
  });
  return shops;
}
// [ফিক্স #4.3] Refresh বাটন — cache মুছে নতুন করে লোড
function refreshAdminPanel(){
  _adminShopsRaw = null;
  return renderAdminPanel({rethrow:true, shopsOnly:true});
}

function viewShopByAdmin(shopId){
  const s = _adminShopsCache.find(x=>x.id===shopId);
  if(!s){ showAlertDialog('Shop data not found — please refresh.'); return; }
  const stateData = s.data || {};
  const shopName = stateData.settings?.storeName || s.id;
  const productCount = stateData.products ? stateData.products.length : 0;
  const salesCount = stateData.sales ? stateData.sales.length : 0;
  const staffCount = s.staffCount || 0;

  showConfirmDialog(
    `Shop: ${shopName}\nOwner: ${s.ownerEmail || 'N/A'}\nProducts: ${productCount}\nSales: ${salesCount}\nStaff: ${staffCount}`,
    {
      title: 'Shop Details', icon: '🏪',
      okLabel: '👉 Enter this Shop',
      cancelLabel: 'Cancel'
    }
  ).then(confirmed => {
    if(confirmed) enterShopByAdmin(shopId);
  });
}

async function toggleBlockShopByAdmin(shopId, currentStatus){
  if(!currentUid || currentUid !== SUPER_ADMIN_UID) {
    showAlertDialog('Unauthorized action.');
    return;
  }
  const newStatus = currentStatus === 'blocked' ? 'active' : 'blocked';
  const confirmed = await showConfirmDialog(
    `আপনি কি নিশ্চিতভাবে এই শপটিকে ${newStatus === 'blocked' ? 'ব্লক' : 'আনব্লক'} করতে চান?`,
    { danger: newStatus === 'blocked', title: newStatus === 'blocked' ? 'Block Shop' : 'Unblock Shop' }
  );
  if(!confirmed) return;
  try{
    await window.Firebase.setShopStatus(shopId, newStatus);
    await window.Firebase.setShopNotice(shopId, newStatus === 'blocked'
      ? { blocked:true, message:'Your account has been blocked. Please contact the administrator.', contact:(_adminCfg && _adminCfg.supportContact) || '' }
      : { blocked:false, message:'' });

    await window.Firebase.createAdminNotification(
      newStatus === 'blocked' ? '🔒 Shop Blocked' : '🔓 Shop Unblocked',
      `${shopId} has been ${newStatus === 'blocked' ? 'blocked' : 'unblocked'} by Admin`,
      newStatus === 'blocked' ? 'danger' : 'success'
    );

    // লগ করা
    await window.Firebase.logAdminAction(newStatus === 'blocked' ? 'Blocked' : 'Unblocked', shopId, shopId, '');

    showAlertDialog('Status updated successfully.', {icon:'✅'});
    renderAdminPanel();
  }catch(e){
    console.error(e);
    showAlertDialog('Failed to update status. Please try again.');
  }
}

async function resetPasswordByAdmin(email){
  if(!email){ showAlertDialog('No email on file for this shop.'); return; }
  const confirmed = await showConfirmDialog(`এই ইমেইলে (${email}) কি পাসওয়ার্ড রিসেট লিংক পাঠাবেন?`, {title:'Send Reset Email'});
  if(!confirmed) return;
  try{
    await window.Firebase.forgotPassword(email);

    // লগ করা
    await window.Firebase.logAdminAction('Reset Password', email, email, '');

    showAlertDialog('রিসেট লিংক সফলভাবে পাঠানো হয়েছে!', {icon:'✅'});
  }catch(e){
    console.error(e);
    showAlertDialog('ইমেইল পাঠানো যায়নি: ' + (e.message || 'Please try again.'));
  }
}

async function deleteShopByAdmin(shopId){
  if(!currentUid || currentUid !== SUPER_ADMIN_UID) {
    showAlertDialog('Unauthorized action.');
    return;
  }
  const confirmed = await showConfirmDialog(
    `Delete this shop (${shopDisplayName(findAdminShop(shopId) || {id:shopId})})? It disappears for the owner at once, but is kept for 30 days in "Deleted Shops" where you can restore it.`,
    { danger: true, icon: '⚠️', title: 'Delete Shop', okLabel: 'Yes, Delete' }
  );
  if(!confirmed) return;

  try {
    await window.Firebase.softDeleteShop(shopId);

    await window.Firebase.createAdminNotification(
      '🗑️ Shop Deleted',
      `${shopId} was moved to Deleted Shops (kept 30 days)`,
      'danger'
    );

    await window.Firebase.logAdminAction('Deleted Shop', shopId, shopId, 'Moved to recycle bin');

    showAlertDialog('Shop deleted. You can restore it from "Deleted Shops" within 30 days.', { icon: '✅' });
    _adminSelected.delete(shopId);
    refreshAdminPanel();
  } catch(e) {
    showAlertDialog('Failed to delete shop. Please try again.');
    console.error(e);
  }
}

async function exportAdminCSV(){
  if(currentUid !== SUPER_ADMIN_UID) return;
  try {
    const shopsRaw = await loadAdminShopsWithStaff();
    let csv = 'Shop Name,Owner Email,Status,Plan,Expiry,Payment,Products,Sales,Staff,Data Used %,Last Active,Last Updated\n';
    shopsRaw.forEach(s => {
      const stateData = s.data || {};
      const shopName = stateData.settings?.storeName || s.id;
      const productCount = stateData.products ? stateData.products.length : 0;
      const salesCount = stateData.sales ? stateData.sales.length : 0;
      const staffCount = s.staffCount || 0;
      const updated = s.updatedAt ? new Date(s.updatedAt).toLocaleString() : 'Never';
      const status = s.status === 'blocked' ? 'Blocked' : 'Active';
      csv += [csvCell(shopName), csvCell(s.ownerEmail || 'N/A'), csvCell(status), csvCell(s.planType || 'Free'), csvCell(s.expiryDate || 'No Expiry'), csvCell(s.paymentStatus || 'Paid'), productCount, salesCount, staffCount, Math.round((s.sizeBytes||0)/ADMIN_DOC_LIMIT*100), csvCell(s.lastLoginAt ? new Date(s.lastLoginAt).toLocaleString() : 'Never'), csvCell(updated)].join(',') + '\n';
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `shops_report_${todayStr()}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  } catch(e) {
    showAlertDialog('Failed to export CSV.');
    console.error(e);
  }
}

/* ===================== INIT ===================== */
function renderAll(){
  const posSnap = _posResetPending ? null : snapshotPOSInputs();   // the sale being entered, if any
  ensureMetaLists();
  renderPaymentFields();
  applyBranding();
  renderDashboard();
  renderPOSGrid();
  renderPOSCustomers();
  if(_posResetPending){ resetPOSExtras(); _posResetPending = false; }
  else { restorePOSInputs(posSnap); renderCart(); }
  renderProductsTable();
  renderCustomersTable();
  renderLedgerTable();
  renderCashTable();
  renderPurchasesTable();
  renderSuppliersTable();
  renderPurchaseReturnsTable();
  renderReturnsTable();
  renderReports();
  fillSettingsForm();
  renderPaymentMethodsList();
  renderTaxRatesList();
}
function renderPaymentFields(){
  const grid = document.getElementById('paymentFieldsGrid');
  if(grid){
    grid.innerHTML = PAYMENT_METHODS.map((m,i)=>{
      const isLastOdd = (PAYMENT_METHODS.length % 2 === 1 && i === PAYMENT_METHODS.length-1);
      return `<input type="number" id="${m.inputId}" min="0" value="0" oninput="payInputChanged()" placeholder="${escapeHtml(m.icon)} ${escapeHtml(m.label)} ৳"${isLastOdd ? ' style="grid-column:1/-1"' : ''}>`;
    }).join('');
  }
  const qp = document.getElementById('quickPayGrid');
  if(qp){
    qp.innerHTML = PAYMENT_METHODS.map(m=>`<button onclick="quickPay('${escapeJsAttr(m.key)}')">Full ${escapeHtml(m.label)}</button>`).join('') + `<button data-feat="ledger" onclick="quickPay('due')">Full Due</button>`;
  }
}
/* ===================== AUTH / FIREBASE BOOTSTRAP ===================== */
function showApp(){
  document.getElementById('loginModal').classList.remove('show');
  document.getElementById('appRoot').style.display = '';
}
/* ---- Loading overlay: the app (menus, Admin Panel button, data) stays hidden until login, role/permissions and shop data are
   all loaded — on a slow connection people now see a loader instead of a half-loaded software ---- */
let _loadSlowTimer = null, _loadFailTimer = null, _lastAuthUser = null, _authInitSeq = 0;
function showAppLoading(msg){
  const el = document.getElementById('appLoading');
  if(!el) return;
  el.classList.add('show');
  const t = document.getElementById('appLoadingText'); if(t) t.textContent = msg || 'Loading…';
  const act = document.getElementById('appLoadingActions'); if(act) act.style.display = 'none';
  const rb = document.getElementById('appLoadingRetryBtn'); if(rb) rb.style.display = '';
  clearTimeout(_loadSlowTimer); clearTimeout(_loadFailTimer);
  _loadSlowTimer = setTimeout(()=>{ const t2 = document.getElementById('appLoadingText'); if(t2) t2.textContent = 'Slow internet connection — still trying…'; }, 8000);
  _loadFailTimer = setTimeout(()=>{ const a2 = document.getElementById('appLoadingActions'); if(a2) a2.style.display = ''; }, 25000);
}
function hideAppLoading(){
  clearTimeout(_loadSlowTimer); clearTimeout(_loadFailTimer);
  const el = document.getElementById('appLoading');
  if(el) el.classList.remove('show');
}
function showAppLoadingError(msg){
  clearTimeout(_loadSlowTimer); clearTimeout(_loadFailTimer);
  const rb = document.getElementById('appLoadingRetryBtn'); if(rb) rb.style.display = '';
  const t = document.getElementById('appLoadingText'); if(t) t.textContent = msg;
  const act = document.getElementById('appLoadingActions'); if(act) act.style.display = '';
}
/* ---- Blocked / no access: the server (Firestore rules) refuses a blocked shop, the app shows this message ---- */
function showAccessBlocked(msg){
  _authInitSeq++;                                   // cancel any load in progress
  if(unsubscribeState){ try{ unsubscribeState(); }catch(e){} unsubscribeState = null; }
  document.getElementById('appRoot').style.display = 'none';
  const el = document.getElementById('appLoading');
  if(el) el.classList.add('show');
  clearTimeout(_loadSlowTimer); clearTimeout(_loadFailTimer);
  const t = document.getElementById('appLoadingText');
  if(t) t.textContent = msg || 'Your account is blocked or has no access. Please contact the administrator.';
  const act = document.getElementById('appLoadingActions');
  if(act) act.style.display = '';
  const retry = document.getElementById('appLoadingRetryBtn'); if(retry) retry.style.display = 'none';
  // the administrator's own message (reason + contact), if one was written for this shop
  try{
    window.Firebase.getShopNotice(currentShopId).then(n=>{
      if(n && n.blocked && n.message && t) t.textContent = n.message + (n.contact ? '\nContact: ' + n.contact : '');
    });
  }catch(e){}
}
/* ---- Maintenance mode (set by the Super Admin for everyone) ---- */
function showMaintenance(msg){
  document.getElementById('appRoot').style.display = 'none';
  const el = document.getElementById('appLoading');
  if(el) el.classList.add('show');
  clearTimeout(_loadSlowTimer); clearTimeout(_loadFailTimer);
  const t = document.getElementById('appLoadingText');
  if(t) t.textContent = msg || 'The software is under maintenance. Please try again in a little while.';
  const act = document.getElementById('appLoadingActions');
  if(act) act.style.display = '';
  const retry = document.getElementById('appLoadingRetryBtn');
  if(retry){ retry.style.display = ''; retry.onclick = function(){ location.reload(); }; }
}
function onStateListenerError(err){
  if(err && err.code === 'permission-denied' && !isImpersonating) showAccessBlocked();
}
/* ================= PLAN, EXPIRY, LIMITS, ANNOUNCEMENTS (shop side) ================= */
let shopMeta = {};          // plan, expiry, limits … set by the Super Admin
let shopLimits = null;      // {products, staff} — 0 or missing = unlimited
let appConfig = null;       // plans, expiry rules, maintenance (appConfig/main)
let readOnlyMode = false;   // true after the plan expired (when the Super Admin chose "view only")
let _announcements = [];
let _planBannerItems = [];
let _policyTimer = null;
function daysBetweenISO(fromIso, toIso){
  const a = new Date(fromIso + 'T00:00:00'), b = new Date(toIso + 'T00:00:00');
  return Math.round((b - a) / 86400000);
}
function applyShopMeta(meta, rerender){
  shopMeta = meta || {};
  shopLimits = (meta && meta.limits) || null;
  applyFeatures(meta ? meta.features : null, rerender);
  if(rerender !== false) enforceAccessPolicy();
}
function checkLimit(kind, current){
  const lim = shopLimits && +shopLimits[kind];
  if(lim > 0 && current >= lim){
    showAlertDialog(`Your plan allows up to ${lim} ${kind}. Please contact the administrator to upgrade your plan.`, {icon:'📦', title:'Plan limit reached'});
    return true;
  }
  return false;
}
function renderBanners(){
  const box = document.getElementById('planBanner');
  if(!box) return;
  const parts = _planBannerItems.map(i => `<div class="pb-item ${i.level}"><span>${escapeHtml(i.text)}</span></div>`);
  _announcements.forEach(a => parts.push(`<div class="pb-item ${a.level === 'warning' ? 'warning' : 'info'}"><span><b>${escapeHtml(a.title || 'Notice')}</b>${a.message ? ' — ' + escapeHtml(a.message) : ''}</span><button class="link" onclick="dismissAnnouncement('${escapeJsAttr(a.id)}')" title="Hide">✕</button></div>`));
  box.innerHTML = parts.join('');
  box.style.display = parts.length ? '' : 'none';
}
function enforceAccessPolicy(){
  readOnlyMode = false;
  _planBannerItems = [];
  if(!currentUid || currentUid === SUPER_ADMIN_UID){ renderBanners(); return; }
  const cfg = appConfig || {};
  if(cfg.maintenance && cfg.maintenance.on){ showMaintenance(cfg.maintenance.message); return; }
  const ex = Object.assign({graceDays:3, action:'warn', remindDays:7}, cfg.expiry || {});
  const exp = shopMeta && shopMeta.expiryDate;
  if(exp){
    const daysLeft = daysBetweenISO(toLocalISODate(new Date()), exp);
    if(daysLeft >= 0 && daysLeft <= ex.remindDays){
      _planBannerItems.push({level:'info', text:`Your plan ends in ${daysLeft} day(s) (${exp}). Please renew to avoid interruption.`});
    } else if(daysLeft < 0){
      const over = -daysLeft;
      if(over <= ex.graceDays){
        _planBannerItems.push({level:'warning', text:`Your plan expired on ${exp}. Please renew within ${ex.graceDays - over + 1} day(s).`});
      } else if(ex.action === 'block'){
        showAccessBlocked('Your plan has expired. Please renew to continue using the software.');
        return;
      } else if(ex.action === 'readonly'){
        readOnlyMode = true;
        _planBannerItems.push({level:'danger', text:`Your plan expired on ${exp}. The software is in view-only mode until you renew.`});
      } else {
        _planBannerItems.push({level:'danger', text:`Your plan expired on ${exp}. Please renew.`});
      }
    }
  }
  renderBanners();
}
/* ===================== CENTERED NOTICE POP-UPS (updates) ===================== */
// One calm pop-up in the middle of the screen that everybody reads once. It does not close by clicking outside.
function noticeLinesFrom(text){
  return String(text || '').split(/\r?\n/).map(l => l.replace(/^\s*[-•*✔✅▪●]+\s*/, '').trim()).filter(Boolean);
}
let _noticeOpen = false;
let _annTimer = null;
function _ensureNoticeStyle(){
  if(document.getElementById('ntStyle')) return;
  const st = document.createElement('style'); st.id = 'ntStyle';
  st.textContent = `
.nt-overlay{position:fixed;inset:0;z-index:3000;display:flex;align-items:center;justify-content:center;padding:18px;box-sizing:border-box;background:rgba(18,32,28,.58);-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px);animation:ntFade .2s ease-out}
.nt-card{width:min(470px,100%);max-height:min(86vh,640px);display:flex;flex-direction:column;background:#fffdf9;border-radius:24px;overflow:hidden;box-shadow:0 30px 80px rgba(0,0,0,.35),0 0 0 1px rgba(185,155,97,.35);animation:ntIn .32s cubic-bezier(.2,.9,.3,1.2);font-family:inherit;color:#2a2721}
.nt-head{position:relative;flex:none;padding:30px 24px 24px;text-align:center;color:#fff;background:linear-gradient(135deg,#174d42 0%,#1f6b5b 60%,#2a7d6a 100%)}
.nt-head::after{content:"";position:absolute;left:0;right:0;bottom:0;height:4px;background:linear-gradient(90deg,#b99b61,#e7d3a0,#b99b61)}
.nt-badge{width:66px;height:66px;margin:0 auto 12px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:32px;line-height:1;background:rgba(255,255,255,.14);box-shadow:inset 0 0 0 2px rgba(255,255,255,.35)}
.nt-title{margin:0;font-size:21px;font-weight:800;line-height:1.4}
.nt-intro{margin:6px 0 0;font-size:13.5px;opacity:.9}
.nt-body{padding:18px 22px 6px;overflow-y:auto}
.nt-list{list-style:none;margin:0;padding:0}
.nt-list li{display:flex;gap:11px;align-items:flex-start;padding:11px 12px;margin-bottom:8px;border-radius:14px;background:#f8f4ea;font-size:14.5px;line-height:1.65}
.nt-list li::before{content:"✓";flex:none;width:22px;height:22px;margin-top:2px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:#174d42;color:#fff;font-size:13px;font-weight:800}
.nt-foot{flex:none;padding:12px 22px 22px}
.nt-btn{width:100%;border:0;cursor:pointer;padding:14px 18px;border-radius:14px;font-size:16px;font-weight:800;color:#fff;background:linear-gradient(135deg,#174d42,#1f6b5b);box-shadow:0 8px 20px rgba(23,77,66,.32);transition:transform .08s,box-shadow .15s}
.nt-btn:hover{box-shadow:0 10px 26px rgba(23,77,66,.42)}
.nt-btn:active{transform:scale(.985)}
@keyframes ntFade{from{opacity:0}to{opacity:1}}
@keyframes ntIn{from{opacity:0;transform:translateY(18px) scale(.96)}to{opacity:1;transform:none}}`;
  document.head.appendChild(st);
}
// The pop-up's HTML (every piece of text is escaped).
function buildNoticeHTML(opts){
  const items = (opts.lines || []).map(l => '<li><span>' + escapeHtml(l) + '</span></li>').join('');
  return '<div class="nt-card" role="dialog" aria-modal="true">'
    + '<div class="nt-head"><div class="nt-badge">' + escapeHtml(opts.icon || '🎉') + '</div>'
    + '<h2 class="nt-title">' + escapeHtml(opts.title || '') + '</h2>'
    + (opts.intro ? '<p class="nt-intro">' + escapeHtml(opts.intro) + '</p>' : '') + '</div>'
    + (items ? '<div class="nt-body"><ul class="nt-list">' + items + '</ul></div>' : '')
    + '<div class="nt-foot"><button type="button" class="nt-btn">' + escapeHtml(opts.okLabel || 'ঠিক আছে, বুঝেছি') + '</button></div></div>';
}
// One calm pop-up in the middle of the screen. It is shown only when the Super Admin sends an "Update notice"
// (Admin Panel → Announcements); it does not close by clicking outside, so everybody reads it.
function showNoticePopup(opts){
  return new Promise(resolve=>{
    _ensureNoticeStyle();
    const old = document.getElementById('noticePopup'); if(old) old.remove();
    const wrap = document.createElement('div');
    wrap.id = 'noticePopup'; wrap.className = 'nt-overlay';
    wrap.innerHTML = buildNoticeHTML(opts);
    document.body.appendChild(wrap);
    _noticeOpen = true;
    wrap.querySelector('.nt-btn').addEventListener('click', ()=>{ wrap.remove(); _noticeOpen = false; resolve(); });
  });
}
// Super Admin: see exactly how the pop-up will look before sending it
function previewAnnouncement(){
  const title = (document.getElementById('anTitle') || {}).value || '';
  const msg = (document.getElementById('anMsg') || {}).value || '';
  if(!title.trim()){ showAlertDialog('আগে একটি শিরোনাম লিখুন। (Write a title first.)', {icon:'⚠️'}); return; }
  showNoticePopup({ icon:'🎉', title: title.trim(), lines: noticeLinesFrom(msg), okLabel:'ঠিক আছে, বুঝেছি' });
}
async function loadAnnouncements(){
  try{
    const list = await window.Firebase.listAnnouncements(15);
    const now = Date.now();
    let dismissed = [];
    try{ dismissed = JSON.parse(localStorage.getItem('sbAnnDismissed') || '[]'); }catch(e){}
    const visible = list.filter(a => (!a.expiresAt || a.expiresAt > now) && !dismissed.includes(a.id)
      && (a.target !== 'shops' || (a.shopIds || []).includes(currentShopId)));
    _announcements = visible.filter(a => a.level !== 'update');            // banners
    const popups = visible.filter(a => a.level === 'update');              // "update" notices: a centered pop-up, read once
    renderBanners();
    (async () => {
      for(const a of popups){
        if(_noticeOpen) break;           // one at a time; the next check shows the rest
        await showNoticePopup({ icon:'🎉', title: a.title || 'নতুন আপডেট', lines: noticeLinesFrom(a.message) });
        dismissAnnouncement(a.id);
      }
    })();
  }catch(e){ console.warn('Announcements not loaded', e); }
}
function dismissAnnouncement(id){
  try{
    const d = JSON.parse(localStorage.getItem('sbAnnDismissed') || '[]'); d.push(id);
    localStorage.setItem('sbAnnDismissed', JSON.stringify(d.slice(-100)));
  }catch(e){}
  _announcements = _announcements.filter(a => a.id !== id);
  renderBanners();
}
// after login: read the plans/expiry rules/maintenance flag + announcements (2 small reads), note the login time, then re-check every 10 minutes
async function loadAppPolicy(){
  if(currentUid === SUPER_ADMIN_UID) return;
  const refresh = async () => {
    try{ appConfig = await window.Firebase.getAppConfig(); }catch(e){ console.warn('Config not loaded', e); }
    enforceAccessPolicy();
  };
  await refresh();
  loadAnnouncements();
  window.Firebase.touchLogin(currentShopId);
  clearInterval(_policyTimer);
  _policyTimer = setInterval(refresh, 10 * 60 * 1000);
}
function retryAuthInit(){
  if(_lastAuthUser) initAfterAuth(_lastAuthUser); else location.reload();
}
function showLoginScreen(msg){
  clearInterval(_policyTimer); appConfig = null; _announcements = [];
  applyShopMeta(null, false); readOnlyMode = false; _planBannerItems = []; renderBanners();
  hideAppLoading();
  document.getElementById('appRoot').style.display = 'none';
  document.getElementById('loginModal').classList.add('show');
  const err = document.getElementById('loginError');
  if(msg){ err.textContent = msg; err.style.display = 'block'; }
  else { err.style.display = 'none'; }
  const resetMsg = document.getElementById('resetMsg');
  const resetErr = document.getElementById('resetErr');
  if(resetMsg) resetMsg.style.display = 'none';
  if(resetErr) resetErr.style.display = 'none';
}
/* ---- Top banners (offline / not saved) ----
   They are fixed to the top. syncBanners() stacks them one under the other and tells the page how much space they take,
   so the page moves down instead of the banner hiding the top bar. */
let _bannerH = -1;
function syncBanners(){
  try{
    const off = document.getElementById('offlineBanner'), uns = document.getElementById('unsavedBanner');
    let h = 0;
    if(off && off.style.display === 'block'){ off.style.top = '0px'; h += Number(off.offsetHeight) || 0; }
    if(uns){ uns.style.top = h + 'px'; h += Number(uns.offsetHeight) || 0; }
    if(h === _bannerH) return;
    _bannerH = h;
    document.documentElement.style.setProperty('--banner-h', h + 'px');
    if(document.body && document.body.classList) document.body.classList.toggle('banner-on', h > 0);
  }catch(e){}
}
window.addEventListener('resize', syncBanners);
function updateOnlineBanner(){
  const b = document.getElementById('offlineBanner');
  if(b) b.style.display = navigator.onLine ? 'none' : 'block';
  syncBanners();
}
window.addEventListener('online', updateOnlineBanner);
window.addEventListener('offline', updateOnlineBanner);
async function doLogin(){
  const email = document.getElementById('loginEmail').value.trim();
  const password = document.getElementById('loginPassword').value;
  if(!email || !password){ showLoginScreen('Please enter email and password.'); return; }
  try{
    await window.Firebase.login(email, password);
  }catch(e){
    const code = (e && e.code) || '';
    if(code === 'auth/network-request-failed') showLoginScreen('Network problem — please check your internet connection and try again.');
    else if(code === 'auth/too-many-requests') showLoginScreen('Too many attempts. Please wait a few minutes and try again.');
    else showLoginScreen('Login failed — incorrect email or password.');
  }
}
async function handleForgotPassword(){
  const msgEl = document.getElementById('resetMsg');
  const errEl = document.getElementById('resetErr');
  msgEl.style.display = 'none';
  errEl.style.display = 'none';
  const email = document.getElementById('loginEmail').value.trim();
  if(!email){
    errEl.textContent = 'আগে ইমেইল ঠিকানাটি লিখুন।';
    errEl.style.display = 'block';
    return;
  }
  try{
    await window.Firebase.forgotPassword(email);
    msgEl.textContent = 'রিসেট লিংক আপনার ইমেইলে পাঠানো হয়েছে। ইনবক্স চেক করুন।';
    msgEl.style.display = 'block';
  }catch(e){
    console.error(e);
    if(e.code === 'auth/user-not-found'){
      errEl.textContent = 'এই ইমেইলে কোনো অ্যাকাউন্ট পাওয়া যায়নি।';
    } else if(e.code === 'auth/invalid-email'){
      errEl.textContent = 'সঠিক ইমেইল ঠিকানা লিখুন।';
    } else {
      errEl.textContent = 'ইমেইল পাঠানো যায়নি। ঠিকানা যাচাই করে আবার চেষ্টা করুন।';
    }
    errEl.style.display = 'block';
  }
}
async function doLogout(){
  // [ফিক্স #13] আগে লগ লেখা শেষ হবে, তারপর sign-out (নইলে permission error-এ লগ হারিয়ে যেত)
  // নেট ধীর/অফলাইন হলে সর্বোচ্চ ২ সেকেন্ড অপেক্ষা, তারপর যেভাবেই হোক লগআউট
  try{
    await Promise.race([
      logRegularAction('Logout', 'User logged out'),
      new Promise(res => setTimeout(res, 2000))
    ]);
  }catch(e){ console.warn('Logout log failed', e); }
  if(unsubscribeState){ unsubscribeState(); unsubscribeState = null; }
  stopAdminNotifWatcher();
  currentUid = null;
  { // a clean logout also removes the shop's copy from this device (shared computers). Un-uploaded work is never deleted.
    const _shop = currentShopId, _uid = _lastAuthUser && _lastAuthUser.uid;
    if(!_localDirty && !_unsaved){
      if(_shop) idbDel('shop:' + _shop).catch(()=>{});
      if(_uid) idbDel('session:' + _uid).catch(()=>{});
    }
  }
  currentShopId = null;
  currentRole = 'Admin';
  currentPermissions = null;
  _lastAuthUser = null;
  _offlineStart = false; _netDown = false; _localDirty = false;
  _posResetPending = true;
  window.Firebase.logout();
}
function getEffectiveScreens(){
  const base = currentRole==='Admin'
    ? PERMISSION_SCREENS.map(s=>s.key)
    : (Array.isArray(currentPermissions) && currentPermissions.length ? currentPermissions : (ROLE_DEFAULT_PERMISSIONS[currentRole] || []));
  return base.filter(k => featureOn(k));   // a module switched off by the Super Admin disappears for everyone in that shop
}
// কোন স্ক্রিন খোলা যাবে — Admin Panel শুধু সুপার অ্যাডমিন, বাকিগুলো রোল/পারমিশন অনুযায়ী
function canOpenScreen(id){
  if(id === 'admin') return currentUid === SUPER_ADMIN_UID;
  return getEffectiveScreens().includes(id);
}
function applyPermissions(){
  const effective = getEffectiveScreens();

  document.querySelectorAll('[data-screen]').forEach(btn=>{
    const id = btn.getAttribute('data-screen');
    // অ্যাডমিন প্যানেল বাটন শুধুমাত্র সুপার অ্যাডমিন দেখতে পাবে
    if(id === 'admin') {
      btn.style.display = (currentUid === SUPER_ADMIN_UID) ? '' : 'none';
    } else {
      btn.style.display = effective.includes(id) ? '' : 'none';
    }
  });

  const isSuper = (currentUid === SUPER_ADMIN_UID);
  const bell = document.getElementById('adminBellBtn');
  if(bell) bell.style.display = isSuper ? '' : 'none';
  if(isSuper) startAdminNotifWatcher(); else stopAdminNotifWatcher();

  const addUserBtn = document.getElementById('addUserBtn');
  if(addUserBtn) addUserBtn.style.display = currentRole==='Admin' ? '' : 'none';

  const resetBtn = document.getElementById('resetDataBtn');
  if(resetBtn) resetBtn.style.display = currentRole==='Admin' ? '' : 'none';

  if(!effective.includes(currentScreenId) && currentScreenId !== 'admin'){
    show('dashboard');
  }
}
async function initAfterAuth(user){
  const seq = ++_authInitSeq;
  _lastAuthUser = user;
  showAppLoading('Loading your shop…');
  try{
    const emailEl = document.getElementById('loggedInEmail');
    if(emailEl) emailEl.textContent = user.email;
    currentUserEmail = user.email || '';
    currentUid = user.uid;

    // ---- who is this user and which shop is his? Needs internet the FIRST time on a device; afterwards it is remembered here ----
    let link = null, remote = null, offlineStart = false, recovered = false;
    try{
      if(navigator.onLine === false) throw Object.assign(new Error('offline'), {code:'unavailable'});
      // Is this user staff at someone's shop? Check for an existing link first, then check invites
      link = await withTimeout(window.Firebase.getStaffLink(user.uid), 8000);
      if(!link){
        const invite = await withTimeout(window.Firebase.getInvite(user.email), 8000);
        if(invite){
          await window.Firebase.linkStaff(user.uid, invite.ownerUid, invite.role, invite.name, user.email, invite.phone, invite.address, invite.permissions);
          await window.Firebase.deleteInvite(user.email);
          link = { ownerUid: invite.ownerUid, role: invite.role, name: invite.name, phone: invite.phone, address: invite.address, permissions: invite.permissions };
        }
      }
      if(link){
        currentShopId = link.ownerUid;
        currentRole = link.role || 'Cashier';
        currentPermissions = Array.isArray(link.permissions) && link.permissions.length ? link.permissions : null;
      } else {
        currentShopId = user.uid; // Independent owner — their own shop
        currentRole = 'Admin';
        currentPermissions = null;
      }
      applyFeatures(null, false);
      applyPermissions();              // menus are decided BEFORE anything is shown
      remote = await withTimeout(window.Firebase.loadState(currentShopId), 15000);
      idbSet('session:' + user.uid, { shopId: currentShopId, role: currentRole, permissions: currentPermissions, savedAt: Date.now() }).catch(()=>{});
    }catch(netErr){
      if(!isNetworkError(netErr)) throw netErr;
      // No internet: open the copy of the shop kept on this device (possible once he has logged in here with internet before)
      const sess = await idbGet('session:' + user.uid).catch(()=>null);
      const cached = sess ? await idbGet('shop:' + sess.shopId).catch(()=>null) : null;
      if(!sess || !cached || !cached.state) throw netErr;
      currentShopId = sess.shopId;
      currentRole = sess.role || 'Cashier';
      currentPermissions = sess.permissions || null;
      applyFeatures(null, false);
      applyPermissions();
      remote = cached.state;
      offlineStart = true;
      _localDirty = !!cached.dirty;
      window.Firebase.restoreBaseSnapshot(cached.base);
    }
    if(seq !== _authInitSeq) return; // a newer login/logout happened meanwhile
    // Work done offline earlier that was never uploaded (window closed / internet still off): take it back and merge it below
    if(!offlineStart && remote){
      const prev = await idbGet('shop:' + currentShopId).catch(()=>null);
      if(prev && prev.dirty && prev.state && prev.base && prev.base.data){
        remote = prev.state;
        window.Firebase.restoreBaseSnapshot(prev.base, true);   // the OLD base makes the merge with the server's newer data correct
        _localDirty = true; recovered = true;
      }
    }
    if(remote){
      state = remote;
      hydrateStateDefaults(state);
    } else {
      // No shop document. A shop can only be created by the Super Admin, so any other account is simply not activated.
      if(user.uid !== SUPER_ADMIN_UID){
        try{ await window.Firebase.logout(); }catch(e){}
        hideAppLoading();
        showLoginScreen();
        showAlertDialog('আপনার অ্যাকাউন্টের জন্য কোনো দোকান চালু করা নেই। অনুগ্রহ করে অ্যাডমিনের সাথে যোগাযোগ করুন।\n\n(No shop is activated for this account. Please contact the administrator.)', {icon:'🔒', title:'Account Not Activated'});
        return;
      }
      state = emptyState();
      await window.Firebase.saveState(currentShopId, state);
    }
    applyShopMeta(window.Firebase.getLastMeta(), false);   // modules, limits and plan dates set by the Super Admin
    applyPermissions();
    showApp();                       // only now the software becomes visible
    updateOnlineBanner();
    renderAll();
    hideAppLoading();
    _offlineStart = offlineStart;
    if(offlineStart){ _netDown = true; if(_localDirty) markUnsaved(); }
    loadAppPolicy();                 // expiry rules, maintenance, announcements (non-blocking)
    if(!_annTimer && user.uid !== SUPER_ADMIN_UID){ _annTimer = setInterval(()=>{ if(navigator.onLine !== false && !_offlineStart && currentShopId) loadAnnouncements(); }, 600000); }   // a new Update notice reaches open screens within ~10 minutes
    logRegularAction('Login', offlineStart ? 'User logged in (offline mode)' : 'User logged in successfully');
    refillInvoicePool();             // [স্পিড ফিক্স] প্রথম বিক্রির আগেই Invoice নম্বর রেডি (offline হলে নিজে থেকেই বাদ)
    setTimeout(optimizeStoredImages, 4000);
    setTimeout(checkDeviceClock, 2500);
    setTimeout(promptImageMigration, 3500);   // পুরনো প্রোডাক্ট ছবি থাকলে ব্যাকআপসহ সরানোর অফার
    if(!offlineStart){
      if(recovered){ await save(); }          // upload + merge the work that was waiting on this device
      startStateWatcher();
      persistLocalSoon(true);
    }
  }catch(e){
    console.error('initAfterAuth failed', e);
    if(seq === _authInitSeq){
      if(e && e.code === 'permission-denied') showAccessBlocked();
      else showAppLoadingError('Could not load your shop — please check your internet connection.');
    }
  }
}
// Live updates from other devices. While this device has changes the server does not have yet, incoming data is NOT swapped in
// (that would erase the unsent work) — the next save merges both sides properly.
function startStateWatcher(){
  if(!currentShopId || !window.Firebase) return;
  if(unsubscribeState) unsubscribeState();
  unsubscribeState = window.Firebase.watchState(currentShopId, function(remoteState){
    isRemoteUpdate = true;
    state = remoteState;
    hydrateStateDefaults(state);
    renderAll();
    isRemoteUpdate = false;
    persistLocalSoon();
  }, onStateListenerError, function(meta){ applyShopMeta(meta); persistLocalSoon(); }, function(){ return _localDirty || _unsaved; });
}
function startAuthFlow(){
  window.Firebase.onAuthChange(function(user){
    if(user){ initAfterAuth(user); }
    else { showLoginScreen(); }
  });
}
if(window.Firebase){
  startAuthFlow(); // firebase-init.js already finished loading before this ran
} else {
  window.addEventListener('firebase-ready', startAuthFlow); // wait for it
}

/* ===== Excel / CSV Bulk Import ===== */
function normalizeHeader(h){ return String(h||'').toLowerCase().replace(/[^a-z0-9]/g,''); }
const IMPORT_HEADER_MAP = {
  name: ['name','productname','product','item','itemname'],
  sku: ['sku','barcode','skubarcode','code'],
  purchase: ['purchase','purchaseprice','cost','costprice','buyprice'],
  sell: ['sell','sellprice','price','saleprice','sellingprice'],
  stock: ['stock','qty','quantity','openingstock','stockqty'],
  emoji: ['emoji','icon'],
  category: ['category'],
  brand: ['brand'],
  unit: ['unit'],
};
function mapImportRow(row){
  const entries = Object.keys(row).map(k=>[normalizeHeader(k), row[k]]);
  const result = {};
  Object.keys(IMPORT_HEADER_MAP).forEach(field=>{
    for(const alias of IMPORT_HEADER_MAP[field]){
      const found = entries.find(([k])=>k===alias);
      if(found !== undefined){ result[field] = found[1]; break; }
    }
  });
  return result;
}
async function handleExcelImport(event){
  if(!needFeature('importExport.import')) return;
  if(!featureOn('importExport')) return; 
  const file = event.target.files[0];
  event.target.value = '';
  if(!file) return;
  if(typeof XLSX === 'undefined'){ showAlertDialog('Import library is loading, please try again in a moment.', {icon:'⏳'}); return; }
  try{
    const buf = await file.arrayBuffer();
    const workbook = XLSX.read(buf, {type:'array'});
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(sheet, {defval:''});
    if(!rows.length){ showAlertDialog('No data found in the file.', {icon:'⚠️'}); return; }

    const ok = await showConfirmDialog(`${rows.length} rows found in the file. Matching SKUs will update existing products; others will be added as new. Continue?`, {icon:'📥', title:'Confirm Import', okLabel:'Yes, import'});
    if(!ok) return;

    let added=0, updated=0, skipped=0;
    rows.forEach(row=>{
      const m = mapImportRow(row);
      const name = String(m.name||'').trim();
      if(!name){ skipped++; return; }
      const sku = String(m.sku||'').trim();
      const purchase = parseFloat(m.purchase)||0;
      const sell = parseFloat(m.sell)||0;
      const stock = parseFloat(m.stock)||0;
      const emoji = m.emoji ? sanitizeEmoji(m.emoji) : '';
      const category = String(m.category||'').trim();
      const brand = String(m.brand||'').trim();
      const unit = String(m.unit||'').trim();
      const existing = sku ? state.products.find(p=>p.sku && p.sku.toLowerCase()===sku.toLowerCase()) : null;
      if(existing){
        existing.name = name;
        existing.purchase = purchase;
        existing.sell = sell;
        const _impBefore = stockSnapshotOf(existing);
        existing.stock = stock;
        logStockChanges(_impBefore, stockSnapshotOf(existing), 'Excel import');
        if(emoji) existing.emoji = emoji;
        if(category) existing.category = category;
        if(brand) existing.brand = brand;
        if(unit) existing.unit = unit;
        updated++;
      } else {
        state.products.push({
          id: uid(),
          emoji: emoji || '📦',
          name, purchase, sell, stock,
          sku: sku || ('SKU-'+Math.floor(Math.random()*9000+1000)),
          category, brand, unit, productType:'simple', variations:[],
        });
        added++;
      }
      ensureMetaLists();
      [['categories',category],['brands',brand],['units',unit]].forEach(([listName,val])=>{
        if(val && !state[listName].some(x=>x.name.toLowerCase()===val.toLowerCase())) state[listName].push({id:uid(), name:val});
      });
    });
    save();
    renderProductsTable(); renderPOSGrid(); renderDashboard();
    let msg = `${added} new products added\n${updated} products updated`;
    if(skipped) msg += `\n${skipped} rows skipped (name was empty)`;
    showAlertDialog(msg, {icon:'✅', title:'Import Complete'});
  }catch(e){
    console.error(e);
    showAlertDialog('Could not read the file. Check that it is a valid .xlsx/.xls/.csv file.', {icon:'❌', title:'Import Failed'});
  }
}
function downloadProductTemplate(){
  if(!needFeature('importExport.template')) return;
  if(!featureOn('importExport')) return;
  if(typeof XLSX === 'undefined'){ showAlertDialog('Library is loading, please try again in a moment.', {icon:'⏳'}); return; }
  const sample = [
    {Name:'Miniket Rice 5kg', SKU:'RC-5001', Purchase:320, Sell:350, Stock:24, Emoji:'🍚', Category:'Grocery', Brand:'Miniket', Unit:'Pieces (Pcs)'},
    {Name:'Example Product', SKU:'EX-0001', Purchase:100, Sell:150, Stock:10, Emoji:'📦', Category:'', Brand:'', Unit:''},
  ];
  const ws = XLSX.utils.json_to_sheet(sample);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Products');
  XLSX.writeFile(wb, 'product_import_template.xlsx');
}

/* ===== Barcode Print System (Ultimate POS style) — one label per page ===== */
const LABEL_SIZES = {
    '50x25': {label:'50mm x 25mm (Common)', width:50, height:25},
    '40x30': {label:'40mm x 30mm (Small)', width:40, height:30},
    '50x30': {label:'50mm x 30mm (Medium)', width:50, height:30},
};
const LABEL_DEFAULT_SIZE_KEY = '50x25';
const LABEL_INFO_FIELDS = [
  {id:'name', label:'Product Name', checked:true, size:11},
  {id:'sku', label:'SKU (below barcode)', checked:true, size:10},
  {id:'mrp', label:'MRP (price tag)', checked:true, size:11},
];
let labelSelection = {}; // productId -> qty (in-memory only, resets per session)
let labelQtyDraft = {};
let _labelKeepPreselect = false;   // true only when the Products screen sent specific products to the Barcode screen
let _labelPrintStarted = false;  // qty typed for a product that is not ticked yet — used when it is ticked later

function getLabelPrefs(){ return (state && state.settings && state.settings.labelPrefs) || {}; }
function getSavedLabelSizes(){ return (state && state.settings && Array.isArray(state.settings.labelSizes)) ? state.settings.labelSizes : []; }
function _sizeKeyFor(w,h){ return 'c' + String(w).replace('.','_') + 'x' + String(h).replace('.','_'); }

function renderBarcodePrintScreen(){
  const prefs = getLabelPrefs();
  renderLabelInfoFieldsUI();
  const sizeSel = document.getElementById('labelSizeSelect');
  if(sizeSel){
    sizeSel.innerHTML = Object.entries(LABEL_SIZES).map(([k,v])=>`<option value="${k}">${v.label}</option>`).join('')
      + getSavedLabelSizes().map(z=>`<option value="${escapeHtml(z.key)}">${z.width}mm x ${z.height}mm (Saved)</option>`).join('')
      + '<option value="custom">Custom Size...</option>';
    const want = prefs.sizeKey;
    const exists = want && Array.from(sizeSel.options).some(o=>o.value===want);
    sizeSel.value = exists ? want : LABEL_DEFAULT_SIZE_KEY;
  }
  const lay = document.getElementById('labelLayoutSelect');
  if(lay && prefs.layout) lay.value = prefs.layout;
  const bm = document.getElementById('labelBarcodeMode');
  if(bm) bm.value = prefs.barcodeMode || 'auto';
  const dp = document.getElementById('labelDpi');
  if(dp) dp.value = prefs.dpi || '203';
  const cw = document.getElementById('labelCustomWidth'), ch = document.getElementById('labelCustomHeight');
  if(cw && prefs.customW) cw.value = prefs.customW;
  if(ch && prefs.customH) ch.value = prefs.customH;
  labelSizeChanged(false);
  renderLabelProductsTable();
  updateLabelSelCount();
}
function updateLabelSelCount(){
  const el = document.getElementById('labelSelCount');
  if(!el) return;
  const n = Object.keys(labelSelection).length;
  el.textContent = n; el.style.display = n ? '' : 'none';
}
// Custom সিলেক্ট করলে Width/Height ইনপুট দেখাবে; Saved সাইজ সিলেক্ট করলে Delete বাটন দেখাবে
function labelSizeChanged(persist){
  const key = (document.getElementById('labelSizeSelect')||{}).value;
  const isCustom = key === 'custom';
  const isSaved = getSavedLabelSizes().some(z=>z.key===key);
  ['labelCustomWidthWrap','labelCustomHeightWrap'].forEach(id=>{
    const el = document.getElementById(id);
    if(el) el.style.display = isCustom ? '' : 'none';
  });
  const wrap = document.getElementById('labelSizeActionsWrap');
  if(wrap) wrap.style.display = (isCustom || isSaved) ? '' : 'none';
  const sb = document.getElementById('labelSaveSizeBtn'); if(sb) sb.style.display = isCustom ? '' : 'none';
  const db = document.getElementById('labelDeleteSizeBtn'); if(db) db.style.display = isSaved ? '' : 'none';
  if(persist) saveLabelPrefs();
}
function _readCustomSize(){
  const w = parseFloat(document.getElementById('labelCustomWidth')?.value);
  const h = parseFloat(document.getElementById('labelCustomHeight')?.value);
  const ok = isFinite(w) && isFinite(h) && w >= 20 && w <= 210 && h >= 15 && h <= 297;
  return ok ? {w, h} : null;
}
// Custom সাইজ একবার সেভ করলে পরে লিস্ট থেকে সরাসরি সিলেক্ট করা যায় (Firestore-এ সেভ হয়)
function saveCustomLabelSize(silent){
  if(!needFeature('barcodePrint.customSize')) return;
  const c = _readCustomSize();
  if(!c){ showAlertDialog('Width 20–210 mm এবং Height 15–297 mm এর মধ্যে দিন।', {icon:'⚠️', title:'Invalid Size'}); return null; }
  if(isImpersonating) return null;
  const key = _sizeKeyFor(c.w, c.h);
  if(!Array.isArray(state.settings.labelSizes)) state.settings.labelSizes = [];
  if(!state.settings.labelSizes.some(z=>z.key===key)) state.settings.labelSizes.push({key, width:c.w, height:c.h});
  state.settings.labelPrefs = Object.assign({}, state.settings.labelPrefs, {sizeKey:key});
  save();
  renderBarcodePrintScreen();
  if(!silent) showToast('✅ Size saved: ' + c.w + ' x ' + c.h + ' mm');
  return key;
}
async function deleteSavedLabelSize(){
  if(!needFeature('barcodePrint.customSize')) return;
  const key = document.getElementById('labelSizeSelect')?.value;
  const z = getSavedLabelSizes().find(x=>x.key===key);
  if(!z) return;
  const ok = await showConfirmDialog(`Delete saved size ${z.width} x ${z.height} mm?`, {danger:true, title:'Delete Size'});
  if(!ok) return;
  state.settings.labelSizes = state.settings.labelSizes.filter(x=>x.key!==key);
  state.settings.labelPrefs = Object.assign({}, state.settings.labelPrefs, {sizeKey:LABEL_DEFAULT_SIZE_KEY});
  save();
  renderBarcodePrintScreen();
}
function saveLabelPrefs(){
  if(isImpersonating || !state || !state.settings) return;
  const fields = {};
  LABEL_INFO_FIELDS.forEach(f=>{
    fields[f.id] = {
      checked: !!document.getElementById(`lf_${f.id}_chk`)?.checked,
      size: Math.min(30, Math.max(5, parseInt(document.getElementById(`lf_${f.id}_size`)?.value) || f.size))
    };
  });
  const prefs = {
    layout: document.getElementById('labelLayoutSelect')?.value || 'roll',
    sizeKey: document.getElementById('labelSizeSelect')?.value || LABEL_DEFAULT_SIZE_KEY,
    customW: document.getElementById('labelCustomWidth')?.value || '',
    customH: document.getElementById('labelCustomHeight')?.value || '',
    barcodeMode: document.getElementById('labelBarcodeMode')?.value || 'auto',
    dpi: document.getElementById('labelDpi')?.value || '203',
    fields
  };
  if(JSON.stringify(prefs) === JSON.stringify(state.settings.labelPrefs || {})) return;
  state.settings.labelPrefs = prefs;
  save();
}
// সাইজ অবজেক্ট ঠিক করা: preset / saved / custom। ভুল হলে null
function resolveLabelSize(){
  const key = document.getElementById('labelSizeSelect')?.value || LABEL_DEFAULT_SIZE_KEY;
  if(LABEL_SIZES[key]) return LABEL_SIZES[key];
  const saved = getSavedLabelSizes().find(z=>z.key===key);
  if(saved) return {label: saved.width + 'mm x ' + saved.height + 'mm', width: saved.width, height: saved.height};
  if(key === 'custom'){
    const c = _readCustomSize();
    if(!c){
      showAlertDialog('Custom সাইজ সঠিক নয়। Width ২০–২১০ mm এবং Height ১৫–২৯৭ mm এর মধ্যে দিন।', {icon:'⚠️', title:'Invalid Size'});
      return null;
    }
    saveCustomLabelSize(true); // ব্যবহার করা Custom সাইজ নিজে থেকেই সেভ হয়ে যায়
    return {label: c.w + 'mm x ' + c.h + 'mm', width: c.w, height: c.h};
  }
  return LABEL_SIZES[LABEL_DEFAULT_SIZE_KEY];
}
function renderLabelInfoFieldsUI(){
  const box = document.getElementById('labelInfoFieldsRows');
  if(!box) return;
  const pf = getLabelPrefs().fields || {};
  box.innerHTML = LABEL_INFO_FIELDS.map(f=>{
    const p = pf[f.id] || {};
    const checked = p.checked !== undefined ? p.checked : f.checked;
    const size = p.size || f.size;
    return `<div class="lf-item">
      <label class="lf-check"><input type="checkbox" id="lf_${f.id}_chk" ${checked?'checked':''} onchange="saveLabelPrefs()"><b>${f.label}</b></label>
      <div class="lf-size"><small class="sub">Font Size</small><input id="lf_${f.id}_size" type="number" min="5" max="30" value="${size}" onchange="saveLabelPrefs()"></div>
    </div>`;
  }).join('');
}
function renderLabelProductsTable(){
  const box = document.getElementById('labelProductsTableBody');
  if(!box) return;
  const q = (document.getElementById('labelProductSearch')?.value || '').toLowerCase();
  const list = getSellableItems().filter(p=>!q || p.name.toLowerCase().includes(q) || (p.sku||'').toLowerCase().includes(q));
  box.innerHTML = list.map(p=>{
    const checked = labelSelection.hasOwnProperty(p.key);
    const qty = checked ? labelSelection[p.key] : (labelQtyDraft.hasOwnProperty(p.key) ? labelQtyDraft[p.key] : (p.stock || 1));
    const displayName = p.variationValue ? `${p.name} (${p.variationValue})` : p.name;
    return `<tr data-search="${escapeHtml((displayName + ' ' + (p.sku||'')).toLowerCase())}" data-key="${escapeHtml(p.key)}" class="label-row" style="cursor:pointer" onclick="onLabelRowClick(event, '${escapeJsAttr(p.key)}')">
      <td><input type="checkbox" onchange="toggleLabelProduct('${escapeJsAttr(p.key)}', this.checked)" ${checked?'checked':''} style="width:16px;height:16px"></td>
      <td>${productIconHTML(p, 20)} ${escapeHtml(displayName)}</td>
      <td>${escapeHtml(p.sku||'-')}</td>
      <td>${p.stock}</td>
      <td><input type="number" min="1" value="${qty}" onclick="event.stopPropagation()" oninput="setLabelQty('${escapeJsAttr(p.key)}', this.value, true)" onchange="setLabelQty('${escapeJsAttr(p.key)}', this.value)" style="width:90px;padding:8px;border:1px solid var(--line);border-radius:8px"></td>
    </tr>`;
  }).join('') || `<tr><td colspan="5" class="sub" style="text-align:center;padding:20px 0">No products found</td></tr>`;
}
// [ফিক্স #23] প্রতি keystroke-এ পুরো টেবিল rebuild নয় — শুধু সারি hide/show
function filterLabelProductsTable(){
  const q = (document.getElementById('labelProductSearch')?.value || '').toLowerCase();
  const rows = document.querySelectorAll('#labelProductsTableBody tr[data-search]');
  if(!rows.length){ renderLabelProductsTable(); return; }
  rows.forEach(tr=>{ tr.style.display = (!q || tr.dataset.search.includes(q)) ? '' : 'none'; });
}
function toggleLabelProduct(key, isChecked){
  if(isChecked){
    const p = findSellable(key);
    // use the quantity the user already typed in this row; only if none was typed, default to the stock
    labelSelection[key] = labelQtyDraft.hasOwnProperty(key) ? labelQtyDraft[key] : (p ? (p.stock || 1) : 1);
  } else {
    if(labelSelection.hasOwnProperty(key)) labelQtyDraft[key] = labelSelection[key];   // remember it if ticked again
    delete labelSelection[key];
  }
  updateLabelSelCount();
}
// A click anywhere on the product row ticks / unticks it (the tick box and the quantity box keep their own behaviour)
function onLabelRowClick(ev, key){
  const t = ev && ev.target;
  if(t && t.closest && t.closest('input, button, select, a, label')) return;
  const tr = t && t.closest ? t.closest('tr') : null;
  const box = tr ? tr.querySelector('input[type="checkbox"]') : null;
  if(!box) return;
  box.checked = !box.checked;
  toggleLabelProduct(key, box.checked);
  const q = tr.querySelector('input[type="number"]');
  if(q && box.checked && labelSelection.hasOwnProperty(key)) q.value = labelSelection[key];
}
function setLabelQty(key, val, live){
  const raw = parseInt(val);
  if(live && isNaN(raw)) return;                       // while typing (box temporarily empty) change nothing
  const qty = Math.max(1, Math.min(1000, raw || 1));
  if(labelSelection.hasOwnProperty(key)) labelSelection[key] = qty;
  else labelQtyDraft[key] = qty;                        // not ticked yet: remember it for when it is ticked
}
function toggleAllLabelProducts(select){
  if(select){
    getSellableItems().forEach(p=>{ if(p.sku) labelSelection[p.key] = labelSelection[p.key] || (labelQtyDraft.hasOwnProperty(p.key) ? labelQtyDraft[p.key] : (p.stock || 1)); });
  } else {
    labelSelection = {};
    labelQtyDraft = {};
  }
  renderLabelProductsTable();
  updateLabelSelCount();
}
function readLabelOptions(){
  const opts = {barcodeMode: document.getElementById('labelBarcodeMode')?.value || 'auto', dpi: document.getElementById('labelDpi')?.value || '203'};
  LABEL_INFO_FIELDS.forEach(f=>{
    opts[f.id] = {
      checked: !!document.getElementById(`lf_${f.id}_chk`)?.checked,
      size: Math.min(30, Math.max(5, parseInt(document.getElementById(`lf_${f.id}_size`)?.value) || f.size)),
    };
  });
  return opts;
}
/* ---- Scan-friendly Code128 ----
   Problem before: the barcode was an SVG squeezed by CSS (max-width/max-height) so bar widths became random
   fractions of a printer dot, the quiet zone was ~1 mm, the SKU text sat inside the SVG and a dashed border was
   printed next to the bars. Now: the bar width is calculated in real millimetres (a multiple of the 203-dpi dot,
   0.125 mm), a proper 10-module quiet zone is kept, bars are tall, text is outside the SVG, no border. */
const LABEL_PX_MM = 0.2646;   // 1 CSS px in mm
const LABEL_DOT_MM = 0.125;   // 1 dot of a 203 dpi thermal printer
const BARCODE_MIN_DOTS = 3;   // a bar module should be at least 3 printer dots (0.375 mm) to scan reliably, even on cheap printers
function _labelDisplayName(p){ return p.variationValue ? `${p.name} (${p.variationValue})` : p.name; }

/* ---- Short numeric barcode: a stable 8-digit code per product/variant. It is stored on the product,
   never changes when the SKU is edited, and the POS/scanner/camera find the product by it. ---- */
let _barcodeDirty = false;
function _barcodeTargetFor(item){
  const p = state.products.find(x=>x.id===item.refId);
  if(!p) return null;
  if(item.variationId) return (p.variations||[]).find(v=>v.id===item.variationId) || null;
  return p;
}
function _usedBarcodeStrings(){
  const set = new Set();
  const add = x => { if(x) set.add(String(x).toLowerCase()); };
  state.products.forEach(p=>{
    add(p.sku); add(p.barcode); add(p.barcodeOld); add(p.barcode8);
    (p.variations||[]).forEach(v=>{ add(v.sku); add(v.barcode); add(v.barcodeOld); add(v.barcode8); });
  });
  return set;
}
/* ---- Internal EAN-13 ----
   Every scanner reads EAN-13 out of the box (that is what packaged products use). Code128 with letters / hyphens / spaces
   is often switched off on cheap scanners or typed wrongly by the keyboard layout — so labels now carry a numeric EAN-13.
   Prefix "2" is the range reserved worldwide for in-store codes, so it can never clash with a real product's barcode.
   The code is stored on the product, never changes when the SKU is edited, and the POS finds the product by it. */
function _eanCheck(d12){
  let sum = 0;
  for(let i=0;i<12;i++) sum += (+d12[i]) * (i%2 ? 3 : 1);
  return String((10 - sum%10) % 10);
}
function _isEAN13(v){ return /^\d{13}$/.test(v||'') && _eanCheck(v.slice(0,12)) === v[12]; }
function _ean8Check(d7){
  let sum = 0;
  for(let i=0;i<7;i++) sum += (+d7[i]) * (i%2 ? 1 : 3);
  return String((10 - sum%10) % 10);
}
function _isEAN8(v){ return /^\d{8}$/.test(v||'') && _ean8Check(v.slice(0,7)) === v[7]; }
// kind 'EAN13' (default, 13 digits) or 'EAN8' (8 digits, narrower — used on small labels)
function ensureShortBarcode(item, kind){
  const t = _barcodeTargetFor(item);
  if(!t) return null;
  const used = _usedBarcodeStrings();
  if(kind === 'EAN8'){
    if(_isEAN8(t.barcode8)) return t.barcode8;
    let seq = +state.settings.eanSeq8 || 0, code;
    do{ seq++; const base = '2' + String(seq).padStart(6,'0'); code = base + _ean8Check(base); }while(used.has(code));
    state.settings.eanSeq8 = seq; t.barcode8 = code; _barcodeDirty = true;
    return code;
  }
  if(_isEAN13(t.barcode)) return t.barcode;
  if(t.barcode && !t.barcodeOld) t.barcodeOld = t.barcode;   // earlier printed labels stay scannable
  let seq = +state.settings.eanSeq || 0, code;
  do{ seq++; const base = '2' + String(seq).padStart(11,'0'); code = base + _eanCheck(base); }while(used.has(code));
  state.settings.eanSeq = seq;
  t.barcode = code;
  _barcodeDirty = true;
  return code;
}
function _modulesFor(value, fmt){
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  JsBarcode(svg, value, {format:fmt, displayValue:false, width:1, height:10, margin:0, flat:true});
  return parseFloat(svg.getAttribute('width')) || 0;
}
// a real retail barcode in the SKU (EAN-13 / EAN-8 / UPC-A with a valid check digit) is printed as it is
function _bestFormat(v){
  if(/^\d{13}$/.test(v)){ try{ _modulesFor(v,'EAN13'); return 'EAN13'; }catch(e){} }
  if(/^\d{12}$/.test(v)){ try{ _modulesFor(v,'UPC'); return 'UPC'; }catch(e){} }
  if(/^\d{8}$/.test(v)){ try{ _modulesFor(v,'EAN8'); return 'EAN8'; }catch(e){} }
  return 'CODE128';
}
/* ===== How the barcode is drawn (important for scanning) =====
   A browser normally prints a barcode as a vector shape. The printer driver then converts it to dots and, wherever a bar edge
   falls between two dots, it makes a grey pixel that is dithered or rounded — so some bars come out one dot wider or narrower.
   On a thin barcode that is enough to make a scanner fail.
   So the barcode is now drawn as a bitmap in the printer's own resolution (203 or 300 dpi): every bar is a whole number of dots,
   pure black and white, no grey edges. Printed at 100% scale, the printer receives exactly the dots it should print. */
let _labelDpi = 203;
function _dotMm(){ return 25.4 / _labelDpi; }
function _kTarget(){ return Math.max(2, Math.round(0.34 / _dotMm())); }     // bar width in dots: 203dpi → 3 (0.375mm), 300dpi → 4 (0.34mm)
function _kMin(){ return Math.max(2, Math.ceil(0.25 / _dotMm() - 1e-6)); }  // thinnest acceptable bar (0.25mm)
// whole-dot bar width that fits the label; quiet zone (blank beside the bars) 10 modules, down to 6 only when needed
function _fitModule(modules, availW){
  const dot = _dotMm(), target = _kTarget();
  let pick = null;
  [10, 8, 6].forEach(q=>{
    const kmax = Math.floor(availW / dot / (modules + 2*q) + 1e-9);
    if(!pick && kmax >= target) pick = {quiet:q, dots:target};
  });
  if(pick) return pick;
  return {quiet:10, dots:Math.max(0, Math.floor(availW / dot / (modules + 20) + 1e-9))};
}
// কোন কোড ছাপা হবে: Auto = আসল EAN/UPC হলে সেটাই; নইলে ভেতরের EAN-13 (ছোট লেবেলে না আঁটলে EAN-8); "sku" = SKU-ই (Code128)
function decideBarcode(item, availW, mode){
  if(item.forceBarcode) return item.forceBarcode;
  const sku = String(item.sku||'');
  let f = 'CODE128';
  try{ f = _bestFormat(sku); }catch(e){}
  if(mode === 'sku') return {value:sku, format:f};
  if(f !== 'CODE128'){
    // a real retail barcode is kept only if it fits with bars thick enough to scan; otherwise the narrower internal code is used
    let ok = false;
    try{ ok = _fitModule(_modulesFor(sku, f), availW).dots >= _kTarget(); }catch(e){}
    if(ok) return {value:sku, format:f};
  }
  const useEan8 = _fitModule(95, availW).dots < _kTarget();     // EAN-13 is 95 modules; EAN-8 only 67
  const code = ensureShortBarcode(item, useEan8 ? 'EAN8' : 'EAN13');
  return code ? {value:code, format: useEan8 ? 'EAN8' : 'EAN13'} : {value:sku, format:f};
}
// Label layout (like a normal retail price tag): name / barcode / SKU / price — everything centred
function buildLabelInnerHTML(p, opts, bc){
  let html = '';
  if(opts.name.checked) html += `<div class="bl-line bl-name2" style="font-size:${opts.name.size}px">${escapeHtml(_labelDisplayName(p))}</div>`;
  html += `<svg class="bl-svg" data-code="${escapeHtml(bc.value)}" data-fmt="${bc.format}"></svg>`;
  if(opts.sku.checked) html += `<div class="bl-line bl-sku" style="font-size:${opts.sku.size}px">${escapeHtml(p.sku)}</div>`;
  if(opts.mrp.checked) html += `<div class="bl-line bl-mrp" style="font-size:${opts.mrp.size}px">MRP: ${fmt(p.sell)}</div>`;
  return html;
}
// bar height (mm) = space left after the text lines (at least 7 mm, at most 14 mm — plenty for any scanner)
function _labelBarHeight(labelH, opts){
  const lineMm = px => px * LABEL_PX_MM * 1.2;
  let used = 1.0;
  if(opts.name.checked) used += lineMm(opts.name.size) + 0.4;
  if(opts.sku.checked) used += lineMm(opts.sku.size) + 0.3;
  if(opts.mrp.checked) used += lineMm(opts.mrp.size) + 0.3;
  return Math.max(7, Math.min(14, labelH - used));
}
function renderBarcodeLabelsAndPrint(items, size, opts, layout){
  // এই ফাংশন অবশ্যই বাটন-ক্লিকের ভেতর থেকে সরাসরি ডাকতে হবে (কোনো await/setTimeout-এর পরে নয়)
  if(typeof JsBarcode === 'undefined'){
    showAlertDialog('বারকোড লাইব্রেরি লোড হয়নি। ইন্টারনেট চেক করে পেজ রিফ্রেশ করুন।', {icon:'⚠️'});
    return;
  }
  size = (size && size.width && size.height) ? size : LABEL_SIZES[LABEL_DEFAULT_SIZE_KEY];
  layout = layout === 'a4' ? 'a4' : 'roll';
  const mode = (opts.barcodeMode === 'sku') ? 'sku' : 'auto';
  _labelDpi = (+opts.dpi === 300) ? 300 : 203;
  const PAD = 0.4;                         // mm padding inside a label

  // label drawing area (mm)
  let labelW, labelH, layoutCSS, isA4 = (layout === 'a4'), cols = 1, rows = 1, GAP = 2.5, MARGIN = 8;
  if(isA4){
    const A4_W = 210, A4_H = 297;
    labelW = size.width; labelH = size.height;
    cols = Math.max(1, Math.floor((A4_W - 2*MARGIN + GAP) / (size.width + GAP)));
    rows = Math.max(1, Math.floor((A4_H - 2*MARGIN + GAP) / (size.height + GAP)));
    layoutCSS = `
  @page{ size:A4; margin:${MARGIN}mm; }
  #print-area .a4Sheet{ display:grid; grid-template-columns:repeat(${cols}, ${size.width}mm); grid-auto-rows:${size.height}mm; gap:${GAP}mm; page-break-after:always; break-after:page; }
  #print-area .a4Sheet:last-child{ page-break-after:auto; break-after:auto; }
  #print-area .barcodeLabel{ width:${size.width}mm; height:${size.height}mm; }`;
  } else {
    const PAGE_MX = 1, PAGE_MY = 1, CUT = 0.6;
    labelW = Math.max(5, size.width - 2*PAGE_MX);
    labelH = Math.max(5, size.height - 2*PAGE_MY - CUT);
    layoutCSS = `
  @page{ size:${size.width}mm ${size.height}mm; margin:${PAGE_MY}mm ${PAGE_MX}mm; }
  #print-area .barcodeLabelPage{ display:block; overflow:hidden; width:${labelW}mm; height:${labelH}mm; margin:0; padding:0; background:#fff; page-break-after:always; break-after:page; break-before:auto; }
  #print-area .barcodeLabelPage:last-child{ page-break-after:auto; break-after:auto; }
  #print-area .barcodeLabel{ width:100%; height:100%; }`;
  }
  const availW = labelW - 2*PAD;           // mm available for bars + quiet zones
  const barH = _labelBarHeight(labelH, opts);

  // decide the barcode content once per product, then build the labels
  const units = [];
  items.forEach(it=>{
    const bc = decideBarcode(it.product, availW, mode);
    const inner = buildLabelInnerHTML(it.product, opts, bc);
    for(let i=0;i<it.qty;i++) units.push(`<div class="barcodeLabel">${inner}</div>`);
  });
  if(_barcodeDirty){ _barcodeDirty = false; save(); }   // newly created codes are stored on the products

  let bodyHTML;
  if(isA4){
    const perPage = cols * rows, pages = [];
    for(let i=0;i<units.length;i+=perPage){ pages.push(units.slice(i, i+perPage)); }
    bodyHTML = pages.map(pageUnits=>`<div class="a4Sheet">${pageUnits.join('')}</div>`).join('');
  } else {
    bodyHTML = units.map(u=>`<div class="barcodeLabelPage">${u}</div>`).join('');
  }

  const css = `
  #print-area *{ box-sizing:border-box; }
  #print-area .barcodeLabel{ padding:${PAD}mm; border:0; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; background:#fff; color:#000; overflow:hidden; font-family:Inter,"Segoe UI","Noto Sans Bengali",Arial,sans-serif; }
  #print-area .bl-line{ width:100%; line-height:1.15; color:#000; text-align:center; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  #print-area .bl-name2{ font-weight:700; margin-bottom:0.4mm; }
  #print-area .bl-sku{ font-weight:600; letter-spacing:.6px; margin-top:0.3mm; }
  #print-area .bl-mrp{ font-weight:800; margin-top:0.3mm; }
  #print-area canvas.bl-svg{ display:block; flex:none; max-width:none; max-height:none; image-rendering:pixelated; image-rendering:crisp-edges; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
  ${layoutCSS}`;

  let tooDense = false;
  const dot = _dotMm();
  const heightDots = Math.max(20, Math.round(barH / dot));
  _labelPrintStarted = true;
  printHTMLNow(bodyHTML, css, function(area){
    area.querySelectorAll('svg.bl-svg').forEach(function(svg){
      const code = svg.getAttribute('data-code') || '';
      const fmtName = svg.getAttribute('data-fmt') || 'CODE128';
      try{
        const modules = _modulesFor(code, fmtName);
        const fit = _fitModule(modules, availW);
        if(fit.dots < _kMin()) tooDense = true;
        const k = Math.max(1, fit.dots);
        // a bitmap: 1 module = k whole printer dots, the quiet zone is white margin on both sides
        const canvas = document.createElement('canvas');
        canvas.className = 'bl-svg';
        JsBarcode(canvas, code, {format:fmtName, displayValue:false, width:k, height:heightDots, flat:true,
          margin:0, marginLeft:fit.quiet*k, marginRight:fit.quiet*k, background:'#ffffff', lineColor:'#000000'});   // margin:0 first (JsBarcode would otherwise add a 10px top/bottom margin)
        canvas.style.width = (canvas.width * dot).toFixed(3) + 'mm';
        canvas.style.height = (canvas.height * dot).toFixed(3) + 'mm';
        svg.replaceWith(canvas);
      }catch(e){
        // এই কোড বারকোডে বানানো যায়নি (যেমন বাংলা অক্ষর) — লেখা বসানো
        const d = document.createElement('div');
        d.textContent = code;
        svg.replaceWith(d);
      }
    });
  });
  if(tooDense){
    setTimeout(()=>showToast('⚠️ Label is too small for this barcode. Use a bigger label.', 'error'), 600);
  }
}
// A4 diagnostic sheet: six different barcodes at a big, clear size. Print it on ANY normal printer (paper) and scan each one.
// The pattern of which ones beep tells exactly where the problem is (scanner setting / our code type / the label printer).
function printScannerTestSheet(){
  if(!needFeature('barcodePrint.test')) return;
  if(typeof JsBarcode === 'undefined'){ showAlertDialog('বারকোড লাইব্রেরি লোড হয়নি। ইন্টারনেট চেক করে পেজ রিফ্রেশ করুন।', {icon:'⚠️'}); return; }
  const mk = base => base + _eanCheck(base);
  const mk8 = base => base + _ean8Check(base);
  const tests = [
    {id:'A', title:'Brand-style EAN-13 (starts with 890)', value:'8901234567890', fmt:'EAN13', note:'Same kind as products from other companies'},
    {id:'B', title:'Our shop code, EAN-13 (starts with 2)', value:mk('200000000001'), fmt:'EAN13', note:'What this POS prints on labels'},
    {id:'C', title:'Same as B but starts with 8', value:mk('800000000001'), fmt:'EAN13', note:'Only the first digit differs from B'},
    {id:'D', title:'EAN-8 (small labels)', value:mk8('2000001'), fmt:'EAN8', note:'Used on very small labels'},
    {id:'E', title:'UPC-A', value:'036000291452', fmt:'UPC', note:'American retail code'},
    {id:'F', title:'Code128 (the SKU text style)', value:'TRTRUT', fmt:'CODE128', note:'Used only if "The SKU text" is chosen'}
  ];
  const rows = tests.map(t => `<div class="ts-row"><div class="ts-info"><b>${t.id}. ${escapeHtml(t.title)}</b><div>${escapeHtml(t.note)}</div><div class="ts-val">Expected: ${escapeHtml(t.value)}</div></div><svg class="ts-bar" data-code="${escapeHtml(t.value)}" data-fmt="${t.fmt}"></svg></div>`).join('');
  const html = `<div class="ts-sheet"><h2>Scanner Test Sheet</h2><p>Print on normal paper at 100% scale (not "fit to page"). Scan A–F one by one into any text box (Notepad). Note which ones beep and what they type.</p>${rows}</div>`;
  const css = `
  @page{ size:A4; margin:12mm; }
  #print-area *{ box-sizing:border-box; }
  #print-area .ts-sheet{ font-family:Arial,sans-serif; color:#000; width:100%; }
  #print-area .ts-sheet h2{ margin:0 0 4mm; font-size:18pt; }
  #print-area .ts-sheet p{ margin:0 0 6mm; font-size:10pt; }
  #print-area .ts-row{ display:flex; align-items:center; justify-content:space-between; gap:8mm; padding:3.5mm 0; border-top:0.3mm solid #999; break-inside:avoid; }
  #print-area .ts-info{ font-size:10pt; line-height:1.4; }
  #print-area .ts-val{ font-family:"Courier New",monospace; font-size:10pt; margin-top:1mm; }
  #print-area svg.ts-bar{ flex:none; display:block; shape-rendering:crispEdges; }`;
  printHTMLNow(html, css, function(area){
    area.querySelectorAll('svg.ts-bar').forEach(function(svg){
      try{
        JsBarcode(svg, svg.getAttribute('data-code'), {format:svg.getAttribute('data-fmt'), displayValue:false, width:1, height:50, margin:0, flat:true, background:'#ffffff', lineColor:'#000000'});
        const modules = parseFloat(svg.getAttribute('width')) || 100, quiet = 10, mod = 0.4; // 0.4 mm per bar = clear and large
        svg.setAttribute('viewBox', `${-quiet} 0 ${modules + 2*quiet} 50`);
        svg.setAttribute('preserveAspectRatio', 'none');
        svg.removeAttribute('width'); svg.removeAttribute('height');
        svg.style.width = ((modules + 2*quiet) * mod).toFixed(2) + 'mm';
        svg.style.height = '20mm';
      }catch(e){ svg.replaceWith(document.createTextNode('(could not draw)')); }
    });
  });
}
// A one-label scan check: prints a fixed barcode so you can test the printer + scanner without choosing a product
function printScanTestLabel(){
  if(!needFeature('barcodePrint.test')) return;
  const size = resolveLabelSize();
  if(!size) return;
  const opts = readLabelOptions();
  opts.name.checked = true; opts.sku.checked = true; opts.mrp.checked = false;
  const base = '299999999999';
  const value = base + _eanCheck(base);
  const layout = document.getElementById('labelLayoutSelect')?.value || 'roll';
  renderBarcodeLabelsAndPrint([{product:{refId:null, variationId:null, name:'SCAN TEST', sku:value, sell:0, forceBarcode:{value, format:'EAN13'}}, qty:1}], size, opts, layout);
  showToast('Scan the printed label into any text box — it must type ' + value, 'info');
}
function previewAndPrintLabels(){
  const items = Object.entries(labelSelection).map(([key,qty])=>{
    const p = findSellable(key);
    return p && p.sku ? {product:p, qty:Math.max(1, Math.min(1000, qty||1))} : null;
  }).filter(Boolean);
  if(!items.length){ showAlertDialog('Select at least one product with a SKU/barcode.', {icon:'⚠️'}); return; }
  const opts = readLabelOptions();
  const size = resolveLabelSize();
  if(!size) return;
  const layout = document.getElementById('labelLayoutSelect')?.value || 'roll';
  saveLabelPrefs();
  _labelPrintStarted = false;
  renderBarcodeLabelsAndPrint(items, size, opts, layout);
  if(_labelPrintStarted){   // printed: start over with a fresh, empty list for the next job
    labelSelection = {}; labelQtyDraft = {};
    const _ls = document.getElementById('labelProductSearch'); if(_ls) _ls.value = '';
    renderLabelProductsTable(); updateLabelSelCount();
  }
}
// Quick actions from the Products screen — jump to the Barcode Print screen pre-selected
function printBarcodeLabel(id){
  const p = state.products.find(x=>x.id===id);
  if(!p) return;
  const isVariable = p.productType==='variable' && Array.isArray(p.variations) && p.variations.length;
  if(!isVariable && !p.sku){ showAlertDialog('This product has no SKU/barcode set. Please edit it and add a SKU first.', {icon:'⚠️'}); return; }
  labelSelection = {}; labelQtyDraft = {};
  getSellableItems().filter(x=>x.refId===id).forEach(x=>{ if(x.sku) labelSelection[x.key] = x.stock || 1; });
  _labelKeepPreselect = true;
  show('barcodePrint');
  renderBarcodePrintScreen();
}
function printAllBarcodeLabels(){
  const withSku = getSellableItems().filter(p=>p.sku);
  if(!withSku.length){ showAlertDialog('No products have a SKU/barcode set.', {icon:'⚠️'}); return; }
  labelSelection = {}; labelQtyDraft = {};
  withSku.forEach(p=>{ labelSelection[p.key] = Math.max(1, Math.min(50, p.stock||1)); });
  _labelKeepPreselect = true;
  show('barcodePrint');
  renderBarcodePrintScreen();
}

/* ===== Camera Barcode Scanner (webcam-based, no physical scanner needed) ===== */
let cameraScanActive = false;
let lastCameraScanCode = '';
let lastCameraScanTime = 0;
let _camStream = null, _camTimer = null, _camVideo = null, _camBusy = false;
async function openCameraScanner(){
  if(!featureOn('camera')) return;
  const modal = document.getElementById('scannerModal');
  const vp = document.getElementById('scannerViewport');
  if(!modal || !vp) return;
  modal.classList.add('show');
  cameraScanActive = true;
  // 1) The browser's built-in barcode detector (Chrome/Edge/Android) — far more accurate than the JS library
  try{
    if('BarcodeDetector' in window && navigator.mediaDevices && navigator.mediaDevices.getUserMedia){
      const sup = await BarcodeDetector.getSupportedFormats();
      const wanted = ['code_128','ean_13','ean_8','upc_a','upc_e','code_39'].filter(f=>sup.includes(f));
      if(wanted.includes('code_128')){ await startNativeScanner(vp, wanted); return; }
    }
  }catch(e){
    console.warn('Native barcode detector unavailable, using fallback scanner', e);
    stopNativeScanner();
  }
  // 2) Fallback: Quagga, tuned for dense barcodes (full-resolution camera, no downscaling)
  if(typeof Quagga === 'undefined'){
    showAlertDialog('Scanner is loading, please try again in a moment.', {icon:'⏳'});
    closeCameraScanner();
    return;
  }
  Quagga.init({
    inputStream:{ type:'LiveStream', target: vp,
      constraints:{ facingMode:'environment', width:{min:640, ideal:1920}, height:{min:480, ideal:1080} } },
    locator:{ patchSize:'medium', halfSample:false },
    numOfWorkers: Math.min(4, navigator.hardwareConcurrency || 2),
    frequency: 10,
    decoder:{ readers:['code_128_reader','ean_reader','ean_8_reader','upc_reader','upc_e_reader','code_39_reader'] },
    locate:true
  }, function(err){
    if(err){
      showAlertDialog('Could not start the camera. Please allow camera permission in your browser.', {icon:'🚫'});
      closeCameraScanner();
      return;
    }
    Quagga.start();
  });
  Quagga.onDetected(onCameraBarcodeDetected);
}
async function startNativeScanner(vp, formats){
  const stream = await navigator.mediaDevices.getUserMedia({ video:{ facingMode:{ideal:'environment'}, width:{ideal:1920}, height:{ideal:1080} }, audio:false });
  _camStream = stream;
  try{ await stream.getVideoTracks()[0].applyConstraints({advanced:[{focusMode:'continuous'}]}); }catch(e){}
  const v = document.createElement('video');
  v.setAttribute('playsinline', ''); v.muted = true; v.autoplay = true;
  v.style.cssText = 'width:100%;height:100%;object-fit:cover;position:absolute;inset:0';
  v.srcObject = stream;
  vp.insertBefore(v, vp.firstChild);
  _camVideo = v;
  await v.play();
  const detector = new BarcodeDetector({formats});
  _camTimer = setInterval(async ()=>{
    if(_camBusy || !cameraScanActive || v.readyState < 2) return;
    _camBusy = true;
    try{
      const found = await detector.detect(v);
      if(found && found.length) onCameraBarcodeDetected({codeResult:{code:found[0].rawValue, decodedCodes:[]}});
    }catch(e){}
    _camBusy = false;
  }, 120);
}
function stopNativeScanner(){
  if(_camTimer){ clearInterval(_camTimer); _camTimer = null; }
  if(_camStream){ _camStream.getTracks().forEach(t=>t.stop()); _camStream = null; }
  if(_camVideo){ _camVideo.remove(); _camVideo = null; }
  _camBusy = false;
}
function onCameraBarcodeDetected(result){
  if(!cameraScanActive) return;
  const code = result.codeResult.code;
  // Quagga sometimes mis-reads: ignore low-confidence results
  const errs = (result.codeResult.decodedCodes||[]).filter(x=>x && x.error !== undefined).map(x=>x.error);
  if(errs.length && (errs.reduce((a,b)=>a+b,0) / errs.length) > 0.2) return;
  const now = Date.now();
  if(code === lastCameraScanCode && now - lastCameraScanTime < 1500) return;
  lastCameraScanCode = code;
  lastCameraScanTime = now;
  const p = findSellableBySku(code);
  if(p){
    addToCart(p.key);
    closeCameraScanner();
    showAlertDialog(p.name + (p.variationValue ? ' (' + p.variationValue + ')' : '') + ' added to cart.', {icon:'✅', title:'Scan Successful'});
  } else {
    showToast('No product found for: ' + code, 'error');
  }
}
function closeCameraScanner(){
  cameraScanActive = false;
  document.getElementById('scannerModal').classList.remove('show');
  stopNativeScanner();
  try{
    if(typeof Quagga !== 'undefined'){ Quagga.offDetected(onCameraBarcodeDetected); Quagga.stop(); }
  }catch(e){}
}

/* ===== Global barcode scanner listener (works when the POS screen is active) ===== */
let currentUserEmail = '';
let scanBuffer = '';
let scanTimer = null;
let _lastScanAt = 0;   // when a barcode was last scanned (openReceipt ignores a "Pay" press that arrives right after a scan)
// After a scan / a finished sale the cursor goes back to the scan box, so the scanner's Enter can never press a button
// that was clicked earlier (Pay & Print, + / − in the cart ...). On touch-only screens we only drop the button focus,
// so the on-screen keyboard does not pop up.
function focusScanBox(){
  try{
    const posScreen = document.getElementById('pos');
    if(!posScreen || !posScreen.classList.contains('active')) return;
    const a = document.activeElement;
    if(a && typeof a.blur === 'function' && a.tagName !== 'INPUT' && a.tagName !== 'SELECT' && a.tagName !== 'TEXTAREA') a.blur();
    if(window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return;
    const box = document.getElementById('search');
    if(box) box.focus();
  }catch(e){}
}
function onGlobalScanKey(e){
  const posScreen = document.getElementById('pos');
  const productsScreen = document.getElementById('products');
  const posActive = posScreen && posScreen.classList.contains('active');
  const productsActive = productsScreen && productsScreen.classList.contains('active');

  if(!posActive && !productsActive) return;

  const tag = (e.target.tagName || '').toLowerCase();
  if(tag === 'textarea') return;

  if(e.key === 'Enter'){
    clearTimeout(scanTimer);
    if(scanBuffer.length >= 3){
      const code = scanBuffer;
      scanBuffer = '';
      // This Enter belongs to the scanner only: it must not also "click" whatever button happens to have the focus.
      e.preventDefault();
      e.stopPropagation();
      _lastScanAt = Date.now();

      if(posActive){
        const p = findSellableBySku(code);
        if(p) {
          addToCart(p.key);
          const box = document.getElementById('search');
          if(box) box.value = '';
        }
        focusScanBox();
      } else if(productsActive){
        const p = state.products.find(x=>(x.sku && x.sku.toLowerCase() === code.toLowerCase()) || (x.barcode && x.barcode === code) || (x.barcodeOld && x.barcodeOld === code) || (x.barcode8 && x.barcode8 === code));
        if(p){
          openEditProduct(p.id);
        } else {
          const searchBox = document.getElementById('productSearch');
          if(searchBox){ searchBox.value = code; filterProductsTable(); }
        }
      }
    }
    return;
  }

  if(tag === 'input' || tag === 'select') return;

  if(e.key.length === 1){ scanBuffer += e.key; }
  clearTimeout(scanTimer);
  scanTimer = setTimeout(()=>{ scanBuffer = ''; }, 300);
}
document.addEventListener('keydown', onGlobalScanKey, true);
// Enter inside any search box runs that search (the live search already runs while typing; Enter makes it explicit and, on a
// phone, closes the keyboard). The POS box (#search) has its own Enter handling above.
function onSearchEnter(e){
  if(e.key !== 'Enter' || e.isComposing) return;
  const el = e.target;
  if(!el || el.tagName !== 'INPUT' || !el.classList || !el.classList.contains('search') || el.id === 'search') return;
  e.preventDefault();
  if(el.id === 'returnInvoiceSearch') searchReturnInvoice();
  else el.dispatchEvent(new Event('input', {bubbles:true}));
  if(window.matchMedia && window.matchMedia('(pointer: coarse)').matches) el.blur();
}
document.addEventListener('keydown', onSearchEnter, true);
// Shows only the table rows that contain the typed text (used by the Customers, Due Ledger, Suppliers and Purchases screens).
function applyRowFilter(inputId, bodyId, fresh){
  const inp = document.getElementById(inputId), body = document.getElementById(bodyId);
  if(!inp || !body) return;
  const q = String(inp.value || '').trim().toLowerCase();
  if(fresh && !q) return;   // a table that was just redrawn with an empty search box needs no work (keeps big tables fast)
  const rows = Array.from(body.querySelectorAll('tr:not([data-nomatch])'));
  let shown = 0;
  rows.forEach(tr=>{
    const hit = !q || String(tr.textContent || '').toLowerCase().includes(q);
    tr.style.display = hit ? '' : 'none';
    if(hit) shown++;
  });
  const old = body.querySelector('tr[data-nomatch]'); if(old) old.remove();
  if(q && rows.length && !shown){
    const cols = (body.closest('table') && body.closest('table').querySelectorAll('thead th').length) || 5;
    body.insertAdjacentHTML('beforeend', '<tr data-nomatch="1"><td colspan="' + cols + '" class="sub" style="text-align:center;padding:16px 0">No matching results</td></tr>');
  }
}   // capture phase: runs before the focused button sees the key
/* ===================== NUMBER TO WORDS ===================== */
function amountInWords(n){
  n = r2(n);
  const taka = Math.floor(n + 1e-9), paisa = Math.round((n - taka) * 100);
  return numberToWords(taka) + ' Taka' + (paisa ? ' and ' + numberToWords(paisa) + ' Paisa' : '') + ' Only';
}
function numberToWords(num) {
  if (num === 0) return 'Zero';
  const a = ['','One','Two','Three','Four','Five','Six','Seven','Eight','Nine','Ten','Eleven','Twelve','Thirteen','Fourteen','Fifteen','Sixteen','Seventeen','Eighteen','Nineteen'];
  const b = ['','','Twenty','Thirty','Forty','Fifty','Sixty','Seventy','Eighty','Ninety'];
  const fn = (n) => {
    if (n < 20) return a[n];
    if (n < 100) return b[Math.floor(n/10)] + (n%10 ? ' ' + a[n%10] : '');
    if (n < 1000) return a[Math.floor(n/100)] + ' Hundred' + (n%100 ? ' ' + fn(n%100) : '');
    if (n < 100000) return fn(Math.floor(n/1000)) + ' Thousand' + (n%1000 ? ' ' + fn(n%1000) : '');
    if (n < 10000000) return fn(Math.floor(n/100000)) + ' Lakh' + (n%100000 ? ' ' + fn(n%100000) : '');
    return fn(Math.floor(n/10000000)) + ' Crore' + (n%10000000 ? ' ' + fn(n%10000000) : '');
  };
  return fn(Math.round(num));
}
/* ===================== STEP 3: ADVANCED CHARTS RENDERING ===================== */
function renderAdminCharts(shops) {
    // ১. টপ রেভিনিউ শপের বার-চার্ট তৈরি
    const topShopsBox = document.getElementById('adminTopShopsChart');
    
    const shopRevenue = shops.map(s => {
        let rev = 0;
        if(s.data && s.data.sales) {
            rev = s.data.sales.reduce((sum, sale) => sum + (sale.total || 0), 0);
        }
        return { 
            name: (s.data?.settings?.storeName || 'Unknown'), 
            revenue: rev 
        };
    }).sort((a,b) => b.revenue - a.revenue).slice(0, 5); // টপ ৫ শপ

    const maxRev = Math.max(1, ...shopRevenue.map(s => s.revenue || 0)); // [ফিক্স #4.1] সব revenue 0 হলেও divide-by-zero হবে না

    topShopsBox.innerHTML = shopRevenue.length ? shopRevenue.map(s => `
        <div class="chart-bar-container">
            <div class="chart-bar-label" title="${escapeHtml(s.name)}">${escapeHtml(s.name)}</div>
            <div class="chart-bar-track">
                <div class="chart-bar-fill" style="width:${(s.revenue/maxRev)*100}%"></div>
            </div>
            <b>${fmt(s.revenue)}</b>
        </div>
    `).join('') : '<div class="sub">No sales data available for this filter</div>';

    // ২. Active বনাম Blocked পাই-চার্ট (CSS দিয়ে বানানো)
    const statusBox = document.getElementById('adminStatusChart');
    
    const activeCount = shops.filter(s => s.status !== 'blocked').length;
    const blockedCount = shops.length - activeCount;
    const activePct = shops.length ? Math.round((activeCount / shops.length) * 100) : 0;
    const blockedPct = shops.length ? Math.round((blockedCount / shops.length) * 100) : 0;

    if (shops.length === 0) {
        statusBox.innerHTML = '<div class="sub">No shops data to display</div>';
    } else {
        // CSS conic-gradient দিয়ে পাই চার্ট বানানো হলো (কোনো লাইব্রেরি লাগেনি)
        const pieStyle = `background: conic-gradient(var(--green) 0% ${activePct}%, var(--red) ${activePct}% 100%)`;
        
        statusBox.innerHTML = `
            <div class="pie-chart-container" style="${pieStyle}"></div>
            <div class="pie-legend">
                <div><span class="legend-dot" style="background:var(--green)"></span> Active (${activeCount})</div>
                <div><span class="legend-dot" style="background:var(--red)"></span> Blocked (${blockedCount})</div>
            </div>
        `;
    }

    renderComparisonChart(shops);
}

/* ===================== STEP 4: INVITES & ACTIVITY LOGS ===================== */

// ১. ইনভাইটস লিস্ট রেন্ডার করা
async function renderAdminInvites(rethrow) {
  const box = document.getElementById('adminInvitesList');
  if(!box) return;
  
  try {
    const invites = await window.Firebase.getAllInvites();
    if (!invites.length) {
      box.innerHTML = '<div class="sub" style="padding:10px 0">No pending invites</div>';
      return;
    }
    
    box.innerHTML = invites.map(inv => `
      <div class="row">
        <div>
          <b>${escapeHtml(inv.name || inv.email)}</b>
          <div class="sub">${escapeHtml(inv.email)} · Role: ${escapeHtml(inv.role || 'N/A')}</div>
        </div>
        <button class="link danger" onclick="cancelAdminInvite('${escapeJsAttr(inv.email)}')">Cancel</button>
      </div>
    `).join('');
  } catch(e) {
    console.error(e);
    box.innerHTML = '<div class="sub danger">Failed to load invites. Press Refresh to try again.</div>';
    if(rethrow) throw e;
  }
}

// ২. ইনভাইট ক্যানসেল করার ফাংশন
async function cancelAdminInvite(email) {
  if (!currentUid || currentUid !== SUPER_ADMIN_UID) return;
  const confirmed = await showConfirmDialog(`Are you sure you want to cancel the invite for "${email}"?`, {danger:true, title:'Cancel Invite'});
  if (!confirmed) return;
  await window.Firebase.deleteInvite(email);
  showAlertDialog('Invite cancelled.', {icon:'✅'});
  renderAdminInvites();
}

// ৩. অ্যাক্টিভিটি লগ লিস্ট রেন্ডার করা
async function renderAdminLogs(rethrow) {
  const box = document.getElementById('adminActivityLogs');
  if(!box) return;
  
  try {
    const logs = await window.Firebase.getAdminLogs();
    if (!logs.length) {
      box.innerHTML = '<div class="sub" style="padding:10px 0">No admin activity recorded yet.</div>';
      return;
    }

    box.innerHTML = logs.slice(0, 30).map(log => {
      const date = new Date(log.timestamp);
      const timeStr = date.toLocaleString('en-GB', { day:'2-digit', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit' });
      
      let actionColor = '';
      if(log.action.includes('Deleted')) actionColor = 'var(--red)';
      else if(log.action.includes('Blocked')) actionColor = 'var(--red)';
      else if(log.action.includes('Reset')) actionColor = 'var(--gold)';
      else actionColor = 'var(--green)';
      
      return `
        <div class="row">
          <div>
            <b style="color:${actionColor}">${escapeHtml(log.action)}</b>
            <div class="sub">${escapeHtml(log.shopName || log.shopId)} · ${escapeHtml(log.adminEmail || '')}</div>
            <div class="sub">${timeStr}</div>
          </div>
        </div>
      `;
    }).join('');
  } catch(e) {
    console.error(e);
    box.innerHTML = '<div class="sub danger">Failed to load logs. Press Refresh to try again.</div>';
    if(rethrow) throw e;
  }
}

/* ===================== STEP 5: IN-APP NOTIFICATIONS ===================== */

/* notifications are now handled by the drawer code at the end of this file */
/* ================= BATCH 1 (added): Order Hold/Resume, Stock Adjustment, JSON Backup/Restore ================= */

// ১. Order Hold / Resume
function holdCurrentOrder(){
  if(!featureOn('hold')) return;
  if(!cart.length) return showAlertDialog('Cart is empty!');
  const t = computeTotals();
  const customer = (document.getElementById('posCustomer')||{}).value || 'Walk-in Customer';
  const discountValue = parseFloat((document.getElementById('discountValue')||{}).value) || 0;
  const discountType = (document.getElementById('discountType')||{}).value;
  const vatPercent = (document.getElementById('vatPercent')||{}).value;

  state.heldOrders.push({
    id: uid(), cart: JSON.parse(JSON.stringify(cart)), customer,
    discountValue, discountType, vatPercent, total: t.total, heldAt: Date.now()
  });
  save();
  cart = []; renderCart();
  showAlertDialog('Order held successfully!', {icon:'📌', title:'Hold Success'});
}
function openHeldOrdersModal(){
  if(!featureOn('hold')) return;
  renderHeldOrdersList();
  document.getElementById('heldOrdersModal').classList.add('show');
}
function closeHeldOrdersModal(){
  document.getElementById('heldOrdersModal').classList.remove('show');
}
function renderHeldOrdersList(){
  const box = document.getElementById('heldOrdersList');
  if(!box) return;
  const orders = state.heldOrders || [];
  if(!orders.length){
    box.innerHTML = '<div class="sub" style="padding:20px;text-align:center">No held orders right now.</div>';
    return;
  }
  box.innerHTML = orders.map((o, i) => {
    const itemCount = o.cart.reduce((a, c) => a + c.qty, 0);
    return `
      <div class="row" style="border-bottom:1px solid var(--line);padding:12px 0;display:flex;justify-content:space-between;align-items:center">
        <div>
          <b>${escapeHtml(o.customer || 'Walk-in Customer')}</b>
          <div class="sub">${itemCount} items · Total: ${fmt(o.total)} · Held at ${new Date(o.heldAt).toLocaleTimeString('en-US',{hour:'2-digit',minute:'2-digit'})}</div>
        </div>
        <div style="display:flex;gap:6px">
          <button class="link" onclick="resumeHeldOrder(${i})">Resume</button>
          <button class="link danger" onclick="deleteHeldOrder(${i})">Delete</button>
        </div>
      </div>
    `;
  }).join('');
}
function deleteHeldOrder(index){
  state.heldOrders.splice(index, 1);
  save();
  renderHeldOrdersList();
}
function resumeHeldOrder(index){
  const order = state.heldOrders[index];
  if(!order) return;
  if(cart.length){
    showConfirmDialog('Current cart is not empty. Replace it with the held order?', {title:'Resume Held Order'}).then(ok=>{
      if(ok) doResumeHeldOrder(index);
    });
    return;
  }
  doResumeHeldOrder(index);
}
function doResumeHeldOrder(index){
  const order = state.heldOrders[index];
  if(!order) return;
  cart = order.cart;
  if(document.getElementById('posCustomer')) document.getElementById('posCustomer').value = order.customer;
  if(document.getElementById('discountValue')) document.getElementById('discountValue').value = order.discountValue;
  if(document.getElementById('discountType')) document.getElementById('discountType').value = order.discountType;
  if(document.getElementById('vatPercent')) document.getElementById('vatPercent').value = order.vatPercent;
  state.heldOrders.splice(index, 1);
  save();
  closeHeldOrdersModal();
  renderCart(); renderPOSGrid();
  showToast('Order resumed successfully!', 'success');
}

// ২. Stock Adjustment (manual +/- stock with a logged reason)
function openStockAdjustment(){
  if(!featureOn('stockAdjust')) return;
  const items = getSellableItems();
  if(!items.length) return showAlertDialog('No products found.');
  openFormModal('Adjust Stock', [
    {id:'product', label:'Product', type:'select', options: items.map(p=>({value:p.key, label: p.name + (p.variationValue? ' ('+p.variationValue+')':'') + ' — Stock: ' + p.stock}))},
    {id:'qty', label:'Quantity (+ add / - deduct)', type:'number', value:0},
    {id:'reason', label:'Reason (e.g. Damaged, Lost, Recount)', type:'text', value:'Damaged'}
  ], (v)=>{
    const p = findSellable(v.product);
    const qty = parseInt(v.qty) || 0;
    if(!p){ showAlertDialog('Product not found.'); return false; }
    if(!qty){ showAlertDialog('Enter a valid non-zero quantity.'); return false; }
    adjustStock(v.product, qty);
    state.stockAdjustments.push({
      id: uid(), date: todayStr(), time: nowTime(),
      product: p.name + (p.variationValue? ' ('+p.variationValue+')':''),
      qty, reason: v.reason || 'Manual Adjustment'
    });
    save(); renderProductsTable(); renderPOSGrid();
    showAlertDialog('Stock adjusted successfully!', {icon:'✅'});
  });
}

// ৩. Data Backup (JSON) — full state export/import
function exportJSONBackup(){
  if(!needFeature('settings.backup')) return;
  const dataStr = JSON.stringify(state, null, 2);
  const blob = new Blob([dataStr], {type: 'application/json'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `pos_backup_${todayStr().replace(/[^0-9A-Za-z_-]/g, '_')}.json`;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
function importJSONBackup(event){
  if(!needFeature('settings.backup')) return;
  const file = event.target.files[0];
  if(!file) return;
  const reader = new FileReader();
  reader.onload = async (e) => {
    const ok = await showConfirmDialog('Replace all current data with this backup? This cannot be undone.', {danger:true, title:'Restore Data'});
    if(!ok){ event.target.value = ''; return; }
    try {
      const imported = JSON.parse(e.target.result);
      hydrateStateDefaults(imported);
      state = imported;
      save(); renderAll();
      showAlertDialog('Backup restored successfully!', {icon:'✅'});
    } catch(err) { showAlertDialog('Invalid JSON file!'); }
    event.target.value = '';
  };
  reader.readAsText(file);
}

/* ================= BATCH 2 (added): Dark Mode, Toast, WhatsApp Receipt, Loyalty Points, Sound ================= */

// ১. Dark Mode Toggle
function toggleDarkMode() {
  document.body.classList.toggle('dark');
  localStorage.setItem('sbpos_theme', document.body.classList.contains('dark') ? 'dark' : 'light');
}
// লোড হওয়ার সময় থিম সেট করা
if(localStorage.getItem('sbpos_theme') === 'dark') document.body.classList.add('dark');

// ২. Premium Toast Notification
function showToast(message, type = 'success') {
  let container = document.querySelector('.toast-container');
  if(!container) {
    container = document.createElement('div');
    container.className = 'toast-container';
    document.body.appendChild(container);
  }
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  container.appendChild(toast);

  setTimeout(() => toast.classList.add('show'), 10);
  setTimeout(() => {
    toast.classList.remove('show');
    setTimeout(() => toast.remove(), 300);
  }, 2500);
}

// ৩. Single Item Discount
function addDiscountToCart(index) {
  if(!needFeature('discount.item')) return;
  const line = cart[index];
  if(!line) return;
  const lineAmount = r2(line.price * line.qty);
  const usePct = (+line.discPct || 0) > 0;
  openFormModal(`Discount: ${line.name} (line total ${fmt(lineAmount)})`, [
    {id:'dtype', label:'Discount type', type:'select', value: usePct ? 'percent' : 'amount', options:[
      {value:'percent', label:'% Percent (of this item\'s line total)'},
      {value:'amount',  label:'৳ Amount (for ALL ' + line.qty + ' piece(s) together)'}
    ]},
    {id:'dvalue', label:'Discount value (0 = remove discount)', type:'number', value: usePct ? line.discPct : (line.disc || 0)}
  ], (v)=>{
    const cur = cart[index];
    if(!cur || cur !== line){ return true; }   // the cart changed while the box was open
    const val = parseFloat(v.dvalue);
    if(isNaN(val) || val < 0){ showAlertDialog('Please enter a valid discount (0 or more).'); return false; }
    if(v.dtype === 'percent'){
      if(val > 100){ showAlertDialog('Percent discount cannot be more than 100%.'); return false; }
      cur.discPct = val;
      if(val === 0) cur.disc = 0;                       // 0 removes the discount
      recalcLineDisc(cur);
    } else {
      cur.discPct = 0;
      cur.disc = lineDisc({price: cur.price, qty: cur.qty, disc: r2(val)});   // never more than the item's own amount
    }
    renderCart();
  });
}

// ৪. WhatsApp Receipt
let _lastSaleData = null;
function sendWhatsAppReceipt() {
  if(!_lastSaleData) return showToast('No receipt data found!', 'error');
  const d = _lastSaleData;
  let text = `🧾 *${d.storeName}*\nInvoice: ${d.invoice}\nDate: ${d.date} ${d.time}\nCustomer: ${d.customer}\n--------------------------------\n`;
  const _wm = receiptDiscountMode();
  d.items.forEach((i, n) => {
    const gross = r2(i.price*i.qty);
    text += `${n+1}. ${i.name} — ${i.qty} × ${fmt(i.price)} = ${fmt(gross)}\n`;
    if((i.disc||0) > 0) text += `    Discount ${discountLabel(i.disc, gross, +i.discPct, _wm)}\n`;
  });
  text += `--------------------------------\nSubtotal: ${fmt(d.subtotal)}\nDiscount: ${d.discount > 0 ? discountLabel(d.discount, d.subtotal, 0, _wm) : fmt(0)}\nVAT: +${fmt(d.vat)}\n*TOTAL: ${fmt(d.total)}*\nPaid: ${fmt(d.paid)}\nDue: ${fmt(d.due)}\n\nThank you for shopping!`;

  const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
  window.open(url, '_blank');
}

// ৫. Sound Effect (Beep) on successful sale
function playSuccessBeep() {
  try {
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const oscillator = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = 800;
    gainNode.gain.setValueAtTime(0.5, audioCtx.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.3);
    oscillator.connect(gainNode);
    gainNode.connect(audioCtx.destination);
    oscillator.start();
    oscillator.stop(audioCtx.currentTime + 0.3);
  } catch(e) {}
}

// ৬. Loyalty Points helper — ensures every customer record has a points field
function ensureCustomerPoints(){
  state.customers.forEach(c => { if(c.points === undefined) c.points = 0; });
}

/* ================= BATCH 3 (added): Due Receipt, Activity Log, Comparison Chart ================= */

// ১. Due Collection Receipt (প্রিন্ট করার ব্যবস্থা)
function openDueReceipt(customerName, amount, balance) {
  const receipt = document.getElementById('dueReceiptContent');
  if(!receipt) return;
  receipt.innerHTML = `
    <h3 style="text-align:center;margin:0 0 10px">${escapeHtml(state.settings.storeName || 'SB POS SYSTEM')}</h3>
    <p style="text-align:center;margin:2px 0">Due Collection Receipt</p>
    <div class="dash" style="border-top:1px dashed #111;margin:8px 0"></div>
    <div class="rline"><span>Date</span><span>${todayStr()} ${nowTime()}</span></div>
    <div class="rline"><span>Customer</span><span>${escapeHtml(customerName)}</span></div>
    <div class="rline"><span>Amount Received</span><span style="font-weight:bold">${fmt(amount)}</span></div>
    <div class="rline"><span>Remaining Due</span><span style="color:var(--red)">${fmt(balance)}</span></div>
    <div class="dash" style="border-top:1px dashed #111;margin:8px 0"></div>
    <p style="text-align:center;font-size:11px">Thank you</p>
  `;
  applyReceiptStyle();
  document.getElementById('dueReceiptModal').classList.add('show');
}
function closeDueReceiptModal() {
  document.getElementById('dueReceiptModal').classList.remove('show');
}

// ২. Regular Admin Activity Log (সেল, লগইন, লগআউট লগ করা)
let _pendingLogs = (function(){ try{ return JSON.parse(localStorage.getItem('sbpos_pending_logs') || '[]'); }catch(e){ return []; } })();
function _storePendingLogs(){ try{ localStorage.setItem('sbpos_pending_logs', JSON.stringify(_pendingLogs.slice(-300))); }catch(e){} }
function flushPendingLogs(){
  if(!window.Firebase || !currentShopId || navigator.onLine === false || !_pendingLogs.length) return;
  const list = _pendingLogs.splice(0); _storePendingLogs();
  list.forEach(l => { try{ window.Firebase.logRegularAction(currentShopId, l.action, l.details).catch(()=>{}); }catch(e){} });
}
async function logRegularAction(action, details) {
  if (currentShopId && window.Firebase) {
    if(navigator.onLine === false || _netDown){   // no internet: keep the log line, send it later
      _pendingLogs.push({ action, details: String(details || '') + ' (offline ' + nowTime() + ')' }); _storePendingLogs(); return;
    }
    try {
      await withTimeout(window.Firebase.logRegularAction(currentShopId, action, details), 8000);
    } catch (e) { console.warn("Logging failed", e); }
  }
}

// ৩. Comparison Chart (Super Admin - সেরা শপ বনাম সবচেয়ে খারাপ শপ)
function renderComparisonChart(shops) {
  const box = document.getElementById('adminTopShopsChart');
  if(!box || !shops.length) return;

  // টপ রেভিনিউ এবং লোয়েস্ট রেভিনিউ বের করা
  const revenueList = shops.map(s => {
    let revenue = 0;
    if (s.data && s.data.sales) revenue = s.data.sales.reduce((sum, sale) => sum + (sale.total || 0), 0);
    return { name: s.data?.settings?.storeName || 'Unknown', revenue: revenue };
  }).sort((a,b) => b.revenue - a.revenue);

  const best = revenueList[0];
  const worst = revenueList[revenueList.length - 1];

  let html = `
    <div style="margin-bottom:15px">
      <b style="color:var(--green)">🏆 Top Performer:</b> ${escapeHtml(best.name)} <span style="font-weight:normal">(${fmt(best.revenue)})</span>
    </div>
    <div style="margin-bottom:15px">
      <b style="color:var(--red)">📉 Lowest Performer:</b> ${escapeHtml(worst.name)} <span style="font-weight:normal">(${fmt(worst.revenue)})</span>
    </div>
  `;

  // আগের তুলনা টেক্সট মুছে নতুন করে বসানো (ডুপ্লিকেট রোধ)
  let cmp = document.getElementById('adminComparisonText');
  if(!cmp){
    cmp = document.createElement('div');
    cmp.id = 'adminComparisonText';
    box.appendChild(cmp);
  }
  cmp.innerHTML = html;
}

/* ================= BATCH 4 (added): Super Admin Direct Login (Impersonation) ================= */

// সুপার অ্যাডমিনের জন্য দোকানে "ঢুকে" দেখা
async function enterShopByAdmin(shopId) {
    if (currentUid !== SUPER_ADMIN_UID) return;

    // নিজের শপের লাইভ লিসেনার সাময়িকভাবে বন্ধ রাখা হচ্ছে, যাতে সেটা impersonation চলাকালীন state ওভাররাইট করতে না পারে
    if(unsubscribeState){ unsubscribeState(); unsubscribeState = null; }

    isImpersonating = true;
    originalShopId = currentShopId;
    currentShopId = shopId;

    // কার্ট এবং pending states রিসেট (আগের দোকানের কার্ট যেন নতুন দোকানে না আসে)
    cart = [];
    _pendingPurchaseRestore = null;

    const remote = await window.Firebase.loadState(shopId);
    state = remote ? remote : emptyState();
    hydrateStateDefaults(state);
    applyShopMeta(window.Firebase.getLastMeta(), false);   // see the shop exactly as its owner sees it

    renderAll();
    renderCart();
    show('dashboard');

    // UI আপডেট
    document.getElementById('adminBackBtn').style.display = 'inline-block';
    const adminNavBtn = document.querySelector('nav button[data-screen="admin"]');
    if(adminNavBtn) adminNavBtn.style.display = 'none';
    document.getElementById('pageTitle').textContent = 'Viewing Shop: ' + (state.settings.storeName || 'Unknown');
    showToast('দোকানে প্রবেশ করেছেন: ' + (state.settings.storeName || 'Unknown'), 'info');
}

// আবার সুপার অ্যাডমিন প্যানেলে ফিরে আসা
async function exitImpersonation() {
    if (!isImpersonating) return;

    isImpersonating = false;
    currentShopId = originalShopId;
    originalShopId = null;

    const remote = await window.Firebase.loadState(currentShopId);
    state = remote ? remote : emptyState();
    hydrateStateDefaults(state);
    applyShopMeta(null, false);
    enforceAccessPolicy();

    // নিজের শপের লাইভ লিসেনার আবার চালু করা
    unsubscribeState = window.Firebase.watchState(currentShopId, function(remoteState){
      isRemoteUpdate = true;
      state = remoteState;
      hydrateStateDefaults(state);
      renderAll();
      isRemoteUpdate = false;
    });

    renderAll();
    show('admin');

    // UI আপডেট
    document.getElementById('adminBackBtn').style.display = 'none';
    const adminNavBtn = document.querySelector('nav button[data-screen="admin"]');
    if(adminNavBtn) adminNavBtn.style.display = '';
    document.getElementById('pageTitle').textContent = 'Super Admin Dashboard';
    showToast('সুপার অ্যাডমিন প্যানেলে ফিরে এসেছেন', 'success');
}
/* ================= NEW FEATURE: DAILY EXPENSE LEDGER ================= */

// মাসের স্ট্রিং (YYYY-MM) বের করা, date ফরম্যাট নির্বিশেষে (todayStr() এর "06 Sep 2026" ফরম্যাট থেকেও কাজ করবে)
function expenseMonthKey(dateStr){
  if(!dateStr) return '';
  const d = new Date(dateStr);
  if(isNaN(d)) return '';
  return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0');
}

// ===== কাস্টম ক্যালেন্ডার (তারিখ ধরে খরচ ফিল্টার করার জন্য) =====
let currentCalYear = new Date().getFullYear();
let currentCalMonth = new Date().getMonth();
let selectedExpenseDate = null;
let expenseFilterMode = 'all'; // 'all' (default: everything) | 'month' | 'date'

function toggleCalendar() {
    const cal = document.getElementById('customCalendar');
    if (cal.style.display === 'none') {
        renderCalendarGrid();
        cal.style.display = 'block';
    } else {
        cal.style.display = 'none';
    }
}
function changeCalendarMonth(delta) {
    currentCalMonth += delta;
    if (currentCalMonth > 11) { currentCalMonth = 0; currentCalYear++; }
    if (currentCalMonth < 0) { currentCalMonth = 11; currentCalYear--; }
    renderCalendarGrid();
}
function renderCalendarGrid() {
    const grid = document.getElementById('calGrid');
    const label = document.getElementById('calMonthYearLabel');
    const monthNames = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    label.textContent = monthNames[currentCalMonth] + ' ' + currentCalYear;

    let html = '<div class="day-header">Su</div><div class="day-header">Mo</div><div class="day-header">Tu</div><div class="day-header">We</div><div class="day-header">Th</div><div class="day-header">Fr</div><div class="day-header">Sa</div>';

    const firstDay = new Date(currentCalYear, currentCalMonth, 1).getDay();
    const daysInMonth = new Date(currentCalYear, currentCalMonth + 1, 0).getDate();

    for (let i = 0; i < firstDay; i++) html += '<div class="empty"></div>';

    const today = new Date();
    for (let d = 1; d <= daysInMonth; d++) {
        const isSelected = selectedExpenseDate && selectedExpenseDate.getDate() === d && selectedExpenseDate.getMonth() === currentCalMonth && selectedExpenseDate.getFullYear() === currentCalYear;
        const isToday = today.getDate() === d && today.getMonth() === currentCalMonth && today.getFullYear() === currentCalYear;
        html += `<div class="${isSelected ? 'selected' : ''} ${isToday ? 'pill' : ''}" onclick="selectExpenseDate(${d})">${d}</div>`;
    }
    grid.innerHTML = html;
}
function selectExpenseDate(d) {
    selectedExpenseDate = new Date(currentCalYear, currentCalMonth, d);
    document.getElementById('customCalendar').style.display = 'none';
    document.getElementById('expenseDateLabel').textContent = selectedExpenseDate.toLocaleDateString('en-GB', {day:'2-digit', month:'short', year:'numeric'});
    renderExpenseLedger();
}
function resetExpenseFilter() {
    selectedExpenseDate = null;
    expenseFilterMode = 'all';
    document.getElementById('expenseDateLabel').textContent = 'Select Date';
    document.getElementById('customCalendar').style.display = 'none';
    renderExpenseLedger();
}

// ===== খরচ যোগ করার মডাল (ক্যাটাগরি ড্রপডাউন + নতুন ক্যাটাগরি যোগ) =====
function ensureExpenseCategories(){
    // [ফিক্স #28] ক্যাটাগরি লিস্ট খালি হলে 'General' অটো যোগ হবে — নইলে খরচ সেভই করা যেত না
    if(!Array.isArray(state.expenseCategories)) state.expenseCategories = [];
    if(!state.expenseCategories.length) state.expenseCategories.push('General');
}
function openExpenseModal() {
  if(!needFeature('expense.add')) return;
    ensureExpenseCategories();
    document.getElementById('expenseEditId').value = ''; // Add mode — কোনো এডিট নয়
    const title = document.getElementById('expenseModalTitle');
    if (title) title.textContent = 'Add New Expense';
    const select = document.getElementById('expCatSelect');
    select.innerHTML = state.expenseCategories.map(c=>`<option>${escapeHtml(c)}</option>`).join('');
    document.getElementById('expDesc').value = '';
    document.getElementById('expAmount').value = 0;
    document.getElementById('expenseModal').classList.add('show');
}
function closeExpenseModal() {
    document.getElementById('expenseModal').classList.remove('show');
    document.getElementById('expenseEditId').value = '';
}
function addNewExpenseCategory() {
    showPromptDialog('Enter new category name:', '', {title:'New Category'}).then(cat => {
        if (cat && cat.trim()) {
            if (!state.expenseCategories.includes(cat.trim())) {
                state.expenseCategories.push(cat.trim());
                save(); // Firestore-এ সেভ হবে
            }
            const select = document.getElementById('expCatSelect');
            select.innerHTML = state.expenseCategories.map(c=>`<option>${escapeHtml(c)}</option>`).join('');
            select.value = cat.trim();
            showToast('Category added!', 'success');
        }
    });
}
// পুরনো কল-সাইট (যেমন Cash Flow পেজের "+ Add Expense" বাটন) এখনো openAddExpense() ব্যবহার করে,
// তাই সেগুলো ভাঙা এড়াতে এটাকে নতুন মডালের দিকে alias করে দেওয়া হলো
function openAddExpense(){ if(!needFeature('cash.expense')) return; openExpenseModal(); }

// ===== Edit ফাংশন (পুরনো ডেটা মডালে বসানো) =====
function openEditExpense(realIndex) {
  if(!needFeature('expense.edit')) return;
    const item = state.cash[realIndex];
    if (!item) return;
    ensureExpenseCategories();

    document.getElementById('expenseEditId').value = realIndex;
    _expenseEditItem = item;
    const title = document.getElementById('expenseModalTitle');
    if (title) title.textContent = 'Edit Expense';

    const select = document.getElementById('expCatSelect');
    select.innerHTML = state.expenseCategories.map(c=>`<option>${escapeHtml(c)}</option>`).join('');
    // এন্ট্রির ক্যাটাগরি (যেমন 'Purchase') লিস্টে না থাকলে অস্থায়ীভাবে যোগ করে দেখানো, যাতে এডিটে ক্যাটাগরি বদলে না যায়
    const itemCat = item.category || 'General';
    if(![...select.options].some(o=>o.value===itemCat)) select.insertAdjacentHTML('beforeend', `<option>${escapeHtml(itemCat)}</option>`);
    select.value = itemCat;

    document.getElementById('expDesc').value = item.desc || '';
    document.getElementById('expAmount').value = item.amount;

    document.getElementById('expenseModal').classList.add('show');
}

// ===== Delete ফাংশন =====
let _expenseEditItem = null;   // the cash entry being edited (found again by reference, never by a stale array position)
async function deleteExpense(realIndex) {
  if(!needFeature('expense.delete')) return;
    const item = state.cash[realIndex];
    if (!item) return;

    const ok = await showConfirmDialog(`Are you sure you want to delete this expense (${fmt(item.amount)})?`, {danger:true, title:'Delete Expense'});
    if (!ok) return;

    // the list may have changed (another device) while the box was open — find the very same entry again
    const nowIdx = state.cash.indexOf(item);
    if (nowIdx < 0) { showAlertDialog('This entry was changed on another device. The list has been refreshed — please try again.', {icon:'🔄'}); renderExpenseLedger(); return; }
    state.cash.splice(nowIdx, 1);
    save(); // Firestore-এ সেভ
    renderExpenseLedger(); renderCashTable(); renderDashboard();
}

// ===== Save ফাংশন (Edit/Add দুটোই কাজ করবে) =====
function saveExpense() {
    ensureExpenseCategories();
    const category = document.getElementById('expCatSelect').value || state.expenseCategories[0] || 'General';
    const desc = document.getElementById('expDesc').value;
    const amount = parseFloat(document.getElementById('expAmount').value) || 0;
    if (amount <= 0) { showAlertDialog('Please enter a valid amount.'); return; }

    const editId = document.getElementById('expenseEditId').value;

    if (editId !== "") {
        // Edit Mode — the entry is found by reference; if another device replaced the data meanwhile we stop instead of changing a wrong row
        const idx = _expenseEditItem ? state.cash.indexOf(_expenseEditItem) : -1;
        if (idx < 0) { showAlertDialog('This entry was changed on another device. Please close this box and open it again.', {icon:'🔄'}); return; }
        state.cash[idx].category = category;
        state.cash[idx].desc = desc;
        state.cash[idx].amount = amount;
    } else {
        // Add Mode
        state.cash.push({
            id: uid(),
            time: nowTime(),
            date: todayStr(),
            category: category,
            desc: desc,
            type:'out',
            amount: amount
        });
    }

    document.getElementById('expenseEditId').value = ''; // রিসেট
    _expenseEditItem = null;
    save(); renderExpenseLedger(); renderCashTable(); renderDashboard();
    closeExpenseModal();
}

// ===== দিনে ক্লিক করলে প্রসারিত/বন্ধ হওয়ার ফাংশন =====
function toggleExpenseDay(date) {
    const body = document.getElementById(`day-body-${date}`);
    if (!body) return;
    const header = body.previousElementSibling;

    if (body.style.display === 'block') {
        body.style.display = 'none';
        header.classList.remove('open');
    } else {
        body.style.display = 'block';
        header.classList.add('open');
    }
}

// ===== তারিখ/মাস অনুযায়ী লিস্ট রেন্ডার করা (Expandable View) =====
function renderExpenseLedger(){
  const box = document.getElementById('expenseLedgerList');
  if(!box) return;
  const mode = selectedExpenseDate ? 'date' : expenseFilterMode;

  // ডিফল্ট: সব খরচ (কোনোটাই বাদ যায় না)। ফিল্টার দিলে শুধু তখনই আলাদা হয়।
  let finalExpenses = state.cash.filter(isOperatingExpense);   // purchases and customer refunds are in Cash Flow, not here
  let label = 'Total Expense (All)';
  if(mode === 'month'){
    const thisMonth = toLocalISODate(new Date()).slice(0,7);
    finalExpenses = finalExpenses.filter(e => expenseMonthKey(e.date) === thisMonth);
    label = 'Total Expense (This Month)';
  } else if(mode === 'date'){
    const targetDate = selectedExpenseDate.toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'});
    finalExpenses = finalExpenses.filter(e => e.date === targetDate);
    label = 'Total Expense (' + targetDate + ')';
  }
  const lbl = document.getElementById('expenseTotalLabel'); if(lbl) lbl.textContent = label;
  const allBtn = document.getElementById('expAllBtn'), monBtn = document.getElementById('expMonthBtn');
  if(allBtn) allBtn.classList.toggle('active-filter', mode === 'all');
  if(monBtn) monBtn.classList.toggle('active-filter', mode === 'month');

  const grouped = {};
  finalExpenses.forEach(e => {
    const key = e.date || 'No date';
    if(!grouped[key]) grouped[key] = { total: 0, items: [] };
    grouped[key].total += e.amount;
    grouped[key].items.push(e);
  });

  const sortedDates = Object.keys(grouped).sort((a,b) => (new Date(b)||0) - (new Date(a)||0));
  let html = '';
  let grandTotal = 0;

  sortedDates.forEach(date => {
    const dayData = grouped[date];
    grandTotal += dayData.total;
    const itemsHtml = dayData.items.slice().reverse().map(item => {
        const realIndex = state.cash.indexOf(item);
        return `
            <div class="expense-item-row">
                <div>
                    <b>${escapeHtml(item.category || 'General')}</b>
                    <div class="sub">🕒 ${escapeHtml(item.time || '')} - ${escapeHtml(item.desc || 'No Note')}</div>
                </div>
                <div class="expense-actions">
                    <b class="danger">-${fmt(item.amount)}</b>
                    <button class="link" onclick="openEditExpense(${realIndex})">Edit</button>
                    <button class="link danger" onclick="deleteExpense(${realIndex})">Delete</button>
                </div>
            </div>
        `;
    }).join('');

    // সব দিন খোলা অবস্থায় দেখানো হয় — যাতে লেখা সব এন্ট্রি স্ক্রল করলেই দেখা যায়
    html += `
        <div class="expense-day-wrapper">
            <div class="expense-day-header open" onclick="toggleExpenseDay('${escapeJsAttr(date)}')">
                <span>📅 ${escapeHtml(date)} <small class="sub">(${dayData.items.length})</small></span>
                <span>
                    <b style="color:var(--red)">Total: ${fmt(dayData.total)}</b>
                    <span class="chevron">▶</span>
                </span>
            </div>
            <div class="expense-day-body" id="day-body-${escapeHtml(date)}" style="display:block">
                ${itemsHtml}
            </div>
        </div>
    `;
  });

  document.getElementById('expenseTotal').textContent = fmt(grandTotal);
  box.innerHTML = html || '<div class="sub" style="padding:20px; text-align:center">No expenses found.</div>';
}

// ===== "This Month" বাটন — তারিখ ফিল্টার রিসেট করে চলতি মাস দেখাবে =====
function setExpenseAll(){
  selectedExpenseDate = null; expenseFilterMode = 'all';
  const label = document.getElementById('expenseDateLabel');
  if(label) label.textContent = 'Select Date';
  renderExpenseLedger();
}
function setExpenseMonth(){
  selectedExpenseDate = null; expenseFilterMode = 'month';
  const label = document.getElementById('expenseDateLabel');
  if(label) label.textContent = 'Select Date';
  renderExpenseLedger();
}
/* ================= NEW FEATURE: DYNAMIC HEADER DATE + PREMIUM DASHBOARD RANGE DROPDOWN ================= */

// Header-এ বর্তমান তারিখ ও বার দেখানো
function updateHeaderDate() {
    const d = new Date();
    const day = d.toLocaleDateString('en-US', { weekday: 'long' });
    const date = d.toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' });
    const header = document.getElementById('currentDateHeader');
    const storeLabel = (state && state.settings && state.settings.storeName) || 'SB POS SYSTEM'; // [ফিক্স #16]
    if (header) header.textContent = storeLabel + ' · ' + day + ', ' + date;
}
window.addEventListener('load', updateHeaderDate);
setInterval(updateHeaderDate, 60000); // প্রতি ১ মিনিট পর পর আপডেট হবে

// প্রিমিয়াম ড্রপডাউন কন্ট্রোল (ড্যাশবোর্ড চার্ট রেঞ্জ)
let currentChartRange = 7;

function toggleDashboardRangeDropdown() {
    const menu = document.getElementById('chartRangeMenu');
    if (!menu) return;
    menu.style.display = (menu.style.display === 'none') ? 'block' : 'none';
}

function setDashboardRange(days) {
    currentChartRange = days;
    let label = days + ' days';
    if (days === 30) label = 'Last 1 Month';
    else if (days === 365) label = 'Last 1 Year';
    else if (days === 7) label = 'Last 7 days';
    else if (days === 14) label = 'Last 14 days';
    else if (days === 28) label = 'Last 28 days';

    const btn = document.getElementById('chartRangeBtn');
    if (btn) btn.innerHTML = label + ' ▾';
    const menu = document.getElementById('chartRangeMenu');
    if (menu) menu.style.display = 'none';
    renderDashboard(); // চার্ট রিফ্রেশ করা
}

function setCustomDashboardRange() {
    const menu = document.getElementById('chartRangeMenu');
    if (menu) menu.style.display = 'none';
    showPromptDialog('Enter number of days (e.g., 45):', '', {title:'Custom Range', type:'number', min:1}).then(customDays=>{
        if (customDays && !isNaN(customDays) && parseInt(customDays) > 0) {
            setDashboardRange(parseInt(customDays));
        } else if (customDays !== null) {
            showAlertDialog("Please enter a valid number of days.");
        }
    });
}

// ড্রপডাউনের বাইরে ক্লিক করলে সেটা বন্ধ হয়ে যাবে
document.addEventListener('click', function(e){
    const wrap = document.getElementById('chartRangeDropdown');
    const menu = document.getElementById('chartRangeMenu');
    if (wrap && menu && menu.style.display === 'block' && !wrap.contains(e.target)) {
        menu.style.display = 'none';
    }
});
/* ================= PREMIUM REPORT CALENDAR FUNCTIONS ================= */

function toggleReportCalendar(target) {
    reportCalTarget = target;
    const activeDateStr = target === 'from' ? reportStartDate : reportEndDate;
    const base = activeDateStr ? new Date(activeDateStr + 'T00:00:00') : new Date();
    reportCalYear = base.getFullYear();
    reportCalMonth = base.getMonth();
    renderReportCalendarGrid();
    document.getElementById('reportCalendarModal').classList.add('show');
}

function closeReportCalendar() {
    document.getElementById('reportCalendarModal').classList.remove('show');
}

function changeReportCalMonth(delta) {
    reportCalMonth += delta;
    if (reportCalMonth > 11) { reportCalMonth = 0; reportCalYear++; }
    if (reportCalMonth < 0) { reportCalMonth = 11; reportCalYear--; }
    renderReportCalendarGrid();
}

function renderReportCalendarGrid() {
    const grid = document.getElementById('reportCalGrid');
    const label = document.getElementById('reportCalMonthYearLabel');
    const monthNames = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    label.textContent = monthNames[reportCalMonth] + ' ' + reportCalYear;

    let html = '<div class="day-header">Su</div><div class="day-header">Mo</div><div class="day-header">Tu</div><div class="day-header">We</div><div class="day-header">Th</div><div class="day-header">Fr</div><div class="day-header">Sa</div>';

    const firstDay = new Date(reportCalYear, reportCalMonth, 1).getDay();
    const daysInMonth = new Date(reportCalYear, reportCalMonth + 1, 0).getDate();

    for (let i = 0; i < firstDay; i++) html += '<div class="empty"></div>';

    const activeDateStr = reportCalTarget === 'from' ? reportStartDate : reportEndDate;
    const activeDate = activeDateStr ? new Date(activeDateStr + 'T00:00:00') : null;
    const today = new Date();

    for (let d = 1; d <= daysInMonth; d++) {
        const isSelected = activeDate && activeDate.getDate() === d && activeDate.getMonth() === reportCalMonth && activeDate.getFullYear() === reportCalYear;
        const isToday = today.getDate() === d && today.getMonth() === reportCalMonth && today.getFullYear() === reportCalYear;
        html += `<div class="${isSelected ? 'selected' : ''} ${isToday ? 'pill' : ''}" onclick="selectReportDate(${d})">${d}</div>`;
    }
    grid.innerHTML = html;
}

function selectReportDate(d) {
    const selected = new Date(reportCalYear, reportCalMonth, d);
    const formatted = selected.toLocaleDateString('en-GB', {day:'2-digit', month:'short', year:'numeric'});

    if (reportCalTarget === 'from') {
        reportStartDate = toLocalISODate(selected);
        document.getElementById('fromDateBtn').textContent = '📅 ' + formatted;
    } else {
        reportEndDate = toLocalISODate(selected);
        document.getElementById('toDateBtn').textContent = '📅 ' + formatted;
    }

    closeReportCalendar();
    renderReports(); // রিপোর্ট রিফ্রেশ হবে
}

function resetReportDates() {
    reportStartDate = '';
    reportEndDate = '';
    document.getElementById('fromDateBtn').textContent = '📅 Select Date';
    document.getElementById('toDateBtn').textContent = '📅 Select Date';
    closeReportCalendar();
    renderReports();
}

/* ================= NEW FEATURE: OFFERS & DISCOUNTS ================= */

// অফার লিস্ট রেন্ডার
function renderOffersList(){
  const box = document.getElementById('offersList');
  if(!box) return;
  const offers = state.offers || [];
  box.innerHTML = offers.length ? offers.map((o,i) => `
    <div class="row">
      <div>
        <b>${escapeHtml(o.name)}</b>
        <div class="sub">
          ${o.type === 'percent' ? o.value + '% Off' : '৳' + o.value + ' Off'}
          · ${escapeHtml(o.startDate)} to ${escapeHtml(o.endDate)}
          · ${escapeHtml(o.startTime || 'All Day')} to ${escapeHtml(o.endTime || 'End of Day')}
        </div>
      </div>
      <div style="display:flex;gap:8px;align-items:center">
        <button class="link" onclick="openEditOffer(${i})">Edit</button>
        <button class="link danger" onclick="deleteOffer(${i})">Delete</button>
      </div>
    </div>
  `).join('') : '<div class="sub" style="padding:10px 0">No offers created yet.</div>';
}

// নতুন অফার যোগ করার মডাল
// অফার মডাল খোলা (Add বা Edit)
function openAddOffer(){
  document.getElementById('offerModalTitle').textContent = 'Add New Offer';
  document.getElementById('offerName').value = '';
  document.getElementById('offerType').value = 'percent';
  document.getElementById('offerValue').value = 0;
  document.getElementById('offerStartDateBtn').textContent = '📅 Select Start';
  document.getElementById('offerStartDateBtn').dataset.date = '';
  document.getElementById('offerEndDateBtn').textContent = '📅 Select End';
  document.getElementById('offerEndDateBtn').dataset.date = '';
  document.getElementById('offerStartTimeBtn').textContent = 'Select Time';
  document.getElementById('offerStartTimeBtn').dataset.time = '';
  document.getElementById('offerEndTimeBtn').textContent = 'Select Time';
  document.getElementById('offerEndTimeBtn').dataset.time = '';

  // এডিট আইডি রিসেট
  document.getElementById('offerModal').dataset.editId = '';

  document.getElementById('offerModal').classList.add('show');
}

function openEditOffer(index){
  const o = state.offers[index];
  if(!o) return;
  document.getElementById('offerModalTitle').textContent = 'Edit Offer';
  document.getElementById('offerName').value = o.name;
  document.getElementById('offerType').value = o.type;
  document.getElementById('offerValue').value = o.value;
  document.getElementById('offerStartDateBtn').textContent = '📅 ' + new Date(o.startDate + 'T00:00:00').toLocaleDateString('en-GB', {day:'2-digit', month:'short', year:'numeric'});
  document.getElementById('offerStartDateBtn').dataset.date = o.startDate;
  document.getElementById('offerEndDateBtn').textContent = '📅 ' + new Date(o.endDate + 'T00:00:00').toLocaleDateString('en-GB', {day:'2-digit', month:'short', year:'numeric'});
  document.getElementById('offerEndDateBtn').dataset.date = o.endDate;

  // টাইম সেট করা
  document.getElementById('offerStartTimeBtn').textContent = o.startTime ? o.startTime : 'Select Time';
  document.getElementById('offerStartTimeBtn').dataset.time = o.startTime || '';
  document.getElementById('offerEndTimeBtn').textContent = o.endTime ? o.endTime : 'Select Time';
  document.getElementById('offerEndTimeBtn').dataset.time = o.endTime || '';

  document.getElementById('offerModal').dataset.editId = index;

  document.getElementById('offerModal').classList.add('show');
}

function closeOfferModal(){
  document.getElementById('offerModal').classList.remove('show');
}

function saveOfferModal(){
  const name = document.getElementById('offerName').value.trim();
  const type = document.getElementById('offerType').value;
  const value = parseFloat(document.getElementById('offerValue').value) || 0;
  const startDate = document.getElementById('offerStartDateBtn').dataset.date || '';
  const endDate = document.getElementById('offerEndDateBtn').dataset.date || '';

  // নতুন টাইম ভ্যালু বাটন থেকে নেওয়া
  const startTime = document.getElementById('offerStartTimeBtn').dataset.time || '';
  const endTime = document.getElementById('offerEndTimeBtn').dataset.time || '';

  if(!name) return showAlertDialog('Please enter an offer name.');
  if(!startDate || !endDate) return showAlertDialog('Please select both Start and End dates.');
  if(value <= 0) return showAlertDialog('Please enter a valid discount value.');

  const editId = document.getElementById('offerModal').dataset.editId;
  if(editId !== ''){
    // এডিটের সময় আগের id বজায় রাখা হচ্ছে, নতুন id বসিয়ে দিলে অফারটির পরিচয়ই বদলে যেত
    const existing = state.offers[parseInt(editId)];
    const offerData = { id: existing ? existing.id : uid(), name, type, value, startDate, endDate, startTime, endTime };
    state.offers[parseInt(editId)] = offerData;
  } else {
    const offerData = { id: uid(), name, type, value, startDate, endDate, startTime, endTime };
    state.offers.push(offerData);
  }

  save(); renderOffersList(); renderPOSGrid();
  closeOfferModal();
  showToast('Offer saved successfully!', 'success');
}

// প্রিমিয়াম ক্যালেন্ডার লজিক (Offer এর জন্য)
let offerCalTarget = 'start';
let offerCalYear = new Date().getFullYear();
let offerCalMonth = new Date().getMonth();

function openOfferCalendar(target){
  offerCalTarget = target;
  const btnId = target === 'start' ? 'offerStartDateBtn' : 'offerEndDateBtn';
  const existingDate = document.getElementById(btnId).dataset.date;
  const base = existingDate ? new Date(existingDate + 'T00:00:00') : new Date();
  offerCalYear = base.getFullYear();
  offerCalMonth = base.getMonth();
  renderOfferCalendarGrid();
  document.getElementById('offerCalendarModal').classList.add('show');
}

function closeOfferCalendar(){
  document.getElementById('offerCalendarModal').classList.remove('show');
}

function changeOfferCalMonth(delta){
  offerCalMonth += delta;
  if(offerCalMonth > 11){ offerCalMonth = 0; offerCalYear++; }
  if(offerCalMonth < 0){ offerCalMonth = 11; offerCalYear--; }
  renderOfferCalendarGrid();
}

function renderOfferCalendarGrid(){
  const grid = document.getElementById('offerCalGrid');
  const label = document.getElementById('offerCalMonthYearLabel');
  const monthNames = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  label.textContent = monthNames[offerCalMonth] + ' ' + offerCalYear;

  let html = '<div class="day-header">Su</div><div class="day-header">Mo</div><div class="day-header">Tu</div><div class="day-header">We</div><div class="day-header">Th</div><div class="day-header">Fr</div><div class="day-header">Sa</div>';

  const firstDay = new Date(offerCalYear, offerCalMonth, 1).getDay();
  const daysInMonth = new Date(offerCalYear, offerCalMonth + 1, 0).getDate();

  const btnId = offerCalTarget === 'start' ? 'offerStartDateBtn' : 'offerEndDateBtn';
  const existingDateStr = document.getElementById(btnId).dataset.date;
  const existingDate = existingDateStr ? new Date(existingDateStr + 'T00:00:00') : null;
  const today = new Date();

  for (let i=0; i<firstDay; i++) html += '<div class="empty"></div>';
  for (let d=1; d<=daysInMonth; d++){
    const isSelected = existingDate && existingDate.getDate() === d && existingDate.getMonth() === offerCalMonth && existingDate.getFullYear() === offerCalYear;
    const isToday = today.getDate() === d && today.getMonth() === offerCalMonth && today.getFullYear() === offerCalYear;
    html += `<div class="${isSelected ? 'selected' : ''} ${isToday ? 'pill' : ''}" onclick="selectOfferDate(${d})">${d}</div>`;
  }
  grid.innerHTML = html;
}

function selectOfferDate(d){
  const selected = new Date(offerCalYear, offerCalMonth, d);
  const formatted = selected.toLocaleDateString('en-GB', {day:'2-digit', month:'short', year:'numeric'});
  const isoString = toLocalISODate(selected); // স্থানীয় তারিখ, UTC নয় — timezone bug এড়াতে

  if(offerCalTarget === 'start'){
    document.getElementById('offerStartDateBtn').textContent = '📅 ' + formatted;
    document.getElementById('offerStartDateBtn').dataset.date = isoString;
  } else {
    document.getElementById('offerEndDateBtn').textContent = '📅 ' + formatted;
    document.getElementById('offerEndDateBtn').dataset.date = isoString;
  }
  closeOfferCalendar();
}

// অফার ডিলিট
async function deleteOffer(index){
  const ok = await showConfirmDialog('Are you sure you want to delete this offer?', {danger:true, title:'Delete Offer'});
  if(!ok) return;
  state.offers.splice(index, 1);
  save(); renderOffersList(); renderPOSGrid();
  showToast('Offer deleted.', 'success');
}

// বর্তমান সময়ে সক্রিয় অফার খোঁজা (POS-এ ব্যবহারের জন্য)
// নোট: এখানে toLocalISODate() ব্যবহার করা হচ্ছে, toISOString() নয় — কারণ toISOString() UTC টাইমে
// রূপান্তর করে, যা বাংলাদেশের (UTC+6) মতো টাইমজোনে রাত ১২টা-ভোর ৬টার মধ্যে ভুল (আগের দিনের) তারিখ দিত,
// ফলে অফার সঠিক সময়ে চালু/বন্ধ না হওয়ার ঝুঁকি থাকত
function getActiveOfferForDate(){
  const now = new Date();
  const todayStrDate = toLocalISODate(now); // YYYY-MM-DD, স্থানীয় তারিখ
  const nowTimeStr = now.toTimeString().slice(0,5); // HH:MM, স্থানীয় সময়

  return (state.offers || []).find(o => {
    return o.startDate <= todayStrDate && o.endDate >= todayStrDate &&
           (o.startTime ? nowTimeStr >= o.startTime : true) &&
           (o.endTime ? nowTimeStr <= o.endTime : true);
  });
}

/* ================= PREMIUM OFFER TIME PICKER LOGIC ================= */
let offerTimeTarget = 'start';
let offerTimeHour = 12;
let offerTimeMinute = 0;
let offerTimePeriod = 'AM';

function openOfferTimePicker(target) {
    offerTimeTarget = target;
    // বাটনে আগে টাইম থাকলে সেটা থেকে লোড করা, না থাকলে ডিফল্ট
    const existingTime = document.getElementById(target === 'start' ? 'offerStartTimeBtn' : 'offerEndTimeBtn').dataset.time;

    if (existingTime) {
        const [h, m] = existingTime.split(':');
        let hour = parseInt(h);
        offerTimePeriod = hour >= 12 ? 'PM' : 'AM';
        offerTimeHour = hour % 12 === 0 ? 12 : hour % 12;
        offerTimeMinute = parseInt(m);
    } else {
        offerTimeHour = 12;
        offerTimeMinute = 0;
        offerTimePeriod = 'AM';
    }

    renderOfferTimeGrid();
    document.getElementById('offerTimeModal').classList.add('show');
}

function closeOfferTimePicker() {
    document.getElementById('offerTimeModal').classList.remove('show');
}

function changeOfferTimeHour(delta) {
    offerTimeHour += delta;
    if (offerTimeHour > 12) offerTimeHour = 1;
    if (offerTimeHour < 1) offerTimeHour = 12;
    renderOfferTimeGrid();
}

function renderOfferTimeGrid() {
    const hourList = document.getElementById('offerHourList');
    const minuteList = document.getElementById('offerMinuteList');
    const periodList = document.getElementById('offerPeriodList');

    // আপডেট হেডার
    const header = document.getElementById('offerTimeHeader');
    header.textContent = `${offerTimeHour} : ${String(offerTimeMinute).padStart(2, '0')} ${offerTimePeriod}`;

    // Hours (1-12)
    let hHtml = '';
    for (let i = 1; i <= 12; i++) {
        hHtml += `<div class="offer-time-item ${offerTimeHour === i ? 'selected' : ''}" onclick="selectOfferTimePart('hour', ${i})">${i}</div>`;
    }
    hourList.innerHTML = hHtml;

    // Minutes (00-59)
    let mHtml = '';
    for (let i = 0; i < 60; i++) {
        const m = i < 10 ? '0' + i : i;
        mHtml += `<div class="offer-time-item ${offerTimeMinute === i ? 'selected' : ''}" onclick="selectOfferTimePart('minute', ${i})">${m}</div>`;
    }
    minuteList.innerHTML = mHtml;

    // Period (AM/PM)
    const pHtml = `
        <div class="offer-time-item ${offerTimePeriod === 'AM' ? 'selected' : ''}" onclick="selectOfferTimePart('period', 'AM')">AM</div>
        <div class="offer-time-item ${offerTimePeriod === 'PM' ? 'selected' : ''}" onclick="selectOfferTimePart('period', 'PM')">PM</div>
    `;
    periodList.innerHTML = pHtml;
}

function selectOfferTimePart(type, value) {
    if (type === 'hour') offerTimeHour = value;
    else if (type === 'minute') offerTimeMinute = value;
    else if (type === 'period') offerTimePeriod = value;
    renderOfferTimeGrid();
}

function confirmOfferTime() {
    // 12-ঘণ্টা থেকে 24-ঘণ্টায় রূপান্তর
    let hour24 = offerTimeHour;
    if (offerTimePeriod === 'PM' && offerTimeHour !== 12) hour24 = offerTimeHour + 12;
    if (offerTimePeriod === 'AM' && offerTimeHour === 12) hour24 = 0;

    const timeStr = `${String(hour24).padStart(2, '0')}:${String(offerTimeMinute).padStart(2, '0')}`;

    const btn = document.getElementById(offerTimeTarget === 'start' ? 'offerStartTimeBtn' : 'offerEndTimeBtn');
    btn.textContent = timeStr;
    btn.dataset.time = timeStr;

    closeOfferTimePicker();
}

/* ================= QUICK ADD CUSTOM TAX FROM PRODUCT FORM ================= */

// প্রোডাক্ট ফর্ম থেকে দ্রুত নতুন ট্যাক্স যোগ করার ফাংশন
async function quickAddTax() {
    // ১. নাম ও শতাংশ ইনপুট নেওয়া
    const taxName = await showPromptDialog('Tax rate name (e.g., VAT 20%):', 'VAT 20%', {title:'Add New Tax Rate'});
    if(!taxName || !taxName.trim()) return;

    const taxRateStr = await showPromptDialog('Enter percentage (e.g., 20):', '20', {title:'Tax Percentage'});
    if(taxRateStr === null) return;

    const rate = Math.max(0, Math.min(100, parseFloat(taxRateStr) || 0));

    // ২. ডেটাবেসে যোগ করা
    ensureMetaLists();
    if(state.taxRates.some(t => t.name.toLowerCase() === taxName.trim().toLowerCase())) {
        showAlertDialog('A tax with this name already exists.');
        return;
    }

    state.taxRates.push({id: uid(), name: taxName.trim(), rate: rate, isDefault: false});
    save(); // Firestore-এ সেভ হবে

    // ৩. প্রোডাক্ট ফর্মের ড্রপডাউন রিফ্রেশ করে নতুন ট্যাক্সটি সিলেক্ট করা
    fillTaxSelect();
    const taxSel = document.getElementById('pf_tax');
    if(taxSel) {
        // নতুন যোগ করা ট্যাক্সটি সিলেক্ট করা
        const newTax = state.taxRates[state.taxRates.length - 1];
        taxSel.value = newTax.id;
    }

    // ৪. Settings পেজের Tax Rates লিস্টও আপডেট করা
    renderTaxRatesList();
    showToast('Tax added successfully!', 'success');
}

/* ================= STOCK ADJUSTMENT HISTORY ================= */
function openStockAdjustmentHistory(){
  if(!featureOn('stockAdjust')) return;
  renderStockAdjustmentHistory();
  document.getElementById("stockAdjustmentHistoryModal").classList.add("show");
}
function closeStockAdjustmentHistory(){
  document.getElementById("stockAdjustmentHistoryModal").classList.remove("show");
}
function renderStockAdjustmentHistory(){
  const body = document.getElementById("stockAdjustmentHistoryBody");
  if(!body) return;
  const list = (state.stockAdjustments || []).slice().reverse();
  if(!list.length){
    body.innerHTML = '<tr><td colspan="5" class="sub" style="text-align:center;padding:20px 0">No stock adjustments recorded yet.</td></tr>';
    return;
  }
  body.innerHTML = list.map(a => `
    <tr>
      <td>${escapeHtml(a.date)}</td>
      <td>${escapeHtml(a.time)}</td>
      <td>${escapeHtml(a.product)}</td>
      <td class="${a.qty < 0 ? 'danger' : ""}">${a.qty > 0 ? "+" : ""}${a.qty}</td>
      <td>${escapeHtml(a.reason || "-")}</td>
    </tr>
  `).join("");
}

/* ================= PRINT SYSTEM — #print-area (iframe ছাড়া, user-click-এর ভেতরেই সরাসরি print) ================= */
// [ফিক্স #1.1] আগে iframe + setTimeout ছিল, ধীর নেটে user-activation মেয়াদ শেষ হয়ে print চুপচাপ ফেল করত।
// এখন কনটেন্ট মূল পেজের hidden #print-area-তে বসিয়ে সাথে সাথে window.print() — কোনো অপেক্ষা নেই।
// @media print CSS (style.css) বাকি সব লুকিয়ে শুধু #print-area দেখায়।
let _printCleanupFn = null;
function printHTMLNow(html, pageCss, afterInject){
  const area = document.getElementById('print-area');
  if(!area){ showAlertDialog('প্রিন্ট এলাকা (#print-area) পাওয়া যায়নি।', {icon:'⚠️'}); return; }
  let styleEl = document.getElementById('printDynamicStyle');
  if(!styleEl){
    styleEl = document.createElement('style');
    styleEl.id = 'printDynamicStyle';
    document.head.appendChild(styleEl);
  }
  if(_printCleanupFn){ window.removeEventListener('afterprint', _printCleanupFn); _printCleanupFn = null; }
  styleEl.textContent = pageCss || '@page{ margin:1.5mm 2mm; }';
  area.innerHTML = html;
  if(typeof afterInject === 'function') afterInject(area);
  document.body.classList.add('printing-area');
  // প্রিন্ট শেষে মুছে ফেলা — যাতে পরের প্রিন্টে পুরনো ডেটা না যায়
  const cleanup = function(){
    window.removeEventListener('afterprint', cleanup);
    if(_printCleanupFn === cleanup) _printCleanupFn = null;
    document.body.classList.remove('printing-area');
    area.innerHTML = '';
    styleEl.textContent = '';
  };
  _printCleanupFn = cleanup;
  window.addEventListener('afterprint', cleanup);
  try{
    window.print();
  }catch(e){
    console.error('Print failed:', e);
    cleanup();
    showAlertDialog('প্রিন্ট করতে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।', {icon:'❌'});
  }
}
function printElement(elementId) {
  const element = document.getElementById(elementId);
  if (!element) {
    showAlertDialog('প্রিন্ট করার জন্য কোনো রিসিট পাওয়া যায়নি!', {icon:'⚠️'});
    return;
  }
  // কপি নিয়ে id সরিয়ে দেওয়া — মূল রিসিটের সাথে duplicate id না হওয়ার জন্য
  const clone = element.cloneNode(true);
  clone.removeAttribute('id');
  clone.querySelectorAll('[id]').forEach(n => n.removeAttribute('id'));
  const wrap = document.createElement('div');
  wrap.appendChild(clone);
  // 58mm / 80mm thermal page; small margin keeps lines from being clipped and hides browser header/footer
  printHTMLNow(wrap.innerHTML, receiptPageCss());
}

/* ===================== [ফিক্স #20] MOBILE "MORE" MENU ===================== */
// মোবাইলে নিচের বারে ৫টা বাটন ধরে — বাকি স্ক্রিনগুলো (Reports, Purchases, Settings, Admin ইত্যাদি) এই মেনু থেকে খোলা যাবে।
// সাইডবারের বাটনগুলো থেকেই লিস্ট তৈরি হয়, তাই ইউজারের permission অনুযায়ী লুকানো স্ক্রিনগুলো এখানেও আসে না।
function toggleMobileMore(force){
  let sheet = document.getElementById('mobileMoreSheet');
  if(!sheet){
    sheet = document.createElement('div');
    sheet.id = 'mobileMoreSheet';
    sheet.className = 'mobile-more-sheet';
    sheet.innerHTML = '<div class="mobile-more-backdrop" onclick="toggleMobileMore(false)"></div><div class="mobile-more-panel"><div class="mobile-more-title">All Screens</div><div class="mobile-more-grid" id="mobileMoreGrid"></div></div>';
    document.body.appendChild(sheet);
  }
  const open = (typeof force === 'boolean') ? force : !sheet.classList.contains('show');
  if(open){
    const inBar = new Set([...document.querySelectorAll('.mobile button[data-screen]')].map(b=>b.getAttribute('data-screen')));
    const items = [...document.querySelectorAll('aside nav button[data-screen]')].filter(b=>{
      const id = b.getAttribute('data-screen');
      return b.style.display !== 'none' && !inBar.has(id);
    }).map(b=>{
      const id = b.getAttribute('data-screen');
      const label = b.textContent.replace(/\s+/g,' ').trim();
      return `<button onclick="toggleMobileMore(false);show('${id}')">${escapeHtml(label)}</button>`;
    });
    document.getElementById('mobileMoreGrid').innerHTML = items.join('') || '<div class="sub">No more screens</div>';
  }
  sheet.classList.toggle('show', open);
}

/* ===================== [ফিক্স #19] SUPER ADMIN VIEW-ONLY GUARD ===================== */
// Super Admin অন্য দোকানে ঢুকলে শুধু দেখতে পারবে। আগে save() আটকাত কিন্তু মেমরিতে পরিবর্তন হয়ে UI-তে দেখাত।
// এখন ডেটা পরিবর্তনকারী সব ফাংশন শুরুতেই আটকে যায় ও পরিষ্কার বার্তা দেয়।
(function guardWritesWhileImpersonating(){
  const MUTATORS = [
    'openAddProduct','openEditProduct','saveProductForm','deleteProduct',
    'openAddCustomer','openEditCustomer','deleteCustomer','openReceivePayment',
    'openAddSupplier','openEditSupplier','deleteSupplier','quickAddSupplierInline',
    'openNewPurchase','savePurchaseForm','processPurchaseReturn','processReturn','openAddProductFromPurchase',
    'saveSettings','saveProfileSettings','submitPasswordChange',
    'openExpenseModal','openAddExpense','openEditExpense','saveExpense','deleteExpense','addNewExpenseCategory',
    'openStockAdjustment','holdCurrentOrder','resumeHeldOrder','doResumeHeldOrder','deleteHeldOrder',
    'openAddOffer','openEditOffer','saveOfferModal','deleteOffer',
    'openAddPaymentMethod','deletePaymentMethod','togglePaymentMethod','openAddTaxRate','deleteTaxRate','setDefaultTaxRate','quickAddTax',
    'quickAddMeta','addMetaItem','deleteMetaItem',
    'handleExcelImport','importJSONBackup','resetDemoData',
    'openAddUser','openEditUser','saveUserForm','removeStaffUser','cancelInvite',
    'handleProfileLogoUpload','removeProfileLogo'
  ];
  MUTATORS.forEach(name=>{
    const orig = window[name];
    if(typeof orig !== 'function') return;
    window[name] = function(...args){
      if(isImpersonating){
        showAlertDialog('Super Admin মোডে আপনি শুধু দেখতে পারবেন — কোনো ডেটা পরিবর্তন করা যাবে না।', {icon:'🚫', title:'View Only'});
        return;
      }
      return orig.apply(this, args);
    };
  });
})();
/* ================= PRODUCT IMAGE REMOVAL (safe migration with backup + rollback) ================= */
// Product images are no longer part of the system. Old images (base64 stored inside the shop document)
// are removed only after a backup JSON file has been downloaded. The backup can be restored later.
function countProductImages(){
  return (state && Array.isArray(state.products)) ? state.products.filter(p=>p && p.image).length : 0;
}
function _stripImagesFromObject(o){
  let n = 0;
  if(Array.isArray(o)){ o.forEach(x=>{ n += _stripImagesFromObject(x); }); return n; }
  if(o && typeof o === 'object'){
    if(typeof o.image === 'string' && o.image){ delete o.image; n++; }
    else if('image' in o) delete o.image;
    return n;
  }
  return 0;
}
function _downloadTextFile(filename, text, mime){
  const blob = new Blob([text], {type: mime || 'application/json;charset=utf-8;'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(()=>URL.revokeObjectURL(url), 1500);
}
async function removeAllProductImages(opts){
  opts = opts || {};
  if(isImpersonating){ showAlertDialog('Not available in shop-view mode.', {icon:'🚫'}); return; }
  if(currentRole !== 'Admin'){ if(!opts.silent) showAlertDialog('Only the shop owner can do this.', {icon:'🚫'}); return; }
  const n = countProductImages();
  const heldImgs = (state.heldOrders||[]).some(h => JSON.stringify(h).includes('"image":"data:'));
  if(!n && !heldImgs){
    if(!opts.silent) showAlertDialog('No product images found — your product list is already image-free.', {icon:'✅'});
    return;
  }
  const ok = await showConfirmDialog(
    `${n} product image(s) were found. A backup file (JSON) will be downloaded first, then all product images will be removed permanently from your data. All other product data stays unchanged. Continue?`,
    {icon:'🧹', title:'Remove Product Images', okLabel:'Backup & Remove'});
  if(!ok) return;
  // 1) backup first
  try{
    const backup = {
      type: 'sbpos-product-images-backup', version: 1, createdAt: new Date().toISOString(), shopId: currentShopId,
      images: state.products.filter(p=>p.image).map(p=>({id:p.id, name:p.name, image:p.image}))
    };
    _downloadTextFile('product_images_backup_' + todayStr() + '.json', JSON.stringify(backup));
  }catch(e){
    console.error(e);
    showAlertDialog('Backup could not be created, so nothing was removed.', {icon:'❌'});
    return;
  }
  // 2) remove
  let removed = _stripImagesFromObject(state.products);
  removed += _stripImagesFromObject(state.heldOrders || []);
  save();
  renderProductsTable(); renderPOSGrid(); renderDashboard();
  showAlertDialog(`${removed} image(s) removed. The backup file was saved to your Downloads folder — keep it safe. You can restore it from Settings → "Restore Images Backup".`, {icon:'✅', title:'Done'});
}
async function restoreProductImagesBackup(event){
  const file = event.target.files && event.target.files[0];
  event.target.value = '';
  if(!file) return;
  try{
    const data = JSON.parse(await file.text());
    if(!data || data.type !== 'sbpos-product-images-backup' || !Array.isArray(data.images)) throw new Error('bad file');
    const ok = await showConfirmDialog(`Restore ${data.images.length} product image(s) from this backup? (Not recommended unless you want images back.)`, {icon:'↩️', title:'Restore Images', okLabel:'Restore'});
    if(!ok) return;
    let n = 0;
    data.images.forEach(x=>{ const p = state.products.find(q=>q.id===x.id); if(p && x.image){ p.image = x.image; n++; } });
    save(); renderProductsTable(); renderPOSGrid();
    showAlertDialog(`${n} image(s) restored.`, {icon:'✅'});
  }catch(e){
    showAlertDialog('This is not a valid product-images backup file.', {icon:'❌'});
  }
}
// After login: if old images still exist, offer the safe removal once per session
function promptImageMigration(){
  if(isImpersonating || currentRole !== 'Admin' || !state) return;
  if(countProductImages() > 0) removeAllProductImages({silent:true});
}

/* ================= PRODUCT EXPORT (Excel .xlsx / CSV) ================= */
function _taxNameById(id){
  const t = (state.taxRates||[]).find(x=>x.id===id);
  return t ? t.name : '';
}
function buildProductExportData(){
  const products = [];
  const variations = [];
  (state.products||[]).forEach(p=>{
    const isVar = p.productType === 'variable' && Array.isArray(p.variations) && p.variations.length;
    const totalStock = isVar ? p.variations.reduce((a,v)=>a+(+v.stock||0),0) : (+p.stock||0);
    const vSummary = isVar ? p.variations.map(v=>`${v.value} [SKU:${v.sku||'-'} | Buy:${+v.purchase||0} | Sell:${+v.sell||0} | Stock:${+v.stock||0}]`).join(' ; ') : '';
    products.push({
      'Product Name': p.name || '',
      'SKU': p.sku || '',
      'Barcode': p.barcode || p.sku || '',
      'Purchase Price': isVar ? '' : (+p.purchase||0),
      'Selling Price': isVar ? '' : (+p.sell||0),
      'Stock': totalStock,
      'Category': p.category || '',
      'Brand': p.brand || '',
      'Unit': p.unit || '',
      'Description': p.description || '',
      'Product Type': isVar ? 'Variable' : 'Simple',
      'Variations': vSummary,
      'Low Stock Alert': (p.lowStockAlert===undefined||p.lowStockAlert===null) ? '' : p.lowStockAlert,
      'Tax': _taxNameById(p.taxId),
      'Auto Discount Type': p.autoDiscountType && p.autoDiscountType !== 'none' ? p.autoDiscountType : '',
      'Auto Discount Value': p.autoDiscountType && p.autoDiscountType !== 'none' ? (+p.autoDiscountValue||0) : '',
      'Icon': p.emoji || ''
    });
    if(isVar){
      p.variations.forEach(v=>variations.push({
        'Product Name': p.name || '', 'Variation': v.value || '', 'SKU': v.sku || '',
        'Purchase Price': +v.purchase||0, 'Selling Price': +v.sell||0, 'Stock': +v.stock||0
      }));
    }
  });
  return {products, variations};
}
function _exportGuard(){
  if(typeof XLSX === 'undefined'){ showAlertDialog('Export library is still loading — please try again in a moment.', {icon:'⏳'}); return false; }
  if(!state || !state.products || !state.products.length){ showAlertDialog('There are no products to export.', {icon:'⚠️'}); return false; }
  return true;
}
function exportProductsExcel(){
  if(!needFeature('importExport.export')) return;
  if(!featureOn('importExport')) return;
  if(!_exportGuard()) return;
  try{
    const {products, variations} = buildProductExportData();
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(products);
    ws['!cols'] = [{wch:30},{wch:16},{wch:16},{wch:14},{wch:14},{wch:10},{wch:16},{wch:16},{wch:14},{wch:26},{wch:12},{wch:50},{wch:14},{wch:14},{wch:18},{wch:18},{wch:8}];
    XLSX.utils.book_append_sheet(wb, ws, 'Products');
    if(variations.length){
      const wv = XLSX.utils.json_to_sheet(variations);
      wv['!cols'] = [{wch:30},{wch:18},{wch:16},{wch:14},{wch:14},{wch:10}];
      XLSX.utils.book_append_sheet(wb, wv, 'Variations');
    }
    XLSX.writeFile(wb, 'products_export_' + todayStr() + '.xlsx');
    showToast('✅ ' + products.length + ' products exported (Excel).');
  }catch(e){
    console.error(e);
    showAlertDialog('Export failed. Please try again.', {icon:'❌'});
  }
}
function exportProductsCSV(){
  if(!needFeature('importExport.export')) return;
  if(!featureOn('importExport')) return;
  if(!_exportGuard()) return;
  try{
    const {products} = buildProductExportData();
    const safeProducts = products.map(r => { const o = {}; Object.keys(r).forEach(k => { o[k] = (typeof r[k] === 'string') ? csvFormulaSafe(r[k]) : r[k]; }); return o; });
    const ws = XLSX.utils.json_to_sheet(safeProducts);
    const csv = XLSX.utils.sheet_to_csv(ws);
    // UTF-8 BOM so Microsoft Excel opens Bangla text correctly
    _downloadTextFile('products_export_' + todayStr() + '.csv', '\ufeff' + csv, 'text/csv;charset=utf-8;');
    showToast('✅ ' + products.length + ' products exported (CSV).');
  }catch(e){
    console.error(e);
    showAlertDialog('Export failed. Please try again.', {icon:'❌'});
  }
}

/* ================= RECEIPT STYLE (font size 10–18px, 58mm / 80mm) ================= */
function clampReceiptFont(v){ v = parseInt(v,10); if(isNaN(v)) v = 13; return Math.min(18, Math.max(10, v)); }
function receiptMM(){ return (state && state.settings && /58/.test(state.settings.receiptSize||'')) ? 58 : 80; }
function receiptPageCss(){
  const w = receiptMM();
  return `@page{ size:${w}mm auto; margin:2mm 1.5mm; } html,body{ width:${w}mm; margin:0; padding:0; }`;
}
function previewReceiptFont(v){
  document.documentElement.style.setProperty('--rfs', clampReceiptFont(v) + 'px');
}
function applyReceiptStyle(){
  const st = (state && state.settings) || {};
  const px = clampReceiptFont(st.receiptFontSize || 13);
  document.documentElement.style.setProperty('--rfs', px + 'px');
  const w = receiptMM();
  document.documentElement.style.setProperty('--rwidth', w === 58 ? '210px' : '300px');
  document.documentElement.setAttribute('data-rsize', String(w));
}

/* ================= GLOBAL PREMIUM DROPDOWN (reusable component: every <select> in the app) =================
   Each native <select> is kept in the DOM (so existing IDs, onchange handlers, .value reads, Firebase saves and
   form logic keep working) but is visually replaced by a custom dropdown. Works for selects added later too
   (modals, JS-rendered forms). Features: animation, search (many options), keyboard, outside-click close,
   scroll, auto flip up/down, mobile friendly. Opt-out: add class "no-sb-select" to a select. */
(function(){
  const nativeValue = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
  const nativeIndex = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'selectedIndex');
  const SEARCH_MIN = 8;
  let openInst = null;
  let menuEl = null;

  function ensureMenu(){
    if(menuEl) return menuEl;
    menuEl = document.createElement('div');
    menuEl.className = 'sb-select-menu';
    menuEl.setAttribute('role', 'listbox');
    menuEl.style.display = 'none';
    document.body.appendChild(menuEl);
    menuEl.addEventListener('mousedown', e => e.preventDefault()); // keep focus on trigger
    return menuEl;
  }

  function Inst(sel){
    this.sel = sel;
    this.items = [];
    this.active = -1;
    this.typed = '';
    this.typedTimer = null;
    const wrap = this.wrap = document.createElement('div');
    wrap.className = 'sb-select' + (sel.classList.contains('no-arrow') ? ' sb-compact' : '');
    const st = sel.style;
    ['flex','width','minWidth','maxWidth','margin','marginLeft','marginRight','marginTop','marginBottom','gridColumn','alignSelf'].forEach(p=>{ if(st[p]) wrap.style[p] = st[p]; });
    if(st.display === 'none') wrap.style.display = 'none';
    const btn = this.btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sb-select-btn';
    btn.setAttribute('aria-haspopup', 'listbox');
    btn.setAttribute('aria-expanded', 'false');
    btn.innerHTML = '<span class="sb-select-label"></span><span class="sb-select-arrow" aria-hidden="true"></span>';
    this.labelEl = btn.firstChild;
    sel.parentNode.insertBefore(wrap, sel);
    wrap.appendChild(btn);
    wrap.appendChild(sel);
    sel.classList.add('sb-native-hidden');
    sel.tabIndex = -1;
    sel.setAttribute('aria-hidden', 'true');
    sel.dataset.sbEnhanced = '1';
    sel._sbInst = this;

    // programmatic .value / .selectedIndex changes (used all over the app) refresh the label
    const self = this;
    Object.defineProperty(sel, 'value', {
      configurable: true,
      get(){ return nativeValue.get.call(this); },
      set(v){ nativeValue.set.call(this, v); self.refresh(); }
    });
    Object.defineProperty(sel, 'selectedIndex', {
      configurable: true,
      get(){ return nativeIndex.get.call(this); },
      set(v){ nativeIndex.set.call(this, v); self.refresh(); }
    });
    sel.addEventListener('change', () => self.refresh());
    new MutationObserver(() => self.refresh()).observe(sel, {childList:true, subtree:true, characterData:true, attributes:true, attributeFilter:['disabled','style','class']});

    btn.addEventListener('click', () => { self.isOpen() ? self.close() : self.open(); });
    btn.addEventListener('keydown', e => self.onKey(e));
    this.refresh();
  }
  Inst.prototype.isOpen = function(){ return openInst === this; };
  Inst.prototype.refresh = function(){
    const sel = this.sel;
    const opt = sel.options[nativeIndex.get.call(sel)];
    const text = opt ? opt.textContent.trim() : '';
    this.labelEl.textContent = text || '\u00a0';
    this.labelEl.classList.toggle('sb-placeholder', !opt || opt.value === '');
    this.btn.disabled = sel.disabled;
    this.wrap.classList.toggle('disabled', sel.disabled);
    this.wrap.style.display = sel.style.display === 'none' ? 'none' : '';
    if(this.isOpen()) this.buildItems();
  };
  Inst.prototype.buildItems = function(keepSearch){
    const sel = this.sel, menu = ensureMenu();
    const q = keepSearch && this.search ? this.search.value.trim().toLowerCase() : '';
    const opts = Array.from(sel.options);
    const cur = nativeIndex.get.call(sel);
    menu.innerHTML = '';
    this.search = null;
    if(opts.length > SEARCH_MIN){
      const wrap = document.createElement('div'); wrap.className = 'sb-select-search';
      const inp = document.createElement('input');
      inp.type = 'text'; inp.placeholder = 'Search…'; inp.autocomplete = 'off';
      inp.value = keepSearch && this._lastQ ? this._lastQ : '';
      wrap.appendChild(inp); menu.appendChild(wrap);
      this.search = inp;
      inp.addEventListener('input', () => { this._lastQ = inp.value; this.buildItems(true); });
      inp.addEventListener('keydown', e => this.onKey(e));
    }
    const list = document.createElement('div'); list.className = 'sb-select-list';
    menu.appendChild(list);
    this.items = [];
    const qq = this.search ? this.search.value.trim().toLowerCase() : '';
    opts.forEach((o, i) => {
      const t = o.textContent.trim();
      if(qq && !t.toLowerCase().includes(qq)) return;
      const d = document.createElement('div');
      d.className = 'sb-opt' + (i === cur ? ' selected' : '') + (o.disabled ? ' disabled' : '');
      d.setAttribute('role', 'option');
      d.dataset.index = i;
      d.innerHTML = '<span class="sb-opt-text"></span><span class="sb-opt-check">✓</span>';
      d.firstChild.textContent = t || '\u00a0';
      d.addEventListener('click', () => { if(!o.disabled) this.choose(i); });
      d.addEventListener('mousemove', () => this.setActive(this.items.indexOf(d), false));
      list.appendChild(d);
      this.items.push(d);
    });
    if(!this.items.length){
      const e = document.createElement('div'); e.className = 'sb-select-empty'; e.textContent = 'No results';
      list.appendChild(e);
    }
    const selIdx = this.items.findIndex(d => d.classList.contains('selected'));
    this.setActive(selIdx >= 0 ? selIdx : (this.items.length ? 0 : -1), !keepSearch);
    this.position();
  };
  Inst.prototype.setActive = function(i, scroll){
    this.items.forEach(d => d.classList.remove('active'));
    this.active = i;
    const d = this.items[i];
    if(d){ d.classList.add('active'); if(scroll !== false) d.scrollIntoView({block:'nearest'}); }
  };
  Inst.prototype.open = function(){
    if(this.sel.disabled) return;
    if(openInst && openInst !== this) openInst.close();
    openInst = this;
    this._lastQ = '';
    const menu = ensureMenu();
    menu.style.display = 'block';
    menu.classList.remove('show');
    this.btn.setAttribute('aria-expanded', 'true');
    this.wrap.classList.add('open');
    this.buildItems();
    requestAnimationFrame(() => menu.classList.add('show'));
    if(this.search) setTimeout(() => this.search && this.search.focus(), 30);
  };
  Inst.prototype.close = function(refocus){
    if(openInst !== this) return;
    openInst = null;
    const menu = ensureMenu();
    menu.classList.remove('show');
    menu.style.display = 'none';
    this.btn.setAttribute('aria-expanded', 'false');
    this.wrap.classList.remove('open');
    if(refocus) this.btn.focus();
  };
  Inst.prototype.position = function(){
    const menu = ensureMenu(), r = this.btn.getBoundingClientRect();
    const vh = window.innerHeight, vw = window.innerWidth;
    menu.style.minWidth = r.width + 'px';
    menu.style.maxWidth = Math.min(vw - 16, Math.max(r.width, 360)) + 'px';
    menu.style.maxHeight = 'none';
    const list = menu.querySelector('.sb-select-list');
    const searchH = menu.querySelector('.sb-select-search') ? 52 : 0;
    const want = Math.min(menu.scrollHeight || 260, 320);
    const below = vh - r.bottom - 10, above = r.top - 10;
    const openUp = below < Math.min(want, 200) && above > below;
    const avail = Math.max(120, openUp ? above : below);
    const mh = Math.min(320, avail);
    menu.style.maxHeight = mh + 'px';
    if(list) list.style.maxHeight = (mh - searchH - 2) + 'px';
    const h = Math.min(menu.scrollHeight, mh);
    menu.style.top = (openUp ? Math.max(8, r.top - h - 6) : r.bottom + 6) + 'px';
    let left = r.left;
    const w = menu.offsetWidth;
    if(left + w > vw - 8) left = Math.max(8, vw - 8 - w);
    menu.style.left = left + 'px';
    menu.classList.toggle('flip', openUp);
  };
  Inst.prototype.choose = function(i){
    const sel = this.sel;
    const changed = nativeIndex.get.call(sel) !== i;
    nativeIndex.set.call(sel, i);
    this.close(true);
    this.refresh();
    if(changed){
      sel.dispatchEvent(new Event('input', {bubbles:true}));
      sel.dispatchEvent(new Event('change', {bubbles:true}));
    }
  };
  Inst.prototype.move = function(delta){
    if(!this.items.length) return;
    let i = this.active;
    for(let n = 0; n < this.items.length; n++){
      i = (i + delta + this.items.length) % this.items.length;
      if(!this.items[i].classList.contains('disabled')) break;
    }
    this.setActive(i);
  };
  Inst.prototype.onKey = function(e){
    const k = e.key;
    if(!this.isOpen()){
      if(k === 'ArrowDown' || k === 'ArrowUp' || k === 'Enter' || k === ' '){ e.preventDefault(); this.open(); }
      return;
    }
    const inSearch = e.target === this.search;
    if(k === 'ArrowDown'){ e.preventDefault(); this.move(1); }
    else if(k === 'ArrowUp'){ e.preventDefault(); this.move(-1); }
    else if(k === 'Home' && !inSearch){ e.preventDefault(); this.setActive(0); }
    else if(k === 'End' && !inSearch){ e.preventDefault(); this.setActive(this.items.length - 1); }
    else if(k === 'Enter' || (k === ' ' && !inSearch)){
      e.preventDefault();
      const d = this.items[this.active];
      if(d) this.choose(+d.dataset.index);
    }
    else if(k === 'Escape'){ e.preventDefault(); e.stopPropagation(); this.close(true); }
    else if(k === 'Tab'){ this.close(); }
    else if(!inSearch && k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey){
      // type-ahead
      clearTimeout(this.typedTimer);
      this.typed += k.toLowerCase();
      this.typedTimer = setTimeout(() => { this.typed = ''; }, 700);
      const i = this.items.findIndex(d => d.textContent.trim().toLowerCase().startsWith(this.typed));
      if(i >= 0) this.setActive(i);
    }
  };

  function enhance(sel){
    if(!sel || sel.dataset.sbEnhanced || sel.multiple || sel.size > 1 || sel.classList.contains('no-sb-select')) return;
    if(!sel.parentNode) return;
    new Inst(sel);
  }
  function scan(root){
    if(!root) return;
    if(root.nodeType === 1 && root.tagName === 'SELECT'){ enhance(root); return; }
    if(root.querySelectorAll) root.querySelectorAll('select').forEach(enhance);
  }
  window.sbEnhanceSelects = function(root){ scan(root || document); };

  // outside click closes
  document.addEventListener('mousedown', e => {
    if(!openInst) return;
    if(menuEl && menuEl.contains(e.target)) return;
    if(openInst.wrap.contains(e.target)) return;
    openInst.close();
  }, true);
  window.addEventListener('resize', () => { if(openInst) openInst.position(); });
  window.addEventListener('scroll', e => {
    if(!openInst) return;
    if(menuEl && menuEl.contains(e.target)) return;
    openInst.position();
  }, true);

  function init(){
    scan(document);
    new MutationObserver(muts => {
      muts.forEach(m => m.addedNodes.forEach(n => { if(n.nodeType === 1 && !(n.classList && n.classList.contains('sb-select-menu'))) scan(n); }));
    }).observe(document.body, {childList:true, subtree:true});
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();


/* ================= ADMIN: REFRESH BUTTONS (loading state + success/error feedback) ================= */
async function adminRunRefresh(btn, task, okMsg){
  if(currentUid !== SUPER_ADMIN_UID) return;
  if(btn && btn.dataset.busy === '1') return;
  if(btn){ btn.dataset.busy = '1'; btn.classList.add('is-loading'); btn.disabled = true; }
  try{
    await task();
    if(okMsg) showToast(okMsg, 'success');
  }catch(e){
    console.error('Admin refresh failed', e);
    showToast('Refresh failed: ' + ((e && (e.message || e.code)) || 'network/permission error'), 'error');
  }finally{
    if(btn){ btn.dataset.busy = ''; btn.classList.remove('is-loading'); btn.disabled = false; }
  }
}
function adminRefreshShops(btn){
  return adminRunRefresh(btn, () => refreshAdminPanel(), '✅ Shop list refreshed');
}
function adminRefreshInvites(btn){
  return adminRunRefresh(btn, async () => {
    await renderAdminInvites(true);
    const el = document.getElementById('adminTotalInvites');
    if(el){ try{ el.textContent = await window.Firebase.countInvites(); }catch(e){} }
  }, '✅ Invites refreshed');
}
function adminRefreshLogs(btn){
  return adminRunRefresh(btn, () => renderAdminLogs(true), '✅ Activity log refreshed');
}
function adminRefreshNotifs(btn){
  return adminRunRefresh(btn, () => loadAdminNotifications(true), '✅ Notifications refreshed');
}
function adminRefreshAll(btn){
  return adminRunRefresh(btn, async () => {
    _adminShopsRaw = null;
    await Promise.all([
      renderAdminPanel({rethrow:true, shopsOnly:true}),
      renderAdminInvites(true),
      renderAdminLogs(true),
      loadAdminNotifications(true)
    ]);
  }, '✅ Dashboard refreshed');
}

/* ================= ADMIN: NOTIFICATION DRAWER (bell icon + unread badge + live updates) ================= */
let _adminNotifs = [];
let _adminNotifUnsub = null;
let _adminNotifLoaded = false;
function adminUnreadCount(){ return _adminNotifs.filter(n => !n.isRead).length; }
function updateAdminNotifBadge(){
  const c = adminUnreadCount();
  const txt = c > 99 ? '99+' : String(c);
  const badge = document.getElementById('adminBellBadge');
  if(badge){ badge.textContent = txt; badge.style.display = c ? '' : 'none'; }
  const pill = document.getElementById('adminUnreadPill');
  if(pill){ pill.textContent = txt; pill.style.display = c ? '' : 'none'; }
  const sub = document.getElementById('adminNotifSub');
  if(sub) sub.textContent = _adminNotifLoaded ? (c ? c + ' unread · ' + _adminNotifs.length + ' total' : 'All caught up · ' + _adminNotifs.length + ' total') : 'Loading…';
}
function renderAdminNotifications(){
  const box = document.getElementById('adminNotificationsList');
  if(!box) return;
  updateAdminNotifBadge();
  if(!_adminNotifLoaded){ box.innerHTML = '<div class="sub" style="padding:16px">Loading notifications...</div>'; return; }
  if(!_adminNotifs.length){
    box.innerHTML = '<div class="notif-empty"><div style="font-size:34px">🔕</div><div>No notifications yet</div></div>';
    return;
  }
  box.innerHTML = _adminNotifs.map(n => {
    const timeStr = new Date(n.timestamp || Date.now()).toLocaleString('en-GB', { day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit' });
    const type = ['danger','warning','success'].includes(n.type) ? n.type : 'info';
    return `<div class="notif-item ${type}${n.isRead ? ' read' : ''}">
      <div class="notif-dot"></div>
      <div class="notif-main">
        <b>${escapeHtml(n.title || '')}</b>
        <div class="notif-msg">${escapeHtml(n.message || '')}</div>
        <div class="notif-time">${timeStr}</div>
      </div>
      ${!n.isRead ? `<button class="admin-mini-btn" onclick="markAdminNotifRead('${escapeJsAttr(n.id)}')">Mark read</button>` : ''}
    </div>`;
  }).join('');
}
async function loadAdminNotifications(rethrow){
  try{
    _adminNotifs = await window.Firebase.listAdminNotifications(100);
    _adminNotifLoaded = true;
    renderAdminNotifications();
  }catch(e){
    console.error(e);
    const box = document.getElementById('adminNotificationsList');
    if(box && !_adminNotifLoaded) box.innerHTML = '<div class="sub danger" style="padding:16px">Failed to load notifications. Press Refresh to try again.</div>';
    if(rethrow) throw e;
  }
}
function startAdminNotifWatcher(){
  if(_adminNotifUnsub || currentUid !== SUPER_ADMIN_UID || !window.Firebase || !window.Firebase.watchAdminNotifications) return;
  _adminNotifUnsub = window.Firebase.watchAdminNotifications(list => {
    const prevIds = new Set(_adminNotifs.map(n => n.id));
    const hadData = _adminNotifLoaded;
    _adminNotifs = list;
    _adminNotifLoaded = true;
    renderAdminNotifications();
    if(hadData){
      const fresh = list.filter(n => !prevIds.has(n.id) && !n.isRead);
      if(fresh.length) showToast('🔔 ' + (fresh[0].title || 'New notification'), 'success');
    }
  }, () => { _adminNotifUnsub = null; loadAdminNotifications(); });
}
function stopAdminNotifWatcher(){
  if(_adminNotifUnsub){ try{ _adminNotifUnsub(); }catch(e){} _adminNotifUnsub = null; }
  _adminNotifs = []; _adminNotifLoaded = false;
  updateAdminNotifBadge();
  closeAdminNotifDrawer();
}
function openAdminNotifDrawer(){
  if(currentUid !== SUPER_ADMIN_UID) return;
  document.getElementById('adminNotifOverlay').classList.add('show');
  const d = document.getElementById('adminNotifDrawer');
  d.classList.add('show'); d.setAttribute('aria-hidden', 'false');
  renderAdminNotifications();
  if(!_adminNotifUnsub || !_adminNotifLoaded) loadAdminNotifications();
}
function closeAdminNotifDrawer(){
  const o = document.getElementById('adminNotifOverlay');
  const d = document.getElementById('adminNotifDrawer');
  if(o) o.classList.remove('show');
  if(d){ d.classList.remove('show'); d.setAttribute('aria-hidden', 'true'); }
}
function toggleAdminNotifDrawer(){
  const d = document.getElementById('adminNotifDrawer');
  if(d && d.classList.contains('show')) closeAdminNotifDrawer(); else openAdminNotifDrawer();
}
document.addEventListener('keydown', e => { if(e.key === 'Escape') closeAdminNotifDrawer(); });
async function markAdminNotifRead(id){
  const n = _adminNotifs.find(x => x.id === id);
  if(n) n.isRead = true;
  renderAdminNotifications();
  try{ await window.Firebase.markAdminNotificationRead(id); }
  catch(e){ if(n) n.isRead = false; renderAdminNotifications(); showToast('Could not mark as read: ' + (e.message || e.code || 'error'), 'error'); }
}
async function markAllAdminNotifsRead(){
  const ids = _adminNotifs.filter(n => !n.isRead).map(n => n.id);
  if(!ids.length){ showToast('Nothing unread.', 'success'); return; }
  _adminNotifs.forEach(n => { n.isRead = true; });
  renderAdminNotifications();
  try{ await window.Firebase.markAllAdminNotificationsRead(ids); showToast('✅ All marked as read', 'success'); }
  catch(e){ showToast('Failed: ' + (e.message || e.code || 'error'), 'error'); loadAdminNotifications(); }
}


/* ================= SALES HISTORY (all sales, newest first) + DELETE ALL (password protected) ================= */
let _histShown = 0;
const HIST_PAGE = 300;
function _histFiltered(){
  const q = (document.getElementById('historySearch')?.value || '').trim().toLowerCase();
  const list = (state.sales || []).slice().reverse();
  if(!q) return list;
  return list.filter(x => {
    const hay = [x.invoice, x.customer, x.date, x.time, x.payment].concat((x.items||[]).map(i=>i.name)).join(' ').toLowerCase();
    return hay.includes(q);
  });
}
function renderSalesHistory(reset){
  const body = document.getElementById('historyTableBody');
  if(!body) return;
  if(reset) _histShown = 0;
  const all = (state.sales || []);
  const list = _histFiltered();
  _histShown = Math.min(list.length, _histShown + HIST_PAGE);
  const canDel = canVoidSales();
  const rows = list.slice(0, _histShown).map(x=>{
    const items = (x.items||[]).map(i=>`${escapeHtml(i.name)} ×${i.qty}`).join(', ');
    const paid = (typeof x.paid === 'object' && x.paid) ? Object.values(x.paid).reduce((a,v)=>a+(+v||0),0) : (+x.paid||0);
    const hp = saleProfitOf(x);
    return `<tr>
      <td>${escapeHtml(x.date||'')}<div class="sub">${escapeHtml(x.time||'')}</div></td>
      <td><a class="link" onclick="openSaleDetail('${escapeJsAttr(x.invoice||'')}')" title="See the full calculation of this invoice"><b>${escapeHtml(x.invoice||'')}</b> 🔍</a></td>
      <td>${escapeHtml(x.customer||'Walk-in Customer')}</td>
      <td style="max-width:340px;white-space:normal">${items || '-'}</td>
      <td><b>${fmt(x.total||0)}</b></td>
      <td>${fmt(paid)}</td>
      <td class="${(x.due||0)>0?'danger':''}">${fmt(x.due||0)}</td>
      <td class="${hp.profit < 0 ? 'danger' : ''}">${fmt(hp.profit)}${(hp.missing || hp.estimated) ? ' <span title="' + (hp.missing ? 'An item was sold without a purchase price' : 'Old invoice: cost estimated') + '">⚠️</span>' : ''}</td>
      <td><span class="pill">${escapeHtml(x.payment||'')}</span></td>
      <td>${canDel ? `<button class="link danger" onclick="voidSale('${escapeJsAttr(x.invoice)}')">↩ Void</button>` : ''}</td>
    </tr>`;
  }).join('');
  body.innerHTML = rows || '<tr><td colspan="10" class="sub" style="text-align:center;padding:24px 0">No sales history yet.</td></tr>';
  const more = document.getElementById('historyMoreBtn');
  if(more){
    more.style.display = _histShown < list.length ? '' : 'none';
    more.textContent = 'Load more (' + (list.length - _histShown) + ' remaining)';
  }
  { const vb = document.getElementById('historyVoidedBtn');
    if(vb){ vb.style.display = canVoidSales() ? '' : 'none'; setText('voidedCount', (state.voidedSales||[]).length ? '(' + state.voidedSales.length + ')' : ''); } }
  setText('histCount', all.length);
  setText('histTotal', fmt(all.reduce((a,x)=>a+(+x.total||0),0)));
  setText('histItems', all.reduce((a,x)=>a+(x.items||[]).reduce((b,i)=>b+(+i.qty||0),0),0));
  const delBtn = document.getElementById('historyDeleteAllBtn');
  if(delBtn) delBtn.style.display = (currentRole === 'Admin' && !isImpersonating) ? '' : 'none';
}
function _isSalesCashEntry(c){
  const d = String((c && c.desc) || '');
  return !!c && (/^Sale /.test(d) || /^Due Collection/.test(d) || c.category === 'Return Refund' || /^Return Refund/.test(d));
}
// দোকানের লগইন পাসওয়ার্ড চেয়ে যাচাই করে — সঠিক হলে true
async function confirmShopPassword(){
  // The password is checked by the server, so this one confirmation needs internet (everything else works offline).
  if(navigator.onLine === false){
    showAlertDialog('এই কাজের জন্য পাসওয়ার্ড যাচাই করতে ইন্টারনেট লাগে। ইন্টারনেট এলে আবার চেষ্টা করুন।\n\n(Password confirmation needs internet. Please try again when you are online.)', {icon:'📴', title:'Internet needed'});
    return false;
  }
  const pw = await showPromptDialog('Enter your shop login password to confirm.', '', {icon:'🔐', title:'Password Required', type:'password', okLabel:'Confirm'});
  if(pw === null) return false;
  if(!pw){ showAlertDialog('Password is required.', {icon:'⚠️'}); return false; }
  try{
    await window.Firebase.verifyPassword(pw);
    return true;
  }catch(e){
    const code = (e && e.code) || '';
    const msg = (code === 'auth/too-many-requests') ? 'Too many attempts. Please wait a while and try again.' : (isNetworkError(e) ? 'No connection to the server. Please try again when the internet is stable.' : 'Wrong password. Nothing was changed.');
    showAlertDialog(msg, {icon:'❌', title:'Not Confirmed'});
    return false;
  }
}
// একটি নির্দিষ্ট বিক্রির হিস্টরি ডিলিট (পাসওয়ার্ড লাগবে)
// ===== VOID (cancel) a sale made by mistake =====
// Everything the sale did is undone (stock back, customer totals / due / points, ledger and cash lines, reports), but a small
// record stays in `voidedSales` with the reason and who did it — so nothing disappears without a trace.
function canVoidSales(){
  if(isImpersonating || !state) return false;
  return currentRole === 'Admin' || (currentRole === 'Manager' && state.settings.voidBy === 'manager');
}
function voidSale(invoice){
  if(!needFeature('history.void')) return;
  if(isImpersonating){ showAlertDialog('Not available in shop-view mode.', {icon:'🚫'}); return; }
  if(!canVoidSales()){ showAlertDialog('Only the shop owner (or a manager, if the owner allowed it in Settings) can void a sale.', {icon:'🚫'}); return; }
  const sale = (state.sales||[]).find(x=>x.invoice === invoice);
  if(!sale) return;
  openFormModal(`Void sale ${invoice} — ${fmt(sale.total||0)}`, [
    {id:'reason', label:'Why is this sale wrong? (required — e.g. wrong VAT / wrong discount / wrong product)', type:'text', value:''}
  ], (v)=>{
    const reason = String(v.reason || '').trim();
    if(reason.length < 3){ showAlertDialog('Please write the reason (at least 3 letters).'); return false; }
    setTimeout(()=>finishVoidSale(invoice, reason), 0);
  });
}
async function finishVoidSale(invoice, reason){
  const sale = (state.sales||[]).find(x=>x.invoice === invoice);
  if(!sale) return;
  const ok = await showConfirmDialog(
    `Void ${invoice} (${fmt(sale.total||0)})?\n\nThe sale will be removed from reports, the items go back to stock, and the customer's total, due and points are corrected. A record with your reason stays in the "Voided sales" list.`,
    {danger:true, icon:'↩️', title:'Void This Sale', okLabel:'Continue'});
  if(!ok) return;
  if(!(await confirmShopPassword())) return;
  (sale.items||[]).forEach(it=>{ if(it && it.id) adjustStock(it.id, +it.qty || 0); });   // the goods are in the correct re-sale, so stock comes back
  state.sales = state.sales.filter(x=>x !== sale);
  state.returns = (state.returns||[]).filter(r=>r.invoice !== invoice);
  state.ledger = (state.ledger||[]).filter(l=>l.invoice !== invoice);
  state.cash = (state.cash||[]).filter(cn => {
    const d = String(cn.desc||'');
    return !(d.startsWith('Sale ' + invoice + ' (') || d.startsWith('Return Refund ' + invoice + ' ('));
  });
  const cust = (state.customers||[]).find(x=>x.name === sale.customer);
  if(cust){
    cust.totalPurchase = Math.max(0, (+cust.totalPurchase||0) - (+sale.total||0));
    cust.due = r2(Math.max(0, (+cust.due||0) - (+sale.due||0)));   // sale.due = what is still unpaid on this invoice
    cust.points = Math.max(0, (+cust.points||0) + (+sale.pointsUsed||0) - Math.floor((+sale.total||0) / 100));
  }
  if(!Array.isArray(state.voidedSales)) state.voidedSales = [];
  state.voidedSales.push({
    id: uid(), invoice, customer: sale.customer || 'Walk-in Customer', date: sale.date || '', time: sale.time || '',
    voidedDate: todayStr(), voidedTime: nowTime(), voidedBy: currentUserEmail || currentRole || '',
    total: +sale.total || 0, due: +sale.due || 0,
    items: (sale.items||[]).map(i=>({name:i.name, qty:i.qty, price:i.price})), reason
  });
  _lastSaleData = null;
  save();
  logRegularAction('Sale Voided', `Invoice: ${invoice}, Total: ${sale.total}, Reason: ${reason}`);
  renderAll();
  renderSalesHistory(true);
  showToast('✅ Sale ' + invoice + ' voided');
}
function openVoidedList(){
  if(!needFeature('history.voidedList')) return;
  const body = document.getElementById('voidedTableBody'); if(!body) return;
  const list = (state.voidedSales||[]).slice().reverse();
  body.innerHTML = list.length ? list.map(v=>`<tr>
    <td>${escapeHtml(v.voidedDate||'')}<div class="sub">${escapeHtml(v.voidedTime||'')}</div></td>
    <td><b>${escapeHtml(v.invoice||'')}</b><div class="sub">${escapeHtml(v.date||'')}</div></td>
    <td>${escapeHtml(v.customer||'')}</td>
    <td style="max-width:260px;white-space:normal">${(v.items||[]).map(i=>escapeHtml(i.name) + ' ×' + escapeHtml(String(i.qty))).join(', ') || '-'}</td>
    <td><b>${fmt(v.total||0)}</b></td>
    <td style="max-width:240px;white-space:normal">${escapeHtml(v.reason||'')}</td>
    <td>${escapeHtml(v.voidedBy||'')}</td>
  </tr>`).join('') : '<tr><td colspan="7" class="sub" style="text-align:center;padding:18px 0">No sale has been voided.</td></tr>';
  document.getElementById('voidedModal').classList.add('show');
}
function closeVoidedList(){ const m = document.getElementById('voidedModal'); if(m) m.classList.remove('show'); }
async function deleteAllSalesHistory(){
  if(!needFeature('history.deleteAll')) return;
  if(isImpersonating){ showAlertDialog('Not available in shop-view mode.', {icon:'🚫'}); return; }
  if(currentRole !== 'Admin'){ showAlertDialog('Only the shop owner can delete the history.', {icon:'🚫'}); return; }
  if(!(state.sales||[]).length){ showAlertDialog('There is no sales history to delete.', {icon:'ℹ️'}); return; }
  const ok = await showConfirmDialog(
    `ALL sales history (${state.sales.length} sales) will be deleted together with its accounts: sales-linked cash entries, due ledger, sales returns, and customers' purchase totals / dues / points. Products, stock, purchases and expenses are NOT touched. A backup file is downloaded first. This cannot be undone.`,
    {danger:true, icon:'🗑️', title:'Delete All History', okLabel:'Continue'});
  if(!ok) return;
  if(!(await confirmShopPassword())) return;
  // backup first (safety), then erase
  try{
    _downloadTextFile('sales_history_backup_' + todayStr() + '.json', JSON.stringify({
      type:'sbpos-sales-history-backup', createdAt:new Date().toISOString(), shopId:currentShopId,
      sales:state.sales, returns:state.returns, ledger:state.ledger,
      cash:(state.cash||[]).filter(_isSalesCashEntry), customers:state.customers
    }));
  }catch(e){ console.warn('Backup download failed', e); }
  const n = state.sales.length;
  state.sales = [];
  state.returns = [];
  state.ledger = [];
  state.cash = (state.cash||[]).filter(c => !_isSalesCashEntry(c));
  (state.customers||[]).forEach(c=>{ c.totalPurchase = 0; c.due = 0; c.points = 0; c.lastPurchase = '-'; });
  _lastSaleData = null;
  save();
  logRegularAction('Sales History Deleted', n + ' sales deleted with accounts');
  renderAll();
  renderSalesHistory(true);
  showAlertDialog(n + ' sales and their accounts were deleted. A backup file was saved to your Downloads folder.', {icon:'✅', title:'History Deleted'});
}


/* ================= MODULES (feature switches, controlled by the Super Admin) =================
   The Super Admin chooses, per shop, which parts of the software that shop can use. A module that is switched off is
   hidden everywhere (menu, buttons, dashboard cards) AND blocked in code, so the shop cannot open or use it.
   The setting lives in the shop's document beside planType/status; Firestore rules let only the Super Admin change it.
   A shop with no setting (every existing shop) keeps everything ON, so nothing changes until you switch something off. */
const FEATURES = [
  {key:'customers', icon:'👥',    group:'Screens', label:'Customers',                    desc:'Customer list and picking a customer in the sale screen'},
  {key:'ledger', icon:'📒',       group:'Screens', label:'Due / Ledger (credit sales)',  desc:'Selling on credit, collecting dues, due cards on the dashboard. Off = every sale must be paid in full'},
  {key:'cash', icon:'💵',         group:'Screens', label:'Cash Flow',                    desc:'Daily cash in / out screen and the cash balance card'},
  {key:'expense', icon:'🧾',      group:'Screens', label:'Expense Ledger',               desc:'Daily expense notebook'},
  {key:'purchases', icon:'🛒',    group:'Screens', label:'Purchases & Suppliers',        desc:'Stock-in from suppliers, purchase returns'},
  {key:'returns', icon:'↩️',      group:'Screens', label:'Sales Return / Exchange',      desc:'Customer returns and exchanges'},
  {key:'history', icon:'🕘',      group:'Screens', label:'Sales History',                desc:'List of all sales, with delete'},
  {key:'reports', icon:'📊',      group:'Screens', label:'Reports',                      desc:'Sales reports and CSV export'},
  {key:'barcodePrint', icon:'🏷️', group:'Screens', label:'Barcode Label Printing',       desc:'Barcode Print screen and Label buttons'},
  {key:'variants', icon:'🧩',     group:'Tools',   label:'Product Variants',             desc:'Sizes / weights per product (e.g. 16cm, 20cm)'},
  {key:'discount', icon:'🎁',     group:'Tools',   label:'Discounts & Offers',           desc:'Cart discount, item discount, automatic and shop-wide offers'},
  {key:'vat', icon:'🧮',          group:'Tools',   label:'VAT / Tax Rates',              desc:'VAT percent in the sale screen and tax rates on products'},
  {key:'hold', icon:'⏸️',         group:'Tools',   label:'Hold / Resume Orders',         desc:'Park a sale and continue it later'},
  {key:'stockAdjust', icon:'📦',  group:'Tools',   label:'Stock Adjustment',             desc:'Manual stock corrections and their history'},
  {key:'catalog', icon:'🗂️',      group:'Tools',   label:'Categories / Brands / Units',  desc:'Product grouping fields and their manager'},
  {key:'importExport', icon:'📤', group:'Tools',   label:'Excel / CSV Import & Export',  desc:'Bulk product import, template and export buttons'},
  {key:'camera', icon:'📷',       group:'Tools',   label:'Camera Barcode Scanner',       desc:'Scan with the phone / laptop camera in the sale screen'},
  {key:'staff', icon:'🧑‍💼',        group:'Tools',   label:'Staff Accounts & Permissions', desc:'Adding staff users with their own logins'},
  {key:'autoPrint', icon:'🖨️', group:'Tools',   label:'Auto-print receipt',           desc:'Pay prints the receipt at once, with no receipt page. OFF unless you switch it on for the shop', defaultOff:true}
];
/* ===== OPTIONS INSIDE EACH MODULE =====
   Every menu screen (and the always-on screens) has smaller options inside it: buttons, panels, cards. The Super Admin can switch
   each of them on or off per shop / per plan, exactly like a module. They are stored in the same `features` map with the key
   "module.option" (for example "customers.delete"). A shop with no setting keeps everything ON. An option is hidden with CSS
   (also the rows drawn later) AND blocked in code (needFeature), so it cannot be used from the keyboard either.
   `hide` = CSS selectors that are hidden when the option is off; :has() hides the whole card/panel/field around an element. */
const CORE_AREAS = [
  {key:'dashboard', icon:'🏠', label:'Dashboard'},
  {key:'pos',       icon:'🛒', label:'New Sale / POS'},
  {key:'products',  icon:'📦', label:'Products & Stock'},
  {key:'settings',  icon:'⚙️', label:'Settings'}
];
const FEATURE_SUBS = {
  dashboard: [
    {s:'quick',        icon:'⚡', label:'Quick buttons',              desc:'New Sale / Add Product / Collect Due buttons',      hide:['#dashboard button[onclick="show(\'pos\')"]','#dashboard button[onclick="show(\'products\')"]','#dashboard button[onclick="show(\'ledger\')"]']},
    {s:'sales',        icon:'💹', label:'Sales card & chart',          desc:"Today's sales card and the Sales Overview chart",    hide:['.card:has(#statTodaySales)','.panel:has(#salesOverviewChart)']},
    {s:'lowStock',     icon:'⚠️', label:'Low Stock panel',            desc:'The low-stock list on the dashboard',                hide:['.panel:has(#lowStockRows)']},
    {s:'recent',       icon:'🧾', label:'Recent Sales panel',          desc:'The last few sales',                                  hide:['.panel:has(#recentSalesRows)']},
    {s:'topProducts',  icon:'🏆', label:'Top Selling Products',        desc:'Ranking of best-selling products',                    hide:['.panel:has(#topProductsRows)']},
    {s:'topCustomers', icon:'👑', label:'Top Customers',               desc:'Ranking of best customers',                           hide:['.panel:has(#topCustomersRows)']}
  ],
  pos: [
    {s:'quickPay',     icon:'💳', label:'Quick pay buttons',           desc:'"Full Cash / Full Due" shortcut buttons',             hide:['#quickPayGrid']},
    {s:'lastReceipt',  icon:'🧾', label:'Last receipt button',         desc:'Re-open the last receipt',                            hide:['button[onclick="showLastReceipt()"]']}
  ],
  products: [
    {s:'add',          icon:'➕', label:'Add product',                 desc:'Add Product buttons',                                 hide:['button[onclick="openAddProduct()"]']},
    {s:'edit',         icon:'✏️', label:'Edit product',               desc:'Edit button / clicking a product card',               hide:['button[onclick*="openEditProduct("]']},
    {s:'delete',       icon:'🗑️', label:'Delete product',             desc:'Delete button',                                       hide:['button[onclick*="deleteProduct("]']},
    {s:'views',        icon:'🔳', label:'View switcher',               desc:'List / Small / Medium / Large view buttons',          hide:['button[onclick^="setProductView("]']},
    {s:'stockFilter',  icon:'🔎', label:'Stock filter',                desc:'Low stock / out of stock filter',                     hide:['#stockFilter','#stockLimitWrap','#stockFilterCount']}
  ],
  settings: [
    {s:'backup',       icon:'💾', label:'Backup & restore',            desc:'Backup JSON and Restore buttons',                     hide:['button[onclick="exportJSONBackup()"]','button[onclick*="backupImportInput"]','button[onclick*="imageBackupInput"]']},
    {s:'reset',        icon:'🧨', label:'Reset all data',              desc:'The "Reset All Data" button',                         hide:['button[onclick="resetDemoData()"]']},
    {s:'paymentMethods', icon:'💳', label:'Payment methods',           desc:'Add / remove payment methods',                        hide:['.panel:has(#paymentMethodsList)']}
  ],
  customers: [
    {s:'add',          icon:'➕', label:'Add customer',                desc:'New Customer button and the "+ Add" in the sale screen', hide:['button[onclick="openAddCustomer()"]','button[onclick="openAddCustomerFromPOS()"]']},
    {s:'edit',         icon:'✏️', label:'Edit customer',              desc:'Edit button',                                         hide:['button[onclick*="openEditCustomer("]']},
    {s:'delete',       icon:'🗑️', label:'Delete customer',            desc:'Delete button',                                       hide:['button[onclick*="deleteCustomer("]']},
    {s:'detail',       icon:'🔍', label:'Customer details page',       desc:'Clicking a customer to see all his purchases',        hide:[]},
    {s:'points',       icon:'⭐', label:'Loyalty points',              desc:'Points column, earning and using points in sales',    hide:['.col-points','#posPointsBox']}
  ],
  ledger: [
    {s:'receive',      icon:'💰', label:'Receive payment',             desc:'Receive Payment / Collect Due buttons',               hide:['button[onclick*="openReceivePayment("]']},
    {s:'dashboard',    icon:'📌', label:'Due cards on the dashboard',  desc:"Today's Due card and the Due Customers panel",        hide:['.card:has(#statTodayDue)','.panel:has(#dueCustomersRows)']}
  ],
  cash: [
    {s:'opening',      icon:'🏦', label:'Set opening cash',            desc:'Set opening cash button',                             hide:['button[onclick="openSetOpeningCash()"]']},
    {s:'expense',      icon:'➕', label:'Add expense (here)',          desc:'Add Expense button on this screen',                   hide:['button[onclick="openAddExpense()"]']},
    {s:'dashboard',    icon:'📌', label:'Cash balance card',           desc:'Cash balance on the dashboard',                       hide:['.card:has(#statCashBalance)']}
  ],
  expense: [
    {s:'add',          icon:'➕', label:'Add expense',                 desc:'Add Expense button',                                  hide:['button[onclick="openExpenseModal()"]']},
    {s:'edit',         icon:'✏️', label:'Edit expense',               desc:'Edit button',                                         hide:['button[onclick*="openEditExpense("]']},
    {s:'delete',       icon:'🗑️', label:'Delete expense',             desc:'Delete button',                                       hide:['button[onclick*="deleteExpense("]']},
    {s:'dashboard',    icon:'📌', label:"Today's expense card",        desc:'Expense card on the dashboard',                       hide:['.card:has(#statTodayExpense)']}
  ],
  purchases: [
    {s:'new',          icon:'🛒', label:'New purchase',                desc:'New Purchase button',                                 hide:['button[onclick="openNewPurchase()"]']},
    {s:'return',       icon:'↩️', label:'Purchase return',            desc:'Return button on each purchase',                      hide:['button[onclick*="processPurchaseReturn("]']},
    {s:'supplier',     icon:'🚚', label:'Suppliers list',              desc:'Suppliers panel: add, edit, delete',                  hide:['.panel:has(#suppliersTableBody)']},
    {s:'credit',       icon:'🧾', label:'Buy on credit / pay supplier', desc:'"Paid now" box and the Pay button for supplier dues', hide:['.field:has(#pu_paid)','button[onclick*="openPaySupplier("]','#suppliersTotalDue']}
  ],
  history: [
    {s:'void',         icon:'↩️', label:'Void a sale',                desc:'Void button on each sale',                            hide:['button[onclick*="voidSale("]']},
    {s:'voidedList',   icon:'🚫', label:'Voided sales list',           desc:'The list of cancelled sales',                         hide:['#historyVoidedBtn']},
    {s:'deleteAll',    icon:'🗑️', label:'Delete all history',         desc:'The Delete All History button',                       hide:['#historyDeleteAllBtn']},
    {s:'detail',       icon:'🔍', label:'Invoice details',             desc:'Clicking an invoice to see its calculation',          hide:[]}
  ],
  reports: [
    {s:'export',       icon:'📤', label:'Export to Excel/CSV',         desc:'Export button',                                       hide:['button[onclick="exportSalesCSV()"]']},
    {s:'profit',       icon:'📈', label:'Profit & cost figures',       desc:'Cost, profit and net-profit cards and the profit-by-product table', hide:['.card:has(#statCostSold)','.card:has(#statEstProfit)','.card:has(#statNetProfit)','.panel:has(#profitByProductRows)']},
    {s:'bestSellers',  icon:'🏆', label:'Best sellers',                desc:'Best-selling products panel',                         hide:['.panel:has(#bestSellersRows)']}
  ],
  barcodePrint: [
    {s:'test',         icon:'🧪', label:'Scan test buttons',           desc:'Scan Test and A4 Test Sheet',                         hide:['button[onclick="printScanTestLabel()"]','button[onclick="printScannerTestSheet()"]']},
    {s:'customSize',   icon:'📐', label:'Saved label sizes',           desc:'Save / delete your own label size',                   hide:['button[onclick="saveCustomLabelSize()"]','button[onclick="deleteSavedLabelSize()"]']}
  ],
  discount: [
    {s:'item',         icon:'🏷️', label:'Item discount',              desc:'The Discount button on each cart line',               hide:['.disc-chip']},
    {s:'bill',         icon:'🧾', label:'Bill discount',               desc:'Discount box for the whole bill',                     hide:['.field:has(#discountValue)','.totalrow:has(#discountShow)']},
    {s:'offers',       icon:'🎁', label:'Offers & automatic discounts', desc:'Shop-wide offers and per-product automatic discount', hide:['.panel:has(#offersList)','.field:has(#pf_autoDiscType)','button[onclick="openAddOffer()"]']}
  ],
  importExport: [
    {s:'import',       icon:'📥', label:'Import',                      desc:'Excel / CSV import button',                           hide:['button[onclick*="excelImportInput"]']},
    {s:'export',       icon:'📤', label:'Export',                      desc:'Export Excel and Export CSV buttons',                 hide:['button[onclick="exportProductsExcel()"]','button[onclick="exportProductsCSV()"]']},
    {s:'template',     icon:'📄', label:'Template download',           desc:'Template button',                                     hide:['button[onclick="downloadProductTemplate()"]']}
  ]
};
// flat list of every option: {key:"customers.add", parent:"customers", icon, label, desc, hide}
const SUB_ALL = [];
Object.keys(FEATURE_SUBS).forEach(parent => FEATURE_SUBS[parent].forEach(d => SUB_ALL.push(Object.assign({}, d, {key: parent + '.' + d.s, parent}))));
const CORE_KEYS = CORE_AREAS.map(x => x.key);
function subDef(key){ return SUB_ALL.find(x => x.key === key); }
const FEATURE_PRESETS = {
  basic:    {label:'Basic',    on:['expense','reports','history','barcodePrint']},
  standard: {label:'Standard', on:['expense','reports','history','barcodePrint','customers','ledger','cash','purchases','returns','discount','hold','stockAdjust','catalog','importExport']},
  full:     {label:'Full',     on:FEATURES.filter(x=>!x.defaultOff).map(x=>x.key)}   // auto-print is never part of a preset: switch it on per shop
};
// Which page elements belong to which module: [selector, optional parent to hide instead]
const FEATURE_TARGETS = {
  ledger:       [["#statTodayDue",".card"], ["#dueCustomersRows",".panel"], ["button[onclick=\"show('ledger')\"]"], ["#dueShow",".totalrow"]],
  expense:      [["#statTodayExpense",".card"]],
  cash:         [["#statCashBalance",".card"]],
  customers:    [["#posCustomer",".field"]],
  reports:      [["button[onclick=\"show('reports')\"]"]],
  barcodePrint: [["button[onclick=\"printAllBarcodeLabels()\"]"]],
  variants:     [["#pf_type",".field"], ["#pf_variableSection"]],
  discount:     [["#discountValue",".field"], ["#discountShow",".totalrow"], ["#offersList",".panel"], ["#settingDefaultDiscount",".field"], ["#pf_autoDiscType",".field"]],
  vat:          [["#vatPercent",".field"], ["#vatShow",".totalrow"], ["#taxRatesList",".panel"], ["#pf_tax",".field"]],
  hold:         [["button[onclick=\"holdCurrentOrder()\"]"], ["button[onclick^=\"openHe\"]"]],
  stockAdjust:  [["button[onclick=\"openStockAdjustment()\"]"], ["button[onclick=\"openStockAdjustmentHistory()\"]"]],
  catalog:      [["button[onclick=\"openManageMeta()\"]"], ["#pf_category",".field"], ["#pf_brand",".field"], ["#pf_unit",".field"]],
  importExport: [["button[onclick=\"downloadProductTemplate()\"]"], ["button[onclick=\"exportProductsExcel()\"]"], ["button[onclick=\"exportProductsCSV()\"]"], ["button[onclick^=\"document.getElementById('excelImportInput')\"]"]],
  camera:       [["button[onclick=\"openCameraScanner()\"]"]],
  staff:        [["#addUserBtn",".panel"]],
  autoPrint:    [["#settingAutoPrintToggle",".field"], ["button[onclick=\"showLastReceipt()\"]"]]
};
let shopFeatures = null;   // null = everything on
function featureDef(key){ return FEATURES.find(x => x.key === key); }
// normal modules are ON unless switched off; "defaultOff" modules (auto-print) are OFF unless the Super Admin switched them on
// the switch as stored (an option is shown in the checklist as stored, even when its module is off)
function featureRaw(f, key){
  const d = key.indexOf('.') === -1 ? featureDef(key) : subDef(key);
  if(d && d.defaultOff) return !!(f && f[key] === true);
  return !f || f[key] !== false;
}
// the switch as it really works: an option is on only if its module is on too (the 4 core screens are always on)
function featureValue(f, key){
  const dot = key.indexOf('.');
  if(dot === -1) return CORE_KEYS.indexOf(key) !== -1 ? true : featureRaw(f, key);
  return featureValue(f, key.slice(0, dot)) && featureRaw(f, key);
}
function featureOn(key){ return featureValue(shopFeatures, key); }
// Block an action whose option is switched off (the buttons are also hidden). silent = just do nothing, no message.
function needFeature(key, silent){
  if(featureOn(key)) return true;
  if(!silent) showAlertDialog('এই সুবিধাটি আপনার দোকানের জন্য বন্ধ করা আছে। প্রয়োজন হলে সফটওয়্যার প্রদানকারীর সাথে যোগাযোগ করুন।\n\n(This option is switched off for your shop.)', {icon:'🔒', title:'Not available'});
  return false;
}
function enabledFeatureCount(f){ return FEATURES.filter(x => featureValue(f, x.key)).length; }
// options switched off inside modules that are still on
function offOptionCount(f){ return SUB_ALL.filter(x => featureValue(f, x.parent) && !featureRaw(f, x.key)).length; }
function optionsOffText(f){ const n = offOptionCount(f); return n ? ' · ' + n + ' option' + (n > 1 ? 's' : '') + ' off' : ''; }
function featureCountBadge(s){
  if(!s.features) return '';
  const isDefault = FEATURES.every(x => featureValue(s.features, x.key) === featureValue(null, x.key))
    && SUB_ALL.every(x => featureRaw(s.features, x.key) === featureRaw(null, x.key));
  if(isDefault) return '';
  return ` <span class="pill" title="Modules switched on">${enabledFeatureCount(s.features)}/${FEATURES.length} modules${optionsOffText(s.features)}</span>`;
}
function buildFeatureCss(){
  const rules = FEATURES.map(f => `body[data-off~="${f.key}"] [data-feat="${f.key}"]{display:none !important}`);
  SUB_ALL.forEach(sd => {
    if(sd.hide && sd.hide.length) rules.push(sd.hide.map(sel => `body[data-off~="${sd.key}"] ${sel}`).join(',') + '{display:none !important}');
  });
  rules.push('body[data-off~="customers.detail"] .cust-row{cursor:default !important}body[data-off~="customers.detail"] .cust-row:hover td{background:inherit !important}');
  return rules.join('\n');
}
function ensureFeatureStyle(){
  if(document.getElementById('featureStyle')) return;
  const st = document.createElement('style');
  st.id = 'featureStyle';
  st.textContent = buildFeatureCss();
  document.head.appendChild(st);
}
function stampFeatureTargets(){
  Object.keys(FEATURE_TARGETS).forEach(feat=>{
    FEATURE_TARGETS[feat].forEach(([sel, parent])=>{
      document.querySelectorAll(sel).forEach(el=>{
        const t = parent ? el.closest(parent) : el;
        if(t) t.setAttribute('data-feat', feat);
      });
    });
  });
}
function applyFeatures(f, rerender){
  shopFeatures = (f && typeof f === 'object') ? f : null;
  const off = FEATURES.map(x => x.key).concat(SUB_ALL.map(x => x.key)).filter(k => !featureOn(k)).join(' ');
  if(off) document.body.setAttribute('data-off', off); else document.body.removeAttribute('data-off');
  if(rerender === false) return;
  try{ applyPermissions(); if(state) renderAll(); }catch(e){ console.warn('applyFeatures re-render failed', e); }
}
ensureFeatureStyle();
stampFeatureTargets();



/* ================= SUPER ADMIN TOOLS: plans, payments, notes, block message, backup, announcements, rules, new shop, recycle bin ================= */
const ADMIN_DOC_LIMIT = 1000000;      // a shop's data lives in ONE Firestore document (limit ~1 MB)
let _adminCfg = {}, _adminNotes = {}, _adminSelected = new Set(), _adminAutoBlockAt = 0;
function todayISO(){ return toLocalISODate(new Date()); }
function addMonthsISO(iso, n){
  const d = new Date((iso || todayISO()) + 'T00:00:00'), day = d.getDate();
  d.setMonth(d.getMonth() + n);
  if(d.getDate() !== day) d.setDate(0);          // 31 Jan + 1 month = 28/29 Feb
  return toLocalISODate(d);
}
function renewBase(expiry){ const t = todayISO(); return (expiry && expiry > t) ? expiry : t; }   // renew from today if already expired
function agoText(ms){
  const mins = Math.floor((Date.now() - ms) / 60000);
  if(mins < 2) return 'just now';
  if(mins < 60) return mins + ' min ago';
  const hrs = Math.floor(mins / 60);
  if(hrs < 24) return hrs + ' hr ago';
  const days = Math.floor(hrs / 24);
  return days + ' day' + (days > 1 ? 's' : '') + ' ago';
}
function presetObj(name){ const on = FEATURE_PRESETS[name].on, o = {}; FEATURES.forEach(f => { o[f.key] = on.includes(f.key); }); SUB_ALL.forEach(x => { o[x.key] = !x.defaultOff; }); return o; }
function allFeaturesObj(v){ const o = {}; FEATURES.forEach(f => { o[f.key] = !!v; }); SUB_ALL.forEach(x => { o[x.key] = !!v; }); return o; }
function defaultPlans(){
  return [
    {id:'free',     name:'Free',     price:0, period:'Monthly', features:presetObj('basic'),    limits:{products:200, staff:1}},
    {id:'standard', name:'Standard', price:0, period:'Monthly', features:presetObj('standard'), limits:{products:0, staff:3}},
    {id:'premium',  name:'Premium',  price:0, period:'Monthly', features:presetObj('full'),     limits:{products:0, staff:0}}
  ];
}
function getPlans(){ return (_adminCfg && Array.isArray(_adminCfg.plans) && _adminCfg.plans.length) ? _adminCfg.plans : defaultPlans(); }
function planByName(n){ return getPlans().find(p => p.name === n); }
function findAdminShop(id){ return (_adminShopsRaw || []).find(x => x.id === id) || (_adminShopsCache || []).find(x => x.id === id); }
function shopDisplayName(s){ return (s.data && s.data.settings && s.data.settings.storeName) || s.ownerEmail || s.id; }
async function loadAdminExtras(){
  try{ _adminCfg = await window.Firebase.getAppConfig(); }catch(e){ console.warn('Config not loaded', e); _adminCfg = _adminCfg || {}; }
  try{ _adminNotes = await window.Firebase.getAllShopNotes(); }catch(e){ console.warn('Notes not loaded', e); _adminNotes = _adminNotes || {}; }
  populatePlanSelects();
}
function populatePlanSelects(){
  const names = getPlans().map(p => p.name);
  const f = document.getElementById('adminPlanFilter');
  if(f){
    const cur = f.value, legacy = new Set();
    (_adminShopsRaw || []).forEach(s => { if(s.planType && !names.includes(s.planType)) legacy.add(s.planType); });
    f.innerHTML = '<option value="">All Plans</option>' + names.concat([...legacy]).map(n => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join('');
    f.value = cur;
  }
  const b = document.getElementById('bulkPlanSel');
  if(b) b.innerHTML = names.map(n => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join('');
}
function updateAdminSummaryCards(shops){
  const today = todayISO(), month = today.slice(0, 7);
  let expiring = 0, income = 0, expected = 0;
  (shops || []).forEach(s => {
    if(s.expiryDate && s.expiryDate >= today && s.status !== 'blocked'){
      const d = daysBetweenISO(today, s.expiryDate);
      if(d <= 7) expiring++;
      if(d <= 30){ const p = planByName(s.planType); if(p) expected += (+p.price || 0); }
    }
  });
  Object.keys(_adminNotes || {}).forEach(id => {
    ((_adminNotes[id] || {}).payments || []).forEach(p => { if(String(p.date || '').slice(0, 7) === month) income += (+p.amount || 0); });
  });
  setText('adminExpiring', expiring);
  setText('adminIncomeMonth', fmt(income));
  setText('adminExpected', fmt(expected));
}
function adminSpecialMatch(s, f){
  if(!f) return true;
  const today = todayISO();
  if(f === 'expiring7') return !!s.expiryDate && s.expiryDate >= today && daysBetweenISO(today, s.expiryDate) <= 7;
  if(f === 'expired') return !!s.expiryDate && s.expiryDate < today;
  if(f === 'blocked') return s.status === 'blocked';
  if(f === 'inactive30') return !s.lastLoginAt || (Date.now() - s.lastLoginAt) > 30 * 86400000;
  if(f === 'bigdata') return (s.sizeBytes || 0) / ADMIN_DOC_LIMIT >= 0.7;
  return true;
}
function adminQuickFilter(v){
  const el = document.getElementById('adminSpecialFilter');
  if(el){ el.value = v; renderAdminPanel({useCache:true}); }
}
// Auto-block: when switched on in Rules, a shop whose plan expired beyond the grace days is blocked (with a message) when you open/refresh this panel
async function adminAutoBlockSweep(shops){
  const ex = (_adminCfg && _adminCfg.expiry) || {};
  if(!ex.autoBlock || Date.now() - _adminAutoBlockAt < 10 * 60 * 1000) return;
  _adminAutoBlockAt = Date.now();
  const today = todayISO(), grace = +ex.graceDays || 0;
  const due = (shops || []).filter(s => s.id !== currentUid && s.status !== 'blocked' && s.expiryDate && daysBetweenISO(s.expiryDate, today) > grace);
  if(!due.length) return;
  try{
    for(const s of due){
      await window.Firebase.setShopStatus(s.id, 'blocked');
      await window.Firebase.setShopNotice(s.id, {blocked:true, message:`Your plan expired on ${s.expiryDate}. Please renew to continue.`, contact:(_adminCfg.supportContact || '')});
      await window.Firebase.logAdminAction('Auto-blocked', s.id, shopDisplayName(s), 'Plan expired ' + s.expiryDate);
      s.status = 'blocked';
    }
    showToast(`🔒 ${due.length} expired shop(s) were blocked automatically.`, 'info');
    renderAdminPanel({useCache:true});
  }catch(e){ console.warn('Auto-block failed', e); }
}

/* ---- selection + bulk actions ---- */
function adminToggleSel(id, on){ if(on) _adminSelected.add(id); else _adminSelected.delete(id); adminUpdateBulkBar(); }
function adminToggleAll(on){
  (_adminShopsCache || []).forEach(s => { if(on) _adminSelected.add(s.id); else _adminSelected.delete(s.id); });
  document.querySelectorAll('#adminShopsTableBody input[type=checkbox]').forEach(cb => { cb.checked = !!on; });
  adminUpdateBulkBar();
}
function adminClearSelection(){ _adminSelected.clear(); const all = document.getElementById('adminSelectAll'); if(all) all.checked = false; document.querySelectorAll('#adminShopsTableBody input[type=checkbox]').forEach(cb => { cb.checked = false; }); adminUpdateBulkBar(); }
function adminUpdateBulkBar(){
  const bar = document.getElementById('adminBulkBar'); if(!bar) return;
  const n = _adminSelected.size;
  bar.style.display = n ? '' : 'none';
  setText('adminBulkCount', n + ' selected');
}
async function bulkRenew(months){
  if(currentUid !== SUPER_ADMIN_UID) return;
  const ids = [..._adminSelected]; if(!ids.length) return;
  const ok = await showConfirmDialog(`Extend ${ids.length} shop(s) by ${months} month(s)? An expired shop is renewed from today; the others from their current expiry date.`, {icon:'🔁', title:'Renew', okLabel:'Renew'});
  if(!ok) return;
  try{
    for(const id of ids){
      const s = findAdminShop(id); if(!s) continue;
      const exp = addMonthsISO(renewBase(s.expiryDate), months);
      await window.Firebase.setShopAdminFields(id, {expiryDate:exp, paymentStatus:'Paid'});
      await window.Firebase.logAdminAction('Renewed', id, shopDisplayName(s), `+${months} month(s) → ${exp}`);
    }
    showToast(`✅ ${ids.length} shop(s) renewed`, 'success');
    adminClearSelection(); refreshAdminPanel();
  }catch(e){ console.error(e); showAlertDialog('Some shops could not be renewed: ' + ((e && (e.message || e.code)) || 'error'), {icon:'❌'}); }
}
async function bulkApplyPlan(){
  if(currentUid !== SUPER_ADMIN_UID) return;
  const ids = [..._adminSelected]; if(!ids.length) return;
  const name = document.getElementById('bulkPlanSel').value, plan = planByName(name);
  if(!plan) return;
  const ok = await showConfirmDialog(`Give the plan "${name}" to ${ids.length} shop(s)? Their modules and limits are replaced with this plan's.`, {icon:'📦', title:'Apply plan', okLabel:'Apply'});
  if(!ok) return;
  try{
    for(const id of ids){
      await window.Firebase.setShopAdminFields(id, {planType:name, features:plan.features || null, limits:plan.limits || null});
      await window.Firebase.logAdminAction('Plan Updated', id, shopDisplayName(findAdminShop(id) || {id}), 'Plan → ' + name);
    }
    showToast(`✅ Plan applied to ${ids.length} shop(s)`, 'success');
    adminClearSelection(); refreshAdminPanel();
  }catch(e){ console.error(e); showAlertDialog('Failed: ' + ((e && (e.message || e.code)) || 'error'), {icon:'❌'}); }
}
async function bulkBlock(block){
  if(currentUid !== SUPER_ADMIN_UID) return;
  const ids = [..._adminSelected].filter(id => id !== currentUid); if(!ids.length) return;
  const ok = await showConfirmDialog(`${block ? 'Block' : 'Unblock'} ${ids.length} shop(s)?`, {danger:block, title: block ? 'Block shops' : 'Unblock shops'});
  if(!ok) return;
  try{
    for(const id of ids){
      await window.Firebase.setShopStatus(id, block ? 'blocked' : 'active');
      await window.Firebase.setShopNotice(id, block ? {blocked:true, message:'Your account has been blocked. Please contact the administrator.', contact:(_adminCfg.supportContact || '')} : {blocked:false, message:''});
      await window.Firebase.logAdminAction(block ? 'Blocked' : 'Unblocked', id, shopDisplayName(findAdminShop(id) || {id}), 'Bulk');
    }
    showToast(`✅ ${ids.length} shop(s) ${block ? 'blocked' : 'unblocked'}`, 'success');
    adminClearSelection(); refreshAdminPanel();
  }catch(e){ console.error(e); showAlertDialog('Failed: ' + ((e && (e.message || e.code)) || 'error'), {icon:'❌'}); }
}
function bulkAnnounce(){ openAnnounceModal([..._adminSelected]); }

/* ---- Shop Manager (one window per shop) ---- */
let _smShopId = null, _smTab = 'plan';
const SM_TABS = [['plan','Plan','📅'], ['modules','Modules','🧩'], ['notes','Notes','📝'], ['block','Block','🔒'], ['backup','Backup','💾']];
function openShopManager(shopId, tab){
  if(currentUid !== SUPER_ADMIN_UID) return;
  if(!findAdminShop(shopId)){ showAlertDialog('Shop not found — please refresh.'); return; }
  _smShopId = shopId; _smTab = tab || 'plan';
  document.getElementById('shopMgrModal').classList.add('show');
  smRender();
}
function closeShopManager(){ document.getElementById('shopMgrModal').classList.remove('show'); _smShopId = null; }
function smSetTab(t){ _smTab = t; smRender(); }
function smRender(){
  const s = findAdminShop(_smShopId); if(!s) return;
  document.getElementById('smTitle').textContent = shopDisplayName(s);
  document.getElementById('smSub').textContent = s.ownerEmail || '';
  const today = todayISO(), blocked = s.status === 'blocked';
  const dl = s.expiryDate ? daysBetweenISO(today, s.expiryDate) : null;
  const pct = Math.round((s.sizeBytes || 0) / ADMIN_DOC_LIMIT * 100);
  const chips = [
    `<span class="sm-chip">📦 ${escapeHtml(s.planType || 'Free')}</span>`,
    dl === null ? '<span class="sm-chip">♾ No expiry</span>' : (dl < 0 ? `<span class="sm-chip bad">⛔ Expired ${-dl}d ago</span>` : `<span class="sm-chip${dl <= 7 ? ' warn' : ''}">📅 ${dl}d left</span>`),
    `<span class="sm-chip${blocked ? ' bad' : ''}">${blocked ? '🔒 Blocked' : '✅ Active'}</span>`,
    `<span class="sm-chip${pct >= 90 ? ' bad' : (pct >= 70 ? ' warn' : '')}">💾 ${pct}% data</span>`,
    `<span class="sm-chip">🧩 ${enabledFeatureCount(s.features)}/${FEATURES.length} modules${optionsOffText(s.features)}</span>`
  ];
  document.getElementById('smChips').innerHTML = chips.join('');
  document.getElementById('smTabs').innerHTML = SM_TABS.map(([k, l, ic]) => `<button class="sm-tab${_smTab === k ? ' active' : ''}" onclick="smSetTab('${k}')">${ic} ${l}</button>`).join('');
  const body = document.getElementById('smBody');
  if(_smTab === 'plan') body.innerHTML = smPlanHTML(s);
  else if(_smTab === 'modules') body.innerHTML = smModulesHTML(s);
  else if(_smTab === 'notes') body.innerHTML = smNotesHTML(s);
  else if(_smTab === 'block') body.innerHTML = smBlockHTML(s);
  else body.innerHTML = smBackupHTML(s);
}
function smAfterChange(){ updateAdminSummaryCards(_adminShopsRaw); renderAdminPanel({useCache:true}); smRender(); }
// --- plan & payments
function smPlanHTML(s){
  const names = getPlans().map(p => p.name), cur = s.planType || 'Free';
  if(!names.includes(cur)) names.push(cur);
  const pays = ((_adminNotes[s.id] || {}).payments || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const total = pays.reduce((a, p) => a + (+p.amount || 0), 0);
  return `
  <div class="sm-card">
    <h3>📅 Plan &amp; expiry</h3>
    <div class="sm-grid">
      <div class="field"><label>Plan</label><select id="smPlan" onchange="smPlanChanged()">${names.map(n => `<option value="${escapeHtml(n)}"${n === cur ? ' selected' : ''}>${escapeHtml(n)}</option>`).join('')}</select></div>
      <div class="field"><label>Payment status</label><select id="smPay"><option value="Paid"${s.paymentStatus !== 'Due' ? ' selected' : ''}>Paid</option><option value="Due"${s.paymentStatus === 'Due' ? ' selected' : ''}>Due</option></select></div>
      <div class="field full"><label>Expiry date <span class="sub">(empty = no expiry)</span></label>
        <div class="date-row"><input type="date" id="smExpiry" value="${escapeHtml(s.expiryDate || '')}">
        <div class="chips"><button class="chip" onclick="smAddMonths(1)">+1 mo</button><button class="chip" onclick="smAddMonths(3)">+3 mo</button><button class="chip" onclick="smAddMonths(6)">+6 mo</button><button class="chip" onclick="smAddMonths(12)">+1 year</button></div></div></div>
    </div>
    ${swRow('smApplyPlan', 'Also set this plan\'s modules &amp; limits', 'Replaces the shop\'s current modules and limits with the plan\'s', false)}
    <div class="sm-actions"><button class="btn primary" onclick="smSavePlan()">Save plan</button></div>
  </div>

  <div class="sm-card">
    <h3>💰 Payments <span class="sm-total">${fmt(total)} received</span></h3>
    ${pays.length ? `<div class="pay-list">${pays.map(p => `<div class="pay-row"><div class="pay-amt">${fmt(p.amount || 0)}</div><div class="pay-meta"><b>${escapeHtml(p.method || '')}</b> · ${escapeHtml(p.date || '')}${p.months ? ' · +' + p.months + ' mo' : ''}${p.note ? '<br><span class="sub">' + escapeHtml(p.note) + '</span>' : ''}</div><button class="icon-x" title="Delete this record" onclick="smDeletePayment('${escapeJsAttr(p.id)}')">✕</button></div>`).join('')}</div>` : '<p class="sub" style="margin:0 0 10px">No payments recorded yet.</p>'}
    <details class="pay-add"${pays.length ? '' : ' open'}><summary class="chip">＋ Record a payment</summary>
      <div class="sm-grid" style="margin-top:12px">
        <div class="field"><label>Amount (৳)</label><input type="number" id="smPayAmount" min="0" placeholder="e.g. 500"></div>
        <div class="field"><label>Method</label><select id="smPayMethod"><option>Cash</option><option>bKash</option><option>Nagad</option><option>Rocket</option><option>Bank</option><option>Other</option></select></div>
        <div class="field"><label>Date</label><input type="date" id="smPayDate" value="${todayISO()}"></div>
        <div class="field"><label>Extend expiry by (months)</label><input type="number" id="smPayMonths" min="0" max="36" value="1"></div>
        <div class="field full"><label>Note</label><input id="smPayNote" placeholder="e.g. December subscription"></div>
      </div>
      <div class="sm-actions"><button class="btn primary" onclick="smAddPayment()">Save payment</button></div>
    </details>
  </div>`;
}
function smPlanChanged(){
  const s = findAdminShop(_smShopId), name = document.getElementById('smPlan').value;
  const cb = document.getElementById('smApplyPlan');
  if(cb) cb.checked = !!planByName(name) && name !== (s && s.planType);
}
function smAddMonths(n){
  const el = document.getElementById('smExpiry');
  el.value = addMonthsISO(renewBase(el.value), n);
}
async function smSavePlan(){
  if(currentUid !== SUPER_ADMIN_UID) return;
  const s = findAdminShop(_smShopId); if(!s) return;
  const planType = document.getElementById('smPlan').value;
  const fields = {planType, expiryDate: document.getElementById('smExpiry').value || '', paymentStatus: document.getElementById('smPay').value === 'Due' ? 'Due' : 'Paid'};
  if(document.getElementById('smApplyPlan').checked){
    const p = planByName(planType);
    if(p){ fields.features = p.features || null; fields.limits = p.limits || null; }
  }
  try{
    await window.Firebase.setShopAdminFields(s.id, fields);
    Object.assign(s, fields);
    await window.Firebase.logAdminAction('Plan Updated', s.id, shopDisplayName(s), `${planType} · expiry ${fields.expiryDate || 'none'} · ${fields.paymentStatus}`);
    showToast('✅ Plan saved', 'success');
    smAfterChange();
  }catch(e){ console.error(e); showAlertDialog('Could not save: ' + ((e && (e.message || e.code)) || 'error'), {icon:'❌'}); }
}
async function smAddPayment(){
  if(currentUid !== SUPER_ADMIN_UID) return;
  const s = findAdminShop(_smShopId); if(!s) return;
  const amount = +document.getElementById('smPayAmount').value, months = Math.max(0, parseInt(document.getElementById('smPayMonths').value, 10) || 0);
  if(!(amount > 0)){ showAlertDialog('Enter the amount received.', {icon:'⚠️'}); return; }
  const entry = {id:uid(), date: document.getElementById('smPayDate').value || todayISO(), amount, method: document.getElementById('smPayMethod').value, months, note: document.getElementById('smPayNote').value.trim(), at: Date.now()};
  const notes = _adminNotes[s.id] || {};
  const payments = (notes.payments || []).concat([entry]);
  try{
    await window.Firebase.setShopNote(s.id, {payments});
    _adminNotes[s.id] = Object.assign({}, notes, {payments});
    if(months > 0){
      const exp = addMonthsISO(renewBase(s.expiryDate), months);
      await window.Firebase.setShopAdminFields(s.id, {expiryDate: exp, paymentStatus: 'Paid'});
      s.expiryDate = exp; s.paymentStatus = 'Paid';
    }
    await window.Firebase.logAdminAction('Payment', s.id, shopDisplayName(s), `${fmt(amount)} via ${entry.method}${months ? ' · +' + months + ' month(s)' : ''}`);
    showToast('✅ Payment recorded' + (months ? ' and the plan was extended' : ''), 'success');
    smAfterChange();
  }catch(e){ console.error(e); showAlertDialog('Could not record the payment: ' + ((e && (e.message || e.code)) || 'error'), {icon:'❌'}); }
}
async function smDeletePayment(pid){
  if(currentUid !== SUPER_ADMIN_UID) return;
  const s = findAdminShop(_smShopId); if(!s) return;
  const ok = await showConfirmDialog('Delete this payment record? (The expiry date is not changed.)', {danger:true, title:'Delete payment'});
  if(!ok) return;
  const notes = _adminNotes[s.id] || {};
  const payments = (notes.payments || []).filter(p => p.id !== pid);
  try{
    await window.Firebase.setShopNote(s.id, {payments});
    _adminNotes[s.id] = Object.assign({}, notes, {payments});
    smAfterChange();
  }catch(e){ showAlertDialog('Could not delete: ' + ((e && (e.message || e.code)) || 'error'), {icon:'❌'}); }
}
// --- modules & limits
function swRow(id, title, hint, checked){
  return `<label class="mod-tile"><span class="mod-text"><b>${title}</b><small>${hint}</small></span><span class="sw"><input type="checkbox" id="${id}"${checked ? ' checked' : ''}><span class="sw-track"></span></span></label>`;
}
function optCards(name, options, current){
  return `<div class="opt-cards">${options.map(o => `<label class="opt-card"><input type="radio" name="${name}" value="${o.v}"${o.v === current ? ' checked' : ''}><span class="opt-title">${o.icon ? o.icon + ' ' : ''}<b>${o.t}</b></span><small>${o.d}</small></label>`).join('')}</div>`;
}
function checkedVal(name, fallback){ const el = document.querySelector(`input[name="${name}"]:checked`); return el ? el.value : fallback; }
function subSwitchesHTML(parentKey, cur, prefix, dim){
  const subs = SUB_ALL.filter(x => x.parent === parentKey);
  if(!subs.length) return '';
  return `<div class="mod-subs" style="display:none;grid-column:1/-1;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:8px;padding:10px;margin:-2px 0 6px;border-radius:14px;background:#f6f3ea;${dim ? 'opacity:.45' : ''}">`
    + subs.map(sd => `<label class="mod-tile mod-sub" title="${escapeHtml(sd.desc)}"><span class="mod-ico">${sd.icon || '•'}</span><span class="mod-text"><b>${escapeHtml(sd.label)}</b><small>${escapeHtml(sd.desc)}</small></span><span class="sw"><input type="checkbox" data-${prefix}="${sd.key}" ${featureRaw(cur, sd.key) ? 'checked' : ''}><span class="sw-track"></span></span></label>`).join('')
    + '</div>';
}
function moreBtnHTML(parentKey){
  const n = SUB_ALL.filter(x => x.parent === parentKey).length;
  return n ? `<button type="button" class="mod-more" onclick="toggleModSubs(this,event)" title="Show the options inside">▾ ${n} options</button>` : '';
}
function toggleModSubs(btn, ev){
  if(ev){ ev.preventDefault(); ev.stopPropagation(); }
  const tile = btn.closest('.mod-tile'), box = tile && tile.nextElementSibling;
  if(!box || !box.classList.contains('mod-subs')) return;
  const open = box.style.display === 'none';
  box.style.display = open ? 'grid' : 'none';
  btn.classList.toggle('open', open);
  btn.textContent = (open ? '▴ ' : '▾ ') + btn.textContent.replace(/^[▴▾]\s*/, '');
}
// when a module is switched off, its options are shown faded (they do nothing while the module is off)
function dimSubs(inp){
  const tile = inp.closest('.mod-tile'), box = tile && tile.nextElementSibling;
  if(box && box.classList.contains('mod-subs')) box.style.opacity = inp.checked ? '1' : '.45';
}
function featureChecklistHTML(cur, prefix){
  let html = '', group = '';
  FEATURES.forEach(ft => {
    if(ft.group !== group){
      if(group) html += '</div>';
      group = ft.group;
      html += `<div class="mod-group">${group === 'Screens' ? 'Menu screens' : 'Tools inside the screens'}</div><div class="mod-grid">`;
    }
    const on = featureRaw(cur, ft.key);
    html += `<label class="mod-tile" title="${escapeHtml(ft.desc)}"><span class="mod-ico">${ft.icon || '•'}</span><span class="mod-text"><b>${escapeHtml(ft.label)}</b><small>${escapeHtml(ft.desc)}</small></span>${moreBtnHTML(ft.key)}<span class="sw"><input type="checkbox" data-${prefix}="${ft.key}" ${on ? 'checked' : ''} onchange="dimSubs(this)"><span class="sw-track"></span></span></label>`
      + subSwitchesHTML(ft.key, cur, prefix, !on);
  });
  html += '</div>';
  html += `<div class="mod-group">Inside the always-on screens</div><div class="mod-grid">`;
  CORE_AREAS.forEach(ca => {
    html += `<div class="mod-tile mod-core" title="This screen is always available"><span class="mod-ico">${ca.icon}</span><span class="mod-text"><b>${escapeHtml(ca.label)}</b><small>Always on — choose what appears inside it</small></span>${moreBtnHTML(ca.key)}</div>`
      + subSwitchesHTML(ca.key, cur, prefix, false);
  });
  return html + '</div>';
}
function smModulesHTML(s){
  const lim = s.limits || {};
  return `
  <div class="sm-card">
    <h3>🧩 Modules <span class="sm-total">live, even while they are logged in</span></h3>
    <div class="chips" style="margin-bottom:12px"><span class="sub">Quick set</span>
      <button class="chip" onclick="smPreset('basic')">Basic</button><button class="chip" onclick="smPreset('standard')">Standard</button><button class="chip" onclick="smPreset('full')">Full</button>
      ${s.planType && planByName(s.planType) ? `<button class="chip" onclick="smPreset('plan')">Plan "${escapeHtml(s.planType)}"</button>` : ''}
      <button class="chip ghost" onclick="smPreset('all')">All on</button><button class="chip ghost" onclick="smPreset('none')">All off</button></div>
    <div id="smFeatBox">${featureChecklistHTML(s.features, 'sfk')}</div>
    <p class="sub" style="margin:12px 0 0">Always on: Dashboard, New Sale / POS, Products &amp; Stock, Settings.</p>
  </div>
  <div class="sm-card">
    <h3>📏 Limits <span class="sm-total">0 = unlimited</span></h3>
    <div class="sm-grid"><div class="field"><label>Max products</label><input type="number" id="smLimProducts" min="0" value="${+lim.products || 0}"></div>
    <div class="field"><label>Max staff accounts</label><input type="number" id="smLimStaff" min="0" value="${+lim.staff || 0}"></div></div>
  </div>
  <div class="sm-actions"><button class="btn primary" onclick="smSaveModules()">Save modules &amp; limits</button></div>`;
}
function smPreset(name){
  const s = findAdminShop(_smShopId);
  let obj;
  if(name === 'all') obj = allFeaturesObj(true);
  else if(name === 'none') obj = allFeaturesObj(false);
  else if(name === 'plan'){ const p = planByName(s.planType); if(!p) return; obj = p.features || presetObj('full'); const l = p.limits || {}; document.getElementById('smLimProducts').value = +l.products || 0; document.getElementById('smLimStaff').value = +l.staff || 0; }
  else obj = presetObj(name);
  document.querySelectorAll('#smFeatBox input[data-sfk]').forEach(i => { i.checked = featureRaw(obj, i.dataset.sfk); dimSubs(i); });
}
async function smSaveModules(){
  if(currentUid !== SUPER_ADMIN_UID) return;
  const s = findAdminShop(_smShopId); if(!s) return;
  const features = {};
  document.querySelectorAll('#smFeatBox input[data-sfk]').forEach(i => { features[i.dataset.sfk] = i.checked; });
  const limits = {products: Math.max(0, parseInt(document.getElementById('smLimProducts').value, 10) || 0), staff: Math.max(0, parseInt(document.getElementById('smLimStaff').value, 10) || 0)};
  try{
    await window.Firebase.setShopAdminFields(s.id, {features, limits});
    s.features = features; s.limits = limits;
    const off = FEATURES.filter(x => !features[x.key]).map(x => x.label).concat(SUB_ALL.filter(x => features[x.parent] !== false && features[x.key] === false).map(x => x.parent + ' › ' + x.label));
    await window.Firebase.logAdminAction('Modules Updated', s.id, shopDisplayName(s), (off.length ? 'Off: ' + off.join(', ') : 'All modules on') + ` · limits ${limits.products || '∞'}/${limits.staff || '∞'}`);
    showToast('✅ Modules & limits saved', 'success');
    smAfterChange();
  }catch(e){ console.error(e); showAlertDialog('Could not save: ' + ((e && (e.message || e.code)) || 'error'), {icon:'❌'}); }
}
// --- notes
function smNotesHTML(s){
  const n = _adminNotes[s.id] || {};
  return `
  <div class="sm-card">
    <h3>📝 Contact &amp; private notes <span class="sm-total">the shop never sees these</span></h3>
    <div class="sm-grid">
      <div class="field"><label>Contact person</label><input id="smcName" value="${escapeHtml(n.contactName || '')}"></div>
      <div class="field"><label>Phone</label><input id="smcPhone" value="${escapeHtml(n.phone || ((s.data && s.data.settings && s.data.settings.phone) || ''))}"></div>
      <div class="field"><label>Follow-up date</label><input type="date" id="smcFollow" value="${escapeHtml(n.followUp || '')}"></div>
      <div class="field full"><label>Notes</label><textarea id="smcNote" placeholder="Problems they reported, what you promised, when to call…">${escapeHtml(n.note || '')}</textarea></div>
    </div>
    <div class="sm-actions"><button class="btn primary" onclick="smSaveNotes()">Save notes</button></div>
  </div>`;
}
async function smSaveNotes(){
  if(currentUid !== SUPER_ADMIN_UID) return;
  const s = findAdminShop(_smShopId); if(!s) return;
  const patch = {contactName: document.getElementById('smcName').value.trim(), phone: document.getElementById('smcPhone').value.trim(), followUp: document.getElementById('smcFollow').value || '', note: document.getElementById('smcNote').value};
  try{
    await window.Firebase.setShopNote(s.id, patch);
    _adminNotes[s.id] = Object.assign({}, _adminNotes[s.id] || {}, patch);
    showToast('✅ Notes saved', 'success');
    smAfterChange();
  }catch(e){ showAlertDialog('Could not save: ' + ((e && (e.message || e.code)) || 'error'), {icon:'❌'}); }
}
// --- block with a message
function smBlockHTML(s){
  const blocked = s.status === 'blocked';
  const support = (_adminCfg && _adminCfg.supportContact) || '';
  return `
  <div class="sm-card">
    <h3>${blocked ? '🔒 This shop is blocked' : '🔓 This shop is active'}</h3>
    <p class="sub" style="margin:0 0 12px">${blocked ? 'The owner sees the message below instead of the software.' : 'A blocked shop cannot open the software. It sees the message you write here.'}</p>
    <div class="sm-grid">
      <div class="field full"><label>Message the shop will see</label><textarea id="smBlockMsg">${escapeHtml('Your plan has expired. Please renew to continue using the software.')}</textarea></div>
      <div class="field full"><label>Your contact (phone / WhatsApp)</label><input id="smBlockContact" value="${escapeHtml(support)}"></div>
    </div>
    <div class="sm-actions">${blocked
      ? '<button class="btn primary" onclick="smBlock(false)">🔓 Unblock this shop</button><button class="btn soft" onclick="smBlock(true)">Update the message</button>'
      : '<button class="btn danger-btn" onclick="smBlock(true)">🔒 Block this shop</button>'}</div>
  </div>`;
}
async function smBlock(block){
  if(currentUid !== SUPER_ADMIN_UID) return;
  const s = findAdminShop(_smShopId); if(!s) return;
  if(s.id === currentUid){ showAlertDialog('You cannot block your own shop.', {icon:'⚠️'}); return; }
  const msg = document.getElementById('smBlockMsg').value.trim(), contact = document.getElementById('smBlockContact').value.trim();
  try{
    await window.Firebase.setShopStatus(s.id, block ? 'blocked' : 'active');
    await window.Firebase.setShopNotice(s.id, block ? {blocked:true, message:msg || 'Your account has been blocked. Please contact the administrator.', contact} : {blocked:false, message:''});
    await window.Firebase.createAdminNotification(block ? '🔒 Shop Blocked' : '🔓 Shop Unblocked', `${shopDisplayName(s)} has been ${block ? 'blocked' : 'unblocked'}`, block ? 'danger' : 'success');
    await window.Firebase.logAdminAction(block ? 'Blocked' : 'Unblocked', s.id, shopDisplayName(s), block ? msg : '');
    s.status = block ? 'blocked' : 'active';
    showToast(block ? '🔒 Shop blocked' : '🔓 Shop unblocked', 'success');
    smAfterChange();
  }catch(e){ console.error(e); showAlertDialog('Failed: ' + ((e && (e.message || e.code)) || 'error'), {icon:'❌'}); }
}
// --- backup / restore
function smBackupHTML(s){
  const kb = Math.round((s.sizeBytes || 0) / 1024), pct = Math.round((s.sizeBytes || 0) / ADMIN_DOC_LIMIT * 100);
  return `
  <div class="sm-card">
    <h3>💾 Data size</h3>
    <div class="plan-bar" style="height:10px"><span style="width:${Math.min(100, pct)}%;background:${pct >= 90 ? 'var(--red)' : (pct >= 70 ? '#e0a100' : 'var(--green)')}"></span></div>
    <p class="sub" style="margin:8px 0 0"><b>${kb} KB</b> of about 1000 KB (${pct}%).${pct >= 70 ? ' <b style="color:var(--red)">Getting full — saving stops at 100%. Clean old data soon.</b>' : ''}</p>
  </div>
  <div class="sm-card">
    <h3>⬇ Backup</h3>
    <div class="sm-actions" style="margin-top:0"><button class="btn primary" onclick="smDownloadBackup()">Download backup (JSON)</button></div>
  </div>
  <div class="sm-card">
    <h3>♻️ Restore</h3>
    <p class="sub" style="margin:0 0 10px">Replaces <b>all</b> data of this shop with the file's data. Download a fresh backup first.</p>
    <input type="file" id="smRestoreInput" accept=".json" onchange="smRestoreFile(event)">
  </div>`;
}
function smDownloadBackup(){
  if(currentUid !== SUPER_ADMIN_UID) return;
  const s = findAdminShop(_smShopId); if(!s) return;
  _downloadTextFile('shop_backup_' + String(shopDisplayName(s)).replace(/[^\w\-]+/g, '_') + '_' + todayISO() + '.json',
    JSON.stringify({type:'sbpos-shop-backup', version:1, shopId:s.id, shopName:shopDisplayName(s), createdAt:new Date().toISOString(), data:s.data || {}}));
}
async function smRestoreFile(ev){
  if(currentUid !== SUPER_ADMIN_UID) return;
  const s = findAdminShop(_smShopId); const file = ev.target.files && ev.target.files[0]; ev.target.value = '';
  if(!s || !file) return;
  try{
    const obj = JSON.parse(await file.text());
    if(!obj || obj.type !== 'sbpos-shop-backup' || !obj.data || !Array.isArray(obj.data.products)) throw new Error('bad file');
    const ok = await showConfirmDialog(`Replace ALL data of "${shopDisplayName(s)}" with the backup of "${obj.shopName || '?'}" (${obj.createdAt || ''})? This cannot be undone.`, {danger:true, icon:'♻️', title:'Restore backup', okLabel:'Restore'});
    if(!ok) return;
    await window.Firebase.restoreShopData(s.id, obj.data);
    await window.Firebase.logAdminAction('Backup Restored', s.id, shopDisplayName(s), obj.createdAt || '');
    showToast('✅ Backup restored', 'success');
    refreshAdminPanel();
  }catch(e){ showAlertDialog('This is not a valid shop backup file.', {icon:'❌'}); }
}

/* ---- Plans manager ---- */
let _planEditIdx = null, _plansDraft = null;
function openPlansManager(){
  if(currentUid !== SUPER_ADMIN_UID) return; _plansDraft = getPlans().map(p => JSON.parse(JSON.stringify(p))); _planEditIdx = null; document.getElementById('plansModal').classList.add('show'); renderPlansManager(); }
function closePlansManager(){ document.getElementById('plansModal').classList.remove('show'); }
function renderPlansManager(){
  const box = document.getElementById('plansBody');
  if(_planEditIdx !== null){ box.innerHTML = planEditorHTML(_plansDraft[_planEditIdx]); return; }
  box.innerHTML = `<div class="plan-grid">${_plansDraft.map((p, i) => {
    const on = enabledFeatureCount(p.features), l = p.limits || {}, pct = Math.round(on / FEATURES.length * 100);
    return `<div class="plan-tile">
      <div class="plan-top"><b class="plan-name">${escapeHtml(p.name)}</b><span class="pill">${escapeHtml(p.period || 'Monthly')}</span></div>
      <div class="plan-price">${p.price ? fmt(p.price) : '<span class="sub">Free / no price</span>'}</div>
      <div class="plan-bar"><span style="width:${pct}%"></span></div>
      <div class="sub">${on} of ${FEATURES.length} modules${optionsOffText(p.features)}</div>
      <div class="chips"><span class="sm-chip">📦 ${+l.products || '∞'} products</span><span class="sm-chip">🧑‍💼 ${+l.staff || '∞'} staff</span></div>
      <div class="plan-actions"><button class="chip" onclick="editPlan(${i})">Edit</button><button class="chip ghost" onclick="deletePlan(${i})">Delete</button></div>
    </div>`;
  }).join('')}<button class="plan-tile plan-add" onclick="newPlan()"><span style="font-size:26px">＋</span><b>Add plan</b></button></div>
  <div class="sm-actions"><button class="btn primary" onclick="savePlansToCloud()">Save all plans</button></div>
  <p class="sub" style="margin-top:10px">Changing a plan here does not touch shops that already have it. Use "Apply" (bulk) or the switch in a shop's 🛠 window to push a plan's modules and limits.</p>`;
}
function planEditorHTML(p){
  const l = p.limits || {};
  return `
  <div class="sm-card"><h3>📦 Plan</h3>
    <div class="sm-grid">
      <div class="field"><label>Plan name</label><input id="peName" value="${escapeHtml(p.name)}"></div>
      <div class="field"><label>Price (৳)</label><input type="number" id="pePrice" min="0" value="${+p.price || 0}"></div>
      <div class="field"><label>Billing</label><select id="pePeriod"><option${p.period === 'Monthly' ? ' selected' : ''}>Monthly</option><option${p.period === 'Yearly' ? ' selected' : ''}>Yearly</option><option${p.period === 'One-time' ? ' selected' : ''}>One-time</option></select></div>
      <div class="field"></div>
      <div class="field"><label>Max products <span class="sub">(0 = unlimited)</span></label><input type="number" id="peLimP" min="0" value="${+l.products || 0}"></div>
      <div class="field"><label>Max staff <span class="sub">(0 = unlimited)</span></label><input type="number" id="peLimS" min="0" value="${+l.staff || 0}"></div>
    </div></div>
  <div class="sm-card"><h3>🧩 Modules in this plan</h3>
    <div class="chips" style="margin-bottom:12px"><span class="sub">Quick set</span><button class="chip" onclick="planPreset('basic')">Basic</button><button class="chip" onclick="planPreset('standard')">Standard</button><button class="chip" onclick="planPreset('full')">Full</button></div>
    <div id="peFeatBox">${featureChecklistHTML(p.features, 'pef')}</div></div>
  <div class="sm-actions"><button class="btn soft" onclick="planEditorCancel()">Back</button><button class="btn primary" onclick="planEditorApply()">Done</button></div>`;
}
function planPreset(n){ const o = presetObj(n); document.querySelectorAll('#peFeatBox input[data-pef]').forEach(i => { i.checked = featureRaw(o, i.dataset.pef); dimSubs(i); }); }
function editPlan(i){ _planEditIdx = i; renderPlansManager(); }
function planEditorCancel(){ _planEditIdx = null; renderPlansManager(); }
function planEditorApply(){
  const name = document.getElementById('peName').value.trim();
  if(!name){ showAlertDialog('Give the plan a name.', {icon:'⚠️'}); return; }
  if(_plansDraft.some((p, i) => i !== _planEditIdx && p.name.toLowerCase() === name.toLowerCase())){ showAlertDialog('Another plan already has this name.', {icon:'⚠️'}); return; }
  const features = {};
  document.querySelectorAll('#peFeatBox input[data-pef]').forEach(i => { features[i.dataset.pef] = i.checked; });
  const p = _plansDraft[_planEditIdx];
  Object.assign(p, {name, price: Math.max(0, +document.getElementById('pePrice').value || 0), period: document.getElementById('pePeriod').value, features,
    limits: {products: Math.max(0, parseInt(document.getElementById('peLimP').value, 10) || 0), staff: Math.max(0, parseInt(document.getElementById('peLimS').value, 10) || 0)}});
  _planEditIdx = null; renderPlansManager();
}
function newPlan(){ _plansDraft.push({id:uid(), name:'New plan', price:0, period:'Monthly', features:presetObj('standard'), limits:{products:0, staff:0}}); _planEditIdx = _plansDraft.length - 1; renderPlansManager(); }
async function deletePlan(i){
  const p = _plansDraft[i];
  const ok = await showConfirmDialog(`Delete the plan "${p.name}"? Shops that already have it keep working.`, {danger:true, title:'Delete plan'});
  if(!ok) return;
  _plansDraft.splice(i, 1); renderPlansManager();
}
async function savePlansToCloud(){
  if(currentUid !== SUPER_ADMIN_UID) return;
  if(!_plansDraft.length){ showAlertDialog('Keep at least one plan.', {icon:'⚠️'}); return; }
  try{
    await window.Firebase.setAppConfig({plans: _plansDraft});
    _adminCfg.plans = _plansDraft;
    populatePlanSelects(); updateAdminSummaryCards(_adminShopsRaw);
    showToast('✅ Plans saved', 'success');
    closePlansManager();
  }catch(e){ console.error(e); showAlertDialog('Could not save: ' + ((e && (e.message || e.code)) || 'error'), {icon:'❌'}); }
}

/* ---- Announcements ---- */
let _announceTargets = null;
async function openAnnounceModal(ids){
  if(currentUid !== SUPER_ADMIN_UID) return;
  _announceTargets = (Array.isArray(ids) && ids.length) ? ids : (_adminSelected.size ? [..._adminSelected] : null);
  document.getElementById('announceModal').classList.add('show');
  const n = _announceTargets ? _announceTargets.length : 0;
  document.getElementById('announceBody').innerHTML = `
  <div class="sm-card"><h3>✍️ Message</h3>
    <div class="sm-grid">
      <div class="field full"><label>Title</label><input id="anTitle" placeholder="e.g. Maintenance tonight"></div>
      <div class="field full"><label>Message (for an Update notice: write in Bangla, one line = one point)</label><textarea id="anMsg" rows="6" placeholder="যেমন:&#10;- ইন্টারনেট ছাড়াও কাজ করা যাবে&#10;- গ্রাহকের নামে ক্লিক করলে বিস্তারিত দেখা যাবে&#10;- সব সার্চে Enter কাজ করবে"></textarea></div>
    </div></div>
  <div class="sm-card"><h3>🎯 Style &amp; audience</h3>
    ${optCards('anLevel', [{v:'info', icon:'ℹ️', t:'Information', d:'Green banner'}, {v:'warning', icon:'⚠️', t:'Warning', d:'Yellow banner'}, {v:'update', icon:'🎉', t:'Update notice', d:'Centered pop-up everyone reads once (write in Bangla; one line = one point)'}], 'info')}
    <div class="sm-grid" style="margin-top:12px">
      <div class="field"><label>Send to</label><select id="anTarget"><option value="all">All shops</option>${n ? `<option value="shops" selected>The ${n} selected shop(s)</option>` : ''}</select></div>
      <div class="field"><label>Show for (days)</label><input type="number" id="anDays" min="1" max="90" value="7"></div>
    </div></div>
  <div class="sm-actions"><button class="btn" onclick="previewAnnouncement()">👁 Preview pop-up</button> <button class="btn primary" onclick="sendAnnouncement()">📢 Send</button></div>
  <div class="sm-card"><h3>📜 Sent announcements</h3><div id="anList" class="sub">Loading…</div></div>`;
  loadAnnouncementList();
}
function closeAnnounceModal(){ document.getElementById('announceModal').classList.remove('show'); }
async function loadAnnouncementList(){
  const box = document.getElementById('anList'); if(!box) return;
  try{
    const list = await window.Firebase.listAnnouncements(20);
    box.innerHTML = list.length ? list.map(a => `<div class="pay-row"><div class="pay-meta" style="flex:1"><b>${escapeHtml(a.title || '')}</b><br><span class="sub">${escapeHtml(a.message || '')} · ${a.target === 'shops' ? (a.shopIds || []).length + ' shop(s)' : 'all shops'} · until ${a.expiresAt ? new Date(a.expiresAt).toLocaleDateString() : '—'}</span></div><button class="icon-x" title="Delete" onclick="removeAnnouncement('${escapeJsAttr(a.id)}')">✕</button></div>`).join('') : 'None yet.';
  }catch(e){ box.textContent = 'Could not load.'; }
}
async function sendAnnouncement(){
  if(currentUid !== SUPER_ADMIN_UID) return;
  const title = document.getElementById('anTitle').value.trim(), message = document.getElementById('anMsg').value.trim();
  if(!title){ showAlertDialog('Write a title.', {icon:'⚠️'}); return; }
  const target = document.getElementById('anTarget').value;
  const days = Math.min(90, Math.max(1, parseInt(document.getElementById('anDays').value, 10) || 7));
  try{
    await window.Firebase.addAnnouncement({title, message, level: checkedVal('anLevel', 'info'), target: target === 'shops' ? 'shops' : 'all', shopIds: target === 'shops' ? (_announceTargets || []) : [], expiresAt: Date.now() + days * 86400000});
    await window.Firebase.logAdminAction('Announcement', '-', '-', title);
    showToast('📢 Announcement sent', 'success');
    openAnnounceModal(_announceTargets);
  }catch(e){ console.error(e); showAlertDialog('Could not send: ' + ((e && (e.message || e.code)) || 'error'), {icon:'❌'}); }
}
async function removeAnnouncement(id){
  if(currentUid !== SUPER_ADMIN_UID) return;
  try{ await window.Firebase.deleteAnnouncement(id); loadAnnouncementList(); }catch(e){ showAlertDialog('Could not delete.', {icon:'❌'}); }
}

/* ---- Rules & maintenance ---- */
function openRulesModal(){
  if(currentUid !== SUPER_ADMIN_UID) return;
  const ex = Object.assign({graceDays:3, action:'warn', remindDays:7, autoBlock:false}, (_adminCfg && _adminCfg.expiry) || {});
  const mt = (_adminCfg && _adminCfg.maintenance) || {}, df = (_adminCfg && _adminCfg.defaults) || {};
  const plans = getPlans();
  document.getElementById('rulesBody').innerHTML = `
  <div class="sm-card"><h3>⏰ When a plan expires</h3>
    <div class="sm-grid">
      <div class="field"><label>Remind the shop <span class="sub">(days before)</span></label><input type="number" id="rlRemind" min="0" value="${+ex.remindDays}"></div>
      <div class="field"><label>Grace period <span class="sub">(days after)</span></label><input type="number" id="rlGrace" min="0" value="${+ex.graceDays}"></div>
    </div>
    <div class="field" style="margin-top:12px"><label>After the grace period</label>
      ${optCards('rlAction', [
        {v:'warn', icon:'🔔', t:'Warn only', d:'Red banner, nothing is blocked'},
        {v:'readonly', icon:'👁', t:'View only', d:'Can look, cannot sell or save'},
        {v:'block', icon:'⛔', t:'Block', d:'Cannot open the software'}], ex.action)}</div>
    ${swRow('rlAuto', 'Also set the shop to Blocked automatically', 'Done when you open or refresh this panel', ex.autoBlock)}
    <div class="field" style="margin-top:12px"><label>Your contact shown to blocked shops</label><input id="rlContact" placeholder="Phone / WhatsApp" value="${escapeHtml((_adminCfg && _adminCfg.supportContact) || '')}"></div>
  </div>
  <div class="sm-card"><h3>🆕 New shops</h3>
    <div class="sm-grid">
      <div class="field"><label>Default plan</label><select id="rlPlan">${plans.map(p => `<option value="${escapeHtml(p.name)}"${p.name === df.planName ? ' selected' : ''}>${escapeHtml(p.name)}</option>`).join('')}</select></div>
      <div class="field"><label>Free trial <span class="sub">(days)</span></label><input type="number" id="rlTrial" min="0" value="${df.trialDays !== undefined ? +df.trialDays : 7}"></div>
    </div></div>
  <div class="sm-card"><h3>🔧 Maintenance mode</h3>
    ${swRow('rlMaint', 'Switch the software off for every shop', 'You keep access', mt.on)}
    <textarea id="rlMaintMsg" style="margin-top:10px" placeholder="Message shown to shops">${escapeHtml(mt.message || 'The software is being updated. Please try again in a little while.')}</textarea></div>
  <div class="sm-actions"><button class="btn primary" onclick="saveRulesModal()">Save</button></div>`;
  document.getElementById('rulesModal').classList.add('show');
}
function closeRulesModal(){ document.getElementById('rulesModal').classList.remove('show'); }
async function saveRulesModal(){
  if(currentUid !== SUPER_ADMIN_UID) return;
  const cfg = {
    expiry: {remindDays: Math.max(0, parseInt(document.getElementById('rlRemind').value, 10) || 0), graceDays: Math.max(0, parseInt(document.getElementById('rlGrace').value, 10) || 0), action: checkedVal('rlAction', 'warn'), autoBlock: document.getElementById('rlAuto').checked},
    supportContact: document.getElementById('rlContact').value.trim(),
    defaults: {planName: document.getElementById('rlPlan').value, trialDays: Math.max(0, parseInt(document.getElementById('rlTrial').value, 10) || 0)},
    maintenance: {on: document.getElementById('rlMaint').checked, message: document.getElementById('rlMaintMsg').value.trim()}
  };
  if(cfg.maintenance.on){
    const ok = await showConfirmDialog('Maintenance mode will stop every shop (except you) from using the software until you switch it off. Continue?', {danger:true, icon:'🔧', title:'Maintenance mode', okLabel:'Switch on'});
    if(!ok) return;
  }
  if(cfg.expiry.autoBlock){
    const ok = await showConfirmDialog('Auto-block will set every shop whose plan expired beyond the grace period to Blocked. Make sure the expiry dates are right first. Continue?', {danger:true, icon:'🔒', title:'Auto-block', okLabel:'Yes'});
    if(!ok) return;
  }
  try{
    await window.Firebase.setAppConfig(cfg);
    _adminCfg = Object.assign({}, _adminCfg, cfg); _adminAutoBlockAt = 0;
    await window.Firebase.logAdminAction('Rules Updated', '-', '-', `expiry:${cfg.expiry.action} grace:${cfg.expiry.graceDays} maintenance:${cfg.maintenance.on ? 'ON' : 'off'}`);
    showToast('✅ Saved', 'success'); closeRulesModal();
  }catch(e){ console.error(e); showAlertDialog('Could not save: ' + ((e && (e.message || e.code)) || 'error'), {icon:'❌'}); }
}

/* ---- New shop ---- */
function openNewShopModal(){
  if(currentUid !== SUPER_ADMIN_UID) return;
  const df = (_adminCfg && _adminCfg.defaults) || {}, plans = getPlans(), trial = (df.trialDays !== undefined ? +df.trialDays : 7);
  const exp = trial > 0 ? (() => { const d = new Date(); d.setDate(d.getDate() + trial); return toLocalISODate(d); })() : '';
  document.getElementById('newShopBody').innerHTML = `
  <div class="sm-card"><h3>🏪 Shop</h3><div class="sm-grid">
    <div class="field"><label>Shop name</label><input id="nsName" placeholder="e.g. Rahim Store"></div>
    <div class="field"><label>Owner name</label><input id="nsOwner"></div>
    <div class="field"><label>Phone</label><input id="nsPhone"></div></div></div>
  <div class="sm-card"><h3>🔑 Login</h3><div class="sm-grid">
    <div class="field"><label>Email</label><input type="email" id="nsEmail" placeholder="owner@example.com"></div>
    <div class="field"><label>Temporary password <span class="sub">(min 6)</span></label><input id="nsPass" value="${secureTempPassword()}"></div></div></div>
  <div class="sm-card"><h3>📦 Plan</h3><div class="sm-grid">
    <div class="field"><label>Plan</label><select id="nsPlan">${plans.map(p => `<option value="${escapeHtml(p.name)}"${p.name === df.planName ? ' selected' : ''}>${escapeHtml(p.name)}</option>`).join('')}</select></div>
    <div class="field"><label>Expiry date</label><input type="date" id="nsExpiry" value="${exp}"></div>
    <div class="field"><label>Payment</label><select id="nsPay"><option value="Due">Due</option><option value="Paid">Paid</option></select></div></div></div>
  <div class="sm-actions"><button class="btn primary" id="nsBtn" onclick="createNewShop()">Create shop</button></div>`;
  document.getElementById('newShopModal').classList.add('show');
}
function closeNewShopModal(){ document.getElementById('newShopModal').classList.remove('show'); }
async function createNewShop(){
  if(currentUid !== SUPER_ADMIN_UID) return;
  const g = id => document.getElementById(id).value.trim();
  const name = g('nsName'), owner = g('nsOwner'), email = g('nsEmail').toLowerCase(), pass = document.getElementById('nsPass').value, phone = g('nsPhone');
  if(!name){ showAlertDialog('Enter the shop name.', {icon:'⚠️'}); return; }
  if(!/^\S+@\S+\.\S+$/.test(email)){ showAlertDialog('Enter a valid email.', {icon:'⚠️'}); return; }
  if(pass.length < 6){ showAlertDialog('The password needs at least 6 characters.', {icon:'⚠️'}); return; }
  const plan = planByName(g('nsPlan'));
  const btn = document.getElementById('nsBtn'); btn.disabled = true;
  try{
    const newUid = await window.Firebase.createShopAccount(email, pass);
    const st = emptyState();
    st.settings.storeName = name; st.settings.ownerName = owner; st.settings.phone = phone;
    const fields = {planType: g('nsPlan'), expiryDate: g('nsExpiry'), paymentStatus: g('nsPay') === 'Paid' ? 'Paid' : 'Due', status: 'active'};
    if(plan){ fields.features = plan.features || null; fields.limits = plan.limits || null; }
    await window.Firebase.createShopDoc(newUid, email, fields, st);
    await window.Firebase.setShopNote(newUid, {contactName: owner, phone, note: '', payments: []});
    await window.Firebase.logAdminAction('Shop Created', newUid, name, email);
    closeNewShopModal();
    await showAlertDialog(`Shop created.\n\nEmail: ${email}\nPassword: ${pass}\n\nGive these to the owner and ask them to change the password after the first login.`, {icon:'✅', title:'Shop ready'});
    refreshAdminPanel();
  }catch(e){
    console.error(e);
    const msg = (e && e.code === 'auth/email-already-in-use') ? 'This email already has a login.' : ((e && (e.message || e.code)) || 'error');
    showAlertDialog('Could not create the shop: ' + msg, {icon:'❌'});
  }finally{ btn.disabled = false; }
}

/* ---- Deleted shops (recycle bin, 30 days) ---- */
async function openDeletedShops(){
  if(currentUid !== SUPER_ADMIN_UID) return;
  document.getElementById('deletedShopsModal').classList.add('show');
  const box = document.getElementById('deletedShopsBody');
  box.innerHTML = '<p class="sub">Loading…</p>';
  try{
    let list = await window.Firebase.listDeletedShops();
    const old = list.filter(x => Date.now() - x.deletedAt > 30 * 86400000);
    for(const x of old){ try{ await window.Firebase.purgeDeletedShop(x.id); }catch(e){} }
    list = list.filter(x => !old.includes(x));
    box.innerHTML = list.length ? list.map(x => `<div class="sm-card" style="margin-top:8px"><div class="plan-top"><b>${escapeHtml(x.shopName || x.id)}</b><span class="sm-chip warn">${Math.max(0, 30 - Math.floor((Date.now() - x.deletedAt) / 86400000))} days left</span></div><div class="sub" style="margin:4px 0 10px">${escapeHtml(x.ownerEmail)} · deleted ${agoText(x.deletedAt)}</div><div class="chips"><button class="chip" onclick="restoreDeletedShop('${escapeJsAttr(x.id)}')">↩ Restore</button><button class="chip ghost" onclick="purgeDeletedShop('${escapeJsAttr(x.id)}')">Delete for good</button></div></div>`).join('') : '<p class="sub">Nothing here.</p>';
  }catch(e){ box.innerHTML = '<p class="sub danger">Could not load the list.</p>'; }
}
function closeDeletedShops(){ document.getElementById('deletedShopsModal').classList.remove('show'); }
async function restoreDeletedShop(id){
  if(currentUid !== SUPER_ADMIN_UID) return;
  try{ await window.Firebase.restoreShop(id); await window.Firebase.logAdminAction('Shop Restored', id, id, ''); showToast('✅ Shop restored', 'success'); openDeletedShops(); refreshAdminPanel(); }
  catch(e){ console.error(e); showAlertDialog('Could not restore: ' + ((e && (e.message || e.code)) || 'error'), {icon:'❌'}); }
}
async function purgeDeletedShop(id){
  if(currentUid !== SUPER_ADMIN_UID) return;
  const ok = await showConfirmDialog('Remove this shop from the recycle bin for good? It cannot be restored afterwards.', {danger:true, title:'Delete for good'});
  if(!ok) return;
  try{ await window.Firebase.purgeDeletedShop(id); openDeletedShops(); }catch(e){ showAlertDialog('Could not delete.', {icon:'❌'}); }
}


/* ================= Invoice details: every number of a sale, step by step ================= */
function openSaleDetail(invoice){
  if(!needFeature('history.detail', true)) return;
  const sale = (state.sales || []).find(x => x.invoice === invoice);
  if(!sale) return;
  const cost = saleCostOf(sale);
  const lines = (sale.items || []).map(i => {
    const lineTotal = r2(i.price * i.qty - (i.disc || 0));
    const hasCost = i.cost !== undefined && i.cost !== null;
    const unitCost = hasCost ? (+i.cost || 0) : (() => { const p = state.products.find(x => x.id === i.id) || state.products.find(x => x.name === i.name); return p ? (+p.purchase || 0) : i.price * 0.85; })();
    const lineCost = r2(unitCost * i.qty);
    const flag = !hasCost ? ' <span title="Old invoice — cost estimated">⚠️</span>' : (unitCost <= 0 && i.price > 0 ? ' <span title="No purchase price was saved for this item" style="color:var(--red)">⚠️ no cost</span>' : '');
    return `<tr><td>${escapeHtml(i.name)}</td><td>${i.qty}</td><td>${fmt(i.price)}</td><td>${(i.disc||0) > 0 ? '− ' + fmt(i.disc) : '—'}</td><td><b>${fmt(lineTotal)}</b></td><td>${fmt(lineCost)}${flag}</td><td class="${lineTotal - lineCost < 0 ? 'danger' : ''}">${fmt(r2(lineTotal - lineCost))}</td></tr>`;
  }).join('');
  const salesNoVat = r2((+sale.subtotal || 0) - (+sale.discount || 0));
  const profit = r2(saleNetRevenue(sale) - cost.cost);
  const row = (label, val, cls) => `<div class="sd-row ${cls || ''}"><span>${label}</span><b>${val}</b></div>`;
  document.getElementById('saleDetailBody').innerHTML = `
    <h2 style="margin:0 0 2px;font-size:17px">🔍 ${escapeHtml(sale.invoice)}</h2>
    <p class="sub" style="margin:0 0 12px">${escapeHtml(sale.date || '')} ${escapeHtml(sale.time || '')} · ${escapeHtml(sale.customer || 'Walk-in Customer')}</p>
    <div class="tablewrap" style="max-height:34vh"><table class="table"><thead><tr><th>Item</th><th>Qty</th><th>Sell price</th><th>Discount</th><th>Line total</th><th>Purchase cost</th><th>Line profit</th></tr></thead><tbody>${lines || '<tr><td colspan="7" class="sub">All items of this invoice were returned.</td></tr>'}</tbody></table></div>
    <div class="sd-box">
      ${row('Items total (after item discounts)', fmt(sale.subtotal || 0))}
      ${(sale.discount || 0) > 0 ? row('− Bill discount', '− ' + fmt(sale.discount)) : ''}
      ${row('= Sales amount (without VAT)', fmt(salesNoVat), 'sd-strong')}
      ${(sale.vat || 0) > 0 ? row('+ VAT (' + (sale.vatPercent || 0) + '%) — not your income', fmt(sale.vat)) : ''}
      ${row('Total billed to the customer', fmt(sale.total || 0))}
      ${row('− Purchase cost of the items', fmt(cost.cost))}
      ${row('= PROFIT of this invoice', fmt(profit), 'sd-profit' + (profit < 0 ? ' neg' : ''))}
    </div>
    ${cost.missing ? `<p class="sd-warn">⚠️ ${cost.missing} item(s) were sold with no purchase price (৳0) — their whole selling price counts as profit. Enter the purchase price in Products &amp; Stock (for variants: in each variant row).</p>` : ''}
    ${cost.estimated ? '<p class="sd-warn">⚠️ This is an old invoice: its purchase cost was not saved then, so it is estimated from today\'s purchase price.</p>' : ''}
    <div class="modalBtns" style="margin-top:14px"><button class="btn soft" onclick="closeSaleDetail()">Close</button></div>`;
  document.getElementById('saleDetailModal').classList.add('show');
}
function closeSaleDetail(){ document.getElementById('saleDetailModal').classList.remove('show'); }

/* ===================== INSTALL AS AN APP + OFFLINE FILES ===================== */
let _installEvt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); _installEvt = e;
  const b = document.getElementById('installAppBtn'); if(b) b.style.display = '';
});
window.addEventListener('appinstalled', () => {
  _installEvt = null;
  const b = document.getElementById('installAppBtn'); if(b) b.style.display = 'none';
});
async function installApp(){
  if(!_installEvt) return;
  try{ _installEvt.prompt(); await _installEvt.userChoice; }catch(e){}
  _installEvt = null;
  const b = document.getElementById('installAppBtn'); if(b) b.style.display = 'none';
}
// The service worker keeps the software's files on the device so it can open without internet.
if('serviceWorker' in navigator){
  window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(e => console.warn('Offline files not enabled', e)); });
}