// ==========================================
// نان‌یار (Nanyaar) - مدیریت هوشمند نانوایی
// ==========================================

let currentUser = null;
let userData = null;
let activeTab = 'summary';
let currentReportType = 'today';
let entriesListener = null;
let allEntries = [];
let isRegistering = false;

// ترجمه خطاهای فایربیس به فارسی روان
function translateFirebaseError(error) {
  const code = error.code || '';
  if (code.includes('operation-not-allowed')) {
    return 'گزینه «ایمیل و گذرواژه» در پنل فایربیس فعال نشده است. لطفاً در بخش Authentication تب Sign-in method آن را فعال کنید.';
  }
  if (code.includes('email-already-in-use')) {
    return 'این ایمیل قبلاً ثبت‌نام شده است. لطفاً از بخش «ورود» استفاده کنید.';
  }
  if (code.includes('invalid-email')) {
    return 'فرمت ایمیل نامعتبر است. لطفاً یک ایمیل صحیح وارد کنید.';
  }
  if (code.includes('weak-password')) {
    return 'رمز عبور ضعیف است. حداقل باید ۶ کاراکتر باشد.';
  }
  if (code.includes('user-not-found') || code.includes('wrong-password') || code.includes('invalid-credential')) {
    return 'ایمیل یا رمز عبور اشتباه است، یا هنوز حسابی با این ایمیل ساخته نشده است.';
  }
  if (code.includes('network-request-failed')) {
    return 'خطای اتصال به اینترنت! لطفاً وضعیت اینترنت گوشی خود را بررسی کنید.';
  }
  return 'خطا: ' + (error.message || 'مشکلی در ارتباط با سرور رخ داد.');
}

// نمایش پیام موقت (Toast)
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

// تبدیل اعداد به فرمت ۳ رقم ۳ رقم فارسی
function formatNumber(num) {
  if (num === null || num === undefined || isNaN(num)) return '۰';
  const parts = Number(num).toString().split('.');
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return parts.join('.');
}

// تاریخ امروز به فرمت YYYY-MM-DD
function getTodayDateStr() {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// تبدیل تاریخ میلادی به هجری شمسی برای گزارش
function formatToPersianDate(dateStr) {
  try {
    const parts = dateStr.split('-');
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    return new Intl.DateTimeFormat('fa-IR', { dateStyle: 'full' }).format(d);
  } catch (e) {
    return dateStr;
  }
}

// مقداردهی اولیه پس از بارگذاری DOM
document.addEventListener('DOMContentLoaded', () => {
  setupAuthForms();
  setupNavigation();
  setupEntryForms();
  setupWorkerCreation();
  setupReportActions();
  initFirebase();
});

// اتصال به فایربیس و مدیریت وضعیت ورود
function initFirebase() {
  if (typeof firebase === 'undefined') {
    showToast('خطا در بارگذاری کتابخانه‌های برنامه. اتصال اینترنت را چک کنید.', 'error');
    return;
  }

  try {
    if (!firebase.apps.length) {
      firebase.initializeApp(firebaseConfig);
    }
    const auth = firebase.auth();

    auth.onAuthStateChanged(async (user) => {
      if (isRegistering) return;

      if (user) {
        currentUser = user;
        await loadUserData(user.uid);
      } else {
        currentUser = null;
        userData = null;
        showAuthScreen();
      }
    });
  } catch (err) {
    showToast('خطای راه‌اندازی: ' + err.message, 'error');
  }
}

// دریافت اطلاعات کاربر و نانوایی از دیتابیس
async function loadUserData(uid) {
  try {
    const db = firebase.firestore();
    const docRef = db.collection('users').doc(uid);
    const doc = await docRef.get();

    if (!doc.exists) {
      document.getElementById('loadingOverlay').classList.add('hidden');
      showToast('اطلاعات کاربری در سیستم یافت نشد.', 'error');
      firebase.auth().signOut();
      return;
    }

    userData = doc.data();
    applyUserPermissions();
    showMainApp();
    listenToBakeryEntries();
  } catch (err) {
    document.getElementById('loadingOverlay').classList.add('hidden');
    showToast('خطا در خواندن اطلاعات: ' + translateFirebaseError(err), 'error');
  }
}

// تنظیم دسترسی‌ها (مدیر یا همکار)
function applyUserPermissions() {
  const isOwner = userData.role === 'owner';
  
  document.getElementById('headerBakeryName').innerText = userData.bakeryName || 'نانوایـی';
  document.getElementById('headerUserRole').innerText = isOwner ? 'مالک نانوایی (مدیر کل)' : 'شاگرد نانوایی (فقط مشاهده)';
  
  const workerNavBtn = document.getElementById('navWorkerBtn');
  if (workerNavBtn) {
    workerNavBtn.style.display = isOwner ? 'flex' : 'none';
  }

  const formsSection = document.getElementById('entryFormsSection');
  if (formsSection) {
    formsSection.style.display = isOwner ? 'block' : 'none';
  }

  const readOnlyNotice = document.getElementById('readOnlyNotice');
  if (readOnlyNotice) {
    readOnlyNotice.style.display = isOwner ? 'none' : 'block';
  }
}

// نمایش صفحه ورود/ثبت‌نام
function showAuthScreen() {
  document.getElementById('loadingOverlay').classList.add('hidden');
  document.getElementById('authScreen').classList.remove('hidden');
  document.getElementById('mainApp').classList.add('hidden');
}

// نمایش محیط اصلی برنامه
function showMainApp() {
  document.getElementById('loadingOverlay').classList.add('hidden');
  document.getElementById('authScreen').classList.add('hidden');
  document.getElementById('mainApp').classList.remove('hidden');
}

// مدیریت فرم‌های ورود و ثبت‌نام
function setupAuthForms() {
  const tabLogin = document.getElementById('tabLogin');
  const tabRegister = document.getElementById('tabRegister');
  const formLogin = document.getElementById('formLogin');
  const formRegister = document.getElementById('formRegister');

  tabLogin.addEventListener('click', () => {
    tabLogin.classList.add('active');
    tabRegister.classList.remove('active');
    formLogin.classList.remove('hidden');
    formRegister.classList.add('hidden');
  });

  tabRegister.addEventListener('click', () => {
    tabRegister.classList.add('active');
    tabLogin.classList.remove('active');
    formRegister.classList.remove('hidden');
    formLogin.classList.add('hidden');
  });

  // ثبت‌نام نانوایی
  formRegister.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('regBakeryName').value.trim();
    const email = document.getElementById('regEmail').value.trim();
    const pass = document.getElementById('regPassword').value;
    const btn = document.getElementById('btnSubmitRegister');

    if (!name || !email || !pass) {
      showToast('لطفاً تمام فیلدها را پر کنید.', 'error');
      return;
    }

    if (pass.length < 6) {
      showToast('رمز عبور باید حداقل ۶ رقم یا کاراکتر باشد.', 'error');
      return;
    }

    btn.disabled = true;
    btn.innerText = 'در حال ساخت حساب نانوایی...';
    isRegistering = true;

    try {
      const auth = firebase.auth();
      const db = firebase.firestore();

      const cred = await auth.createUserWithEmailAndPassword(email, pass);
      const uid = cred.user.uid;
      const bakeryId = 'bakery_' + uid;

      const userProfile = {
        role: 'owner',
        bakeryId: bakeryId,
        bakeryName: name,
        email: email,
        createdAt: Date.now()
      };

      await db.collection('users').doc(uid).set(userProfile);

      userData = userProfile;
      currentUser = cred.user;
      isRegistering = false;

      showToast('نانوایی با موفقیت ثبت شد!', 'success');
      applyUserPermissions();
      showMainApp();
      listenToBakeryEntries();
    } catch (err) {
      isRegistering = false;
      btn.disabled = false;
      btn.innerText = 'ثبت و شروع به کار نانوایی';
      showToast(translateFirebaseError(err), 'error');
    }
  });

  // ورود به حساب
  formLogin.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('loginEmail').value.trim();
    const pass = document.getElementById('loginPassword').value;
    const btn = document.getElementById('btnSubmitLogin');

    if (!email || !pass) {
      showToast('لطفاً ایمیل و رمز عبور را وارد کنید.', 'error');
      return;
    }

    btn.disabled = true;
    btn.innerText = 'در حال ورود...';

    try {
      await firebase.auth().signInWithEmailAndPassword(email, pass);
      showToast('ورود با موفقیت انجام شد.', 'success');
    } catch (err) {
      btn.disabled = false;
      btn.innerText = 'ورود به حساب کاربری';
      showToast(translateFirebaseError(err), 'error');
    }
  });

  // خروج از حساب
  document.getElementById('btnLogout').addEventListener('click', () => {
    if (confirm('آیا قصد خروج از حساب را دارید؟')) {
      if (entriesListener) entriesListener();
      firebase.auth().signOut();
    }
  });
}

// ناوبری بین تب‌های برنامه
function setupNavigation() {
  const navBtns = document.querySelectorAll('.nav-btn');
  navBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.tab;
      switchTab(target);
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

// گوش دادن زنده به اطلاعات نانوایی در Firestore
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
      showToast('خطا در دریافت اطلاعات: ' + err.message, 'error');
    });
}

// ثبت ورودی‌های فرم (پخت، آرد، فروش روستا)
function setupEntryForms() {
  const formReceive = document.getElementById('formReceiveFlour');
  const formBake = document.getElementById('formBakeFlour');
  const formSale = document.getElementById('formVillageSale');

  // پیش‌فرض تاریخ فرم‌ها به امروز
  document.getElementById('recDate').value = getTodayDateStr();
  document.getElementById('bakeDate').value = getTodayDateStr();
  document.getElementById('saleDate').value = getTodayDateStr();

  // دریافت آرد جدید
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
    }, formReceive, 'ورود آرد به انبار ثبت شد.');
  });

  // ثبت پخت روزانه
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

  // ثبت فروش و توزیع روستا
  formSale.addEventListener('submit', async (e) => {
    e.preventDefault();
    const village = document.getElementById('saleVillage').value.trim();
    const bread = parseInt(document.getElementById('saleBread').value, 10);
    const money = parseInt(document.getElementById('saleMoney').value, 10);
    const bags = parseInt(document.getElementById('saleBags').value, 10) || 0;
    const date = document.getElementById('saleDate').value || getTodayDateStr();

    if (!village || isNaN(bread) || isNaN(money)) {
      showToast('لطفاً فیلدهای اجباری را تکمیل کنید.', 'error');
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

// ذخیره سند در فایراستور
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
    document.getElementById('recDate').value = getTodayDateStr();
    document.getElementById('bakeDate').value = getTodayDateStr();
    document.getElementById('saleDate').value = getTodayDateStr();
    showToast(successMsg, 'success');
  } catch (err) {
    showToast('خطا در ذخیره: ' + translateFirebaseError(err), 'error');
  }
}

// حذف یک رکورد
async function deleteEntry(entryId) {
  if (userData.role !== 'owner') {
    showToast('دسترسی مجاز نیست.', 'error');
    return;
  }
  if (!confirm('آیا از حذف این رکورد مطمئن هستید؟')) return;

  try {
    const db = firebase.firestore();
    await db.collection('bakeries')
      .doc(userData.bakeryId)
      .collection('entries')
      .doc(entryId)
      .delete();
    showToast('رکورد با موفقیت حذف شد.', 'info');
  } catch (err) {
    showToast('خطا در حذف: ' + translateFirebaseError(err), 'error');
  }
}

// محاسبه آمار و خلاصه وضعیت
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

  // به‌روزرسانی کارت‌های آمار
  document.getElementById('statFlourStock').innerText = formatNumber(remainingFlour.toFixed(2)) + ' گونی';
  document.getElementById('statTodayBaked').innerText = formatNumber(todayBaked.toFixed(2)) + ' گونی';
  document.getElementById('statTodayBread').innerText = formatNumber(todayBread) + ' قرص';
  document.getElementById('statYieldPerSack').innerText = formatNumber(yieldPerSack) + ' نان/گونی';

  document.getElementById('statBreadIncome').innerText = formatNumber(todayBreadMoney) + ' تومان';
  document.getElementById('statNylonIncome').innerText = `${formatNumber(todayBagMoney)} تومان (${formatNumber(todayBags)} عدد)`;
  document.getElementById('statTotalIncome').innerText = formatNumber(todayTotalMoney) + ' تومان';

  // هشدار کسری آرد در انبار
  const alertBox = document.getElementById('flourAlert');
  if (remainingFlour < 10) {
    alertBox.classList.remove('hidden');
    alertBox.innerText = `⚠️ موجودی انبار کمتر از ۱۰ گونی است (${formatNumber(remainingFlour.toFixed(1))} گونی باقی‌مانده). لطفاً جهت سفارش آرد اقدام فرمایید.`;
  } else {
    alertBox.classList.add('hidden');
  }
}

// نمایش لیست آخرین تراکنش‌ها و ثبت‌ها
function renderRecentLog() {
  const container = document.getElementById('recentEntriesList');
  if (!container) return;

  if (allEntries.length === 0) {
    container.innerHTML = '<div class="empty-state">هنوز داده‌ای ثبت نشده است.</div>';
    return;
  }

  const isOwner = userData && userData.role === 'owner';
  let html = '';

  allEntries.slice(0, 15).forEach(item => {
    let icon = '📝';
    let title = '';
    let details = '';

    if (item.type === 'receive') {
      icon = '📥';
      title = `ورود آرد: ${formatNumber(item.amount)} گونی`;
      details = `تاریخ: ${item.date}`;
    } else if (item.type === 'bake') {
      icon = '🔥';
      title = `پخت روزانه: ${formatNumber(item.amount)} گونی`;
      details = `تاریخ: ${item.date}`;
    } else if (item.type === 'sale') {
      icon = '🚚';
      const nylonCost = (item.bags || 0) * (item.bagPrice || 5000);
      const total = (item.money || 0) + nylonCost;
      title = `توزیع: روستای ${item.village} (${formatNumber(item.bread)} نان)`;
      details = `کارتخوان: ${formatNumber(item.money)} ت | نایلون: ${formatNumber(item.bags || 0)} عدد (${formatNumber(nylonCost)} ت) | جمع کل: ${formatNumber(total)} ت`;
    }

    html += `
      <div class="log-item">
        <div class="log-icon">${icon}</div>
        <div class="log-details">
          <div class="log-title">${title}</div>
          <div class="log-sub">${details}</div>
        </div>
        ${isOwner ? `<button class="btn-del" onclick="deleteEntry('${item.id}')" title="حذف">🗑️</button>` : ''}
      </div>
    `;
  });

  container.innerHTML = html;
}

// تنظیمات ساخت حساب کاربری شاگرد توسط مدیر
function setupWorkerCreation() {
  const form = document.getElementById('formCreateWorker');
  if (!form) return;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (userData.role !== 'owner') {
      showToast('فقط مدیر نانوایی اجازه ساخت حساب همکار دارد.', 'error');
      return;
    }

    const email = document.getElementById('workerEmail').value.trim();
    const pass = document.getElementById('workerPassword').value;
    const btn = document.getElementById('btnSubmitWorker');

    if (!email || !pass) {
      showToast('لطفاً ایمیل و رمز شاگرد را وارد کنید.', 'error');
      return;
    }
    if (pass.length < 6) {
      showToast('رمز عبور باید حداقل ۶ کاراکتر باشد.', 'error');
      return;
    }

    btn.disabled = true;
    btn.innerText = 'در حال ساخت حساب همکار...';

    try {
      // ایجاد اپ ثانویه فایربیس تا اکانت مدیر لاگ‌اوت نشود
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
      btn.disabled = false;
      btn.innerText = 'ساخت حساب کاربری شاگرد';
      showToast('حساب همکار ساخته شد. همکار می‌تواند با این مشخصات وارد برنامه شود.', 'success');
    } catch (err) {
      btn.disabled = false;
      btn.innerText = 'ساخت حساب کاربری شاگرد';
      showToast(translateFirebaseError(err), 'error');
    }
  });
}

// مدیریت تب گزارش و اشتراک‌گذاری در ایتا، بله، روبیکا، واتساپ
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
          title: `گزارش نانوایی ${userData.bakeryName}`,
          text: text
        }).catch(() => {});
      } else {
        copyToClipboard(text);
      }
    });
  }

  if (btnCopy) {
    btnCopy.addEventListener('click', () => {
      const text = generateReportText();
      copyToClipboard(text);
    });
  }
}

function copyToClipboard(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => {
      showToast('متن گزارش کپی شد. می‌توانید در ایتا، روبیکا یا واتساپ الصاق (Paste) کنید.', 'success');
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
  const dateTitle = isToday ? formatToPersianDate(todayStr) : 'کلی تا کنون';

  return `📊 *گزارش کاری ${userData.bakeryName}*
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
🌾 نرم‌افزار مدیریت نانوایی نان‌یار`;
}

function renderReport() {
  const container = document.getElementById('reportPreviewBox');
  if (!container) return;
  const text = generateReportText();
  container.innerText = text;
}
