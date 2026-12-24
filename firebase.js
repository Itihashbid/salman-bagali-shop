// ===================== FIREBASE INIT (Auth + Firestore realtime sync, per-shop data, staff accounts) =====================
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged,
  createUserWithEmailAndPassword, sendPasswordResetEmail,
  reauthenticateWithCredential, EmailAuthProvider, updatePassword
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, doc, getDoc, setDoc, deleteDoc, onSnapshot, collection, query, where, getDocs, runTransaction, orderBy, limit
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyDJbL9nFZreSLpqY20XGeSAwpn5tFUKqug",
  authDomain: "salman-bangali-shop.firebaseapp.com",
  projectId: "salman-bangali-shop",
  storageBucket: "salman-bangali-shop.firebasestorage.app",
  messagingSenderId: "42468552206",
  appId: "1:42468552206:web:ded4338472d5a3c5eed65f"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
// আলাদা "secondary" app instance — নতুন স্টাফ account তৈরি করার সময় এটা ব্যবহার হবে,
// যাতে বর্তমান Admin-এর লগইন সেশন প্রভাবিত না হয় (Firebase account তৈরি করলে normally auto-login হয়ে যায়)
const secondaryApp = initializeApp(firebaseConfig, "StaffCreator");
const secondaryAuth = getAuth(secondaryApp);
const db = getFirestore(app);

function stateDocFor(shopId){
  return doc(db, "posData", shopId);
}
function normEmail(email){
  return (email || '').trim().toLowerCase();
}
// এই ব্রাউজার ট্যাব/ডিভাইসের আইডি — নিজের দ্রুত পরপর সেভকে "অন্য ডিভাইসের কনফ্লিক্ট" ভাবা এড়াতে
const SESSION_ID = Math.random().toString(36).slice(2) + Date.now().toString(36);
// [ফিক্স #25] এই ফাইলের নিজস্ব uid() — firebase-init.js-এর লোড অর্ডারের ওপর নির্ভর করে না
function uid(){ return Date.now().toString(36) + Math.random().toString(36).slice(2,7); }

// ===================== SAFE MERGE ENGINE (ফিক্স #2, #3) =====================
// সমস্যা: আগে saveState পুরো state দিয়ে সার্ভারের arrays (products, sales, cash...) overwrite করত,
// তাই দুই ডিভাইস একসাথে কাজ করলে শেষ সেভকারী অন্যজনের পরিবর্তন মুছে দিত।
// সমাধান: আমরা সবসময় মনে রাখি সার্ভারের "শেষ জানা অবস্থা" (base)। সেভ করার সময় সার্ভারে যদি
// অন্য কেউ নতুন কিছু লিখে থাকে, তাহলে base / local / remote — তিনটার 3-way merge করে লেখা হয়।
let baseData = null;     // শেষবার সার্ভারের সাথে sync হওয়া data (deep copy)
let baseVersion = 0;     // সেই data-র updatedAt
function setBase(data, version){
  baseData = data ? JSON.parse(JSON.stringify(data)) : null;
  baseVersion = version || 0;
}
// এই ফিল্ডগুলো দুই ডিভাইসে একসাথে বদলালে "মান" নয়, "পরিবর্তনের পরিমাণ (delta)" যোগ হবে
// (যেমন দুই ডিভাইসে একই পণ্য বিক্রি হলে stock দুইবারই কমবে)
const DELTA_FIELDS = new Set(['stock','due','totalPurchase','points']);
function isPlainObj(x){ return x && typeof x === 'object' && !Array.isArray(x); }
function jsonEq(a,b){ return JSON.stringify(a) === JSON.stringify(b); }
function itemIdentity(x){
  if(isPlainObj(x)){
    if(x.id != null) return 'id:' + x.id;
    if(x.invoice != null && Array.isArray(x.items)) return 'inv:' + x.invoice; // sale record
  }
  return 'j:' + JSON.stringify(x);
}
// একই identity-র একাধিক আইটেম থাকলে (যেমন হুবহু একই দুটো cash entry) occurrence নম্বর যোগ করে আলাদা করা
function keyedList(arr){
  const seen = {}; const list = [];
  (arr || []).forEach(x=>{
    const id = itemIdentity(x);
    seen[id] = (seen[id] || 0) + 1;
    list.push({ key: id + '#' + seen[id], val: x });
  });
  return list;
}
function mergeArray(base, local, remote){
  const B = new Map(keyedList(base).map(e=>[e.key, e.val]));
  const L = new Map(keyedList(local).map(e=>[e.key, e.val]));
  const R = keyedList(remote);
  const rKeys = new Set(R.map(e=>e.key));
  const out = [];
  R.forEach(e=>{
    if(B.has(e.key)){
      if(!L.has(e.key)) return;                    // local এটা মুছেছে → বাদ
      out.push(mergeVal(B.get(e.key), L.get(e.key), e.val));
    } else {
      out.push(e.val);                              // remote নতুন যোগ করেছে → রাখা
    }
  });
  L.forEach((val,key)=>{
    if(!rKeys.has(key) && !B.has(key)) out.push(val); // local নতুন যোগ করেছে → যোগ
  });
  return out;
}
function mergeVal(b, l, r, fieldName){
  if(jsonEq(l, b)) return r;                        // local কিছু বদলায়নি → remote নাও
  if(jsonEq(r, b)) return l;                        // remote কিছু বদলায়নি → local নাও
  if(jsonEq(l, r)) return l;
  if(Array.isArray(l) && Array.isArray(r)) return mergeArray(Array.isArray(b)?b:[], l, r);
  if(isPlainObj(l) && isPlainObj(r)){
    const bb = isPlainObj(b) ? b : {};
    const out = {};
    new Set([...Object.keys(bb), ...Object.keys(l), ...Object.keys(r)]).forEach(k=>{
      const v = mergeVal(bb[k], l[k], r[k], k);
      if(v !== undefined) out[k] = v;
    });
    return out;
  }
  if(DELTA_FIELDS.has(fieldName) && typeof l === 'number' && typeof r === 'number' && typeof b === 'number'){
    return Math.max(0, r + (l - b));
  }
  return l;                                          // দুইজনেই একই ফিল্ড বদলালে local (সাম্প্রতিক ব্যবহারকারী) জেতে
}
function mergeState(base, local, remote){
  const merged = mergeVal(base || {}, local, remote);
  // Invoice counter কখনো পিছনে যাবে না (ফিক্স #2)
  const counters = [base && base.invoiceCounter, local && local.invoiceCounter, remote && remote.invoiceCounter].filter(n=>typeof n==='number');
  if(counters.length) merged.invoiceCounter = Math.max(...counters);
  const pc = [base && base.purchaseCounter, local && local.purchaseCounter, remote && remote.purchaseCounter].filter(n=>typeof n==='number');
  if(pc.length) merged.purchaseCounter = Math.max(...pc);
  return merged;
}
// সেভগুলো একটার পর একটা চলবে — দুটো save একসাথে চললে delta merge ভুল হিসাব করত
let saveChain = Promise.resolve();
let lastMeta = { features: null, limits: null, expiryDate: '', planType: '', paymentStatus: '' };
function metaOf(d){
  d = d || {};
  return {
    features: (d.features && typeof d.features === 'object') ? d.features : null,
    limits: (d.limits && typeof d.limits === 'object') ? d.limits : null,
    expiryDate: d.expiryDate || '',
    planType: d.planType || '',
    paymentStatus: d.paymentStatus || ''
  };
}

window.Firebase = {
  login(email, password){
    return signInWithEmailAndPassword(auth, email, password);
  },
  logout(){
    return signOut(auth);
  },
  // ===== পাসওয়ার্ড রিসেট ইমেইল পাঠানো (লগইন পেজের "Forgot Password?") =====
  forgotPassword(email){
    return sendPasswordResetEmail(auth, normEmail(email));
  },
  // ===== চলতি ইউজারের পাসওয়ার্ড পরিবর্তন (রি-অথেন্টিকেট করে তারপর আপডেট করে) =====
  async changePassword(currentPassword, newPassword){
    const user = auth.currentUser;
    if(!user || !user.email) throw {code:'auth/no-current-user', message:'No logged-in user found.'};
    const credential = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, credential);
    await updatePassword(user, newPassword);
  },
  // শুধু পাসওয়ার্ড সঠিক কিনা যাচাই (রি-অথেন্টিকেট) — Delete All History-এর আগে ব্যবহার হয়
  async verifyPassword(password){
    const user = auth.currentUser;
    if(!user || !user.email) throw {code:'auth/no-current-user', message:'No logged-in user found.'};
    const credential = EmailAuthProvider.credential(user.email, password);
    await reauthenticateWithCredential(user, credential);
    return true;
  },
  onAuthChange(cb){
    onAuthStateChanged(auth, cb);
  },
  // প্রতি দোকানের ডেটা — shopId অনুযায়ী আলাদা ডকুমেন্ট (মালিকের uid = shopId)
  getLastMeta(){ return lastMeta; },
  // ===== offline support: the software keeps a copy of the last synced data (the "base") on the device, so changes made
  // without internet can still be merged safely with the server's data later =====
  getBaseSnapshot(){ return { data: baseData, version: baseVersion, meta: lastMeta }; },
  restoreBaseSnapshot(s, keepMeta){
    if(!s) return;
    baseData = s.data || null; baseVersion = s.version || 0;
    if(s.meta && !keepMeta) lastMeta = s.meta;
  },
  async loadState(shopId){
    const snap = await getDoc(stateDocFor(shopId));
    if(!snap.exists()){ setBase(null, 0); lastMeta = metaOf(null); return null; }
    const d = snap.data();
    lastMeta = metaOf(d);
    setBase(d.data, d.updatedAt || 0);
    return d.data || null;
  },
  // ===== সেভ: ডকুমেন্ট সাইজ চেক + অন্য ডিভাইসের পরিবর্তনের সাথে নিরাপদ merge =====
  // stateOrFn: state অবজেক্ট অথবা `()=>state` (ফাংশন দিলে সেভ চলার মুহূর্তের লাইভ state নেওয়া হয়)
  // রিটার্ন: { ok, conflict, merged, sizeWarning, sizeBytes }
  //   conflict/merged = অন্য ডিভাইসের পরিবর্তন পাওয়া গেছে এবং merge করা হয়েছে; merged হলো চূড়ান্ত data
  saveState(shopId, stateOrFn){
    const run = () => this._saveStateNow(shopId, stateOrFn);
    const p = saveChain.then(run, run);
    saveChain = p.catch(()=>{});
    return p;
  },
  async _saveStateNow(shopId, stateOrFn){
    if(!shopId) return { ok: false, conflict: false, sizeWarning: false };
    try{
      const user = auth.currentUser;
      const ref = stateDocFor(shopId);
      let conflict = false;
      let finalData = null;
      let finalTs = 0;

      await runTransaction(db, async (transaction) => {
        conflict = false; // transaction retry হলে আবার শূন্য থেকে
        const local = JSON.parse(JSON.stringify(typeof stateOrFn === 'function' ? stateOrFn() : stateOrFn));
        const snap = await transaction.get(ref);
        const existing = snap.exists() ? snap.data() : null;
        const remoteData = existing && existing.data ? existing.data : null;
        const remoteVersion = existing ? (existing.updatedAt || 0) : 0;

        let toWrite;
        if(remoteData && baseData && remoteVersion !== baseVersion){
          // সার্ভারে এমন পরিবর্তন আছে যা এই ডিভাইস এখনো দেখেনি → 3-way merge, overwrite নয়
          toWrite = mergeState(baseData, local, remoteData);
          conflict = true;
        } else {
          toWrite = local;
          // Invoice/purchase counter অন্য কোথাও এগিয়ে গেলে পিছনে নামানো যাবে না
          if(remoteData){
            ['invoiceCounter','purchaseCounter'].forEach(k=>{
              if(typeof remoteData[k] === 'number' && (typeof toWrite[k] !== 'number' || remoteData[k] > toWrite[k])) toWrite[k] = remoteData[k];
            });
          }
        }

        // timestamp সবসময় আগেরটার চেয়ে বড় (ঘড়ি ভিন্ন হলেও version কখনো পিছাবে না)
        const ts = Math.max(Date.now(), remoteVersion + 1);
        const payload = { data: toWrite, updatedAt: ts, updatedBy: SESSION_ID };
        if(user && user.uid === shopId){
          payload.ownerUid = user.uid;
          payload.ownerEmail = user.email;
        }
        transaction.set(ref, payload, { merge: true });
        finalData = toWrite;
        finalTs = ts;
      });

      // Firestore ডকুমেন্ট লিমিট ~1MB (1048576 bytes)
      const sizeBytes = new Blob([JSON.stringify(finalData)]).size;
      const sizeWarning = sizeBytes > 700000; // 700KB ছাড়ালেই সতর্ক
      // যদি এর মধ্যেই আরও নতুন কোনো ভার্সন (অন্য ডিভাইসের) এসে base এগিয়ে দিয়ে থাকে, তাহলে base পিছনে নামানো হবে না
      const applied = finalTs > baseVersion;
      if(applied) setBase(finalData, finalTs);
      return { ok: true, conflict, merged: (conflict && applied) ? finalData : null, sizeWarning, sizeBytes };
    }catch(e){
      console.warn('Firestore save failed', e);
      return { ok: false, conflict: false, sizeWarning: false, error: e.message };
    }
  },
  watchState(shopId, cb, onError, onMeta, shouldDefer){
    if(!shopId) return null;
    return onSnapshot(stateDocFor(shopId), (snap)=>{
      if(!snap.exists()) return;
      const d = snap.data();
      // modules (features) are set by the Super Admin and do not change updatedAt — so they are checked before the version filters below
      const meta = metaOf(d);
      const featuresChanged = JSON.stringify(meta) !== JSON.stringify(lastMeta);
      lastMeta = meta;
      if(featuresChanged && onMeta) onMeta(meta);
      const v = d.updatedAt || 0;
      if(d.updatedBy === SESSION_ID) return; // এই সেশনের নিজের লেখা — saveState নিজেই base আপডেট করে
      // নিজের লেখার echo বা পুরনো ভার্সন → উপেক্ষা (নইলে চলমান এডিট মুছে যেতে পারে)
      if(baseVersion && v <= baseVersion) return;
      // this device has changes not yet uploaded: do NOT replace anything now. The next save merges them with the server's data
      // (3-way merge needs the OLD base, so the base must stay where it is).
      if(shouldDefer && shouldDefer()) return;
      setBase(d.data, v);
      cb(d.data);
    }, (err)=>{ console.warn('State listener stopped', err); if(onError) onError(err); });
  },

  // ===== [নতুন] Invoice নম্বর atomic ভাবে বাড়ানো =====
  // একাধিক ডিভাইস/staff একই সময়ে বিক্রি করলেও Firestore transaction ব্যবহার করে
  // নিশ্চিত করা হচ্ছে যে দুইজন কখনোই একই Invoice নম্বর পাবে না।
  async getNextInvoiceNumber(shopId){
    const ref = stateDocFor(shopId);
    const assignedNumber = await runTransaction(db, async (transaction) => {
      const snap = await transaction.get(ref);
      const currentData = snap.exists() ? snap.data().data : null;
      const current = (currentData && typeof currentData.invoiceCounter === 'number') ? currentData.invoiceCounter : 1;
      // শুধু invoiceCounter ফিল্ডটাই আপডেট হবে, বাকি সব ডেটা (products, sales, ইত্যাদি) অক্ষত থাকবে (merge:true)
      transaction.set(ref, { data: { invoiceCounter: current + 1 } }, { merge: true });
      return current;
    });
    return assignedNumber;
  },

  // ===== [স্পিড ফিক্স] Invoice নম্বর রিজার্ভ — ছোট আলাদা ডকুমেন্টে (posCounters/{shopId}) =====
  // আগে প্রতি বিক্রিতে পুরো দোকানের ডেটা-ডকুমেন্ট (প্রায় ১MB) transaction-এ পড়া হতো — সেটাই ৪-৫ সেকেন্ড লাগাতো।
  // এখন counter আলাদা ছোট ডকুমেন্টে থাকে (কয়েক বাইট) এবং একসাথে count-টা নম্বর রিজার্ভ করা যায়।
  // রিটার্ন: রিজার্ভ হওয়া প্রথম নম্বর (start..start+count-1 এই ডিভাইসের)
  async reserveInvoiceNumbers(shopId, count, seed){
    const ref = doc(db, "posCounters", shopId);
    return await runTransaction(db, async (transaction) => {
      const snap = await transaction.get(ref);
      const cur = (snap.exists() && typeof snap.data().invoiceCounter === 'number') ? snap.data().invoiceCounter : 0;
      const start = Math.max(cur, seed || 1);
      transaction.set(ref, { invoiceCounter: start + count }, { merge: true });
      return start;
    });
  },

  // ===== [ফিক্স #11] Purchase invoice নম্বরও atomic counter দিয়ে (P-0001, P-0002 ...) =====
  async getNextPurchaseNumber(shopId){
    const ref = stateDocFor(shopId);
    return await runTransaction(db, async (transaction) => {
      const snap = await transaction.get(ref);
      const currentData = snap.exists() ? snap.data().data : null;
      const current = (currentData && typeof currentData.purchaseCounter === 'number') ? currentData.purchaseCounter : 1;
      transaction.set(ref, { data: { purchaseCounter: current + 1 } }, { merge: true });
      return current;
    });
  },

  // ===== স্টাফ ইনভাইট (মালিক স্টাফের ইমেইল দিয়ে আমন্ত্রণ পাঠায়, স্টাফ প্রথমবার লগইন করলে লিংক হয়ে যায়) =====
  // ===== নতুন স্টাফের জন্য সরাসরি Firebase account তৈরি (Console লাগবে না) =====
  async createStaffAccount(email){
    const _rnd = new Uint32Array(5); crypto.getRandomValues(_rnd);   // cryptographically secure (not Math.random)
    const tempPassword = Array.from(_rnd, n => n.toString(36)).join('').slice(0, 20) + 'Aa1!';
    const cred = await createUserWithEmailAndPassword(secondaryAuth, normEmail(email), tempPassword);
    const newUid = cred.user.uid;
    try{
      await sendPasswordResetEmail(auth, normEmail(email)); // স্টাফ নিজেই পাসওয়ার্ড সেট করবে
    }catch(e){
      // অ্যাকাউন্ট তৈরি হয়ে গেছে; ইমেইল না গেলেও স্টাফ লগইন পেজের "Forgot Password?" দিয়ে পাসওয়ার্ড সেট করতে পারবে
      console.warn('Password setup email failed', e);
    } finally {
      try{ await signOut(secondaryAuth); }catch(e){} // secondary session সাথে সাথে সাইন-আউট, primary (Admin) session অক্ষত থাকবে
    }
    return newUid;
  },
  async createInvite(email, ownerUid, role, name, phone, address, permissions){
    await setDoc(doc(db, "staffInvites", normEmail(email)), { ownerUid, role, name, phone: phone || '', address: address || '', permissions: permissions || [], createdAt: Date.now() });
  },
  async getInvite(email){
    try{
      const snap = await getDoc(doc(db, "staffInvites", normEmail(email)));
      return snap.exists() ? snap.data() : null;
    }catch(e){
      // rules hide an invite from someone who already owns a shop (prevents account hijack) — treat as "no invite"
      if(e && e.code === 'permission-denied') return null;
      throw e;
    }
  },
  async deleteInvite(email){
    try{ await deleteDoc(doc(db, "staffInvites", normEmail(email))); }catch(e){}
  },
  async listInvitesForOwner(ownerUid){
    const q = query(collection(db, "staffInvites"), where("ownerUid", "==", ownerUid));
    const snap = await getDocs(q);
    const list = [];
    snap.forEach(d => list.push({ email: d.id, ...d.data() }));
    return list;
  },

  // ===== স্টাফ লিংক (স্টাফ একবার লগইন করার পর স্থায়ী রেকর্ড) =====
  async getStaffLink(uid){
    const snap = await getDoc(doc(db, "staffLinks", uid));
    return snap.exists() ? snap.data() : null;
  },
  async linkStaff(uid, ownerUid, role, name, email, phone, address, permissions){
    await setDoc(doc(db, "staffLinks", uid), { ownerUid, role, name: name || email, email, phone: phone || '', address: address || '', permissions: permissions || [], linkedAt: Date.now() });
  },
  async updateStaffPermissions(uid, role, name, phone, address, permissions){
    await setDoc(doc(db, "staffLinks", uid), { role, name, phone: phone || '', address: address || '', permissions: permissions || [] }, { merge: true });
  },
  async unlinkStaff(uid){
    try{ await deleteDoc(doc(db, "staffLinks", uid)); }catch(e){}
  },
  async listStaffForOwner(ownerUid){
    const q = query(collection(db, "staffLinks"), where("ownerUid", "==", ownerUid));
    const snap = await getDocs(q);
    const list = [];
    snap.forEach(d => list.push({ uid: d.id, ...d.data() }));
    return list;
  },

  // ===== সুপার অ্যাডমিনের জন্য এক্সট্রা ফাংশন =====
  async listAllShops(){
    const snapshot = await getDocs(collection(db, "posData"));
    const shops = [];
    snapshot.forEach(doc => {
      const raw = doc.data();
      // শুধুমাত্র সক্রিয় shop রাখুন: data খালি নয় এবং ownerEmail আছে
      if (raw.data && Object.keys(raw.data).length > 0 && raw.ownerEmail) {
        shops.push({
          id: doc.id,
          data: raw.data,
          ownerEmail: raw.ownerEmail,
          ownerUid: raw.ownerUid,
          updatedAt: raw.updatedAt,
          status: raw.status || 'active',
          // ধাপ ২ এর জন্য নতুন ফিল্ড
          planType: raw.planType || 'Free',
          expiryDate: raw.expiryDate || '',
          paymentStatus: raw.paymentStatus || 'Paid',
          features: (raw.features && typeof raw.features === 'object') ? raw.features : null,
          limits: (raw.limits && typeof raw.limits === 'object') ? raw.limits : null,
          lastLoginAt: raw.lastLoginAt || 0
        });
      }
    });
    
    return shops;
  },
  // [ফিক্স #2.5] সব দোকানের staff সংখ্যা — staffLinks থেকে (posData.users-এ staff থাকে না, তাই আগে সবসময় 0 দেখাত)
  async countStaffForShops(shopIds){
    const counts = {};
    const snap = await getDocs(collection(db, "staffLinks"));
    snap.forEach(d => {
      const o = d.data().ownerUid;
      if(o) counts[o] = (counts[o] || 0) + 1;
    });
    return counts;
  },
  // [ফিক্স #4.2] Plan / Expiry / Payment আপডেট (Super Admin)
  async setShopPlan(shopId, planType, expiryDate, paymentStatus){
    await setDoc(doc(db, "posData", shopId), { planType, expiryDate: expiryDate || '', paymentStatus }, { merge: true });
  },

  /* ===== Super Admin tools: plans/policy config, notices, notes+payments, announcements, shop creation, recycle bin ===== */
  async getAppConfig(){
    const s = await getDoc(doc(db, "appConfig", "main"));
    return s.exists() ? s.data() : {};
  },
  async setAppConfig(patch){
    await setDoc(doc(db, "appConfig", "main"), patch, { merge: true });
  },
  // fields only the Super Admin may change on a shop (plan, expiry, payment, modules, limits, status)
  async setShopAdminFields(shopId, fields){
    await setDoc(doc(db, "posData", shopId), fields, { merge: true });
  },
  // shown to a blocked shop (it cannot read its own data any more, but may read this small notice)
  async getShopNotice(shopId){
    try{ const s = await getDoc(doc(db, "shopNotices", shopId)); return s.exists() ? s.data() : null; }
    catch(e){ return null; }
  },
  async setShopNotice(shopId, notice){
    await setDoc(doc(db, "shopNotices", shopId), Object.assign({ updatedAt: Date.now() }, notice), { merge: true });
  },
  // private admin notes + payment history (Super Admin only)
  async getAllShopNotes(){
    const snap = await getDocs(collection(db, "adminShopNotes"));
    const map = {};
    snap.forEach(d => { map[d.id] = d.data(); });
    return map;
  },
  async setShopNote(shopId, patch){
    await setDoc(doc(db, "adminShopNotes", shopId), patch, { merge: true });
  },
  async listAnnouncements(max){
    let snap;
    try{ snap = await getDocs(query(collection(db, "announcements"), orderBy("createdAt", "desc"), limit(max || 20))); }
    catch(e){ snap = await getDocs(collection(db, "announcements")); }
    const list = [];
    snap.forEach(d => list.push({ id: d.id, ...d.data() }));
    return list.sort((a,b) => (b.createdAt||0) - (a.createdAt||0)).slice(0, max || 20);
  },
  async addAnnouncement(a){
    const id = uid();
    await setDoc(doc(db, "announcements", id), Object.assign({ createdAt: Date.now() }, a));
    return id;
  },
  async deleteAnnouncement(id){
    await deleteDoc(doc(db, "announcements", id));
  },
  // remembers the last time someone from this shop opened the software
  async touchLogin(shopId){
    if(!shopId) return;
    try{ await setDoc(doc(db, "posData", shopId), { lastLoginAt: Date.now() }, { merge: true }); }catch(e){ console.warn("touchLogin failed", e); }
  },
  // Super Admin creates a shop login (secondary app keeps the admin signed in) …
  async createShopAccount(email, password){
    const cred = await createUserWithEmailAndPassword(secondaryAuth, normEmail(email), password);
    const newUid = cred.user.uid;
    try{ await signOut(secondaryAuth); }catch(e){}
    return newUid;
  },
  // … and its shop document with plan, modules and limits already set
  async createShopDoc(shopUid, email, fields, stateData){
    await setDoc(doc(db, "posData", shopUid), Object.assign({
      data: stateData, ownerUid: shopUid, ownerEmail: normEmail(email), updatedAt: Date.now(), updatedBy: 'admin'
    }, fields));
  },
  // recycle bin: a deleted shop is kept for 30 days in deletedShops (Super Admin only)
  async softDeleteShop(shopId){
    const snap = await getDoc(doc(db, "posData", shopId));
    if(!snap.exists()) throw new Error("Shop not found");
    const links = [], invites = [];
    (await getDocs(query(collection(db, "staffLinks"), where("ownerUid", "==", shopId)))).forEach(d => links.push({ id: d.id, data: d.data() }));
    (await getDocs(query(collection(db, "staffInvites"), where("ownerUid", "==", shopId)))).forEach(d => invites.push({ id: d.id, data: d.data() }));
    const raw = snap.data();
    await setDoc(doc(db, "deletedShops", shopId), {
      deletedAt: Date.now(), ownerEmail: raw.ownerEmail || '', shopName: (raw.data && raw.data.settings && raw.data.settings.storeName) || '',
      shopDoc: raw, links, invites
    });
    await this.deleteShop(shopId);
  },
  async listDeletedShops(){
    const snap = await getDocs(collection(db, "deletedShops"));
    const list = [];
    snap.forEach(d => { const x = d.data(); list.push({ id: d.id, deletedAt: x.deletedAt || 0, ownerEmail: x.ownerEmail || '', shopName: x.shopName || '' }); });
    return list.sort((a,b) => b.deletedAt - a.deletedAt);
  },
  async restoreShop(shopId){
    const snap = await getDoc(doc(db, "deletedShops", shopId));
    if(!snap.exists()) throw new Error("Not in the recycle bin");
    const x = snap.data();
    await setDoc(doc(db, "posData", shopId), x.shopDoc);
    for(const l of (x.links || [])) await setDoc(doc(db, "staffLinks", l.id), l.data);
    for(const i of (x.invites || [])) await setDoc(doc(db, "staffInvites", i.id), i.data);
    await deleteDoc(doc(db, "deletedShops", shopId));
  },
  async purgeDeletedShop(shopId){
    await deleteDoc(doc(db, "deletedShops", shopId));
  },
  // replace a shop's data with a backup file (Super Admin)
  async restoreShopData(shopId, stateData){
    await setDoc(doc(db, "posData", shopId), { data: stateData, updatedAt: Date.now(), updatedBy: 'admin-restore' }, { merge: true });
  },
  // ===== শপ ব্লক/আনব্লক করা (Super Admin) =====
  // Super Admin: which modules/features this shop may use (stored beside planType/status, so shop owners cannot change it)
  async setShopFeatures(shopId, features){
    await setDoc(doc(db, "posData", shopId), { features }, { merge: true });
  },
  async setShopStatus(shopId, status){
    await setDoc(doc(db, "posData", shopId), { status }, { merge: true });
  },
  async countInvites(){
    const snapshot = await getDocs(collection(db, "staffInvites"));
    return snapshot.size; // মোট ইনভাইট সংখ্যা
  },
  // ===== [সংশোধিত] দোকান ডিলিট করলে এখন এর সাথে যুক্ত staffLinks ও staffInvites-ও মুছে যাবে =====
  // (adminLogs ইচ্ছাকৃতভাবে রাখা হয়েছে — এটা audit trail হিসেবে থেকে যাওয়া উচিত)
  async deleteShop(shopId){
    try {
      // ১. এই দোকানের সাথে যুক্ত সব staffLinks মুছে ফেলা (orphaned staff link প্রতিরোধ)
      const staffQ = query(collection(db, "staffLinks"), where("ownerUid", "==", shopId));
      const staffSnap = await getDocs(staffQ);
      await Promise.all(staffSnap.docs.map(d => deleteDoc(d.ref)));

      // ২. এই দোকানের pending staffInvites মুছে ফেলা
      const inviteQ = query(collection(db, "staffInvites"), where("ownerUid", "==", shopId));
      const inviteSnap = await getDocs(inviteQ);
      await Promise.all(inviteSnap.docs.map(d => deleteDoc(d.ref)));

      // ৩. দোকানের মূল ডেটা মুছে ফেলা
      await deleteDoc(doc(db, "posData", shopId));
      return true;
    } catch(e) {
      console.error("Delete shop failed", e);
      throw e;
    }
  },

  // ===== সুপার অ্যাডমিনের জন্য: সব ইনভাইট দেখা =====
  async getAllInvites(){
    const snap = await getDocs(collection(db, "staffInvites"));
    const list = [];
    snap.forEach(d => list.push({ email: d.id, ...d.data() }));
    return list;
  },

  // ===== সুপার অ্যাডমিনের জন্য: অ্যাক্টিভিটি লগ করা =====
  async logAdminAction(action, shopId, shopName, details){
    try {
      const user = auth.currentUser;
      await setDoc(doc(db, "adminLogs", uid()), {
        action, // e.g. 'Blocked', 'Unblocked', 'Deleted', 'Reset Password'
        shopId,
        shopName,
        details: details || '',
        adminEmail: user ? user.email : 'Unknown',
        timestamp: Date.now()
      });
    } catch(e) { console.warn("Log failed", e); }
  },

  // ===== সুপার অ্যাডমিনের জন্য: অ্যাক্টিভিটি লগ পড়া =====
  async getAdminLogs(max){
    // শুধু সাম্প্রতিক লগ পড়া (সব ডকুমেন্ট নয়) — Firestore read কমায়
    const n = max || 60;
    let snap;
    try{
      snap = await getDocs(query(collection(db, "adminLogs"), orderBy("timestamp", "desc"), limit(n)));
    }catch(e){
      console.warn("Ordered log query failed, falling back", e);
      snap = await getDocs(collection(db, "adminLogs"));
    }
    const logs = [];
    snap.forEach(d => logs.push({ id: d.id, ...d.data() }));
    return logs.sort((a,b) => (b.timestamp||0) - (a.timestamp||0)).slice(0, n);
  },

  // ===== সুপার অ্যাডমিন নোটিফিকেশন সিস্টেম =====
  async createAdminNotification(title, message, type){
    try {
      await setDoc(doc(db, "adminNotifications", uid()), {
        title: title,
        message: message,
        type: type || 'info', // 'warning', 'danger', 'success'
        isRead: false,
        timestamp: Date.now()
      });
    } catch(e) { console.warn("Notification create failed", e); }
  },
  async listAdminNotifications(max){
    const n = max || 100;
    let snap;
    try{
      snap = await getDocs(query(collection(db, "adminNotifications"), orderBy("timestamp", "desc"), limit(n)));
    }catch(e){
      console.warn("Ordered notification query failed, falling back", e);
      snap = await getDocs(collection(db, "adminNotifications"));
    }
    const list = [];
    snap.forEach(d => list.push({ id: d.id, ...d.data() }));
    return list.sort((a,b) => (b.timestamp||0) - (a.timestamp||0)).slice(0, n);
  },
  // রিয়েল-টাইম: নতুন নোটিফিকেশন এলে সাথে সাথে callback চলে। unsubscribe ফাংশন রিটার্ন করে।
  watchAdminNotifications(cb, onError, max){
    const q = query(collection(db, "adminNotifications"), orderBy("timestamp", "desc"), limit(max || 100));
    return onSnapshot(q, snap => {
      const list = [];
      snap.forEach(d => list.push({ id: d.id, ...d.data() }));
      cb(list);
    }, err => { console.warn("Notification watch failed", err); if(onError) onError(err); });
  },
  async markAdminNotificationRead(id){
    await setDoc(doc(db, "adminNotifications", id), { isRead: true }, { merge: true });
  },
  async markAllAdminNotificationsRead(ids){
    await Promise.all((ids || []).map(id => setDoc(doc(db, "adminNotifications", id), { isRead: true }, { merge: true })));
  },

  // ===== Regular Admin Activity Log (ক্যাশিয়ার/স্টাফের অ্যাক্টিভিটি লগ) =====
  async logRegularAction(ownerUid, action, details){
    try {
      const user = auth.currentUser;
      await setDoc(doc(db, "adminLogs", uid()), {
        ownerUid: ownerUid, // এই দোকানের মালিক কে
        action: action, // e.g. 'Sale Completed', 'Login', 'Logout'
        details: details || '',
        adminEmail: user ? user.email : 'Unknown',
        timestamp: Date.now()
      });
    } catch(e) { console.warn("Regular log failed", e); }
  }
};

window.dispatchEvent(new Event('firebase-ready'));