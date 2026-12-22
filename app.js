// Nanyaar (نان‌یار) - Offline-First Core Logic
let currentUser = null;
let currentBakery = null;
let userRole = 'viewer'; // 'owner' or 'viewer'
let selectedDate = getTodayIsoDate(); // 'YYYY-MM-DD'
let entriesUnsubscribe = null;
let bakeryUnsubscribe = null;
let allEntriesCache = [];
let pendingDeleteId = null;

// Constant Nylon bag price
const BAG_UNIT_PRICE = 5000;

// Persian Months Map
const SHAMSI_MONTHS = [
  'فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور',
  'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'
];

// --- JALALI TO GREGORIAN AND VICE VERSA ---
function jalaliToGregorian(jy, jm, jd) {
  jy = parseInt(jy);
  jm = parseInt(jm);
  jd = parseInt(jd);
  var gy = (jy <= 979) ? 621 : 1600;
  jy -= (jy <= 979) ? 0 : 979;
  var days = (365 * jy) + (parseInt(jy / 33) * 8) + parseInt(((jy % 33) + 3) / 4) + 78 + jd + ((jm < 7) ? (jm - 1) * 31 : ((jm - 7) * 30) + 186);
  gy += 400 * parseInt(days / 146097);
  days %= 146097;
  if (days > 36524) {
    gy += 100 * parseInt(--days / 36524);
    days %= 36524;
    if (days >= 365) days++;
  }
  gy += 4 * parseInt(days / 1461);
  days %= 1461;
  gy += parseInt((days - 1) / 365);
  if (days > 365) days = (days - 1) % 365;
  var gd = days + 1;
  var sal_a = [0, 31, ((gy % 4 === 0 && gy % 100 !== 0) || (gy % 400 === 0)) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  var gm;
  for (gm = 0; gm < 13; gm++) {
    var v = sal_a[gm];
    if (gd <= v) break;
    gd -= v;
  }
  var mStr = gm < 10 ? '0' + gm : '' + gm;
  var dStr = gd < 10 ? '0' + gd : '' + gd;
  return gy + '-' + mStr + '-' + dStr;
}

function gregorianToJalaliParts(dateStr) {
  var parts = dateStr.split('-');
  var gy = parseInt(parts[0]);
  var gm = parseInt(parts[1]);
  var gd = parseInt(parts[2]);
  var g_d_m = [0, 31, ((gy % 4 === 0 && gy % 100 !== 0) || (gy % 400 === 0)) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  var jy = (gy <= 1600) ? 0 : 979;
  gy -= (gy <= 1600) ? 621 : 1600;
  var gy2 = (gm > 2) ? (gy + 1) : gy;
  var days = (365 * gy) + parseInt((gy2 + 3) / 4) - parseInt((gy2 + 99) / 100) + parseInt((gy2 + 399) / 400) - 80 + gd;
  for (var i = 0; i < gm; ++i) days += g_d_m[i];
  jy += 33 * parseInt(days / 12053);
  days %= 12053;
  jy += 4 * parseInt(days / 1461);
  days %= 1461;
  jy += parseInt((days - 1) / 365);
  if (days > 365) days = (days - 1) % 365;
  var jm = (days < 186) ? 1 + parseInt(days / 31) : 7 + parseInt((days - 186) / 30);
  var jd = 1 + ((days < 186) ? (days % 31) : ((days - 186) % 30));
  return { jy: jy, jm: jm, jd: jd };
}

function getTodayIsoDate() {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatToShamsiFull(dateStr) {
  try {
    const parts = dateStr.split('-');
    const d = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
    return new Intl.DateTimeFormat('fa-IR', {
      calendar: 'persian',
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    }).format(d);
  } catch (e) {
    return dateStr;
  }
}

function formatNumber(num) {
  return Number(num || 0).toLocaleString('fa-IR');
}

function getFriendlyAuthError(err) {
  const code = err.code || '';
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
    return 'ایمیل یا رمز عبور اشتباه است.';
  }
  if (code === 'auth/user-not-found') {
    return 'کاربری با این ایمیل یافت نشد. لطفاً ابتدا از تب «ثبت‌نام نانوایی» ثبت‌نام کنید.';
  }
  if (code === 'auth/invalid-email') {
    return 'فرمت ایمیل نامعتبر است.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'این ایمیل قبلاً ثبت‌نام شده است. لطفاً از تب «ورود» وارد شوید.';
  }
  if (code === 'auth/weak-password') {
    return 'رمز عبور باید حداقل ۶ کاراکتر باشد.';
  }
  if (code === 'auth/network-request-failed') {
    return 'خطای اتصال به اینترنت. لطفاً اینترنت خود را بررسی نمایید.';
  }
  if (code === 'auth/too-many-requests') {
    return 'تعداد تلاش‌های ناموفق بیش از حد مجاز است. لطفاً چند دقیقه صبر کنید.';
  }
  return err.message || 'خطا در ارتباط با سرور.';
}

// --- INIT APP & OFFLINE PERSISTENCE ---
window.addEventListener('DOMContentLoaded', () => {
  try {
    db.enablePersistence({ synchronizeTabs: true }).catch((err) => {
      console.warn('Persistence warning:', err.code);
    });
  } catch (e) {}

  populateShamsiSelectors('saleYear', 'saleMonth', 'saleDay');
  populateShamsiSelectors('reportYear', 'reportMonth', 'reportDay');
  populateShamsiSelectors('flourYear', 'flourMonth', 'flourDay');
  populateShamsiSelectors('editFlourYear', 'editFlourMonth', 'editFlourDay');

  auth.onAuthStateChanged(handleAuthStateChange);
  bindEventListeners();
});

function populateShamsiSelectors(yearId, monthId, dayId, customDateStr) {
  const p = customDateStr ? gregorianToJalaliParts(customDateStr) : gregorianToJalaliParts(getTodayIsoDate());

  const yearSel = document.getElementById(yearId);
  const monthSel = document.getElementById(monthId);
  const daySel = document.getElementById(dayId);

  if (yearSel) {
    yearSel.innerHTML = '';
    for (let y = 1402; y <= 1408; y++) {
      const opt = document.createElement('option');
      opt.value = y;
      opt.textContent = y;
      if (y === p.jy) opt.selected = true;
      yearSel.appendChild(opt);
    }
  }

  if (monthSel) {
    monthSel.innerHTML = '';
    SHAMSI_MONTHS.forEach((mName, idx) => {
      const opt = document.createElement('option');
      opt.value = idx + 1;
      opt.textContent = mName;
      if (idx + 1 === p.jm) opt.selected = true;
      monthSel.appendChild(opt);
    });
  }

  if (daySel) {
    daySel.innerHTML = '';
    for (let d = 1; d <= 31; d++) {
      const opt = document.createElement('option');
      opt.value = d;
      opt.textContent = d;
      if (d === p.jd) opt.selected = true;
      daySel.appendChild(opt);
    }
  }
}

// --- UI TABS ---
function switchTab(tabName) {
  document.querySelectorAll('.tab-content').forEach(tab => tab.classList.add('hidden'));
  document.querySelectorAll('.nav-item').forEach(item => item.classList.remove('active'));

  const tabEl = document.getElementById('tab' + tabName.charAt(0).toUpperCase() + tabName.slice(1));
  const navEl = document.getElementById('nav' + tabName.charAt(0).toUpperCase() + tabName.slice(1));

  if (tabEl) tabEl.classList.remove('hidden');
  if (navEl) navEl.classList.add('active');

  if (tabName === 'home') renderHomeTab();
  if (tabName === 'reports') loadSelectedReportDate();
  if (tabName === 'debt') renderDebtTab();
}

function showToast(msg) {
  const t = document.getElementById('toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.remove('hidden');
  setTimeout(() => t.classList.add('hidden'), 3500);
}

// --- AUTH & SELF-HEALING USER RESTORATION ---
async function handleAuthStateChange(user) {
  currentUser = user;
  if (!user) {
    document.getElementById('authSection').classList.remove('hidden');
    document.getElementById('appSection').classList.add('hidden');
    if (entriesUnsubscribe) entriesUnsubscribe();
    if (bakeryUnsubscribe) bakeryUnsubscribe();
    return;
  }

  try {
    const userDocRef = db.collection('users').doc(user.uid);
    const userDoc = await userDocRef.get();
    let userData = null;

    if (userDoc.exists) {
      userData = userDoc.data();
    } else {
      // SELF-HEALING: If account exists in Auth but missing Firestore doc
      const bakeryQuery = await db.collection('bakeries').where('ownerUid', '==', user.uid).limit(1).get();
      let bakeryId = null;
      let bakeryName = 'نانوایی نان‌یار';

      if (!bakeryQuery.empty) {
        bakeryId = bakeryQuery.docs[0].id;
        bakeryName = bakeryQuery.docs[0].data().name || bakeryName;
      } else {
        const newBakery = await db.collection('bakeries').add({
          name: bakeryName,
          breadPrice: 5000,
          initialFlour: 100,
          ownerUid: user.uid,
          createdAt: Date.now()
        });
        bakeryId = newBakery.id;
      }

      userData = {
        role: 'owner',
        bakeryId: bakeryId,
        bakeryName: bakeryName,
        email: user.email || '',
        createdAt: Date.now()
      };

      await userDocRef.set(userData, { merge: true });
    }

    userRole = userData.role || 'viewer';

    document.getElementById('authSection').classList.add('hidden');
    document.getElementById('appSection').classList.remove('hidden');

    applyRolePermissions();
    subscribeToBakery(userData.bakeryId);
    subscribeToEntries(userData.bakeryId);

    document.getElementById('headerShamsiToday').textContent = formatToShamsiFull(getTodayIsoDate());
  } catch (err) {
    console.error('Auth sync error:', err);
    showToast('خطا در ورود: ' + (err.message || ''));
  }
}

function applyRolePermissions() {
  const isOwner = (userRole === 'owner');
  document.getElementById('headerUserRole').textContent = isOwner ? 'مدیر نانوایی' : 'شاطر (مشاهده)';
  
  if (!isOwner) {
    if (document.getElementById('ownerBakeCard')) document.getElementById('ownerBakeCard').classList.add('hidden');
    if (document.getElementById('ownerDebtFormCard')) document.getElementById('ownerDebtFormCard').classList.add('hidden');
    if (document.getElementById('workerManagementCard')) document.getElementById('workerManagementCard').classList.add('hidden');
  }
}

// --- BAKERY & REALTIME SYNC ---
function subscribeToBakery(bakeryId) {
  if (bakeryUnsubscribe) bakeryUnsubscribe();
  bakeryUnsubscribe = db.collection('bakeries').doc(bakeryId).onSnapshot((doc) => {
    if (!doc.exists) return;
    currentBakery = { id: doc.id, ...doc.data() };
    document.getElementById('headerBakeryName').textContent = currentBakery.name || 'نان‌یار';

    const defaultPriceInput = document.getElementById('saleUnitPrice');
    if (defaultPriceInput && !defaultPriceInput.value) {
      defaultPriceInput.value = currentBakery.breadPrice || 5000;
      updateSaleCalcPreview();
    }
    const settingPrice = document.getElementById('settingBreadPrice');
    if (settingPrice) settingPrice.value = currentBakery.breadPrice || 5000;

    const settingInitialFlour = document.getElementById('settingInitialFlour');
    if (settingInitialFlour) settingInitialFlour.value = currentBakery.initialFlour || 0;

    recalcAllViews();
  }, (err) => console.error('Bakery listen error:', err));
}

function subscribeToEntries(bakeryId) {
  if (entriesUnsubscribe) entriesUnsubscribe();
  entriesUnsubscribe = db.collection('bakeries').doc(bakeryId).collection('entries')
    .orderBy('createdAt', 'desc')
    .onSnapshot((snapshot) => {
      allEntriesCache = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      recalcAllViews();
    }, (err) => console.error('Entries listen error:', err));
}

function recalcAllViews() {
  renderHomeTab();
  renderFlourWarehouse();
  renderDebtTab();
  if (!document.getElementById('tabReports').classList.contains('hidden')) {
    loadSelectedReportDate();
  }
}

// --- HOME TAB & DATE NAVIGATION ---
function navigateDay(delta) {
  const parts = selectedDate.split('-');
  const d = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
  d.setDate(d.getDate() + delta);
  
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  selectedDate = `${y}-${m}-${day}`;
  renderHomeTab();
}

function renderHomeTab() {
  document.getElementById('homeDisplayDate').textContent = formatToShamsiFull(selectedDate);
  document.getElementById('homeDisplayDateSub').textContent = (selectedDate === getTodayIsoDate()) ? 'امروز' : 'تاریخ انتخابی';

  const dayEntries = allEntriesCache.filter(e => e.date === selectedDate);
  const sales = dayEntries.filter(e => e.type === 'sale');
  const bakeEntry = dayEntries.find(e => e.type === 'bake');

  // Daily Baked Flour Section
  const currentDayBakeInfo = document.getElementById('currentDayBakeInfo');
  const currentDayBakeValue = document.getElementById('currentDayBakeValue');
  const btnSubmitBake = document.getElementById('btnSubmitBake');
  const bakeInput = document.getElementById('bakeAmountInput');

  if (bakeEntry) {
    if (currentDayBakeInfo) currentDayBakeInfo.classList.remove('hidden');
    if (currentDayBakeValue) currentDayBakeValue.textContent = `${formatNumber(bakeEntry.amount)} کیسه`;
    if (btnSubmitBake) btnSubmitBake.textContent = 'بروزرسانی آرد پخت این روز';
    if (bakeInput && !bakeInput.value) bakeInput.value = bakeEntry.amount;

    const btnEdit = document.getElementById('btnEditDailyBake');
    if (btnEdit) {
      btnEdit.onclick = () => openEditFlourModal(bakeEntry.id, bakeEntry.amount, bakeEntry.date, 'bake');
    }
    const btnDel = document.getElementById('btnDeleteDailyBake');
    if (btnDel) {
      btnDel.onclick = () => confirmDeleteEntry(bakeEntry.id, 'آرد پخت شده این روز');
    }
  } else {
    if (currentDayBakeInfo) currentDayBakeInfo.classList.add('hidden');
    if (btnSubmitBake) btnSubmitBake.textContent = 'ثبت آرد پخت این روز';
    if (bakeInput) bakeInput.value = '';
  }

  // KPIs
  let totalBread = 0;
  let totalBags = 0;
  let totalMoney = 0;

  sales.forEach(s => {
    totalBread += (s.bread || 0);
    totalBags += (s.bags || 0);
    totalMoney += (s.money || 0);
  });

  document.getElementById('kpiTotalBread').textContent = `${formatNumber(totalBread)} عدد`;
  document.getElementById('kpiTotalBags').textContent = `${formatNumber(totalBags)} عدد`;
  document.getElementById('kpiTotalMoney').textContent = `${formatNumber(totalMoney)} تومان`;

  const bakedSacks = bakeEntry ? bakeEntry.amount : 0;
  const efficiency = (bakedSacks > 0) ? Math.round(totalBread / bakedSacks) : 0;
  document.getElementById('kpiEfficiency').textContent = (efficiency > 0) ? `${formatNumber(efficiency)} عدد / کیسه` : '---';

  // Render Day's Village Sales
  const listEl = document.getElementById('dayEntriesList');
  if (!listEl) return;

  if (sales.length === 0) {
    listEl.innerHTML = `<p style="text-align: center; color: var(--text-muted); font-size: 0.85rem; padding: 12px;">موردی برای این روز ثبت نشده است.</p>`;
    return;
  }

  const isOwner = (userRole === 'owner');
  listEl.innerHTML = sales.map(s => `
    <div class="entry-item">
      <div class="entry-info">
        <span class="entry-title">${s.village}</span>
        <span class="entry-details">${formatNumber(s.bread)} نان • ${formatNumber(s.bags)} نایلون • فی: ${formatNumber(s.unitPrice)} ت</span>
        <span class="entry-money">${formatNumber(s.money)} تومان</span>
      </div>
      ${isOwner ? `
        <div class="entry-actions">
          <button class="btn-icon edit" onclick="openEditModal('${s.id}')" title="ویرایش">✏️</button>
          <button class="btn-icon delete" onclick="confirmDeleteEntry('${s.id}', 'تحویل نان ${s.village}')" title="حذف">🗑️</button>
        </div>
      ` : ''}
    </div>
  `).join('');
}

// --- WAREHOUSE & FLOUR MANAGEMENT ---
function renderFlourWarehouse() {
  const initial = currentBakery ? (currentBakery.initialFlour || 0) : 0;
  const receives = allEntriesCache.filter(e => e.type === 'receive');
  const bakes = allEntriesCache.filter(e => e.type === 'bake');

  const totalReceived = receives.reduce((sum, e) => sum + (parseFloat(e.amount) || 0), 0);
  const totalBaked = bakes.reduce((sum, e) => sum + (parseFloat(e.amount) || 0), 0);

  const currentStock = (initial + totalReceived) - totalBaked;
  const stockEl = document.getElementById('homeInventoryCount');
  const bannerEl = document.getElementById('homeInventoryBanner');

  if (stockEl) {
    stockEl.textContent = `${formatNumber(currentStock.toFixed(1))} کیسه`;
  }

  if (bannerEl) {
    if (currentStock < 10) {
      bannerEl.classList.add('inventory-alert');
    } else {
      bannerEl.classList.remove('inventory-alert');
    }
  }

  // Render Flour History list with EDIT & DELETE
  const historyEl = document.getElementById('flourHistoryList');
  if (!historyEl) return;

  if (receives.length === 0) {
    historyEl.innerHTML = `<p style="text-align: center; color: var(--text-muted); font-size: 0.8rem;">بار جدیدی ثبت نشده است.</p>`;
    return;
  }

  const isOwner = (userRole === 'owner');
  historyEl.innerHTML = receives.map(r => `
    <div class="flour-history-item">
      <div>
        <div class="flour-history-amount">${formatNumber(r.amount)} کیسه آرد</div>
        <div class="flour-history-date">${formatToShamsiFull(r.date)}</div>
      </div>
      ${isOwner ? `
        <div class="entry-actions">
          <button class="btn-icon edit" onclick="openEditFlourModal('${r.id}', ${r.amount}, '${r.date}', 'receive')" title="ویرایش بار آرد">✏️</button>
          <button class="btn-icon delete" onclick="confirmDeleteEntry('${r.id}', 'بار ورودی ${formatNumber(r.amount)} کیسه آرد')" title="حذف بار آرد">🗑️</button>
        </div>
      ` : ''}
    </div>
  `).join('');
}

// --- FLOUR EDIT MODAL HANDLER ---
function openEditFlourModal(id, amount, dateStr, type) {
  document.getElementById('editFlourId').value = id;
  document.getElementById('editFlourType').value = type;
  document.getElementById('editFlourAmount').value = amount;

  const titleEl = document.getElementById('editFlourModalTitle');
  const labelEl = document.getElementById('editFlourAmountLabel');
  if (type === 'bake') {
    if (titleEl) titleEl.textContent = 'ویرایش آرد پخت شده';
    if (labelEl) labelEl.textContent = 'تعداد کیسه آرد پخت شده:';
  } else {
    if (titleEl) titleEl.textContent = 'ویرایش بار ورودی آرد به انبار';
    if (labelEl) labelEl.textContent = 'تعداد کیسه آرد ورودی:';
  }

  populateShamsiSelectors('editFlourYear', 'editFlourMonth', 'editFlourDay', dateStr);
  document.getElementById('editFlourModal').classList.remove('hidden');
}

function closeEditFlourModal() {
  document.getElementById('editFlourModal').classList.add('hidden');
}

// --- DEBT & CREDIT LEDGER TAB ---
function renderDebtTab() {
  const debtEntries = allEntriesCache.filter(e => e.type === 'debt');
  const summaryEl = document.getElementById('debtSummaryList');
  if (!summaryEl) return;

  const ledger = {};
  debtEntries.forEach(d => {
    const v = d.village.trim();
    if (!ledger[v]) ledger[v] = 0;
    if (d.action === 'owe') ledger[v] -= (d.bread || 0);       // Bakery owes village
    if (d.action === 'credit') ledger[v] += (d.bread || 0);    // Village owes bakery
    if (d.action === 'settle') ledger[v] = 0;                  // Settled
  });

  const villages = Object.keys(ledger).filter(v => ledger[v] !== 0);

  if (villages.length === 0) {
    summaryEl.innerHTML = `<p style="text-align: center; color: var(--text-muted); font-size: 0.85rem; padding: 12px;">تمام حساب‌ها تسویه و صفر است.</p>`;
    return;
  }

  const isOwner = (userRole === 'owner');
  summaryEl.innerHTML = villages.map(v => {
    const bal = ledger[v];
    const isOwed = bal < 0; // نانوایی بدهکار نان است
    return `
      <div class="entry-item" style="${isOwed ? 'border-right: 4px solid var(--danger);' : 'border-right: 4px solid var(--success);'}">
        <div class="entry-info">
          <span class="entry-title">${v}</span>
          <span class="entry-details">${isOwed ? 'نان کمتر داده شده (نانوایی بدهکار است)' : 'نان اضافه برده شده (روستا بدهکار است)'}</span>
          <strong style="color: ${isOwed ? 'var(--danger)' : 'var(--success)'}; font-size: 0.95rem;">${formatNumber(Math.abs(bal))} قرص نان</strong>
        </div>
        ${isOwner ? `
          <button class="btn-success-sm" onclick="settleVillageDebt('${v}')">صاف شد / تسویه</button>
        ` : ''}
      </div>
    `;
  }).join('');
}

async function settleVillageDebt(village) {
  if (!currentBakery || userRole !== 'owner') return;
  try {
    await db.collection('bakeries').doc(currentBakery.id).collection('entries').add({
      type: 'debt',
      village: village,
      action: 'settle',
      bread: 0,
      date: getTodayIsoDate(),
      createdAt: Date.now()
    });
    showToast(`حساب کسری/طلب ${village} تسویه شد`);
  } catch (e) {
    showToast('خطا در تسویه حساب');
  }
}

// --- REPORTS TAB ---
function loadSelectedReportDate() {
  const y = document.getElementById('reportYear').value;
  const m = document.getElementById('reportMonth').value;
  const d = document.getElementById('reportDay').value;
  const targetIso = jalaliToGregorian(y, m, d);

  document.getElementById('reportCardTitle').textContent = `ریز کارکرد ${formatToShamsiFull(targetIso)}`;

  const dayEntries = allEntriesCache.filter(e => e.date === targetIso);
  const listEl = document.getElementById('reportEntriesList');
  if (!listEl) return;

  if (dayEntries.length === 0) {
    listEl.innerHTML = `<p style="text-align: center; color: var(--text-muted); font-size: 0.85rem; padding: 12px;">اطلاعاتی در این تاریخ ثبت نشده است.</p>`;
    return;
  }

  const isOwner = (userRole === 'owner');
  listEl.innerHTML = dayEntries.map(e => {
    if (e.type === 'bake') {
      return `
        <div class="entry-item bake-item">
          <div class="entry-info">
            <span class="entry-title">🔥 آرد پخت شده</span>
            <span class="entry-details">${formatNumber(e.amount)} کیسه (گونی)</span>
          </div>
          ${isOwner ? `
            <div class="entry-actions">
              <button class="btn-icon edit" onclick="openEditFlourModal('${e.id}', ${e.amount}, '${e.date}', 'bake')" title="ویرایش">✏️</button>
              <button class="btn-icon delete" onclick="confirmDeleteEntry('${e.id}', 'آرد پخت این روز')" title="حذف">🗑️</button>
            </div>
          ` : ''}
        </div>
      `;
    }

    if (e.type === 'sale') {
      return `
        <div class="entry-item">
          <div class="entry-info">
            <span class="entry-title">${e.village}</span>
            <span class="entry-details">${formatNumber(e.bread)} نان • ${formatNumber(e.bags)} نایلون</span>
            <span class="entry-money">${formatNumber(e.money)} تومان</span>
          </div>
          ${isOwner ? `
            <div class="entry-actions">
              <button class="btn-icon edit" onclick="openEditModal('${e.id}')" title="ویرایش">✏️</button>
              <button class="btn-icon delete" onclick="confirmDeleteEntry('${e.id}', 'تحویل نان ${e.village}')" title="حذف">🗑️</button>
            </div>
          ` : ''}
        </div>
      `;
    }

    return '';
  }).join('');
}

// --- SHARE REPORT ---
function shareDailyReport() {
  const dayEntries = allEntriesCache.filter(e => e.date === selectedDate);
  const sales = dayEntries.filter(e => e.type === 'sale');
  const bake = dayEntries.find(e => e.type === 'bake');

  let totalBread = 0;
  let totalBags = 0;
  let totalMoney = 0;
  sales.forEach(s => {
    totalBread += (s.bread || 0);
    totalBags += (s.bags || 0);
    totalMoney += (s.money || 0);
  });

  let text = `📊 *گزارش کارکرد نانوایی ${currentBakery?.name || ''}*\n`;
  text += `📅 تاریخ: ${formatToShamsiFull(selectedDate)}\n`;
  text += `🔥 آرد پخت شده: ${bake ? formatNumber(bake.amount) : '۰'} کیسه\n`;
  text += `🍞 مجموع نان تحویلی: ${formatNumber(totalBread)} عدد\n`;
  text += `🛍️ مجموع نایلون: ${formatNumber(totalBags)} عدد\n`;
  text += `💳 جمع کل دریافتی: ${formatNumber(totalMoney)} تومان\n\n`;
  text += `📋 *تفکیک توزیع روستاها:*\n`;

  sales.forEach((s, idx) => {
    text += `${idx + 1}. ${s.village}: ${formatNumber(s.bread)} نان | ${formatNumber(s.money)} ت\n`;
  });

  text += `\n🌾 ثبت شده در نرم‌افزار نان‌یار`;

  if (navigator.share) {
    navigator.share({ title: 'گزارش نان‌یار', text: text }).catch(() => {});
  } else {
    navigator.clipboard.writeText(text).then(() => {
      showToast('متن گزارش کپی شد! می‌توانید در ایتا یا روبیکا پیست کنید.');
    });
  }
}

// --- FORGOT PASSWORD ---
async function forgotPassword() {
  const email = document.getElementById('loginEmail').value.trim();
  if (!email) {
    showToast('لطفاً ابتدا ایمیل خود را در کادر بالا وارد کنید.');
    return;
  }
  try {
    await auth.sendPasswordResetEmail(email);
    showToast('لینک بازیابی رمز عبور به ایمیل شما ارسال شد.');
  } catch (err) {
    showToast(getFriendlyAuthError(err));
  }
}

// --- EVENT LISTENERS & FORM SUBMISSIONS ---
function bindEventListeners() {
  // Live Calc in Record Form
  ['saleBreadCount', 'saleBagCount', 'saleUnitPrice'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', updateSaleCalcPreview);
  });

  // Auth Login Form
  const loginForm = document.getElementById('loginForm');
  if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('loginEmail').value.trim();
      const pass = document.getElementById('loginPassword').value;
      const btn = document.getElementById('loginBtn');
      const errBox = document.getElementById('authErrorMsg');

      errBox.classList.add('hidden');
      btn.disabled = true;
      btn.textContent = 'در حال بررسی اطلاعات...';

      try {
        await auth.signInWithEmailAndPassword(email, pass);
      } catch (err) {
        console.error('Login error:', err);
        errBox.textContent = getFriendlyAuthError(err);
        errBox.classList.remove('hidden');
      } finally {
        btn.disabled = false;
        btn.textContent = 'ورود به برنامه';
      }
    });
  }

  // Auth Register Form
  const regForm = document.getElementById('registerForm');
  if (regForm) {
    regForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const bakeryName = document.getElementById('regBakeryName').value.trim();
      const breadPrice = parseFloat(document.getElementById('regBreadPrice').value) || 5000;
      const initialFlour = parseFloat(document.getElementById('regInitialFlour').value) || 0;
      const email = document.getElementById('regEmail').value.trim();
      const pass = document.getElementById('regPassword').value;
      const btn = document.getElementById('registerBtn');
      const errBox = document.getElementById('authErrorMsg');

      errBox.classList.add('hidden');
      btn.disabled = true;
      btn.textContent = 'در حال ثبت نانوایی...';

      try {
        const cred = await auth.createUserWithEmailAndPassword(email, pass);
        const bakeryRef = await db.collection('bakeries').add({
          name: bakeryName,
          breadPrice: breadPrice,
          initialFlour: initialFlour,
          ownerUid: cred.user.uid,
          createdAt: Date.now()
        });

        await db.collection('users').doc(cred.user.uid).set({
          role: 'owner',
          bakeryId: bakeryRef.id,
          bakeryName: bakeryName,
          email: email,
          createdAt: Date.now()
        });

        showToast('نانوایی با موفقیت ثبت شد');
      } catch (err) {
        console.error('Registration error:', err);
        errBox.textContent = getFriendlyAuthError(err);
        errBox.classList.remove('hidden');
      } finally {
        btn.disabled = false;
        btn.textContent = 'ثبت نانوایی و ورود';
      }
    });
  }

  // Record Sale Form
  const saleForm = document.getElementById('recordSaleForm');
  if (saleForm) {
    saleForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!currentBakery) return;

      const y = document.getElementById('saleYear').value;
      const m = document.getElementById('saleMonth').value;
      const d = document.getElementById('saleDay').value;
      const isoDate = jalaliToGregorian(y, m, d);

      const village = document.getElementById('saleVillage').value.trim();
      const bread = parseInt(document.getElementById('saleBreadCount').value) || 0;
      const bags = parseInt(document.getElementById('saleBagCount').value) || 0;
      const unitPrice = parseFloat(document.getElementById('saleUnitPrice').value) || 5000;
      const totalMoney = (bread * unitPrice) + (bags * BAG_UNIT_PRICE);

      try {
        await db.collection('bakeries').doc(currentBakery.id).collection('entries').add({
          type: 'sale',
          village,
          bread,
          bags,
          unitPrice,
          bagPrice: BAG_UNIT_PRICE,
          money: totalMoney,
          date: isoDate,
          createdAt: Date.now()
        });

        showToast('تحویل نان ثبت شد');
        document.getElementById('saleVillage').value = '';
        document.getElementById('saleBreadCount').value = '';
        document.getElementById('saleBagCount').value = '0';
        updateSaleCalcPreview();
        selectedDate = isoDate;
        switchTab('home');
      } catch (err) {
        showToast('خطا در ثبت تحویل نان');
      }
    });
  }

  // Record Daily Bake Form
  const bakeForm = document.getElementById('recordBakeForm');
  if (bakeForm) {
    bakeForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!currentBakery || userRole !== 'owner') return;

      const amount = parseFloat(document.getElementById('bakeAmountInput').value) || 0;
      if (amount <= 0) return;

      const existingBake = allEntriesCache.find(e => e.type === 'bake' && e.date === selectedDate);

      try {
        if (existingBake) {
          await db.collection('bakeries').doc(currentBakery.id).collection('entries').doc(existingBake.id).update({
            amount: amount,
            updatedAt: Date.now()
          });
          showToast('آرد پخت روز بروزرسانی شد');
        } else {
          await db.collection('bakeries').doc(currentBakery.id).collection('entries').add({
            type: 'bake',
            amount: amount,
            date: selectedDate,
            createdAt: Date.now()
          });
          showToast('آرد پخت روز ثبت شد');
        }
      } catch (err) {
        showToast('خطا در ثبت آرد پخت');
      }
    });
  }

  // Record Flour Shipment Form
  const flourForm = document.getElementById('receiveFlourForm');
  if (flourForm) {
    flourForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!currentBakery || userRole !== 'owner') return;

      const y = document.getElementById('flourYear').value;
      const m = document.getElementById('flourMonth').value;
      const d = document.getElementById('flourDay').value;
      const isoDate = jalaliToGregorian(y, m, d);
      const amount = parseFloat(document.getElementById('receiveFlourAmount').value) || 0;

      if (amount <= 0) return;

      try {
        await db.collection('bakeries').doc(currentBakery.id).collection('entries').add({
          type: 'receive',
          amount: amount,
          date: isoDate,
          createdAt: Date.now()
        });

        showToast('بار جدید آرد در انبار ثبت شد');
        document.getElementById('receiveFlourAmount').value = '';
      } catch (err) {
        showToast('خطا در ثبت بار آرد');
      }
    });
  }

  // Record Debt Form
  const debtForm = document.getElementById('recordDebtForm');
  if (debtForm) {
    debtForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!currentBakery || userRole !== 'owner') return;

      const village = document.getElementById('debtVillage').value.trim();
      const action = document.getElementById('debtType').value;
      const bread = parseInt(document.getElementById('debtBreadCount').value) || 0;

      try {
        await db.collection('bakeries').doc(currentBakery.id).collection('entries').add({
          type: 'debt',
          village,
          action,
          bread,
          date: selectedDate,
          createdAt: Date.now()
        });

        showToast('کسری/طلب با موفقیت ثبت شد');
        document.getElementById('debtVillage').value = '';
        document.getElementById('debtBreadCount').value = '';
        renderDebtTab();
      } catch (err) {
        showToast('خطا در ثبت دفتر کسری');
      }
    });
  }

  // Create Worker Account Form
  const workerForm = document.getElementById('createWorkerForm');
  if (workerForm) {
    workerForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!currentBakery || userRole !== 'owner') return;

      const wEmail = document.getElementById('workerEmail').value.trim();
      const wPass = document.getElementById('workerPassword').value;

      try {
        const secondaryApp = firebase.initializeApp(firebaseConfig, 'SecondaryWorkerApp');
        const cred = await secondaryApp.auth().createUserWithEmailAndPassword(wEmail, wPass);

        await db.collection('users').doc(cred.user.uid).set({
          role: 'viewer',
          bakeryId: currentBakery.id,
          bakeryName: currentBakery.name,
          email: wEmail,
          createdAt: Date.now()
        });

        await secondaryApp.auth().signOut();
        await secondaryApp.delete();

        showToast('حساب شاطر با موفقیت ساخته شد');
        document.getElementById('workerEmail').value = '';
        document.getElementById('workerPassword').value = '';
      } catch (err) {
        showToast(getFriendlyAuthError(err));
      }
    });
  }

  // Edit Flour Form (Bake or Receive)
  const editFlourForm = document.getElementById('editFlourForm');
  if (editFlourForm) {
    editFlourForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!currentBakery || userRole !== 'owner') return;

      const id = document.getElementById('editFlourId').value;
      const amount = parseFloat(document.getElementById('editFlourAmount').value) || 0;
      const y = document.getElementById('editFlourYear').value;
      const m = document.getElementById('editFlourMonth').value;
      const d = document.getElementById('editFlourDay').value;
      const isoDate = jalaliToGregorian(y, m, d);

      if (!id || amount <= 0) return;

      try {
        await db.collection('bakeries').doc(currentBakery.id).collection('entries').doc(id).update({
          amount: amount,
          date: isoDate,
          updatedAt: Date.now()
        });

        showToast('تغییرات آرد با موفقیت ذخیره شد');
        closeEditFlourModal();
      } catch (err) {
        showToast('خطا در ذخیره تغییرات آرد');
      }
    });
  }

  // Edit Sale Form Submit
  const editForm = document.getElementById('editSaleForm');
  if (editForm) {
    editForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!currentBakery || userRole !== 'owner') return;

      const id = document.getElementById('editEntryId').value;
      const village = document.getElementById('editVillage').value.trim();
      const bread = parseInt(document.getElementById('editBread').value) || 0;
      const bags = parseInt(document.getElementById('editBags').value) || 0;
      const unitPrice = parseFloat(document.getElementById('editUnitPrice').value) || 5000;
      const totalMoney = (bread * unitPrice) + (bags * BAG_UNIT_PRICE);

      try {
        await db.collection('bakeries').doc(currentBakery.id).collection('entries').doc(id).update({
          village,
          bread,
          bags,
          unitPrice,
          money: totalMoney,
          updatedAt: Date.now()
        });

        showToast('تغییرات با موفقیت ذخیره شد');
        closeEditModal();
      } catch (err) {
        showToast('خطا در ذخیره تغییرات');
      }
    });
  }

  // Confirm Delete Action
  const btnDeleteExec = document.getElementById('btnConfirmDeleteExec');
  if (btnDeleteExec) {
    btnDeleteExec.addEventListener('click', async () => {
      if (!pendingDeleteId || !currentBakery || userRole !== 'owner') return;
      try {
        await db.collection('bakeries').doc(currentBakery.id).collection('entries').doc(pendingDeleteId).delete();
        showToast('مورد با موفقیت حذف شد');
      } catch (e) {
        showToast('خطا در حذف مورد');
      } finally {
        closeConfirmDeleteModal();
      }
    });
  }
}

// --- HELPER CALCULATIONS & MODALS ---
function updateSaleCalcPreview() {
  const bread = parseInt(document.getElementById('saleBreadCount')?.value) || 0;
  const bags = parseInt(document.getElementById('saleBagCount')?.value) || 0;
  const unitPrice = parseFloat(document.getElementById('saleUnitPrice')?.value) || 0;

  const breadMoney = bread * unitPrice;
  const nylonMoney = bags * BAG_UNIT_PRICE;
  const totalMoney = breadMoney + nylonMoney;

  document.getElementById('calcBreadMoney').textContent = `${formatNumber(breadMoney)} تومان`;
  document.getElementById('calcNylonMoney').textContent = `${formatNumber(nylonMoney)} تومان`;
  document.getElementById('calcTotalMoney').textContent = `${formatNumber(totalMoney)} تومان`;
}

function openEditModal(entryId) {
  const entry = allEntriesCache.find(e => e.id === entryId);
  if (!entry) return;

  document.getElementById('editEntryId').value = entry.id;
  document.getElementById('editVillage').value = entry.village || '';
  document.getElementById('editBread').value = entry.bread || 0;
  document.getElementById('editBags').value = entry.bags || 0;
  document.getElementById('editUnitPrice').value = entry.unitPrice || 5000;

  document.getElementById('editModal').classList.remove('hidden');
}

function closeEditModal() {
  document.getElementById('editModal').classList.add('hidden');
}

function confirmDeleteEntry(id, label) {
  pendingDeleteId = id;
  document.getElementById('confirmDeleteText').textContent = `آیا از حذف «${label}» مطمئن هستید؟`;
  document.getElementById('confirmDeleteModal').classList.remove('hidden');
}

function closeConfirmDeleteModal() {
  pendingDeleteId = null;
  document.getElementById('confirmDeleteModal').classList.add('hidden');
}

async function updateInitialFlour() {
  if (!currentBakery || userRole !== 'owner') return;
  const val = parseFloat(document.getElementById('settingInitialFlour').value) || 0;
  try {
    await db.collection('bakeries').doc(currentBakery.id).set({
      initialFlour: val
    }, { merge: true });
    showToast('موجودی اولیه انبار بروزرسانی شد');
  } catch (e) {
    showToast('خطا در ذخیره موجودی اولیه');
  }
}

async function saveBreadPriceSettings() {
  if (!currentBakery || userRole !== 'owner') return;
  const price = parseFloat(document.getElementById('settingBreadPrice').value) || 5000;
  try {
    await db.collection('bakeries').doc(currentBakery.id).set({
      breadPrice: price
    }, { merge: true });
    showToast('قیمت پیش‌فرض نان ذخیره شد');
  } catch (e) {
    showToast('خطا در ذخیره قیمت نان');
  }
}

function logout() {
  auth.signOut();
}
