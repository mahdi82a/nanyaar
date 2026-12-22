/**
 * Nanyaar (نان‌یار) - Bakery Management
 * 100% Pure Solar Hijri Dates + Initial Inventory Calibration + Flour Deliveries with Shamsi Date
 */

if (!firebase.apps.length) {
  firebase.initializeApp(firebaseConfig);
}
const auth = firebase.auth();
const db = firebase.firestore();

// Enable offline persistence
db.enablePersistence({ synchronizeTabs: true }).catch((err) => {
  console.warn("Firestore Persistence note:", err.code);
});

let currentUser = null;
let userProfile = null;
let currentBakery = null;
let entriesUnsubscribe = null;
let bakeryUnsubscribe = null;
let allEntries = [];
let deleteTargetId = null;

// Default to today's Solar Hijri date (YYYY-MM-DD format internally)
let selectedDateStr = getTodayDateStr();

// --- 100% PURE SOLAR HIJRI (شمسی) DATE HELPERS ---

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
  return `${y}-${m}-${day}`;
}

function shiftDateStr(dateStr, offsetDays) {
  const d = parseDateStr(dateStr);
  d.setDate(d.getDate() + offsetDays);
  return formatDateToStr(d);
}

function formatToShamsiFull(dateStr) {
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

// تبدیل تاریخ شمسی (سال، ماه، روز) به تاریخ استاندارد میلادی داخلی بدون هیچ کتابخانه خارجی
function jalaliToGregorian(jy, jm, jd) {
  jy = Number(jy); jm = Number(jm); jd = Number(jd);
  var gy = (jy <= 979) ? 621 : 1600;
  jy -= (jy <= 979) ? 0 : 979;
  var days = (365 * jy) + (Math.floor(jy / 33) * 8) + Math.floor(((jy % 33) + 3) / 4)
             + 78 + jd + ((jm < 7) ? (jm - 1) * 31 : ((jm - 7) * 30) + 186);
  gy += 400 * Math.floor(days / 146097);
  days %= 146097;
  if (days > 36524) {
    gy += 100 * Math.floor(--days / 36524);
    days %= 36524;
    if (days >= 365) days++;
  }
  gy += 4 * Math.floor(days / 1461);
  days %= 1461;
  if (days > 365) {
    gy += Math.floor((days - 1) / 365);
    days = (days - 1) % 365;
  }
  var gd = days + 1;
  var sal_a = [0, 31, ((gy % 4 === 0 && gy % 100 !== 0) || (gy % 400 === 0)) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  var gm;
  for (gm = 0; gm < 13; gm++) {
    var v = sal_a[gm];
    if (gd <= v) break;
    gd -= v;
  }
  var sm = String(gm).padStart(2, '0');
  var sd = String(gd).padStart(2, '0');
  return `${gy}-${sm}-${sd}`;
}

// استخراج عدد سال، ماه و روز شمسی امروز
function getShamsiTodayParts() {
  const d = new Date();
  const parts = new Intl.DateTimeFormat('fa-IR-u-nu-latn', {
    calendar: 'persian',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric'
  }).formatToParts(d);

  let jy = 1403, jm = 12, jd = 1;
  parts.forEach(p => {
    if (p.type === 'year') jy = Number(p.value);
    if (p.type === 'month') jm = Number(p.value);
    if (p.type === 'day') jd = Number(p.value);
  });
  return { jy, jm, jd };
}

function toFa(num) {
  if (num === null || num === undefined) return '۰';
  return num.toLocaleString('fa-IR');
}

// --- INITIALIZE SHAMSI DATE DROPDOWNS ---

function initShamsiDeliverySelectors() {
  const daySel = document.getElementById('recShamsiDay');
  const monthSel = document.getElementById('recShamsiMonth');
  const yearSel = document.getElementById('recShamsiYear');
  if (!daySel || !monthSel || !yearSel) return;

  const monthNames = [
    'فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور',
    'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'
  ];

  const today = getShamsiTodayParts();

  // Days 1..31
  daySel.innerHTML = '';
  for (let i = 1; i <= 31; i++) {
    const opt = document.createElement('option');
    opt.value = i;
    opt.textContent = `${toFa(i)}`;
    if (i === today.jd) opt.selected = true;
    daySel.appendChild(opt);
  }

  // Months
  monthSel.innerHTML = '';
  monthNames.forEach((name, idx) => {
    const opt = document.createElement('option');
    opt.value = idx + 1;
    opt.textContent = name;
    if ((idx + 1) === today.jm) opt.selected = true;
    monthSel.appendChild(opt);
  });

  // Years (1402 to 1405)
  yearSel.innerHTML = '';
  for (let y = today.jy - 1; y <= today.jy + 1; y++) {
    const opt = document.createElement('option');
    opt.value = y;
    opt.textContent = `${toFa(y)}`;
    if (y === today.jy) opt.selected = true;
    yearSel.appendChild(opt);
  }
}

// --- NETWORK MONITOR ---
window.addEventListener('online', updateNetStatus);
window.addEventListener('offline', updateNetStatus);

function updateNetStatus() {
  const dot = document.getElementById('syncStatusDot');
  const txt = document.getElementById('syncStatusText');
  if (!dot || !txt) return;

  if (navigator.onLine) {
    dot.classList.remove('offline');
    txt.textContent = 'آنلاین';
  } else {
    dot.classList.add('offline');
    txt.textContent = 'آفلاین (حافظه گوشی)';
  }
}

// --- AUTH & STATE ---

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
  updateNetStatus();
});

async function loadUserData(uid) {
  try {
    const doc = await db.collection('users').doc(uid).get();
    if (!doc.exists) {
      alert('اطلاعات کاربری یافت نشد.');
      auth.signOut();
      return;
    }
    userProfile = doc.data();
    listenToBakery(userProfile.bakeryId);
    listenToEntries(userProfile.bakeryId);
    showDashboardScreen();
  } catch (e) {
    console.error('Error loading user profile:', e);
  }
}

function showAuthScreen() {
  document.getElementById('authScreen').style.display = 'block';
  document.getElementById('dashboardScreen').style.display = 'none';
  document.getElementById('mainBottomNav').style.display = 'none';
  document.getElementById('headerBakeryTitle').textContent = 'نان‌یار';
  document.getElementById('headerUserSubtitle').textContent = 'مدیریت نانوایی و توزیع روستاها';
}

function showDashboardScreen() {
  document.getElementById('authScreen').style.display = 'none';
  document.getElementById('dashboardScreen').style.display = 'block';
  document.getElementById('mainBottomNav').style.display = 'flex';

  const isOwner = userProfile && userProfile.role === 'owner';
  document.getElementById('headerUserSubtitle').textContent = isOwner ? 'مالک نانوایی (مدیر)' : 'شاگرد (مشاهده کارکرد)';
  document.getElementById('userRoleDescription').textContent = isOwner ? 'حساب کاربری: مدیر و مالک نانوایی' : 'حساب کاربری: شاگرد (دسترسی فقط مشاهده)';

  document.querySelectorAll('.owner-feature').forEach(el => {
    el.style.display = isOwner ? 'block' : 'none';
  });

  initShamsiDeliverySelectors();
  updateDateUI();
  calcSalePreview();
}

// --- REAL-TIME FIRESTORE LISTENERS ---

function listenToBakery(bakeryId) {
  if (bakeryUnsubscribe) bakeryUnsubscribe();
  bakeryUnsubscribe = db.collection('bakeries').doc(bakeryId).onSnapshot((doc) => {
    if (doc.exists) {
      currentBakery = { id: doc.id, ...doc.data() };
      document.getElementById('headerBakeryTitle').textContent = currentBakery.name || 'نان‌یار';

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
      populateVillagesDatalist();
      updateStats();
    });
}

// --- INITIAL INVENTORY SETUP & CALIBRATION (موجودی اولیه انبار) ---

async function promptSetInitialFlour() {
  if (!userProfile || userProfile.role !== 'owner') return;

  const currentInit = currentBakery ? Number(currentBakery.initialFlour || 0) : 0;
  const inputVal = prompt(
    `موجودی اولیه آرد در انبار (تعداد گونی):\n\nنکته: این عدد موجودی پایه انبار شماست.`,
    currentInit
  );

  if (inputVal === null) return;
  const newInit = Number(inputVal);

  if (isNaN(newInit) || newInit < 0) {
    alert('لطفاً عدد معتبری وارد کنید.');
    return;
  }

  try {
    await db.collection('bakeries').doc(userProfile.bakeryId).set({
      initialFlour: newInit
    }, { merge: true });

    alert(`موجودی اولیه انبار روی ${toFa(newInit)} گونی تنظیم شد.`);
  } catch (err) {
    alert('خطا در تنظیم موجودی اولیه: ' + err.message);
  }
}

// --- RECEIVE NEW FLOUR SHIPMENT WITH SHAMSI DATE (ورود آرد جدید) ---

async function handleReceiveFlourWithShamsi(e) {
  e.preventDefault();
  if (!userProfile || userProfile.role !== 'owner') return;

  const amount = Number(document.getElementById('recFlourAmount').value);
  if (!amount || amount <= 0) {
    alert('لطفاً تعداد گونی معتبری وارد کنید.');
    return;
  }

  const jy = document.getElementById('recShamsiYear').value;
  const jm = document.getElementById('recShamsiMonth').value;
  const jd = document.getElementById('recShamsiDay').value;

  const targetDateStr = jalaliToGregorian(jy, jm, jd);
  const shamsiDisplay = `${jy}/${String(jm).padStart(2,'0')}/${String(jd).padStart(2,'0')}`;

  const btn = document.getElementById('btnSubmitRecFlour');
  btn.disabled = true;
  btn.textContent = 'در حال ثبت ورود آرد...';

  try {
    await db.collection('bakeries').doc(userProfile.bakeryId).collection('entries').add({
      type: 'receive',
      amount: amount,
      date: targetDateStr,
      shamsiDate: shamsiDisplay,
      createdAt: Date.now()
    });

    document.getElementById('recFlourAmount').value = '';
    alert(`ورود ${toFa(amount)} گونی آرد در تاریخ ${shamsiDisplay} ثبت شد و به موجودی انبار اضافه گردید.`);
  } catch (err) {
    alert('خطا در ثبت ورود آرد: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = '➕ ثبت ورود و افزایش موجودی انبار';
  }
}

// --- BREAD UNIT PRICE UPDATE (قیمت فی نان) ---

async function handleUpdateBreadPrice(e) {
  e.preventDefault();
  if (!userProfile || userProfile.role !== 'owner') return;

  const newPrice = Number(document.getElementById('bakeryBreadPriceInput').value);
  if (!newPrice || newPrice <= 0) {
    alert('لطفاً قیمت معتبری وارد کنید.');
    return;
  }

  const btn = document.getElementById('btnSaveBreadPrice');
  btn.disabled = true;
  btn.textContent = 'در حال ذخیره...';

  try {
    if (currentBakery) currentBakery.breadPrice = newPrice;

    await db.collection('bakeries').doc(userProfile.bakeryId).set({
      breadPrice: newPrice
    }, { merge: true });

    alert(`قیمت فی نان روی ${toFa(newPrice)} تومان تنظیم شد.`);
    calcSalePreview();
  } catch (err) {
    alert('خطا در ذخیره قیمت: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'ذخیره قیمت';
  }
}

// --- SHAMSI DATE STEPPING & DROPDOWN ---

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
  const fullShamsi = formatToShamsiFull(selectedDateStr);
  const shortShamsi = formatToShamsiShort(selectedDateStr);

  document.getElementById('lblShamsiDate').textContent = isToday ? `امروز (${fullShamsi})` : fullShamsi;
  document.getElementById('lblShamsiSubDate').textContent = `تاریخ شمسی: ${shortShamsi}`;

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
    opt.textContent = `${formatToShamsiShort(d)} - ${formatToShamsiFull(d)}`;
    sel.appendChild(opt);
  });
  sel.value = selectedDateStr;
}

function populateVillagesDatalist() {
  const datalist = document.getElementById('allVillagesList');
  if (!datalist) return;

  const villages = new Set();
  allEntries.forEach(e => {
    if (e.village) villages.add(e.village.trim());
  });

  datalist.innerHTML = '';
  villages.forEach(v => {
    const opt = document.createElement('option');
    opt.value = v;
    datalist.appendChild(opt);
  });
}

// --- STATS CALCULATION ---

function updateStats() {
  // 1. Overall Inventory
  let rec = 0, baked = 0;
  const recentReceipts = [];

  allEntries.forEach(e => {
    if (e.type === 'receive') {
      rec += Number(e.amount || 0);
      recentReceipts.push(e);
    }
    if (e.type === 'bake') baked += Number(e.amount || 0);
  });

  const initStock = currentBakery ? Number(currentBakery.initialFlour || 0) : 0;
  const remaining = (initStock + rec) - baked;

  document.getElementById('statRemainingFlour').textContent = toFa(Math.round(remaining * 10) / 10);
  document.getElementById('statInitialFlour').textContent = toFa(Math.round(initStock * 10) / 10);
  document.getElementById('statTotalReceived').textContent = toFa(Math.round(rec * 10) / 10);
  document.getElementById('statTotalBaked').textContent = toFa(Math.round(baked * 10) / 10);

  document.getElementById('flourAlertBadge').style.display = remaining <= 10 ? 'inline-block' : 'none';

  renderRecentFlourReceipts(recentReceipts);

  // 2. Selected Day Breakdown
  let dayFlourAmt = 0, dayBreadAmt = 0, dayBagsAmt = 0, dayRev = 0;
  let todayRev = 0;
  const dayVillages = [];
  const todayStr = getTodayDateStr();

  allEntries.forEach(e => {
    const d = e.date || todayStr;
    if (d === todayStr && e.type === 'sale') {
      todayRev += Number(e.money || 0);
    }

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

  document.getElementById('homeTodayRevenue').textContent = `${toFa(todayRev)} تومان`;

  document.getElementById('dayFlour').innerHTML = `${toFa(Math.round(dayFlourAmt * 10) / 10)} <span class="kpi-unit">گونی</span>`;
  document.getElementById('dayBread').innerHTML = `${toFa(dayBreadAmt)} <span class="kpi-unit">عدد</span>`;
  document.getElementById('dayBags').innerHTML = `${toFa(dayBagsAmt)} <span class="kpi-unit">عدد</span>`;
  
  const yieldRate = dayFlourAmt > 0 ? Math.round(dayBreadAmt / dayFlourAmt) : 0;
  document.getElementById('dayYield').innerHTML = `${toFa(yieldRate)} <span class="kpi-unit">نان/گونی</span>`;

  document.getElementById('dayRevenue').textContent = `${toFa(dayRev)} تومان`;
  document.getElementById('dayVillageCount').textContent = `${toFa(dayVillages.length)} روستا`;

  renderVillageList(dayVillages);
  renderDebtBalances();
}

function renderRecentFlourReceipts(receipts) {
  const container = document.getElementById('recentFlourReceiptsList');
  if (!container) return;

  if (receipts.length === 0) {
    container.innerHTML = `<div style="text-align:center; padding: 6px; color:#94a3b8; font-size:0.78rem;">هنوز ورودی آردی ثبت نشده است.</div>`;
    return;
  }

  const isOwner = userProfile && userProfile.role === 'owner';
  let html = '';
  // Show latest 4 deliveries
  receipts.slice(0, 4).forEach(item => {
    const shamsiDate = formatToShamsiShort(item.date || getTodayDateStr());
    html += `
      <div style="display: flex; justify-content: space-between; align-items: center; background: white; border: 1px solid #e2e8f0; border-radius: 6px; padding: 6px 10px; margin-bottom: 4px; font-size: 0.8rem;">
        <span>📅 <strong>${shamsiDate}</strong> - ورود: <span style="color:var(--info); font-weight:800;">${toFa(item.amount)} گونی</span></span>
        ${isOwner ? `<button class="btn-sm" style="background:#fee2e2; color:#b91c1c; padding:2px 6px;" onclick="promptDelete('${item.id}', 'ورود ${toFa(item.amount)} گونی آرد')">حذف</button>` : ''}
      </div>
    `;
  });

  container.innerHTML = html;
}

function renderVillageList(entries) {
  const c = document.getElementById('villageRecordsList');
  if (!c) return;

  if (entries.length === 0) {
    c.innerHTML = `<div style="text-align:center; padding: 16px; color:#94a3b8; font-size:0.88rem;">هیچ تحویلی در این تاریخ ثبت نشده است.</div>`;
    return;
  }

  const isOwner = userProfile && userProfile.role === 'owner';
  let html = '';

  entries.forEach(item => {
    const breadMoney = (item.bread || 0) * (item.unitPrice || (currentBakery ? currentBakery.breadPrice : 0));
    const bagMoney = (item.bags || 0) * (item.bagPrice || 5000);

    html += `
      <div class="item-card">
        <div class="item-header">
          <span class="item-title">🏡 ${item.village}</span>
          <span class="item-badge badge-price">جمع کل: ${toFa(item.money || 0)} تومان</span>
        </div>
        <div style="font-size: 0.82rem; color: #475569; display: flex; gap: 8px; flex-wrap: wrap;">
          <span>🥖 ${toFa(item.bread || 0)} نان (${toFa(breadMoney)} ت)</span>
          <span>🛍️ ${toFa(item.bags || 0)} کیسه نایلون (${toFa(bagMoney)} ت)</span>
        </div>
        ${isOwner ? `
          <div style="display: flex; justify-content: flex-end; gap: 6px; margin-top: 8px; padding-top: 6px; border-top: 1px solid #f1f5f9;">
            <button class="btn-sm" style="background:#e0f2fe; color:#0369a1;" onclick="editVillageEntry('${item.id}', '${item.village}', ${item.bread || 0}, ${item.bags || 0})">✏️ ویرایش</button>
            <button class="btn-sm" style="background:#fee2e2; color:#b91c1c;" onclick="promptDelete('${item.id}', '${item.village}')">🗑️ حذف</button>
          </div>
        ` : ''}
      </div>
    `;
  });

  c.innerHTML = html;
}

// --- DEBT & CREDIT LEDGER CALCULATION ---

function renderDebtBalances() {
  const container = document.getElementById('villageDebtBalancesList');
  if (!container) return;

  const villageBalances = {};

  allEntries.forEach(e => {
    if (e.type === 'debt' && e.village) {
      const v = e.village.trim();
      const count = Number(e.bread || 0);
      if (!villageBalances[v]) villageBalances[v] = 0;

      if (e.action === 'owe') {
        villageBalances[v] += count;
      } else if (e.action === 'credit') {
        villageBalances[v] -= count;
      } else if (e.action === 'settle') {
        villageBalances[v] -= count;
      }
    }
  });

  const villages = Object.keys(villageBalances);
  if (villages.length === 0) {
    container.innerHTML = `<div style="text-align:center; padding: 12px; color:#94a3b8; font-size:0.85rem;">هنوز حسابی ثبت نشده است.</div>`;
    return;
  }

  const isOwner = userProfile && userProfile.role === 'owner';
  let html = '';

  villages.forEach(village => {
    const bal = villageBalances[village];
    let badgeHtml = '';
    let actionBtnHtml = '';

    if (bal > 0) {
      badgeHtml = `<span class="item-badge badge-owe">🔴 ${toFa(bal)} نان بدهکاریم</span>`;
      if (isOwner) {
        actionBtnHtml = `<button class="btn-sm" style="background:#15803d; color:white; margin-right:6px;" onclick="quickSettleDebt('${village}', ${bal})">تسویه (تحویل ${toFa(bal)} نان)</button>`;
      }
    } else if (bal < 0) {
      const absBal = Math.abs(bal);
      badgeHtml = `<span class="item-badge badge-credit">🟡 ${toFa(absBal)} نان طلبکاریم</span>`;
      if (isOwner) {
        actionBtnHtml = `<button class="btn-sm" style="background:#d97706; color:white; margin-right:6px;" onclick="quickSettleDebt('${village}', ${bal})">تسویه حساب</button>`;
      }
    } else {
      badgeHtml = `<span class="item-badge badge-settled">⚪ تسویه و بی‌حساب</span>`;
    }

    html += `
      <div class="item-card" style="display: flex; justify-content: space-between; align-items: center;">
        <span class="item-title">🏡 ${village}</span>
        <div style="display:flex; align-items:center;">
          ${badgeHtml}
          ${actionBtnHtml}
        </div>
      </div>
    `;
  });

  container.innerHTML = html;
}

// --- RECORD DEBT HANDLERS ---

async function handleRecordDebt(e) {
  e.preventDefault();
  if (!userProfile || userProfile.role !== 'owner') return;

  const village = document.getElementById('debtVillageInput').value.trim();
  const action = document.getElementById('debtActionSelect').value;
  const bread = Number(document.getElementById('debtBreadInput').value);

  if (!village || bread <= 0) {
    alert('لطفاً نام روستا و تعداد نان معتبری وارد کنید.');
    return;
  }

  const btn = document.getElementById('btnSubmitDebt');
  btn.disabled = true;

  try {
    await db.collection('bakeries').doc(userProfile.bakeryId).collection('entries').add({
      type: 'debt',
      village,
      action,
      bread,
      date: selectedDateStr,
      createdAt: Date.now()
    });

    document.getElementById('debtVillageInput').value = '';
    document.getElementById('debtBreadInput').value = '';
    alert('عملیات با موفقیت در دفتر بدهی ثبت شد.');
  } catch (err) {
    alert('خطا: ' + err.message);
  } finally {
    btn.disabled = false;
  }
}

async function quickSettleDebt(village, currentBalance) {
  if (!userProfile || userProfile.role !== 'owner') return;

  const absBread = Math.abs(currentBalance);
  const confirmMsg = currentBalance > 0 
    ? `آیا ${toFa(absBread)} نان بدهی را به روستای «${village}» تحویل داده و حساب را پاک می‌کنید؟`
    : `آیا از تسویه حساب با روستای «${village}» اطمینان دارید؟`;

  if (!confirm(confirmMsg)) return;

  try {
    await db.collection('bakeries').doc(userProfile.bakeryId).collection('entries').add({
      type: 'debt',
      village,
      action: currentBalance > 0 ? 'settle' : 'owe',
      bread: absBread,
      date: selectedDateStr,
      createdAt: Date.now()
    });
    alert(`حساب روستای ${village} با موفقیت تسویه شد.`);
  } catch (err) {
    alert('خطا در تسویه: ' + err.message);
  }
}

// --- FORM CALCULATION & BREAD SALES ---

function calcSalePreview() {
  const bread = Number(document.getElementById('breadCountInput')?.value || 0);
  const bags = Number(document.getElementById('bagCountInput')?.value || 0);
  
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

    alert(`تحویل روستای ${village} با موفقیت ثبت شد.`);
    switchMainTab('reports');
  } catch (err) {
    alert('خطا در ثبت اطلاعات: ' + err.message);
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
      date: getTodayDateStr(),
      createdAt: Date.now()
    });
    document.getElementById('bakeFlourInput').value = '';
    alert('پخت آرد با موفقیت ثبت شد.');
  } catch (err) {
    alert('خطا: ' + err.message);
  }
}

// --- DELETE & EDIT MODAL SYSTEM ---

function promptDelete(id, village) {
  deleteTargetId = id;
  document.getElementById('deleteModalMsg').textContent = `آیا از حذف «${village}» اطمینان دارید؟`;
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
  const newBStr = prompt('تعداد نان جدید:', oldBread);
  if (newBStr === null) return;
  const newBagsStr = prompt('تعداد نایلون جدید:', oldBags);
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
  }).catch(e => alert('خطا در ویرایش: ' + e.message));
}

// --- SHARE SHAMSI REPORT ---

function shareDailyReport() {
  const fullShamsi = formatToShamsiFull(selectedDateStr);
  const shortShamsi = formatToShamsiShort(selectedDateStr);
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

  const yieldRate = flour > 0 ? Math.round(bread / flour) : 0;

  const txt = 
`🌾 *گزارش کارکرد نانوایی ${currentBakery ? currentBakery.name : ''}*
📅 *تاریخ:* ${fullShamsi} (${shortShamsi})

🥖 کل نان توزیعی: ${toFa(bread)} عدد
📦 آرد مصرفی: ${toFa(flour)} گونی
📊 راندمان پخت: ${toFa(yieldRate)} نان در گونی
🛍️ کیسه نایلون: ${toFa(bags)} عدد
💰 *مجموع کل واریزی:* ${toFa(rev)} تومان

📋 *ریز روستاها:*
${lines.length ? lines.join('\n') : 'موردی ثبت نشده است.'}

📱 ثبت شده در اپلیکیشن نان‌یار`;

  if (navigator.share) {
    navigator.share({ title: `گزارش نانوایی ${shortShamsi}`, text: txt }).catch(() => {});
  } else {
    navigator.clipboard.writeText(txt).then(() => alert('گزارش شمسی کپی شد! می‌توانید در ایتا، روبیکا یا واتساپ جای‌گذاری کنید.'));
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
    btn.textContent = 'ورود به برنامه';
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
  btn.textContent = 'در حال ثبت...';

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
    alert('خطا در ثبت نانوایی: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'ثبت نانوایی و شروع';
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
