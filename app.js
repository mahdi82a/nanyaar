/**
 * Nanyaar - Bakery Management System
 * Full Solar Hijri Date, Offline Sync & Nylon/Bread Split Debt Ledger
 */

// Application State
let currentUser = null;
let currentBakery = null;
let currentBakeryId = null;
let activeDate = new Date(); // Tracks the currently navigated date
let activeDateStr = getISODate(new Date());

const NYLON_BAG_UNIT_PRICE = 5000; // Fixed 5,000 Tomans per bag

// Unsubscribe listeners for Firestore real-time updates
let unsubscribeBakery = null;
let unsubscribeEntries = null;

// Pure Solar Hijri Algorithms
function gregorianToJalali(gy, gm, gd) {
  const g_d_m = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  let jy = (gy <= 1600) ? 0 : 979;
  gy -= (gy <= 1600) ? 621 : 1600;
  let gy2 = (gm > 2) ? (gy + 1) : gy;
  let days = (365 * gy) + parseInt((gy2 + 3) / 4) - parseInt((gy2 + 99) / 100) + parseInt((gy2 + 399) / 400) - 80 + gd + g_d_m[gm - 1];
  jy += 33 * parseInt(days / 12053);
  days %= 12053;
  jy += 4 * parseInt(days / 1461);
  days %= 1461;
  jy += parseInt((days - 1) / 365);
  if (days > 0) days = (days - 1) % 365;
  let jm = (days < 186) ? 1 + parseInt(days / 31) : 7 + parseInt((days - 186) / 30);
  let jd = 1 + ((days < 186) ? (days % 31) : ((days - 186) % 30));
  return [jy, jm, jd];
}

function getISODate(d) {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatToShamsiFull(dateObj) {
  try {
    const formatter = new Intl.DateTimeFormat('fa-IR', {
      calendar: 'persian',
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
    return formatter.format(dateObj);
  } catch (e) {
    const parts = gregorianToJalali(dateObj.getFullYear(), dateObj.getMonth() + 1, dateObj.getDate());
    return `${parts[0]}/${parts[1]}/${parts[2]}`;
  }
}

function toPersianDigits(n) {
  if (n === null || n === undefined) return '۰';
  const fa = ['۰','۱','۲','۳','۴','۵','۶','۷','۸','۹'];
  return n.toString().replace(/\d/g, d => fa[d]);
}

function formatNumber(num) {
  if (!num && num !== 0) return '۰';
  return toPersianDigits(Number(num).toLocaleString('fa-IR'));
}

// Navigation Controls
function switchAuthTab(tab) {
  const loginSection = document.getElementById('loginFormSection');
  const regSection = document.getElementById('registerFormSection');
  const tabBtnLogin = document.getElementById('tabBtnLogin');
  const tabBtnReg = document.getElementById('tabBtnRegister');
  document.getElementById('authError').innerText = '';

  if (tab === 'login') {
    loginSection.style.display = 'block';
    regSection.style.display = 'none';
    tabBtnLogin.classList.add('active');
    tabBtnReg.classList.remove('active');
  } else {
    loginSection.style.display = 'none';
    regSection.style.display = 'block';
    tabBtnLogin.classList.remove('active');
    tabBtnReg.classList.add('active');
  }
}

function switchMainTab(tabId, el) {
  document.querySelectorAll('.tab-content').forEach(tab => tab.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(btn => btn.classList.remove('active'));
  const activeTab = document.getElementById(tabId);
  if (activeTab) activeTab.classList.add('active');
  if (el) el.classList.add('active');

  if (tabId === 'tabDebt') {
    renderDebtTab();
  } else if (tabId === 'tabReport') {
    renderDailyReport();
  }
}

function changeDate(deltaDays) {
  activeDate.setDate(activeDate.getDate() + deltaDays);
  activeDateStr = getISODate(activeDate);
  updateDateDisplay();
  loadBakeryEntries();
}

function updateDateDisplay() {
  document.getElementById('currentDateDisplay').innerText = formatToShamsiFull(activeDate);
}

// Authentication & Session
window.addEventListener('DOMContentLoaded', () => {
  updateDateDisplay();
  checkPersistedSession();
});

function checkPersistedSession() {
  const cachedUser = localStorage.getItem('nanyaar_user');
  if (cachedUser) {
    try {
      currentUser = JSON.parse(cachedUser);
      currentBakeryId = currentUser.bakeryId;
      initAppInterface();
    } catch (e) {
      localStorage.removeItem('nanyaar_user');
      showAuthScreen();
    }
  } else {
    showAuthScreen();
  }
}

function showAuthScreen() {
  document.getElementById('authScreen').style.display = 'flex';
}

function hideAuthScreen() {
  document.getElementById('authScreen').style.display = 'none';
}

async function handleLogin() {
  const email = document.getElementById('loginEmail').value.trim().toLowerCase();
  const password = document.getElementById('loginPassword').value.trim();
  const errEl = document.getElementById('authError');
  errEl.innerText = '';

  if (!email || !password) {
    errEl.innerText = 'لطفاً ایمیل و رمز عبور را وارد فرمایید.';
    return;
  }

  try {
    const userDoc = await db.collection('users').doc(email).get();
    if (!userDoc.exists) {
      errEl.innerText = 'حساب کاربری یافت نشد. لطفاً ابتدا ثبت نام کنید.';
      return;
    }

    const userData = userDoc.data();
    if (userData.password !== password) {
      errEl.innerText = 'رمز عبور وارد شده نادرست است.';
      return;
    }

    currentUser = userData;
    currentBakeryId = userData.bakeryId;
    localStorage.setItem('nanyaar_user', JSON.stringify(currentUser));
    initAppInterface();
  } catch (error) {
    errEl.innerText = 'خطا در برقراری ارتباط: ' + (error.message || error);
  }
}

async function handleRegister() {
  const bakeryName = document.getElementById('regBakeryName').value.trim();
  const breadPrice = Number(document.getElementById('regBreadPrice').value) || 0;
  const initialFlour = Number(document.getElementById('regInitialFlour').value) || 0;
  const email = document.getElementById('regEmail').value.trim().toLowerCase();
  const password = document.getElementById('regPassword').value.trim();
  const errEl = document.getElementById('authError');
  errEl.innerText = '';

  if (!bakeryName || !email || !password || breadPrice <= 0) {
    errEl.innerText = 'لطفاً نام نانوایی، قیمت نان، ایمیل و رمز را کامل و صحیح وارد کنید.';
    return;
  }

  try {
    const userDocCheck = await db.collection('users').doc(email).get();
    if (userDocCheck.exists) {
      errEl.innerText = 'این ایمیل قبلاً ثبت نام شده است. لطفاً وارد شوید.';
      return;
    }

    const newBakeryRef = db.collection('bakeries').doc();
    const bakeryData = {
      name: bakeryName,
      breadPrice: breadPrice,
      initialFlour: initialFlour,
      ownerEmail: email,
      createdAt: Date.now()
    };
    await newBakeryRef.set(bakeryData);

    const userData = {
      uid: email,
      email: email,
      password: password,
      role: 'owner',
      bakeryId: newBakeryRef.id,
      bakeryName: bakeryName,
      createdAt: Date.now()
    };
    await db.collection('users').doc(email).set(userData);

    currentUser = userData;
    currentBakeryId = newBakeryRef.id;
    localStorage.setItem('nanyaar_user', JSON.stringify(currentUser));
    initAppInterface();
  } catch (error) {
    errEl.innerText = 'خطا در ثبت نانوایی: ' + (error.message || error);
  }
}

function handleLogout() {
  localStorage.removeItem('nanyaar_user');
  currentUser = null;
  currentBakeryId = null;
  if (unsubscribeBakery) unsubscribeBakery();
  if (unsubscribeEntries) unsubscribeEntries();
  location.reload();
}

function initAppInterface() {
  hideAuthScreen();
  applyRolePermissions();
  subscribeBakeryData();
}

function applyRolePermissions() {
  const isOwner = currentUser && currentUser.role === 'owner';
  document.getElementById('roleBadge').innerText = isOwner ? 'مدیر نانوایی' : 'شاگرد (نمایش)';
  document.getElementById('currentRoleText').innerText = isOwner ? 'مدیر (دسترسی کامل ثبت و ویرایش)' : 'شاگرد (فقط مشاهده)';
  document.getElementById('currentEmailText').innerText = currentUser ? currentUser.email : '-';

  document.querySelectorAll('.owner-only').forEach(el => {
    el.style.display = isOwner ? '' : 'none';
  });
}

function subscribeBakeryData() {
  if (!currentBakeryId) return;

  if (unsubscribeBakery) unsubscribeBakery();
  unsubscribeBakery = db.collection('bakeries').doc(currentBakeryId).onSnapshot(doc => {
    if (doc.exists) {
      currentBakery = doc.data();
      document.getElementById('bakeryNameBadge').innerText = currentBakery.name || 'نانوایی';
      document.getElementById('breadUnitPriceBadge').innerText = `نرخ مصوب نان: ${formatNumber(currentBakery.breadPrice)} تومان`;
      
      const settingsPriceInput = document.getElementById('settingsBreadPrice');
      if (settingsPriceInput) settingsPriceInput.value = currentBakery.breadPrice || '';

      loadBakeryEntries();
    }
  });
}

// Live Calculations on Sale Page
function updateSaleCalculations() {
  const unitPrice = (currentBakery && currentBakery.breadPrice) ? currentBakery.breadPrice : 3000;
  
  const paidBread = Number(document.getElementById('salePaidBread').value) || 0;
  const unpaidBread = Number(document.getElementById('saleUnpaidBread').value) || 0;
  const paidBags = Number(document.getElementById('salePaidBags').value) || 0;
  const unpaidBags = Number(document.getElementById('saleUnpaidBags').value) || 0;

  const totalBread = paidBread + unpaidBread;
  const totalBags = paidBags + unpaidBags;

  const paidBreadMoney = paidBread * unitPrice;
  const paidBagMoney = paidBags * NYLON_BAG_UNIT_PRICE;
  const totalPosMoney = paidBreadMoney + paidBagMoney;

  document.getElementById('previewTotalBread').innerText = `${formatNumber(totalBread)} عدد`;
  document.getElementById('previewTotalBags').innerText = `${formatNumber(totalBags)} عدد`;
  document.getElementById('previewBreadMoney').innerText = `${formatNumber(paidBreadMoney)} تومان`;
  document.getElementById('previewBagMoney').innerText = `${formatNumber(paidBagMoney)} تومان`;
  document.getElementById('previewPosTotal').innerText = `${formatNumber(totalPosMoney)} تومان`;

  const debtAlert = document.getElementById('previewDebtAlert');
  const debtText = document.getElementById('previewDebtText');

  if (unpaidBread > 0 || unpaidBags > 0) {
    let debtParts = [];
    if (unpaidBread > 0) debtParts.push(`${formatNumber(unpaidBread)} نان`);
    if (unpaidBags > 0) debtParts.push(`${formatNumber(unpaidBags)} نایلون`);
    debtAlert.style.display = 'flex';
    debtText.innerText = `${debtParts.join(' و ')} به عنوان بدهی روستا ثبت خواهد شد.`;
  } else {
    debtAlert.style.display = 'none';
  }
}

// Sale Submission (With nylon debt tracking)
async function submitSaleRecord() {
  const village = document.getElementById('saleVillage').value.trim();
  const paidBread = Number(document.getElementById('salePaidBread').value) || 0;
  const unpaidBread = Number(document.getElementById('saleUnpaidBread').value) || 0;
  const paidBags = Number(document.getElementById('salePaidBags').value) || 0;
  const unpaidBags = Number(document.getElementById('saleUnpaidBags').value) || 0;
  const unitPrice = (currentBakery && currentBakery.breadPrice) ? currentBakery.breadPrice : 3000;

  const totalBread = paidBread + unpaidBread;
  const totalBags = paidBags + unpaidBags;

  if (!village) {
    alert('لطفاً نام روستا را وارد کنید.');
    return;
  }
  if (totalBread <= 0 && totalBags <= 0) {
    alert('لطفاً تعداد نان یا نایلون را وارد کنید.');
    return;
  }

  const posMoney = (paidBread * unitPrice) + (paidBags * NYLON_BAG_UNIT_PRICE);

  try {
    const batch = db.batch();

    // 1. Delivery Record
    const saleRef = db.collection('bakeries').doc(currentBakeryId).collection('entries').doc();
    batch.set(saleRef, {
      type: 'sale',
      village: village,
      paidBread: paidBread,
      unpaidBread: unpaidBread,
      bread: totalBread,
      paidBags: paidBags,
      unpaidBags: unpaidBags,
      bags: totalBags,
      unitPrice: unitPrice,
      bagPrice: NYLON_BAG_UNIT_PRICE,
      money: posMoney,
      date: activeDateStr,
      createdAt: Date.now()
    });

    // 2. Automatic Debt Entry if any unpaid bread or nylon exists
    if (unpaidBread > 0 || unpaidBags > 0) {
      const debtRef = db.collection('bakeries').doc(currentBakeryId).collection('entries').doc();
      let noteParts = [];
      if (unpaidBread > 0) noteParts.push(`${unpaidBread} نان`);
      if (unpaidBags > 0) noteParts.push(`${unpaidBags} نایلون`);
      
      batch.set(debtRef, {
        type: 'debt',
        village: village,
        action: 'owe',
        bread: unpaidBread,
        bags: unpaidBags,
        note: `نسیه خودکار از تحویل (${noteParts.join(' + ')})`,
        relatedSaleId: saleRef.id,
        date: activeDateStr,
        createdAt: Date.now()
      });
    }

    await batch.commit();

    // Reset Form
    document.getElementById('saleVillage').value = '';
    document.getElementById('salePaidBread').value = '';
    document.getElementById('saleUnpaidBread').value = '';
    document.getElementById('salePaidBags').value = '';
    document.getElementById('saleUnpaidBags').value = '';
    updateSaleCalculations();

    alert('تحویل با موفقیت ثبت شد.');
    switchMainTab('tabHome', document.querySelector('.bottom-nav .nav-item:first-child'));
  } catch (error) {
    alert('خطا در ثبت تحویل: ' + error.message);
  }
}

// Quick Flour Actions
async function submitFlourBake() {
  const amount = parseFloat(document.getElementById('homeBakeAmount').value);
  if (!amount || amount <= 0) {
    alert('لطفاً مقدار پخت آرد را به گونی وارد کنید.');
    return;
  }

  try {
    await db.collection('bakeries').doc(currentBakeryId).collection('entries').add({
      type: 'bake',
      amount: amount,
      date: activeDateStr,
      createdAt: Date.now()
    });
    document.getElementById('homeBakeAmount').value = '';
    alert('پخت آرد با موفقیت ثبت شد.');
  } catch (e) {
    alert('خطا در ثبت پخت آرد: ' + e.message);
  }
}

async function submitFlourReceive() {
  const amount = parseFloat(document.getElementById('homeReceiveAmount').value);
  if (!amount || amount <= 0) {
    alert('لطفاً مقدار آرد دریافتی را به گونی وارد کنید.');
    return;
  }

  try {
    await db.collection('bakeries').doc(currentBakeryId).collection('entries').add({
      type: 'receive',
      amount: amount,
      date: activeDateStr,
      createdAt: Date.now()
    });
    document.getElementById('homeReceiveAmount').value = '';
    alert('ورود آرد به انبار ثبت شد.');
  } catch (e) {
    alert('خطا در ثبت ورود آرد: ' + e.message);
  }
}

// Entries Query and Live Sync
function loadBakeryEntries() {
  if (!currentBakeryId) return;

  if (unsubscribeEntries) unsubscribeEntries();
  unsubscribeEntries = db.collection('bakeries').doc(currentBakeryId).collection('entries')
    .onSnapshot(snapshot => {
      const allEntries = [];
      snapshot.forEach(doc => {
        allEntries.push({ id: doc.id, ...doc.data() });
      });

      calculateFlourInventory(allEntries);
      renderDateSpecificEntries(allEntries);
      renderDebtTab(allEntries);
      renderDailyReport(allEntries);
    });
}

function calculateFlourInventory(allEntries) {
  const initial = Number(currentBakery ? currentBakery.initialFlour : 0) || 0;
  let totalReceived = 0;
  let totalBaked = 0;

  allEntries.forEach(entry => {
    if (entry.type === 'receive') totalReceived += Number(entry.amount || 0);
    if (entry.type === 'bake') totalBaked += Number(entry.amount || 0);
  });

  const remaining = initial + totalReceived - totalBaked;
  const countEl = document.getElementById('flourStockCount');
  const alertEl = document.getElementById('flourAlertText');
  const settingsStock = document.getElementById('settingsFlourStock');

  if (countEl) countEl.innerText = formatNumber(remaining.toFixed(1));
  if (settingsStock && !settingsStock.value) settingsStock.value = remaining.toFixed(1);

  if (alertEl) {
    if (remaining < 10) {
      alertEl.innerHTML = '<span style="color: var(--danger); font-weight: 700;">⚠️ هشدار: موجودی انبار کمتر از ۱۰ گونی است!</span>';
    } else {
      alertEl.innerText = 'موجودی انبار در وضعیت مناسب قرار دارد.';
    }
  }
}

function renderDateSpecificEntries(allEntries) {
  const dayEntries = allEntries.filter(e => e.date === activeDateStr);

  let todayBread = 0;
  let todayBakedFlour = 0;
  let todayBags = 0;
  let todayIncome = 0;

  const deliveriesTable = document.getElementById('todayDeliveriesTableBody');
  const flourTable = document.getElementById('todayFlourTableBody');
  deliveriesTable.innerHTML = '';
  flourTable.innerHTML = '';

  const sales = dayEntries.filter(e => e.type === 'sale');
  const flourLogs = dayEntries.filter(e => e.type === 'bake' || e.type === 'receive');

  document.getElementById('todayDeliveriesCount').innerText = `${formatNumber(sales.length)} رکورد`;

  if (sales.length === 0) {
    deliveriesTable.innerHTML = '<tr><td colspan="6" style="text-align: center; color: var(--text-muted);">رکوردی برای این تاریخ ثبت نشده است.</td></tr>';
  } else {
    sales.forEach(sale => {
      const paidBread = Number(sale.paidBread !== undefined ? sale.paidBread : sale.bread || 0);
      const unpaidBread = Number(sale.unpaidBread || 0);
      const totalBags = Number(sale.bags || (sale.paidBags || 0) + (sale.unpaidBags || 0) || 0);
      const paidBags = Number(sale.paidBags !== undefined ? sale.paidBags : totalBags);
      const unpaidBags = Number(sale.unpaidBags || 0);

      todayBread += (paidBread + unpaidBread);
      todayBags += totalBags;
      todayIncome += Number(sale.money || 0);

      let nylonText = formatNumber(totalBags);
      if (unpaidBags > 0) {
        nylonText = `${formatNumber(paidBags)} + <span style="color:var(--danger); font-weight:700;">${formatNumber(unpaidBags)} نسیه</span>`;
      }

      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td style="font-weight: 700;">${sale.village}</td>
        <td>${formatNumber(paidBread)}</td>
        <td style="${unpaidBread > 0 ? 'color: var(--danger); font-weight: 700;' : ''}">${formatNumber(unpaidBread)}</td>
        <td>${nylonText}</td>
        <td style="color: var(--success); font-weight: 700;">${formatNumber(sale.money)}</td>
        <td class="owner-only">
          <button class="action-btn-sm btn-edit" onclick="openEditSaleModal('${sale.id}')">ویرایش</button>
          <button class="action-btn-sm btn-del" onclick="promptDeleteEntry('${sale.id}', 'تحویل روستای ${sale.village}')">حذف</button>
        </td>
      `;
      deliveriesTable.appendChild(tr);
    });
  }

  if (flourLogs.length === 0) {
    flourTable.innerHTML = '<tr><td colspan="4" style="text-align: center; color: var(--text-muted);">رکوردی برای این تاریخ ثبت نشده است.</td></tr>';
  } else {
    flourLogs.forEach(log => {
      if (log.type === 'bake') todayBakedFlour += Number(log.amount || 0);

      const isBake = log.type === 'bake';
      const badgeClass = isBake ? 'badge-warning' : 'badge-success';
      const badgeTitle = isBake ? 'پخت روزانه' : 'ورود به انبار';
      const timeStr = log.createdAt ? new Date(log.createdAt).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' }) : '-';

      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><span class="badge-pill ${badgeClass}">${badgeTitle}</span></td>
        <td style="font-weight: 700;">${formatNumber(log.amount)} گونی</td>
        <td>${timeStr}</td>
        <td class="owner-only">
          <button class="action-btn-sm btn-edit" onclick="openEditFlourModal('${log.id}')">ویرایش</button>
          <button class="action-btn-sm btn-del" onclick="promptDeleteEntry('${log.id}', '${badgeTitle} (${log.amount} گونی)')">حذف</button>
        </td>
      `;
      flourTable.appendChild(tr);
    });
  }

  document.getElementById('statTodayBread').innerText = formatNumber(todayBread);
  document.getElementById('statTodayBakedFlour').innerHTML = `${formatNumber(todayBakedFlour.toFixed(1))} <span style="font-size: 0.7rem;">گونی</span>`;
  document.getElementById('statTodayBags').innerText = formatNumber(todayBags);
  document.getElementById('statTodayIncome').innerText = `${formatNumber(todayIncome)}`;
  
  applyRolePermissions();
}

// Debt Ledger & Village Balances
function renderDebtTab(allEntries) {
  if (!allEntries) {
    if (!currentBakeryId) return;
    db.collection('bakeries').doc(currentBakeryId).collection('entries').get().then(snap => {
      const entries = [];
      snap.forEach(d => entries.push({ id: d.id, ...d.data() }));
      renderDebtTab(entries);
    });
    return;
  }

  const debtEntries = allEntries.filter(e => e.type === 'debt');
  const unitPrice = (currentBakery && currentBakery.breadPrice) ? currentBakery.breadPrice : 3000;

  // Aggregate balance per village
  const villageMap = {};

  debtEntries.forEach(entry => {
    const v = entry.village || 'سایر';
    if (!villageMap[v]) villageMap[v] = { oweBread: 0, creditBread: 0, oweBags: 0, creditBags: 0 };
    
    const breadCount = Number(entry.bread || 0);
    const bagCount = Number(entry.bags || 0);

    if (entry.action === 'owe') {
      villageMap[v].oweBread += breadCount;
      villageMap[v].oweBags += bagCount;
    } else if (entry.action === 'credit') {
      villageMap[v].creditBread += breadCount;
      villageMap[v].creditBags += bagCount;
    } else if (entry.action === 'settle') {
      villageMap[v].creditBread += breadCount;
      villageMap[v].creditBags += bagCount;
    }
  });

  const villageContainer = document.getElementById('villageDebtListContainer');
  villageContainer.innerHTML = '';

  const villageNames = Object.keys(villageMap);
  if (villageNames.length === 0) {
    villageContainer.innerHTML = '<div style="text-align: center; color: var(--text-muted); font-size: 0.82rem; padding: 10px;">هیچ بدهی ثبت نشده است.</div>';
  } else {
    villageNames.forEach(name => {
      const stat = villageMap[name];
      const netBread = stat.oweBread - stat.creditBread;
      const netBags = stat.oweBags - stat.creditBags;
      const totalTomanValue = (netBread * unitPrice) + (netBags * NYLON_BAG_UNIT_PRICE);

      const isClear = netBread <= 0 && netBags <= 0;
      const card = document.createElement('div');
      card.style.cssText = 'background: #f8fafc; border: 1px solid var(--border); border-radius: 10px; padding: 12px; margin-bottom: 8px; display: flex; justify-content: space-between; align-items: center;';
      
      card.innerHTML = `
        <div>
          <div style="font-weight: 800; font-size: 0.95rem; color: var(--text);">${name}</div>
          <div style="font-size: 0.78rem; color: var(--text-muted); margin-top: 3px;">
            نان بدهی: <b style="color: ${netBread > 0 ? 'var(--danger)' : 'var(--success)'};">${formatNumber(netBread)} عدد</b>
            ${netBags > 0 ? ` | نایلون بدهی: <b style="color: var(--danger);">${formatNumber(netBags)} عدد</b>` : ''}
          </div>
          <div style="font-size: 0.8rem; font-weight: 700; color: ${isClear ? 'var(--success)' : 'var(--danger)'}; margin-top: 2px;">
            ${isClear ? '✓ تسویه کامل' : `معادل کل: ${formatNumber(totalTomanValue)} تومان`}
          </div>
        </div>
        <div class="owner-only">
          ${!isClear ? `<button class="btn btn-primary" style="padding: 6px 10px; font-size: 0.75rem; width: auto;" onclick="settleVillageDebt('${name}', ${netBread}, ${netBags})">تسویه کل</button>` : ''}
        </div>
      `;
      villageContainer.appendChild(card);
    });
  }

  // Debt History Log Table
  const historyTable = document.getElementById('debtHistoryList');
  historyTable.innerHTML = '';
  if (debtEntries.length === 0) {
    historyTable.innerHTML = '<tr><td colspan="7" style="text-align: center; color: var(--text-muted);">هیچ ردیفی ثبت نشده است.</td></tr>';
  } else {
    // Sort descending by creation date
    debtEntries.sort((a,b) => (b.createdAt || 0) - (a.createdAt || 0)).forEach(entry => {
      let actionBadge = '';
      if (entry.action === 'owe') actionBadge = '<span class="badge-pill badge-danger">نسیه / بدهی</span>';
      else if (entry.action === 'credit') actionBadge = '<span class="badge-pill badge-success">پرداخت / کسر</span>';
      else actionBadge = '<span class="badge-pill badge-info">تسویه</span>';

      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${entry.date || '-'}</td>
        <td style="font-weight: 700;">${entry.village}</td>
        <td>${actionBadge}</td>
        <td style="font-weight: 700;">${formatNumber(entry.bread || 0)}</td>
        <td style="font-weight: 700;">${formatNumber(entry.bags || 0)}</td>
        <td style="font-size: 0.75rem; color: var(--text-muted);">${entry.note || '-'}</td>
        <td class="owner-only">
          <button class="action-btn-sm btn-edit" onclick="openEditDebtModal('${entry.id}')">ویرایش</button>
          <button class="action-btn-sm btn-del" onclick="promptDeleteEntry('${entry.id}', 'بدهی ${entry.village}')">حذف</button>
        </td>
      `;
      historyTable.appendChild(tr);
    });
  }

  applyRolePermissions();
}

async function submitManualDebt() {
  const village = document.getElementById('debtVillage').value.trim();
  const action = document.getElementById('debtAction').value;
  const bread = Number(document.getElementById('debtBread').value) || 0;
  const bags = Number(document.getElementById('debtBags').value) || 0;
  const note = document.getElementById('debtNote').value.trim();

  if (!village) {
    alert('لطفاً نام روستا را وارد کنید.');
    return;
  }
  if (bread <= 0 && bags <= 0) {
    alert('لطفاً تعداد نان یا نایلون را وارد کنید.');
    return;
  }

  try {
    await db.collection('bakeries').doc(currentBakeryId).collection('entries').add({
      type: 'debt',
      village: village,
      action: action,
      bread: bread,
      bags: bags,
      note: note || (action === 'owe' ? 'ثبت نسیه دستی' : 'پرداخت و کاهش بدهی'),
      date: activeDateStr,
      createdAt: Date.now()
    });

    document.getElementById('debtVillage').value = '';
    document.getElementById('debtBread').value = '';
    document.getElementById('debtBags').value = '';
    document.getElementById('debtNote').value = '';
    alert('عملیات با موفقیت در دفتر بدهی ثبت شد.');
  } catch (e) {
    alert('خطا در ثبت دفتر بدهی: ' + e.message);
  }
}

async function settleVillageDebt(villageName, netBread, netBags) {
  if (!confirm(`آیا از تسویه کامل حساب روستای ${villageName} (شامل ${netBread} نان و ${netBags} نایلون) مطمئن هستید؟`)) {
    return;
  }

  try {
    await db.collection('bakeries').doc(currentBakeryId).collection('entries').add({
      type: 'debt',
      village: villageName,
      action: 'settle',
      bread: netBread,
      bags: netBags,
      note: 'تسویه حساب کامل کلیه بدهی‌های نان و نایلون',
      date: activeDateStr,
      createdAt: Date.now()
    });
    alert(`حساب روستای ${villageName} با موفقیت تسویه شد.`);
  } catch (e) {
    alert('خطا در تسویه حساب: ' + e.message);
  }
}

// Reports & Messaging Share
function renderDailyReport(allEntries) {
  if (!allEntries) return;

  const dayEntries = allEntries.filter(e => e.date === activeDateStr);
  const sales = dayEntries.filter(e => e.type === 'sale');
  const flourBakes = dayEntries.filter(e => e.type === 'bake');

  let totalBread = 0;
  let totalBags = 0;
  let totalMoney = 0;
  let totalBakedFlour = 0;

  sales.forEach(s => {
    totalBread += Number(s.bread || 0);
    totalBags += Number(s.bags || (s.paidBags || 0) + (s.unpaidBags || 0) || 0);
    totalMoney += Number(s.money || 0);
  });

  flourBakes.forEach(f => {
    totalBakedFlour += Number(f.amount || 0);
  });

  const efficiency = totalBakedFlour > 0 ? (totalBread / totalBakedFlour).toFixed(0) : 0;

  document.getElementById('reportEfficiency').innerHTML = `${formatNumber(efficiency)} <span style="font-size:0.7rem;">نان/گونی</span>`;
  document.getElementById('reportTotalMoney').innerText = `${formatNumber(totalMoney)} تومان`;
  document.getElementById('reportTotalBread').innerText = `${formatNumber(totalBread)} عدد`;
  document.getElementById('reportTotalBags').innerText = `${formatNumber(totalBags)} عدد`;

  // Prepare Persian Share Text
  const bakeryTitle = currentBakery ? currentBakery.name : 'نانوایی';
  const shamsiDate = formatToShamsiFull(activeDate);

  let reportText = `📊 *گزارش کارکرد روزانه ${bakeryTitle}*\n`;
  reportText += `📅 *تاریخ:* ${shamsiDate}\n`;
  reportText += `🌾 *آرد پخت‌شده:* ${formatNumber(totalBakedFlour.toFixed(1))} گونی\n`;
  reportText += `🥖 *کل نان تولیدی/توزیعی:* ${formatNumber(totalBread)} عدد\n`;
  reportText += `🛍️ *کیسه نایلون مصرفی:* ${formatNumber(totalBags)} عدد\n`;
  reportText += `⚡ *بهره‌وری:* ${formatNumber(efficiency)} نان به ازای هر گونی\n`;
  reportText += `💳 *مجموع واریزی کارت‌خوان:* ${formatNumber(totalMoney)} تومان\n\n`;
  reportText += `📍 *تفکیک تحویل روستاها:*\n`;

  if (sales.length === 0) {
    reportText += `هیچ تحویلی در این روز ثبت نشده است.\n`;
  } else {
    sales.forEach((s, idx) => {
      reportText += `${idx + 1}. *${s.village}:* ${formatNumber(s.bread)} نان | ${formatNumber(s.bags || 0)} نایلون | ${formatNumber(s.money)} ت\n`;
    });
  }

  reportText += `\n_ثبت شده توسط سامانه نان‌یار_`;
  document.getElementById('reportShareText').value = reportText;
}

function shareDailyReport() {
  const text = document.getElementById('reportShareText').value;
  if (!text) return;

  if (navigator.share) {
    navigator.share({
      title: 'گزارش روزانه نانوایی',
      text: text
    }).catch(() => {});
  } else {
    navigator.clipboard.writeText(text);
    alert('متن گزارش در حافظه کپی شد! می‌توانید آن را در روبیکا، ایتا یا واتساپ الصاق (Paste) نمایید.');
  }
}

// Modals: Edit & Delete Handlers
function closeModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) modal.style.display = 'none';
}

function openModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) modal.style.display = 'flex';
}

// Edit Sale Modal
async function openEditSaleModal(saleId) {
  try {
    const doc = await db.collection('bakeries').doc(currentBakeryId).collection('entries').doc(saleId).get();
    if (!doc.exists) return;
    const data = doc.data();

    document.getElementById('editSaleId').value = saleId;
    document.getElementById('editSaleVillage').value = data.village || '';
    document.getElementById('editSalePaidBread').value = data.paidBread !== undefined ? data.paidBread : data.bread || 0;
    document.getElementById('editSaleUnpaidBread').value = data.unpaidBread || 0;
    document.getElementById('editSalePaidBags').value = data.paidBags !== undefined ? data.paidBags : data.bags || 0;
    document.getElementById('editSaleUnpaidBags').value = data.unpaidBags || 0;

    updateEditSaleCalculations();
    openModal('editSaleModal');
  } catch (e) {
    alert('خطا در بارگذاری اطلاعات تحویل: ' + e.message);
  }
}

function updateEditSaleCalculations() {
  const unitPrice = (currentBakery && currentBakery.breadPrice) ? currentBakery.breadPrice : 3000;
  const paidBread = Number(document.getElementById('editSalePaidBread').value) || 0;
  const paidBags = Number(document.getElementById('editSalePaidBags').value) || 0;
  const total = (paidBread * unitPrice) + (paidBags * NYLON_BAG_UNIT_PRICE);
  document.getElementById('editSaleCalculatedMoney').innerText = `${formatNumber(total)} تومان`;
}

async function submitEditSale() {
  const saleId = document.getElementById('editSaleId').value;
  const village = document.getElementById('editSaleVillage').value.trim();
  const paidBread = Number(document.getElementById('editSalePaidBread').value) || 0;
  const unpaidBread = Number(document.getElementById('editSaleUnpaidBread').value) || 0;
  const paidBags = Number(document.getElementById('editSalePaidBags').value) || 0;
  const unpaidBags = Number(document.getElementById('editSaleUnpaidBags').value) || 0;
  const unitPrice = (currentBakery && currentBakery.breadPrice) ? currentBakery.breadPrice : 3000;

  if (!village) {
    alert('نام روستا نمی‌تواند خالی باشد.');
    return;
  }

  const totalBread = paidBread + unpaidBread;
  const totalBags = paidBags + unpaidBags;
  const posMoney = (paidBread * unitPrice) + (paidBags * NYLON_BAG_UNIT_PRICE);

  try {
    await db.collection('bakeries').doc(currentBakeryId).collection('entries').doc(saleId).update({
      village: village,
      paidBread: paidBread,
      unpaidBread: unpaidBread,
      bread: totalBread,
      paidBags: paidBags,
      unpaidBags: unpaidBags,
      bags: totalBags,
      money: posMoney,
      updatedAt: Date.now()
    });

    closeModal('editSaleModal');
    alert('تغییرات تحویل نان با موفقیت ذخیره شد.');
  } catch (e) {
    alert('خطا در ذخیره ویرایش: ' + e.message);
  }
}

// Edit Flour Modal
async function openEditFlourModal(flourId) {
  try {
    const doc = await db.collection('bakeries').doc(currentBakeryId).collection('entries').doc(flourId).get();
    if (!doc.exists) return;
    const data = doc.data();

    document.getElementById('editFlourId').value = flourId;
    document.getElementById('editFlourTypeDisplay').value = data.type === 'bake' ? 'پخت آرد (مصرفی)' : 'ورود آرد به انبار';
    document.getElementById('editFlourAmount').value = data.amount || '';

    openModal('editFlourModal');
  } catch (e) {
    alert('خطا در بارگذاری آرد: ' + e.message);
  }
}

async function submitEditFlour() {
  const flourId = document.getElementById('editFlourId').value;
  const amount = parseFloat(document.getElementById('editFlourAmount').value);

  if (!amount || amount <= 0) {
    alert('لطفاً مقدار معتبر گونی آرد را وارد کنید.');
    return;
  }

  try {
    await db.collection('bakeries').doc(currentBakeryId).collection('entries').doc(flourId).update({
      amount: amount,
      updatedAt: Date.now()
    });
    closeModal('editFlourModal');
    alert('تغییرات آرد با موفقیت ذخیره شد.');
  } catch (e) {
    alert('خطا در ویرایش آرد: ' + e.message);
  }
}

// Edit Debt Modal
async function openEditDebtModal(debtId) {
  try {
    const doc = await db.collection('bakeries').doc(currentBakeryId).collection('entries').doc(debtId).get();
    if (!doc.exists) return;
    const data = doc.data();

    document.getElementById('editDebtId').value = debtId;
    document.getElementById('editDebtVillage').value = data.village || '';
    document.getElementById('editDebtBread').value = data.bread || 0;
    document.getElementById('editDebtBags').value = data.bags || 0;
    document.getElementById('editDebtAction').value = data.action || 'owe';
    document.getElementById('editDebtNote').value = data.note || '';

    openModal('editDebtModal');
  } catch (e) {
    alert('خطا در بارگذاری دفتر بدهی: ' + e.message);
  }
}

async function submitEditDebt() {
  const debtId = document.getElementById('editDebtId').value;
  const village = document.getElementById('editDebtVillage').value.trim();
  const bread = Number(document.getElementById('editDebtBread').value) || 0;
  const bags = Number(document.getElementById('editDebtBags').value) || 0;
  const action = document.getElementById('editDebtAction').value;
  const note = document.getElementById('editDebtNote').value.trim();

  if (!village) {
    alert('نام روستا نمی‌تواند خالی باشد.');
    return;
  }

  try {
    await db.collection('bakeries').doc(currentBakeryId).collection('entries').doc(debtId).update({
      village: village,
      bread: bread,
      bags: bags,
      action: action,
      note: note,
      updatedAt: Date.now()
    });

    closeModal('editDebtModal');
    alert('ردیف دفتر بدهی با موفقیت ویرایش شد.');
  } catch (e) {
    alert('خطا در ویرایش ردیف بدهی: ' + e.message);
  }
}

// Custom Delete Dialog
function promptDeleteEntry(entryId, entryDesc) {
  document.getElementById('confirmDeleteMessage').innerText = `آیا از حذف «${entryDesc}» اطمینان دارید؟`;
  const confirmBtn = document.getElementById('confirmDeleteConfirmBtn');
  
  // Clone button to strip old listeners
  const newBtn = confirmBtn.cloneNode(true);
  confirmBtn.parentNode.replaceChild(newBtn, confirmBtn);

  newBtn.addEventListener('click', async () => {
    try {
      await db.collection('bakeries').doc(currentBakeryId).collection('entries').doc(entryId).delete();
      closeModal('confirmDeleteModal');
    } catch (e) {
      alert('خطا در حذف رکورد: ' + e.message);
    }
  });

  openModal('confirmDeleteModal');
}

// Settings & Assistant Management
async function updateBakerySettings() {
  const breadPrice = Number(document.getElementById('settingsBreadPrice').value);
  const flourStock = parseFloat(document.getElementById('settingsFlourStock').value);

  if (!breadPrice || breadPrice <= 0) {
    alert('قیمت نان را به صورت عددی معتبر وارد کنید.');
    return;
  }

  try {
    await db.collection('bakeries').doc(currentBakeryId).update({
      breadPrice: breadPrice,
      initialFlour: flourStock,
      updatedAt: Date.now()
    });
    alert('تنظیمات نانوایی با موفقیت ذخیره گردید.');
  } catch (e) {
    alert('خطا در ذخیره تنظیمات: ' + e.message);
  }
}

async function createAssistantAccount() {
  const email = document.getElementById('assistantEmail').value.trim().toLowerCase();
  const password = document.getElementById('assistantPassword').value.trim();

  if (!email || !password || password.length < 4) {
    alert('لطفاً ایمیل و رمز عبور معتبر (حداقل ۴ نویسه) برای شاگرد وارد کنید.');
    return;
  }

  try {
    const userDocCheck = await db.collection('users').doc(email).get();
    if (userDocCheck.exists) {
      alert('این نام کاربری / ایمیل قبلاً تعریف شده است.');
      return;
    }

    await db.collection('users').doc(email).set({
      uid: email,
      email: email,
      password: password,
      role: 'viewer', // Assistant view-only access
      bakeryId: currentBakeryId,
      bakeryName: currentBakery ? currentBakery.name : 'نانوایی',
      createdAt: Date.now()
    });

    document.getElementById('assistantEmail').value = '';
    document.getElementById('assistantPassword').value = '';
    alert(`حساب کاربری شاگرد (${email}) با دسترسی فقط‌مشاهده با موفقیت ایجاد شد.`);
  } catch (e) {
    alert('خطا در ساخت حساب شاگرد: ' + e.message);
  }
}
