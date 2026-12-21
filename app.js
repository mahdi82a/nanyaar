/**
 * Nanyaar (نان‌یار) - Bakery Management
 * Pure Solar Hijri Dates + Bread Unit Price Management
 */

if (!firebase.apps.length) {
  firebase.initializeApp(firebaseConfig);
}
const auth = firebase.auth();
const db = firebase.firestore();

db.enablePersistence({ synchronizeTabs: true }).catch((err) => {
  console.warn("Persistence note:", err.code);
});

let currentUser = null;
let userProfile = null;
let currentBakery = null;
let entriesUnsubscribe = null;
let bakeryUnsubscribe = null;
let allEntries = [];
let deleteTargetId = null;

// Currently selected Solar Hijri date (YYYY-MM-DD internally)
let selectedDateStr = getTodayDateStr();

// --- 100% SOLAR HIJRI DATE HELPERS ---

function getTodayDateStr() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseDateStr(str) {
  if (!str) return new Date();
  const [y, m, d] = str.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function formatDateToStr(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function shiftDateStr(dateStr, offsetDays) {
  const d = parseDateStr(dateStr);
  d.setDate(d.getDate() + offsetDays);
  return formatDateToStr(d);
}

function formatToShamsi(dateStr) {
  try {
    const d = parseDateStr(dateStr);
    return new Intl.DateTimeFormat('fa-IR', {
      calendar: 'persian',
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    }).format(d);
  } catch (e) {
    return dateStr;
  }
}

function formatToShamsiShort(dateStr) {
  try {
    const d = parseDateStr(dateStr);
    return new Intl.DateTimeFormat('fa-IR', {
      calendar: 'persian',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(d);
  } catch (e) {
    return dateStr;
  }
}

function toFa(num) {
  if (num === null || num === undefined) return '۰';
  return num.toLocaleString('fa-IR');
}

// --- AUTH & LISTENERS ---

auth.onAuthStateChanged(async (user) => {
  if (user) {
    currentUser = user;
    await loadUserData(user.uid);
  } else {
    currentUser = null;
    userProfile = null;
    currentBakery = null;
    if (entriesUnsubscribe) entriesUnsubscribe();
    if (bakeryUnsubscribe) bakeryUnsubscribe();
    showAuthScreen();
  }
});

async function loadUserData(uid) {
  try {
    const doc = await db.collection('users').doc(uid).get();
    if (!doc.exists) {
      alert('کاربر یافت نشد.');
      auth.signOut();
      return;
    }
    userProfile = doc.data();
    listenToBakery(userProfile.bakeryId);
    listenToEntries(userProfile.bakeryId);
    showDashboardScreen();
  } catch (e) {
    console.error(e);
  }
}

function showAuthScreen() {
  document.getElementById('authScreen').style.display = 'block';
  document.getElementById('dashboardScreen').style.display = 'none';
  document.getElementById('headerActions').style.display = 'none';
  document.getElementById('bakeryNameHeader').textContent = 'مدیریت نانوایی و توزیع روستاها';
}

function showDashboardScreen() {
  document.getElementById('authScreen').style.display = 'none';
  document.getElementById('dashboardScreen').style.display = 'block';
  document.getElementById('headerActions').style.display = 'flex';

  const isOwner = userProfile && userProfile.role === 'owner';
  document.getElementById('userBadge').textContent = isOwner ? 'مالک' : 'شاگرد';

  document.querySelectorAll('.owner-feature').forEach(el => {
    el.style.display = isOwner ? 'block' : 'none';
  });

  updateDateUI();
  calcSalePreview();
}

function listenToBakery(bakeryId) {
  if (bakeryUnsubscribe) bakeryUnsubscribe();
  bakeryUnsubscribe = db.collection('bakeries').doc(bakeryId).onSnapshot((doc) => {
    if (doc.exists) {
      currentBakery = { id: doc.id, ...doc.data() };
      document.getElementById('bakeryNameHeader').textContent = currentBakery.name || 'نان‌یار';

      // مقداردهی اینپوت قیمت فی نان
      const priceInput = document.getElementById('bakeryBreadPriceInput');
      if (priceInput && document.activeElement !== priceInput) {
        priceInput.value = currentBakery.breadPrice || '';
      }

      calcSalePreview();
      updateStats();
    }
  });
}

function listenToEntries(bakeryId) {
  if (entriesUnsubscribe) entriesUnsubscribe();
  entriesUnsubscribe = db.collection('bakeries').doc(bakeryId).collection('entries')
    .orderBy('createdAt', 'desc')
    .onSnapshot((snap) => {
      allEntries = [];
      snap.forEach(d => allEntries.push({ id: d.id, ...d.data() }));
      populateHistoryDropdown();
      updateStats();
    });
}

// --- BREAD UNIT PRICE UPDATE (ویرایش و ثبت قیمت فی نان) ---

async function handleUpdateBreadPrice(e) {
  e.preventDefault();
  if (!userProfile || userProfile.role !== 'owner') return;

  const newPrice = Number(document.getElementById('bakeryBreadPriceInput').value);
  if (newPrice <= 0) {
    alert('لطفاً قیمت معتبری وارد کنید.');
    return;
  }

  const btn = document.getElementById('btnSaveBreadPrice');
  btn.disabled = true;
  btn.textContent = 'در حال ثبت...';

  try {
    await db.collection('bakeries').doc(userProfile.bakeryId).update({
      breadPrice: newPrice
    });
    alert(`قیمت فی نان با موفقیت روی ${toFa(newPrice)} تومان تنظیم شد.`);
    calcSalePreview();
  } catch (err) {
    alert('خطا در ذخیره قیمت: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'ذخیره قیمت';
  }
}

// --- DATE STEPPING (شمسی) ---

function stepDate(offset) {
  selectedDateStr = shiftDateStr(selectedDateStr, offset);
  updateDateUI();
  updateStats();
}

function jumpToToday() {
  selectedDateStr = getTodayDateStr();
  updateDateUI();
  updateStats();
}

function onHistorySelect(dateVal) {
  if (!dateVal) return;
  selectedDateStr = dateVal;
  updateDateUI();
  updateStats();
}

function updateDateUI() {
  const isToday = (selectedDateStr === getTodayDateStr());
  const shamsiTxt = formatToShamsi(selectedDateStr);
  document.getElementById('lblShamsiDate').textContent = isToday ? `امروز (${shamsiTxt})` : shamsiTxt;

  const sel = document.getElementById('historySelect');
  if (sel) sel.value = selectedDateStr;
}

function populateHistoryDropdown() {
  const sel = document.getElementById('historySelect');
  if (!sel) return;

  const dateSet = new Set();
  allEntries.forEach(e => {
    if (e.date) dateSet.add(e.date);
  });
  dateSet.add(getTodayDateStr());

  const sortedDates = Array.from(dateSet).sort().reverse();
  sel.innerHTML = '';
  sortedDates.forEach(d => {
    const opt = document.createElement('option');
    opt.value = d;
    opt.textContent = `${formatToShamsiShort(d)} - ${formatToShamsi(d)}`;
    sel.appendChild(opt);
  });
  sel.value = selectedDateStr;
}

// --- STATS CALCULATION ---

function updateStats() {
  // 1. Inventory
  let rec = 0, baked = 0;
  allEntries.forEach(e => {
    if (e.type === 'receive') rec += Number(e.amount || 0);
    if (e.type === 'bake') baked += Number(e.amount || 0);
  });

  const initStock = currentBakery ? Number(currentBakery.initialFlour || 0) : 0;
  const remaining = (initStock + rec) - baked;
  document.getElementById('statRemainingFlour').textContent = toFa(Math.round(remaining * 10) / 10);
  document.getElementById('flourAlert').style.display = remaining <= 10 ? 'inline' : 'none';

  // 2. Selected Day Breakdown
  let dayFlourAmt = 0, dayBreadAmt = 0, dayBagsAmt = 0, dayRev = 0;
  const dayVillages = [];

  allEntries.forEach(e => {
    const d = e.date || getTodayDateStr();
    if (d === selectedDateStr) {
      if (e.type === 'bake') dayFlourAmt += Number(e.amount || 0);
      if (e.type === 'sale') {
        dayBreadAmt += Number(e.bread || 0);
        dayBagsAmt += Number(e.bags || 0);
        dayRev += Number(e.money || 0);
        dayVillages.push(e);
      }
    }
  });

  document.getElementById('dayFlour').innerHTML = `${toFa(Math.round(dayFlourAmt * 10) / 10)} <span style="font-size:0.7rem;">گونی</span>`;
  document.getElementById('dayBread').innerHTML = `${toFa(dayBreadAmt)} <span style="font-size:0.7rem;">عدد</span>`;
  document.getElementById('dayBags').innerHTML = `${toFa(dayBagsAmt)} <span style="font-size:0.7rem;">عدد</span>`;
  document.getElementById('dayRevenue').innerHTML = `${toFa(dayRev)} <span style="font-size:0.7rem;">تومان</span>`;

  renderVillageList(dayVillages);
}

function renderVillageList(entries) {
  const c = document.getElementById('villageRecordsList');
  if (!c) return;

  if (entries.length === 0) {
    c.innerHTML = `<div style="text-align:center; padding: 12px; color:#94a3b8; font-size:0.85rem;">هیچ تحویلی در این تاریخ ثبت نشده است.</div>`;
    return;
  }

  const isOwner = userProfile && userProfile.role === 'owner';
  let html = '';

  entries.forEach(item => {
    const breadMoney = (item.bread || 0) * (item.unitPrice || (currentBakery ? currentBakery.breadPrice : 0));
    const bagMoney = (item.bags || 0) * (item.bagPrice || 5000);

    html += `
      <div class="village-entry">
        <div class="village-entry-head">
          <span>🏡 ${item.village}</span>
          <span style="color:#15803d;">${toFa(item.money || 0)} تومان</span>
        </div>
        <div class="village-entry-details">
          <span>🥖 ${toFa(item.bread || 0)} نان (${toFa(breadMoney)} ت)</span>
          <span>🛍️ ${toFa(item.bags || 0)} نایلون (${toFa(bagMoney)} ت)</span>
        </div>
        ${isOwner ? `
          <div class="village-entry-actions">
            <button class="btn-sm btn-edit" onclick="editVillageEntry('${item.id}', '${item.village}', ${item.bread || 0}, ${item.bags || 0})">ویرایش</button>
            <button class="btn-sm btn-del" onclick="promptDelete('${item.id}', '${item.village}')">حذف</button>
          </div>
        ` : ''}
      </div>
    `;
  });

  c.innerHTML = html;
}

// --- FORM PREVIEW & SUBMITS ---

function calcSalePreview() {
  const bread = Number(document.getElementById('breadCountInput')?.value || 0);
  const bags = Number(document.getElementById('bagCountInput')?.value || 0);
  
  // استفاده از قیمت داخل اینپوت یا نانوایی
  const unitPriceInput = document.getElementById('bakeryBreadPriceInput');
  const unitPrice = unitPriceInput && unitPriceInput.value ? Number(unitPriceInput.value) : (currentBakery ? Number(currentBakery.breadPrice || 0) : 0);

  const breadM = bread * unitPrice;
  const bagM = bags * 5000;
  const total = breadM + bagM;

  if (document.getElementById('prevBreadUnitPrice')) {
    document.getElementById('prevBreadUnitPrice').textContent = `${toFa(unitPrice)} تومان`;
  }
  document.getElementById('prevBreadMoney').textContent = `${toFa(breadM)} تومان`;
  document.getElementById('prevBagMoney').textContent = `${toFa(bagM)} تومان`;
  document.getElementById('prevTotalMoney').textContent = `${toFa(total)} تومان`;
}

async function handleRecordSale(e) {
  e.preventDefault();
  if (!userProfile || userProfile.role !== 'owner') return;

  const village = document.getElementById('villageNameInput').value.trim();
  const bread = Number(document.getElementById('breadCountInput').value);
  const bags = Number(document.getElementById('bagCountInput').value || 0);
  
  const unitPriceInput = document.getElementById('bakeryBreadPriceInput');
  const unitPrice = unitPriceInput && unitPriceInput.value ? Number(unitPriceInput.value) : (currentBakery ? Number(currentBakery.breadPrice || 0) : 0);
  const bagPrice = 5000;
  const totalMoney = (bread * unitPrice) + (bags * bagPrice);

  const btn = document.getElementById('btnSubmitSale');
  btn.disabled = true;

  try {
    await db.collection('bakeries').doc(userProfile.bakeryId).collection('entries').add({
      type: 'sale',
      village,
      bread,
      bags,
      unitPrice,
      bagPrice,
      money: totalMoney,
      date: selectedDateStr,
      createdAt: Date.now()
    });

    document.getElementById('villageNameInput').value = '';
    document.getElementById('breadCountInput').value = '';
    document.getElementById('bagCountInput').value = '0';
    calcSalePreview();
  } catch (err) {
    alert('خطا: ' + err.message);
  } finally {
    btn.disabled = false;
  }
}

async function handleBakeFlour(e) {
  e.preventDefault();
  if (!userProfile || userProfile.role !== 'owner') return;
  const amount = Number(document.getElementById('bakeFlourInput').value);
  if (amount <= 0) return;

  try {
    await db.collection('bakeries').doc(userProfile.bakeryId).collection('entries').add({
      type: 'bake',
      amount,
      date: selectedDateStr,
      createdAt: Date.now()
    });
    document.getElementById('bakeFlourInput').value = '';
  } catch (err) {
    alert('خطا: ' + err.message);
  }
}

async function handleReceiveFlour(e) {
  e.preventDefault();
  if (!userProfile || userProfile.role !== 'owner') return;
  const amount = Number(document.getElementById('receiveFlourInput').value);
  if (amount <= 0) return;

  try {
    await db.collection('bakeries').doc(userProfile.bakeryId).collection('entries').add({
      type: 'receive',
      amount,
      date: selectedDateStr,
      createdAt: Date.now()
    });
    document.getElementById('receiveFlourInput').value = '';
  } catch (err) {
    alert('خطا: ' + err.message);
  }
}

// --- EDIT & DELETE MODAL ---

function promptDelete(id, village) {
  deleteTargetId = id;
  document.getElementById('deleteModalMsg').textContent = `آیا رکورد روستای «${village}» حذف شود؟`;
  document.getElementById('deleteModal').classList.add('show');
}

function closeDeleteModal() {
  deleteTargetId = null;
  document.getElementById('deleteModal').classList.remove('show');
}

async function confirmDeleteRecord() {
  if (!deleteTargetId || !userProfile) return;
  try {
    await db.collection('bakeries').doc(userProfile.bakeryId).collection('entries').doc(deleteTargetId).delete();
  } catch (e) {
    alert('خطا در حذف: ' + e.message);
  } finally {
    closeDeleteModal();
  }
}

function editVillageEntry(id, oldVillage, oldBread, oldBags) {
  const newV = prompt('نام جدید روستا:', oldVillage);
  if (newV === null) return;
  const newBStr = prompt('تعداد نان:', oldBread);
  if (newBStr === null) return;
  const newBagsStr = prompt('تعداد کیسه نایلون:', oldBags);
  if (newBagsStr === null) return;

  const newBread = Number(newBStr);
  const newBags = Number(newBagsStr);
  const unitPrice = currentBakery ? Number(currentBakery.breadPrice || 0) : 0;
  const total = (newBread * unitPrice) + (newBags * 5000);

  db.collection('bakeries').doc(userProfile.bakeryId).collection('entries').doc(id).update({
    village: newV.trim(),
    bread: newBread,
    bags: newBags,
    money: total,
    updatedAt: Date.now()
  }).catch(e => alert('خطا: ' + e.message));
}

// --- SHARE REPORT ---

function shareDailyReport() {
  const shamsi = formatToShamsi(selectedDateStr);
  let flour = 0, bread = 0, bags = 0, rev = 0;
  const lines = [];

  allEntries.forEach(item => {
    if ((item.date || getTodayDateStr()) === selectedDateStr) {
      if (item.type === 'bake') flour += Number(item.amount || 0);
      if (item.type === 'sale') {
        bread += Number(item.bread || 0);
        bags += Number(item.bags || 0);
        rev += Number(item.money || 0);
        lines.push(`▫️ ${item.village}: ${toFa(item.bread)} نان | ${toFa(item.bags)} نایلون | ${toFa(item.money)} ت`);
      }
    }
  });

  const txt = 
`🌾 *گزارش نانوایی ${currentBakery ? currentBakery.name : ''}*
📅 *تاریخ:* ${shamsi}

🥖 کل نان توزیعی: ${toFa(bread)} عدد
📦 آرد مصرفی: ${toFa(flour)} گونی
🛍️ نایلون: ${toFa(bags)} عدد
💰 *کل واریزی:* ${toFa(rev)} تومان

📋 *روستاها:*
${lines.length ? lines.join('\n') : 'موردی ثبت نشده است.'}`;

  if (navigator.share) {
    navigator.share({ title: `گزارش کارکرد ${shamsi}`, text: txt }).catch(() => {});
  } else {
    navigator.clipboard.writeText(txt).then(() => alert('گزارش شمسی کپی شد.'));
  }
}

// --- AUTH HANDLERS ---

async function handleLogin(e) {
  e.preventDefault();
  const email = document.getElementById('loginEmail').value.trim();
  const pass = document.getElementById('loginPassword').value;
  const btn = document.getElementById('loginSubmitBtn');
  btn.disabled = true;
  btn.textContent = 'در حال بررسی...';

  try {
    await auth.signInWithEmailAndPassword(email, pass);
  } catch (err) {
    alert('خطا در ورود: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'ورود';
  }
}

async function handleRegister(e) {
  e.preventDefault();
  const bakeryName = document.getElementById('regBakeryName').value.trim();
  const breadPrice = Number(document.getElementById('regBreadPrice').value);
  const initialFlour = Number(document.getElementById('regInitialFlour').value);
  const email = document.getElementById('regEmail').value.trim();
  const pass = document.getElementById('regPassword').value;
  const btn = document.getElementById('regSubmitBtn');
  btn.disabled = true;
  btn.textContent = 'در حال ایجاد...';

  try {
    const cred = await auth.createUserWithEmailAndPassword(email, pass);
    const uid = cred.user.uid;

    const bRef = await db.collection('bakeries').add({
      name: bakeryName,
      breadPrice,
      initialFlour,
      ownerUid: uid,
      createdAt: Date.now()
    });

    await db.collection('users').doc(uid).set({
      email,
      role: 'owner',
      bakeryId: bRef.id,
      bakeryName,
      createdAt: Date.now()
    });

    userProfile = { email, role: 'owner', bakeryId: bRef.id, bakeryName };
    listenToBakery(bRef.id);
    listenToEntries(bRef.id);
    showDashboardScreen();
  } catch (err) {
    alert('خطا: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'ثبت نانوایی و ورود';
  }
}

async function handleCreateWorker(e) {
  e.preventDefault();
  if (!userProfile || userProfile.role !== 'owner') return;

  const email = document.getElementById('workerEmailInput').value.trim();
  const pass = document.getElementById('workerPasswordInput').value;
  const btn = document.getElementById('btnCreateWorker');
  btn.disabled = true;

  try {
    const secApp = firebase.initializeApp(firebaseConfig, 'WorkerCreatorApp');
    const wCred = await secApp.auth().createUserWithEmailAndPassword(email, pass);

    await db.collection('users').doc(wCred.user.uid).set({
      email,
      role: 'viewer',
      bakeryId: userProfile.bakeryId,
      bakeryName: userProfile.bakeryName,
      createdAt: Date.now()
    });

    await secApp.auth().signOut();
    secApp.delete();

    alert(`حساب شاگرد ساخته شد:\n${email}`);
    document.getElementById('workerEmailInput').value = '';
    document.getElementById('workerPasswordInput').value = '';
  } catch (err) {
    alert('خطا: ' + err.message);
  } finally {
    btn.disabled = false;
  }
}

function logoutUser() {
  if (confirm('آیا از حساب خارج می‌شوید؟')) {
    auth.signOut();
  }
}
