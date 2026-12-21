/**
 * Nanyaar (نان‌یار) - Bakery Management Application
 * Pure Solar Hijri (شمسی) Date Handling & History Breakdown
 */

// Initialize Firebase
if (!firebase.apps.length) {
  firebase.initializeApp(firebaseConfig);
}
const auth = firebase.auth();
const db = firebase.firestore();

// Enable offline persistence
db.enablePersistence({ synchronizeTabs: true }).catch((err) => {
  console.warn("Firestore Persistence warning:", err.code);
});

// App State
let currentUser = null;
let userProfile = null;
let currentBakery = null;
let entriesUnsubscribe = null;
let bakeryUnsubscribe = null;
let allEntries = [];
let deleteTargetId = null;

// Currently selected Solar Hijri date string (internal YYYY-MM-DD format)
let selectedDateStr = getTodayDateStr();

// --- 100% PURE SOLAR HIJRI DATE HELPERS ---

function getTodayDateStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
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

// Full Persian text: مثلاً "دوشنبه ۶ اسفند ۱۴۰۳"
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

// Numerical Persian date: مثلاً "۱۴۰۳/۱۲/۰۶"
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

// Convert numbers to Persian digits
function toPersianDigits(num) {
  if (num === null || num === undefined) return '۰';
  return num.toLocaleString('fa-IR');
}

// --- NETWORK STATUS MONITOR ---
window.addEventListener('online', updateNetworkStatus);
window.addEventListener('offline', updateNetworkStatus);

function updateNetworkStatus() {
  const syncDot = document.getElementById('syncDot');
  const syncText = document.getElementById('syncText');
  if (!syncDot || !syncText) return;

  if (navigator.onLine) {
    syncDot.classList.remove('offline');
    syncText.textContent = 'همگام با سرور ابری';
  } else {
    syncDot.classList.add('offline');
    syncText.textContent = 'حالت آفلاین (ذخیره در حافظه گوشی)';
  }
}

// --- AUTHENTICATION & INITIALIZATION ---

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
  updateNetworkStatus();
});

async function loadUserData(uid) {
  try {
    const userDoc = await db.collection('users').doc(uid).get();
    if (!userDoc.exists) {
      alert('اطلاعات کاربری یافت نشد.');
      auth.signOut();
      return;
    }

    userProfile = userDoc.data();
    listenToBakery(userProfile.bakeryId);
    listenToEntries(userProfile.bakeryId);
    showDashboardScreen();
  } catch (error) {
    console.error('Error loading profile:', error);
  }
}

function showAuthScreen() {
  document.getElementById('authScreen').style.display = 'block';
  document.getElementById('dashboardScreen').style.display = 'none';
  document.getElementById('userHeaderActions').style.display = 'none';
  document.getElementById('bakeryNameHeader').textContent = 'مدیریت نانوایی و توزیع روستاها';
}

function showDashboardScreen() {
  document.getElementById('authScreen').style.display = 'none';
  document.getElementById('dashboardScreen').style.display = 'block';
  document.getElementById('userHeaderActions').style.display = 'flex';

  const isOwner = userProfile && userProfile.role === 'owner';
  const roleBadge = document.getElementById('userRoleBadge');
  roleBadge.textContent = isOwner ? 'مالک نانوایی (مدیر)' : 'شاگرد (مشاهده آمار)';

  // Toggle owner-only cards
  document.querySelectorAll('.owner-only-feature').forEach(el => {
    el.style.display = isOwner ? 'block' : 'none';
  });

  updateDateNavigatorUI();
  calculateSalePreview();
}

// --- REAL-TIME LISTENERS ---

function listenToBakery(bakeryId) {
  if (bakeryUnsubscribe) bakeryUnsubscribe();
  bakeryUnsubscribe = db.collection('bakeries').doc(bakeryId).onSnapshot((doc) => {
    if (doc.exists) {
      currentBakery = { id: doc.id, ...doc.data() };
      document.getElementById('bakeryNameHeader').textContent = currentBakery.name || 'نان‌یار';
      updateDashboardStats();
    }
  });
}

function listenToEntries(bakeryId) {
  if (entriesUnsubscribe) entriesUnsubscribe();
  entriesUnsubscribe = db.collection('bakeries').doc(bakeryId).collection('entries')
    .orderBy('createdAt', 'desc')
    .onSnapshot((snapshot) => {
      allEntries = [];
      snapshot.forEach(doc => {
        allEntries.push({ id: doc.id, ...doc.data() });
      });
      populateHistoryDropdown();
      updateDashboardStats();
    });
}

// --- DATE NAVIGATION & SHAMSI SELECTION ---

function stepDate(offset) {
  selectedDateStr = shiftDateStr(selectedDateStr, offset);
  updateDateNavigatorUI();
  updateDashboardStats();
}

function jumpToToday() {
  selectedDateStr = getTodayDateStr();
  updateDateNavigatorUI();
  updateDashboardStats();
}

function onHistoryDateSelect(dateStr) {
  if (!dateStr) return;
  selectedDateStr = dateStr;
  updateDateNavigatorUI();
  updateDashboardStats();
}

function updateDateNavigatorUI() {
  const isToday = (selectedDateStr === getTodayDateStr());
  const fullShamsi = formatToShamsiFull(selectedDateStr);
  const shortShamsi = formatToShamsiShort(selectedDateStr);

  document.getElementById('currentShamsiTitle').textContent = isToday ? `امروز (${fullShamsi})` : fullShamsi;
  document.getElementById('currentShamsiSubtitle').textContent = `تاریخ شمسی: ${shortShamsi}`;

  const select = document.getElementById('historyShamsiSelect');
  if (select) {
    select.value = selectedDateStr;
  }
}

function populateHistoryDropdown() {
  const select = document.getElementById('historyShamsiSelect');
  if (!select) return;

  const dateCounts = {};
  allEntries.forEach(e => {
    const d = e.date || getTodayDateStr();
    dateCounts[d] = (dateCounts[d] || 0) + 1;
  });

  const uniqueDates = Object.keys(dateCounts).sort().reverse();
  const todayStr = getTodayDateStr();
  if (!uniqueDates.includes(todayStr)) {
    uniqueDates.unshift(todayStr);
  }

  select.innerHTML = '';
  uniqueDates.forEach(date => {
    const opt = document.createElement('option');
    opt.value = date;
    const isToday = (date === todayStr);
    const count = dateCounts[date] || 0;
    const countText = count > 0 ? ` (${toPersianDigits(count)} ثبت)` : '';
    opt.textContent = `${formatToShamsiShort(date)} - ${formatToShamsiFull(date)}${isToday ? ' [امروز]' : ''}${countText}`;
    select.appendChild(opt);
  });

  select.value = selectedDateStr;
}

// --- STATS CALCULATION & DAILY RENDERING ---

function updateDashboardStats() {
  // 1. Overall Inventory Calculation
  let totalReceived = 0;
  let totalBaked = 0;

  allEntries.forEach(entry => {
    if (entry.type === 'receive') {
      totalReceived += Number(entry.amount || 0);
    } else if (entry.type === 'bake') {
      totalBaked += Number(entry.amount || 0);
    }
  });

  const initialStock = (currentBakery && currentBakery.initialFlour) ? Number(currentBakery.initialFlour) : 0;
  const remainingStock = (initialStock + totalReceived) - totalBaked;
  
  const remainingEl = document.getElementById('statRemainingFlour');
  if (remainingEl) remainingEl.textContent = toPersianDigits(Math.round(remainingStock * 10) / 10);

  const alertBadge = document.getElementById('flourAlertBadge');
  if (alertBadge) {
    alertBadge.style.display = remainingStock <= 10 ? 'inline-block' : 'none';
  }

  // 2. Specific Selected Solar Hijri Day Breakdown
  let dayFlour = 0;
  let dayBread = 0;
  let dayBags = 0;
  let dayRevenue = 0;
  const dayVillageEntries = [];

  allEntries.forEach(entry => {
    const entryDate = entry.date || getTodayDateStr();
    if (entryDate === selectedDateStr) {
      if (entry.type === 'bake') {
        dayFlour += Number(entry.amount || 0);
      } else if (entry.type === 'sale') {
        dayBread += Number(entry.bread || 0);
        dayBags += Number(entry.bags || 0);
        dayRevenue += Number(entry.money || 0);
        dayVillageEntries.push(entry);
      }
    }
  });

  document.getElementById('dayFlourBaked').innerHTML = `${toPersianDigits(Math.round(dayFlour * 10) / 10)} <span class="stat-unit">گونی</span>`;
  document.getElementById('dayBreadTotal').innerHTML = `${toPersianDigits(dayBread)} <span class="stat-unit">عدد</span>`;
  document.getElementById('dayBagsTotal').innerHTML = `${toPersianDigits(dayBags)} <span class="stat-unit">عدد</span>`;
  
  // Yield Efficiency Calculation (نان به ازای هر گونی)
  const yieldRate = dayFlour > 0 ? Math.round(dayBread / dayFlour) : 0;
  document.getElementById('dayYieldRate').innerHTML = `${toPersianDigits(yieldRate)} <span class="stat-unit">نان/گونی</span>`;

  document.getElementById('dayTotalRevenue').textContent = `${toPersianDigits(dayRevenue)} تومان`;
  document.getElementById('dailyVillageCountBadge').textContent = `${toPersianDigits(dayVillageEntries.length)} روستا`;

  renderDailyVillagesList(dayVillageEntries);
}

function renderDailyVillagesList(entries) {
  const container = document.getElementById('dailyVillageRecordsContainer');
  if (!container) return;

  if (entries.length === 0) {
    container.innerHTML = `<div class="empty-state">هیچ تحویلی در تاریخ ${formatToShamsiShort(selectedDateStr)} ثبت نشده است.</div>`;
    return;
  }

  const isOwner = userProfile && userProfile.role === 'owner';
  let html = '';

  entries.forEach(item => {
    const breadMoney = (item.bread || 0) * (item.unitPrice || (currentBakery ? currentBakery.breadPrice : 0));
    const bagMoney = (item.bags || 0) * (item.bagPrice || 5000);

    html += `
      <div class="village-item">
        <div class="village-item-header">
          <div class="village-title">🏡 ${item.village}</div>
          <span class="badge-chip price">جمع واریزی: ${toPersianDigits(item.money || 0)} تومان</span>
        </div>

        <div class="village-badges">
          <span class="badge-chip">🥖 ${toPersianDigits(item.bread || 0)} عدد نان (${toPersianDigits(breadMoney)} ت)</span>
          <span class="badge-chip nylon">🛍️ ${toPersianDigits(item.bags || 0)} کیسه نایلون (${toPersianDigits(bagMoney)} ت)</span>
        </div>

        ${isOwner ? `
          <div class="village-actions">
            <button class="btn-action-small btn-edit" onclick="editVillageEntry('${item.id}', '${item.village}', ${item.bread || 0}, ${item.bags || 0})">✏️ ویرایش</button>
            <button class="btn-action-small btn-delete" onclick="promptDeleteRecord('${item.id}', '${item.village}')">🗑️ حذف</button>
          </div>
        ` : ''}
      </div>
    `;
  });

  container.innerHTML = html;
}

// --- FORM CALCULATIONS & ACTIONS ---

function calculateSalePreview() {
  const breadCount = Number(document.getElementById('breadCountInput')?.value || 0);
  const bagCount = Number(document.getElementById('bagCountInput')?.value || 0);
  const breadUnitPrice = currentBakery ? Number(currentBakery.breadPrice || 0) : 0;
  const bagUnitPrice = 5000;

  const breadMoney = breadCount * breadUnitPrice;
  const bagMoney = bagCount * bagUnitPrice;
  const totalMoney = breadMoney + bagMoney;

  document.getElementById('previewBreadUnitPrice').textContent = `${toPersianDigits(breadUnitPrice)} تومان`;
  document.getElementById('previewBreadMoney').textContent = `${toPersianDigits(breadMoney)} تومان`;
  document.getElementById('previewBagMoney').textContent = `${toPersianDigits(bagMoney)} تومان`;
  document.getElementById('previewTotalMoney').textContent = `${toPersianDigits(totalMoney)} تومان`;
}

async function handleRecordSale(e) {
  e.preventDefault();
  if (!currentUser || !userProfile || userProfile.role !== 'owner') return;

  const village = document.getElementById('villageNameInput').value.trim();
  const bread = Number(document.getElementById('breadCountInput').value);
  const bags = Number(document.getElementById('bagCountInput').value || 0);
  const unitPrice = currentBakery ? Number(currentBakery.breadPrice || 0) : 0;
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
    calculateSalePreview();
  } catch (err) {
    alert('خطا در ثبت اطلاعات: ' + err.message);
  } finally {
    btn.disabled = false;
  }
}

async function handleBakeFlour(e) {
  e.preventDefault();
  if (!currentUser || !userProfile || userProfile.role !== 'owner') return;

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
    alert('خطا در ثبت پخت: ' + err.message);
  }
}

async function handleReceiveFlour(e) {
  e.preventDefault();
  if (!currentUser || !userProfile || userProfile.role !== 'owner') return;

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
    alert('خطا در ثبت ورود آرد: ' + err.message);
  }
}

// --- EDIT & DELETE MODAL SYSTEM ---

function promptDeleteRecord(id, villageName) {
  deleteTargetId = id;
  const modal = document.getElementById('deleteModalOverlay');
  document.getElementById('deleteModalBody').textContent = `آیا مطمئن هستید که می‌خواهید رکورد روستای «${villageName}» حذف شود؟`;
  modal.classList.add('active');
}

function closeDeleteModal() {
  deleteTargetId = null;
  document.getElementById('deleteModalOverlay').classList.remove('active');
}

async function confirmDeleteRecord() {
  if (!deleteTargetId || !userProfile) return;
  try {
    await db.collection('bakeries').doc(userProfile.bakeryId).collection('entries').doc(deleteTargetId).delete();
  } catch (err) {
    alert('خطا در حذف رکورد: ' + err.message);
  } finally {
    closeDeleteModal();
  }
}

function editVillageEntry(id, oldVillage, oldBread, oldBags) {
  const newVillage = prompt('نام جدید روستا:', oldVillage);
  if (newVillage === null) return;
  
  const newBreadStr = prompt('تعداد نان جدید:', oldBread);
  if (newBreadStr === null) return;
  const newBread = Number(newBreadStr);

  const newBagsStr = prompt('تعداد نایلون جدید:', oldBags);
  if (newBagsStr === null) return;
  const newBags = Number(newBagsStr);

  const unitPrice = currentBakery ? Number(currentBakery.breadPrice || 0) : 0;
  const totalMoney = (newBread * unitPrice) + (newBags * 5000);

  db.collection('bakeries').doc(userProfile.bakeryId).collection('entries').doc(id).update({
    village: newVillage.trim(),
    bread: newBread,
    bags: newBags,
    money: totalMoney,
    updatedAt: Date.now()
  }).catch(err => alert('خطا در ویرایش: ' + err.message));
}

// --- SHARE REPORT FORMATTED IN SHAMSI ---

function shareDailyReportToSocial() {
  const isToday = (selectedDateStr === getTodayDateStr());
  const shamsiDate = formatToShamsiFull(selectedDateStr);
  const shortDate = formatToShamsiShort(selectedDateStr);

  let flourBaked = 0;
  let breadTotal = 0;
  let bagsTotal = 0;
  let totalRevenue = 0;
  const villageLines = [];

  allEntries.forEach(item => {
    if ((item.date || getTodayDateStr()) === selectedDateStr) {
      if (item.type === 'bake') flourBaked += Number(item.amount || 0);
      if (item.type === 'sale') {
        breadTotal += Number(item.bread || 0);
        bagsTotal += Number(item.bags || 0);
        totalRevenue += Number(item.money || 0);
        villageLines.push(`▫️ ${item.village}: ${toPersianDigits(item.bread)} نان | ${toPersianDigits(item.bags)} کیسه | ${toPersianDigits(item.money)} ت`);
      }
    }
  });

  const yieldRate = flourBaked > 0 ? Math.round(breadTotal / flourBaked) : 0;

  const reportText = 
`🌾 *گزارش کارکرد نانوایی ${currentBakery ? currentBakery.name : ''}*
📅 *تاریخ:* ${shamsiDate} (${shortDate})

🥖 کل نان پخته و توزیع شده: ${toPersianDigits(breadTotal)} عدد
📦 آرد مصرف شده: ${toPersianDigits(flourBaked)} گونی
📊 راندمان پخت: ${toPersianDigits(yieldRate)} نان در هر گونی
🛍️ کیسه نایلون مصرفی: ${toPersianDigits(bagsTotal)} عدد
💰 *مجموع کل واریزی و فروش:* ${toPersianDigits(totalRevenue)} تومان

📋 *ریز توزیع روستاها:*
${villageLines.length > 0 ? villageLines.join('\n') : 'موردی ثبت نشده است.'}

📱 ثبت شده در سامانه هوشمند نان‌یار`;

  if (navigator.share) {
    navigator.share({
      title: `گزارش نانوایی - ${shortDate}`,
      text: reportText
    }).catch(() => {});
  } else {
    navigator.clipboard.writeText(reportText).then(() => {
      alert('گزارش شمسی با موفقیت کپی شد! می‌توانید آن را در ایتا، روبیکا یا واتساپ جای‌گذاری (Paste) کنید.');
    });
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
    btn.textContent = 'ورود به سامانه';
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
  btn.textContent = 'در حال ایجاد نانوایی...';

  try {
    const cred = await auth.createUserWithEmailAndPassword(email, pass);
    const uid = cred.user.uid;

    const bakeryRef = await db.collection('bakeries').add({
      name: bakeryName,
      breadPrice: breadPrice,
      initialFlour: initialFlour,
      ownerUid: uid,
      createdAt: Date.now()
    });

    await db.collection('users').doc(uid).set({
      email: email,
      role: 'owner',
      bakeryId: bakeryRef.id,
      bakeryName: bakeryName,
      createdAt: Date.now()
    });

    userProfile = {
      email,
      role: 'owner',
      bakeryId: bakeryRef.id,
      bakeryName
    };

    listenToBakery(bakeryRef.id);
    listenToEntries(bakeryRef.id);
    showDashboardScreen();
  } catch (err) {
    alert('خطا در ثبت نانوایی: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'ایجاد حساب و شروع';
  }
}

async function handleCreateWorker(e) {
  e.preventDefault();
  if (!userProfile || userProfile.role !== 'owner') return;

  const email = document.getElementById('workerEmailInput').value.trim();
  const pass = document.getElementById('workerPasswordInput').value;
  const btn = document.getElementById('btnCreateWorker');

  btn.disabled = true;
  btn.textContent = 'در حال ساخت حساب شاگرد...';

  try {
    // Secondary Firebase App instance to create worker without logging out the owner
    const secondaryApp = firebase.initializeApp(firebaseConfig, 'SecondaryWorkerApp');
    const workerCred = await secondaryApp.auth().createUserWithEmailAndPassword(email, pass);

    await db.collection('users').doc(workerCred.user.uid).set({
      email: email,
      role: 'viewer',
      bakeryId: userProfile.bakeryId,
      bakeryName: userProfile.bakeryName,
      createdAt: Date.now()
    });

    await secondaryApp.auth().signOut();
    secondaryApp.delete();

    alert(`حساب کاربری شاگرد با موفقیت ساخته شد!\nشاگرد می‌تواند با ایمیل ${email} در گوشی خود وارد شود و فقط آمار را مشاهده کند.`);
    document.getElementById('workerEmailInput').value = '';
    document.getElementById('workerPasswordInput').value = '';
  } catch (err) {
    alert('خطا در ایجاد حساب شاگرد: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'ایجاد حساب برای شاگرد';
  }
}

function logoutUser() {
  if (confirm('آیا از حساب خود خارج می‌شوید؟')) {
    auth.signOut();
  }
}
