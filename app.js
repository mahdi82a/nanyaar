// ==========================================
// نان‌یار (Nanyaar) - مدیریت هوشمند نانوایی
// ==========================================

let currentUser = null;
let userData = null;
let activeTab = 'summary';
let currentReportType = 'today';
let entriesListener = null;
let allEntries = [];
let pendingDeleteId = null;

let defaultBreadPrice = parseInt(localStorage.getItem('nanyaar_bread_price'), 10) || 3000;

function translateFirebaseError(error) {
  const code = error.code || '';
  if (code.includes('operation-not-allowed')) {
    return 'گزینه Email/Password در فایربیس فعال نیست.';
  }
  if (code.includes('email-already-in-use')) {
    return 'این ایمیل قبلاً ثبت شده است. لطفاً وارد شوید.';
  }
  if (code.includes('invalid-email')) {
    return 'فرمت ایمیل نامعتبر است.';
  }
  if (code.includes('weak-password')) {
    return 'رمز عبور باید حداقل ۶ رقم باشد.';
  }
  if (code.includes('user-not-found') || code.includes('wrong-password') || code.includes('invalid-credential')) {
    return 'ایمیل یا رمز عبور اشتباه است.';
  }
  if (code.includes('network-request-failed')) {
    return 'دستگاه آفلاین است (اطلاعات در حافظه ذخیره می‌شود).';
  }
  return 'خطا: ' + (error.message || 'مشکلی رخ داد.');
}

function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  if (!container) {
    alert(message);
    return;
  }
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.innerText = message;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    setTimeout(() => toast.remove(), 300);
  }, 4000);
}

function formatNumber(num) {
  if (num === null || num === undefined || isNaN(num)) return '۰';
  const parts = Number(num).toString().split('.');
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return parts.join('.');
}

function getTodayDateStr() {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatToPersianDate(dateStr) {
  try {
    const parts = dateStr.split('-');
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    return new Intl.DateTimeFormat('fa-IR', { dateStyle: 'full' }).format(d);
  } catch (e) {
    return dateStr;
  }
}

function setupNetworkStatus() {
  const badge = document.getElementById('networkStatusBadge');
  function updateBadge() {
    if (!badge) return;
    if (navigator.onLine) {
      badge.className = 'network-badge network-online';
      badge.innerText = '● آنلاین (همگام)';
    } else {
      badge.className = 'network-badge network-offline';
      badge.innerText = '● آفلاین (ذخیره داخلی)';
    }
  }
  window.addEventListener('online', () => {
    updateBadge();
    showToast('اینترنت متصل شد. همگام‌سازی خودکار در حال انجام است...', 'info');
  });
  window.addEventListener('offline', () => {
    updateBadge();
    showToast('اینترنت قطع شد. برنامه به صورت آفلاین کار می‌کند.', 'info');
  });
  updateBadge();
}

document.addEventListener('DOMContentLoaded', () => {
  setupNetworkStatus();
  setupAuthForms();
  setupNavigation();
  setupEntryForms();
  setupPriceConfig();
  setupEditModal();
  setupDeleteModal();
  setupWorkerCreation();
  setupReportActions();
  initFirebase();
});

function initFirebase() {
  if (typeof firebase === 'undefined') {
    showToast('کتابخانه‌ها بارگذاری نشدند. اینترنت را چک کنید.', 'error');
    return;
  }

  try {
    if (!firebase.apps.length) {
      firebase.initializeApp(firebaseConfig);
    }

    const db = firebase.firestore();
    db.enablePersistence({ synchronizeTabs: true }).catch((err) => {
      console.log('حالت آفلاین دیتابیس فعال شد.');
    });

    const auth = firebase.auth();
    auth.onAuthStateChanged(async (user) => {
      if (user) {
        currentUser = user;
        await resolveAndLoadUser(user);
      } else {
        currentUser = null;
        userData = null;
        showAuthScreen();
      }
    });
  } catch (err) {
    showToast('خطا در راه‌اندازی: ' + err.message, 'error');
  }
}

async function resolveAndLoadUser(user) {
  try {
    const db = firebase.firestore();
    const docRef = db.collection('users').doc(user.uid);
    const doc = await docRef.get();

    if (doc.exists) {
      userData = doc.data();
      if (userData.breadPrice) {
        defaultBreadPrice = userData.breadPrice;
        localStorage.setItem('nanyaar_bread_price', defaultBreadPrice);
        const priceInput = document.getElementById('cfgBreadPrice');
        if (priceInput) priceInput.value = defaultBreadPrice;
      }
    } else {
      userData = {
        role: 'owner',
        bakeryId: 'bakery_' + user.uid,
        bakeryName: 'نانوایی برکت',
        breadPrice: defaultBreadPrice,
        email: user.email || '',
        createdAt: Date.now()
      };
      await docRef.set(userData);
    }

    applyUserPermissions();
    showMainApp();
    listenToBakeryEntries();
  } catch (err) {
    userData = {
      role: 'owner',
      bakeryId: 'bakery_' + user.uid,
      bakeryName: 'نانوایی من',
      breadPrice: defaultBreadPrice,
      email: user.email || '',
      createdAt: Date.now()
    };
    applyUserPermissions();
    showMainApp();
  }
}

function applyUserPermissions() {
  if (!userData) return;
  const isOwner = userData.role === 'owner';
  
  const headerName = document.getElementById('headerBakeryName');
  const headerRole = document.getElementById('headerUserRole');
  if (headerName) headerName.innerText = userData.bakeryName || 'نانوایـی';
  if (headerRole) headerRole.innerText = isOwner ? 'مالک نانوایی (مدیر)' : 'شاگرد (فقط مشاهده)';
  
  const workerNavBtn = document.getElementById('navWorkerBtn');
  if (workerNavBtn) workerNavBtn.style.display = isOwner ? 'flex' : 'none';

  const formsSection = document.getElementById('entryFormsSection');
  if (formsSection) formsSection.style.display = isOwner ? 'block' : 'none';

  const readOnlyNotice = document.getElementById('readOnlyNotice');
  if (readOnlyNotice) readOnlyNotice.style.display = isOwner ? 'none' : 'block';
}

function showAuthScreen() {
  const authEl = document.getElementById('authScreen');
  const mainEl = document.getElementById('mainApp');
  if (authEl) authEl.classList.remove('hidden');
  if (mainEl) mainEl.classList.add('hidden');
}

function showMainApp() {
  const authEl = document.getElementById('authScreen');
  const mainEl = document.getElementById('mainApp');
  if (authEl) authEl.classList.add('hidden');
  if (mainEl) mainEl.classList.remove('hidden');
}

function setupPriceConfig() {
  const input = document.getElementById('cfgBreadPrice');
  if (!input) return;

  input.value = defaultBreadPrice;
  input.addEventListener('change', async () => {
    const newPrice = parseInt(input.value, 10);
    if (!isNaN(newPrice) && newPrice > 0) {
      defaultBreadPrice = newPrice;
      localStorage.setItem('nanyaar_bread_price', newPrice);
      showToast(`قیمت هر نان به ${formatNumber(newPrice)} تومان تغییر یافت.`, 'success');

      if (userData && userData.role === 'owner' && currentUser) {
        try {
          const db = firebase.firestore();
          await db.collection('users').doc(currentUser.uid).update({
            breadPrice: newPrice
          });
        } catch (e) {}
      }
    }
  });
}

function setupAuthForms() {
  const formLogin = document.getElementById('formLogin');
  const formRegister = document.getElementById('formRegister');

  if (formRegister) {
    formRegister.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = document.getElementById('regBakeryName').value.trim();
      const email = document.getElementById('regEmail').value.trim();
      const pass = document.getElementById('regPassword').value;
      const btn = document.getElementById('btnSubmitRegister');

      if (!name || !email || !pass) {
        showToast('لطفاً همه مشخصات را تکمیل کنید.', 'error');
        return;
      }
      if (pass.length < 6) {
        showToast('رمز عبور باید حداقل ۶ رقم باشد.', 'error');
        return;
      }

      btn.disabled = true;
      btn.innerText = 'در حال ثبت نانوایی...';

      try {
        const auth = firebase.auth();
        const db = firebase.firestore();

        const cred = await auth.createUserWithEmailAndPassword(email, pass);
        currentUser = cred.user;
        const uid = cred.user.uid;
        const bakeryId = 'bakery_' + uid;

        const userProfile = {
          role: 'owner',
          bakeryId: bakeryId,
          bakeryName: name,
          breadPrice: defaultBreadPrice,
          email: email,
          createdAt: Date.now()
        };

        try {
          await db.collection('users').doc(uid).set(userProfile);
        } catch (dbErr) {}

        userData = userProfile;
        showToast('نانوایی با موفقیت ساخته شد!', 'success');
        applyUserPermissions();
        showMainApp();
        listenToBakeryEntries();
      } catch (err) {
        showToast(translateFirebaseError(err), 'error');
      } finally {
        btn.disabled = false;
        btn.innerText = 'ثبت و شروع به کار نانوایی';
      }
    });
  }

  if (formLogin) {
    formLogin.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('loginEmail').value.trim();
      const pass = document.getElementById('loginPassword').value;
      const btn = document.getElementById('btnSubmitLogin');

      if (!email || !pass) {
        showToast('لطفاً ایمیل و رمز را وارد کنید.', 'error');
        return;
      }

      btn.disabled = true;
      btn.innerText = 'در حال ورود...';

      try {
        const cred = await firebase.auth().signInWithEmailAndPassword(email, pass);
        currentUser = cred.user;
        await resolveAndLoadUser(cred.user);
        showToast('با موفقیت وارد شدید.', 'success');
      } catch (err) {
        showToast(translateFirebaseError(err), 'error');
      } finally {
        btn.disabled = false;
        btn.innerText = 'ورود به برنامه';
      }
    });
  }

  const btnLogout = document.getElementById('btnLogout');
  if (btnLogout) {
    btnLogout.addEventListener('click', () => {
      if (confirm('آیا قصد خروج از حساب را دارید؟')) {
        if (entriesListener) entriesListener();
        firebase.auth().signOut();
      }
    });
  }
}

function setupNavigation() {
  const navBtns = document.querySelectorAll('.nav-btn');
  navBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.tab;
      if (target) switchTab(target);
    });
  });
}

function switchTab(tabName) {
  activeTab = tabName;
  document.querySelectorAll('.nav-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.tab === tabName);
  });
  document.querySelectorAll('.tab-content').forEach(c => {
    c.classList.toggle('hidden', c.id !== `tab_${tabName}`);
  });

  if (tabName === 'reports') {
    renderReport();
  }
}

function listenToBakeryEntries() {
  if (!userData || !userData.bakeryId) return;

  const db = firebase.firestore();
  if (entriesListener) entriesListener();

  entriesListener = db.collection('bakeries')
    .doc(userData.bakeryId)
    .collection('entries')
    .orderBy('createdAt', 'desc')
    .onSnapshot((snapshot) => {
      allEntries = [];
      snapshot.forEach(doc => {
        allEntries.push({ id: doc.id, ...doc.data() });
      });
      calculateAndRenderSummary();
      renderRecentLog();
      if (activeTab === 'reports') renderReport();
    }, (err) => {
      console.log('گوش دادن به دیتابیس:', err.message);
    });
}

function setupEntryForms() {
  const formReceive = document.getElementById('formReceiveFlour');
  const formBake = document.getElementById('formBakeFlour');
  const formSale = document.getElementById('formVillageSale');
  const inputSaleBread = document.getElementById('saleBread');
  const inputSaleMoney = document.getElementById('saleMoney');

  if (document.getElementById('recDate')) document.getElementById('recDate').value = getTodayDateStr();
  if (document.getElementById('bakeDate')) document.getElementById('bakeDate').value = getTodayDateStr();
  if (document.getElementById('saleDate')) document.getElementById('saleDate').value = getTodayDateStr();

  if (inputSaleBread && inputSaleMoney) {
    inputSaleBread.addEventListener('input', () => {
      const breadCount = parseInt(inputSaleBread.value, 10);
      if (!isNaN(breadCount) && breadCount > 0) {
        inputSaleMoney.value = breadCount * defaultBreadPrice;
      } else {
        inputSaleMoney.value = '';
      }
    });
  }

  if (formReceive) {
    formReceive.addEventListener('submit', async (e) => {
      e.preventDefault();
      const amount = parseFloat(document.getElementById('recAmount').value);
      const date = document.getElementById('recDate').value || getTodayDateStr();
      if (!amount || amount <= 0) return;

      await saveEntry({
        type: 'receive',
        amount: amount,
        date: date,
        createdAt: Date.now()
      }, formReceive, 'ورود آرد ثبت شد.');
    });
  }

  if (formBake) {
    formBake.addEventListener('submit', async (e) => {
      e.preventDefault();
      const amount = parseFloat(document.getElementById('bakeAmount').value);
      const date = document.getElementById('bakeDate').value || getTodayDateStr();
      if (!amount || amount <= 0) return;

      await saveEntry({
        type: 'bake',
        amount: amount,
        date: date,
        createdAt: Date.now()
      }, formBake, 'پخت روزانه ثبت شد.');
    });
  }

  if (formSale) {
    formSale.addEventListener('submit', async (e) => {
      e.preventDefault();
      const village = document.getElementById('saleVillage').value.trim();
      const bread = parseInt(document.getElementById('saleBread').value, 10);
      const money = parseInt(document.getElementById('saleMoney').value, 10);
      const bags = parseInt(document.getElementById('saleBags').value, 10) || 0;
      const date = document.getElementById('saleDate').value || getTodayDateStr();

      if (!village || isNaN(bread) || isNaN(money)) {
        showToast('لطفاً فیلدها را به درستی تکمیل کنید.', 'error');
        return;
      }

      await saveEntry({
        type: 'sale',
        village: village,
        bread: bread,
        money: money,
        bags: bags,
        bagPrice: 5000,
        date: date,
        createdAt: Date.now()
      }, formSale, `توزیع روستای ${village} ثبت شد.`);
    });
  }
}

async function saveEntry(entryData, formToReset, successMsg) {
  if (userData.role !== 'owner') {
    showToast('شما دسترسی ثبت یا ویرایش اطلاعات ندارید.', 'error');
    return;
  }

  try {
    const db = firebase.firestore();
    await db.collection('bakeries')
      .doc(userData.bakeryId)
      .collection('entries')
      .add(entryData);

    formToReset.reset();
    if (document.getElementById('recDate')) document.getElementById('recDate').value = getTodayDateStr();
    if (document.getElementById('bakeDate')) document.getElementById('bakeDate').value = getTodayDateStr();
    if (document.getElementById('saleDate')) document.getElementById('saleDate').value = getTodayDateStr();
    if (document.getElementById('saleBags')) document.getElementById('saleBags').value = '0';
    showToast(successMsg, 'success');
  } catch (err) {
    showToast('ثبت شد (در صف همگام‌سازی آفلاین)', 'info');
  }
}

// مدیریت پاپ‌آپ ویرایش
function setupEditModal() {
  const modal = document.getElementById('editModalOverlay');
  const btnClose = document.getElementById('btnCloseEditModal');
  const form = document.getElementById('formEditVillageSale');
  const editBread = document.getElementById('editSaleBread');
  const editMoney = document.getElementById('editSaleMoney');

  if (btnClose) {
    btnClose.addEventListener('click', () => modal.classList.add('hidden'));
  }

  if (editBread && editMoney) {
    editBread.addEventListener('input', () => {
      const b = parseInt(editBread.value, 10);
      if (!isNaN(b) && b > 0) {
        editMoney.value = b * defaultBreadPrice;
      }
    });
  }

  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = document.getElementById('editEntryId').value;
      const village = document.getElementById('editSaleVillage').value.trim();
      const bread = parseInt(document.getElementById('editSaleBread').value, 10);
      const money = parseInt(document.getElementById('editSaleMoney').value, 10);
      const bags = parseInt(document.getElementById('editSaleBags').value, 10) || 0;
      const date = document.getElementById('editSaleDate').value;

      if (!id || !village || isNaN(bread) || isNaN(money)) return;

      try {
        const db = firebase.firestore();
        await db.collection('bakeries')
          .doc(userData.bakeryId)
          .collection('entries')
          .doc(id)
          .update({
            village: village,
            bread: bread,
            money: money,
            bags: bags,
            date: date,
            updatedAt: Date.now()
          });

        modal.classList.add('hidden');
        showToast('تغییرات با موفقیت ذخیره شد.', 'success');
      } catch (err) {
        modal.classList.add('hidden');
        showToast('تغییرات در حافظه آفلاین ذخیره شد.', 'info');
      }
    });
  }
}

// پنجره اختصاصی و روان تایید حذف
function setupDeleteModal() {
  const modal = document.getElementById('deleteModalOverlay');
  const btnCancel = document.getElementById('btnCancelDelete');
  const btnConfirm = document.getElementById('btnConfirmDelete');

  if (btnCancel) {
    btnCancel.addEventListener('click', () => {
      pendingDeleteId = null;
      modal.classList.add('hidden');
    });
  }

  if (btnConfirm) {
    btnConfirm.addEventListener('click', async () => {
      if (!pendingDeleteId) return;
      const id = pendingDeleteId;
      pendingDeleteId = null;
      modal.classList.add('hidden');

      try {
        const db = firebase.firestore();
        await db.collection('bakeries')
          .doc(userData.bakeryId)
          .collection('entries')
          .doc(id)
          .delete();
        showToast('رکورد با موفقیت حذف شد.', 'success');
      } catch (err) {
        showToast('رکورد حذف شد (همگام‌سازی بعد از اتصال اینترنت)', 'info');
      }
    });
  }
}

function promptDeleteEntry(id, villageTitle) {
  if (userData.role !== 'owner') {
    showToast('فقط مدیر اجازه حذف دارد.', 'error');
    return;
  }
  pendingDeleteId = id;
  const msgEl = document.getElementById('deleteModalMessage');
  if (msgEl) {
    msgEl.innerText = villageTitle ? `آیا از حذف رکورد «${villageTitle}» اطمینان دارید؟` : 'آیا از حذف این رکورد اطمینان دارید؟';
  }
  document.getElementById('deleteModalOverlay').classList.remove('hidden');
}

function openEditSaleModal(id) {
  if (userData.role !== 'owner') {
    showToast('فقط مدیر اجازه ویرایش دارد.', 'error');
    return;
  }
  const item = allEntries.find(e => e.id === id);
  if (!item) return;

  document.getElementById('editEntryId').value = item.id;
  document.getElementById('editSaleVillage').value = item.village || '';
  document.getElementById('editSaleBread').value = item.bread || 0;
  document.getElementById('editSaleMoney').value = item.money || 0;
  document.getElementById('editSaleBags').value = item.bags || 0;
  document.getElementById('editSaleDate').value = item.date || getTodayDateStr();

  document.getElementById('editModalOverlay').classList.remove('hidden');
}

// ثبت سراسری توابع
window.openEditSaleModal = openEditSaleModal;
window.promptDeleteEntry = promptDeleteEntry;
window.deleteEntry = promptDeleteEntry;

function calculateAndRenderSummary() {
  let totalReceived = 0;
  let totalBaked = 0;

  const todayStr = getTodayDateStr();
  let todayBaked = 0;
  let todayBread = 0;
  let todayBreadMoney = 0;
  let todayBags = 0;
  let todayBagMoney = 0;

  allEntries.forEach(item => {
    if (item.type === 'receive') {
      totalReceived += (item.amount || 0);
    } else if (item.type === 'bake') {
      totalBaked += (item.amount || 0);
      if (item.date === todayStr) {
        todayBaked += (item.amount || 0);
      }
    } else if (item.type === 'sale') {
      if (item.date === todayStr) {
        todayBread += (item.bread || 0);
        todayBreadMoney += (item.money || 0);
        const bags = item.bags || 0;
        todayBags += bags;
        todayBagMoney += (bags * (item.bagPrice || 5000));
      }
    }
  });

  const remainingFlour = totalReceived - totalBaked;
  const yieldPerSack = todayBaked > 0 ? (todayBread / todayBaked).toFixed(1) : 0;
  const todayTotalMoney = todayBreadMoney + todayBagMoney;

  const elFlour = document.getElementById('statFlourStock');
  const elBaked = document.getElementById('statTodayBaked');
  const elBread = document.getElementById('statTodayBread');
  const elYield = document.getElementById('statYieldPerSack');
  const elIncome = document.getElementById('statBreadIncome');
  const elNylon = document.getElementById('statNylonIncome');
  const elTotal = document.getElementById('statTotalIncome');

  if (elFlour) elFlour.innerText = formatNumber(remainingFlour.toFixed(2)) + ' گونی';
  if (elBaked) elBaked.innerText = formatNumber(todayBaked.toFixed(2)) + ' گونی';
  if (elBread) elBread.innerText = formatNumber(todayBread) + ' قرص';
  if (elYield) elYield.innerText = formatNumber(yieldPerSack) + ' نان/گونی';
  if (elIncome) elIncome.innerText = formatNumber(todayBreadMoney) + ' تومان';
  if (elNylon) elNylon.innerText = `${formatNumber(todayBagMoney)} تومان (${formatNumber(todayBags)} عدد)`;
  if (elTotal) elTotal.innerText = formatNumber(todayTotalMoney) + ' تومان';

  const alertBox = document.getElementById('flourAlert');
  if (alertBox) {
    if (remainingFlour < 10) {
      alertBox.classList.remove('hidden');
      alertBox.innerText = `⚠️ موجودی انبار کمتر از ۱۰ گونی است (${formatNumber(remainingFlour.toFixed(1))} گونی باقی‌مانده). لطفاً جهت سفارش آرد اقدام فرمایید.`;
    } else {
      alertBox.classList.add('hidden');
    }
  }
}

function renderRecentLog() {
  const container = document.getElementById('recentEntriesList');
  if (!container) return;

  if (allEntries.length === 0) {
    container.innerHTML = '<div style="text-align:center; padding:15px; color:#94A3B8;">هنوز رکوردی ثبت نشده است.</div>';
    return;
  }

  const isOwner = userData && userData.role === 'owner';
  let html = '';

  allEntries.slice(0, 20).forEach(item => {
    let icon = '📝';
    let title = '';
    let details = '';
    const isSale = item.type === 'sale';

    if (item.type === 'receive') {
      icon = '📥';
      title = `ورود آرد: ${formatNumber(item.amount)} گونی`;
      details = `تاریخ: ${item.date}`;
    } else if (item.type === 'bake') {
      icon = '🔥';
      title = `پخت روزانه: ${formatNumber(item.amount)} گونی`;
      details = `تاریخ: ${item.date}`;
    } else if (isSale) {
      icon = '🚚';
      const nylonCost = (item.bags || 0) * (item.bagPrice || 5000);
      const total = (item.money || 0) + nylonCost;
      title = `توزیع: روستای ${item.village} (${formatNumber(item.bread)} نان)`;
      details = `کارتخوان: ${formatNumber(item.money)} ت | نایلون: ${formatNumber(item.bags || 0)} عدد (${formatNumber(nylonCost)} ت) | جمع: ${formatNumber(total)} ت`;
    }

    const itemLabel = isSale ? `روستای ${item.village}` : title;

    html += `
      <div class="log-item">
        <div class="log-icon">${icon}</div>
        <div class="log-details">
          <div class="log-title">${title}</div>
          <div class="log-sub">${details}</div>
        </div>
        ${isOwner ? `
          <div class="log-actions">
            ${isSale ? `<button type="button" class="btn-action-icon edit" onclick="window.openEditSaleModal('${item.id}')" title="ویرایش">✏️</button>` : ''}
            <button type="button" class="btn-action-icon delete" onclick="window.promptDeleteEntry('${item.id}', '${itemLabel}')" title="حذف">🗑️</button>
          </div>
        ` : ''}
      </div>
    `;
  });

  container.innerHTML = html;
}

function setupWorkerCreation() {
  const form = document.getElementById('formCreateWorker');
  if (!form) return;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (userData.role !== 'owner') {
      showToast('فقط مدیر اجازه ساخت حساب شاگرد دارد.', 'error');
      return;
    }

    const email = document.getElementById('workerEmail').value.trim();
    const pass = document.getElementById('workerPassword').value;
    const btn = document.getElementById('btnSubmitWorker');

    if (!email || !pass) {
      showToast('لطفاً مشخصات شاگرد را وارد کنید.', 'error');
      return;
    }
    if (pass.length < 6) {
      showToast('رمز عبور باید حداقل ۶ رقم باشد.', 'error');
      return;
    }

    btn.disabled = true;
    btn.innerText = 'در حال ساخت حساب شاگرد...';

    try {
      const secondaryApp = firebase.initializeApp(firebaseConfig, "WorkerApp_" + Date.now());
      const secAuth = secondaryApp.auth();

      const cred = await secAuth.createUserWithEmailAndPassword(email, pass);
      const workerUid = cred.user.uid;

      const db = firebase.firestore();
      await db.collection('users').doc(workerUid).set({
        role: 'viewer',
        bakeryId: userData.bakeryId,
        bakeryName: userData.bakeryName,
        email: email,
        createdAt: Date.now()
      });

      await secAuth.signOut();
      await secondaryApp.delete();

      form.reset();
      showToast('حساب همکار ساخته شد. همکار می‌تواند با این مشخصات وارد شود.', 'success');
    } catch (err) {
      showToast(translateFirebaseError(err), 'error');
    } finally {
      btn.disabled = false;
      btn.innerText = 'ساخت حساب کاربری شاگرد';
    }
  });
}

function setupReportActions() {
  const btnToday = document.getElementById('btnReportToday');
  const btnAll = document.getElementById('btnReportAll');
  const btnShare = document.getElementById('btnShareReport');
  const btnCopy = document.getElementById('btnCopyReport');

  if (btnToday) {
    btnToday.addEventListener('click', () => {
      currentReportType = 'today';
      btnToday.classList.add('active');
      btnAll.classList.remove('active');
      renderReport();
    });
  }

  if (btnAll) {
    btnAll.addEventListener('click', () => {
      currentReportType = 'all';
      btnAll.classList.add('active');
      btnToday.classList.remove('active');
      renderReport();
    });
  }

  if (btnShare) {
    btnShare.addEventListener('click', () => {
      const text = generateReportText();
      if (navigator.share) {
        navigator.share({
          title: `گزارش کاری نانوایی ${userData ? userData.bakeryName : ''}`,
          text: text
        }).catch(() => {});
      } else {
        copyToClipboard(text);
      }
    });
  }

  if (btnCopy) {
    btnCopy.addEventListener('click', () => {
      copyToClipboard(generateReportText());
    });
  }
}

function copyToClipboard(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => {
      showToast('متن گزارش کپی شد. می‌توانید در پیام‌رسان‌ها الصاق کنید.', 'success');
    });
  } else {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    showToast('متن گزارش کپی شد.', 'success');
  }
}

function generateReportText() {
  const todayStr = getTodayDateStr();
  const isToday = currentReportType === 'today';

  let baked = 0;
  let received = 0;
  let sales = [];

  allEntries.forEach(e => {
    if (isToday && e.date !== todayStr) return;
    if (e.type === 'bake') baked += (e.amount || 0);
    if (e.type === 'receive') received += (e.amount || 0);
    if (e.type === 'sale') sales.push(e);
  });

  let totalBread = 0;
  let totalBreadMoney = 0;
  let totalBags = 0;
  let totalBagMoney = 0;

  let villageLines = '';
  sales.forEach((s, idx) => {
    const bagCost = (s.bags || 0) * (s.bagPrice || 5000);
    const sum = (s.money || 0) + bagCost;
    totalBread += (s.bread || 0);
    totalBreadMoney += (s.money || 0);
    totalBags += (s.bags || 0);
    totalBagMoney += bagCost;

    villageLines += `  ${idx + 1}. روستای ${s.village}: ${formatNumber(s.bread)} نان | کارتخوان نان: ${formatNumber(s.money)} ت | نایلون: ${formatNumber(s.bags || 0)} عدد (${formatNumber(bagCost)} ت) | جمع: ${formatNumber(sum)} تومان\n`;
  });

  const totalIncome = totalBreadMoney + totalBagMoney;
  const yieldSack = baked > 0 ? (totalBread / baked).toFixed(1) : 0;
  const bakeryTitle = userData ? userData.bakeryName : 'نانوایی';
  const dateTitle = isToday ? formatToPersianDate(todayStr) : 'کلی تا کنون';

  return `📊 *گزارش کاری ${bakeryTitle}*
📅 تاریخ: ${dateTitle}
━━━━━━━━━━━━━━━━━━━
🔥 آرد پخت شده: ${formatNumber(baked)} گونی
🍞 کل نان توزیع شده: ${formatNumber(totalBread)} قرص
📈 راندمان (نان در گونی): ${formatNumber(yieldSack)} عدد
━━━━━━━━━━━━━━━━━━━
🚚 *ریز توزیع روستاها:*
${villageLines || '  موردی ثبت نشده است.'}
━━━━━━━━━━━━━━━━━━━
💰 *خلاصه مالی و دخل:*
🔹 پول نان: ${formatNumber(totalBreadMoney)} تومان
🔹 پول نایلون (${formatNumber(totalBags)} عدد): ${formatNumber(totalBagMoney)} تومان
💵 *مجموع کل دریافتی:* ${formatNumber(totalIncome)} تومان
━━━━━━━━━━━━━━━━━━━
🌾 نرم‌افزار نان‌یار`;
}

function renderReport() {
  const container = document.getElementById('reportPreviewBox');
  if (!container) return;
  container.innerText = generateReportText();
}
