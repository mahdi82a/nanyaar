firebase.initializeApp(firebaseConfig);
const auth = firebase.auth();
const db = firebase.firestore();

const $ = id => document.getElementById(id);
const format = n => Number(n).toLocaleString("fa-IR", { maximumFractionDigits: 2 });
const bagPrice = 5000;

let currentBakeryId = null;
let currentUserRole = null;
let currentBakeryName = "";
let records = [];
let isOwner = false;
let currentType = "";
let editingId = null;
let unsubscribe = null;
let toastTimer;

const titles = { sale: "🚚 ثبت پخش نان روستا", bake: "🔥 ثبت پخت روزانه", receive: "🌾 دریافت سهمیه آرد" };

function localDate() {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
}

function persianDate(v) {
  if (!v) return "";
  return new Intl.DateTimeFormat("fa-IR-u-ca-persian", { year: "numeric", month: "long", day: "numeric" }).format(new Date(v + "T12:00:00"));
}

function toast(t) {
  $("toast").textContent = t;
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $("toast").hidden = true; }, 3500);
}

$("selectedDate").value = localDate();
$("today").textContent = persianDate(localDate());
$("selectedDate").addEventListener("change", render);

function switchTab(toLogin) {
  $("loginForm").hidden = !toLogin;
  $("signupForm").hidden = toLogin;
  $("tabLogin").classList.toggle("active", toLogin);
  $("tabSignup").classList.toggle("active", !toLogin);
  $("loginMessage").textContent = "";
}

$("tabLogin").onclick = () => switchTab(true);
$("tabSignup").onclick = () => switchTab(false);

// ۱. ورود کاربر (مالک یا شاگرد)
$("loginForm").addEventListener("submit", async e => {
  e.preventDefault();
  $("loginMessage").textContent = "در حال ورود...";
  try {
    await auth.signInWithEmailAndPassword($("email").value.trim().toLowerCase(), $("password").value);
    $("password").value = "";
    $("loginMessage").textContent = "";
  } catch (err) {
    $("loginMessage").textContent = "ایمیل یا رمز عبور اشتباه است.";
  }
});

// ۲. ثبت نام مالک جدید با نانوایی مستقل
$("signupForm").addEventListener("submit", async e => {
  e.preventDefault();
  const name = $("bakeryName").value.trim();
  const email = $("signupEmail").value.trim().toLowerCase();
  const pass = $("signupPassword").value;

  if (pass.length < 6) {
    $("loginMessage").textContent = "رمز عبور حداقل ۶ رقم باشد.";
    return;
  }

  $("loginMessage").textContent = "در حال ثبت نانوایی...";
  try {
    const cred = await auth.createUserWithEmailAndPassword(email, pass);
    const uid = cred.user.uid;

    // ثبت مشخصات مالک و نانوایی
    await db.collection("users").doc(uid).set({
      role: "owner",
      bakeryId: uid,
      bakeryName: name,
      email: email,
      createdAt: Date.now()
    });

    toast("نانوایی با موفقیت ثبت شد!");
  } catch (err) {
    $("loginMessage").textContent = "خطا: ایمیل تکراری است یا مشکلی پیش آمد.";
  }
});

$("logout").onclick = async () => { await auth.signOut(); };

// ۳. ساخت اکانت شاگرد توسط مالک
$("btnOpenWorkerModal").onclick = () => {
  $("workerForm").reset();
  $("workerModal").showModal();
};
$("cancelWorker").onclick = () => $("workerModal").close();

$("workerForm").addEventListener("submit", async e => {
  e.preventDefault();
  const wEmail = $("workerEmail").value.trim().toLowerCase();
  const wPass = $("workerPass").value;

  if (wPass.length < 6) {
    alert("رمز عبور شاگرد باید حداقل ۶ رقم باشد.");
    return;
  }

  try {
    toast("در حال ایجاد حساب شاگرد...");

    // ساخت کاربر با یک اینستنس ثانویه تا مالک از برنامه لاگ‌اوت نشود!
    const secondaryApp = firebase.initializeApp(firebaseConfig, "SecondaryApp");
    const secondaryAuth = secondaryApp.auth();

    const cred = await secondaryAuth.createUserWithEmailAndPassword(wEmail, wPass);
    const workerUid = cred.user.uid;

    await db.collection("users").doc(workerUid).set({
      role: "viewer",
      bakeryId: currentBakeryId,
      bakeryName: currentBakeryName,
      email: wEmail,
      createdBy: auth.currentUser.uid,
      createdAt: Date.now()
    });

    await secondaryApp.delete();

    $("workerModal").close();
    alert(`حساب شاگرد ساخته شد! 🎉\n\nایمیل: ${wEmail}\nرمز: ${wPass}\n\nشاگرد می‌تواند روی گوشی خود با این مشخصات وارد شود.`);
  } catch (err) {
    alert("خطا در ساخت حساب شاگرد: " + err.message);
  }
});

// ۴. بررسی احراز هویت و لود نانوایی
async function start() {
  try { await db.enablePersistence({ synchronizeTabs: true }); } catch (e) {}

  auth.onAuthStateChanged(async user => {
    if (unsubscribe) { unsubscribe(); unsubscribe = null; }
    records = [];
    isOwner = false;
    $("manager").hidden = true;

    if (!user) {
      $("app").hidden = true;
      $("login").hidden = false;
      return;
    }

    try {
      // خواندن نقش کاربر و شناسه نانوایی
      const userDoc = await db.collection("users").doc(user.uid).get();
      if (!userDoc.exists) {
        auth.signOut();
        $("loginMessage").textContent = "اطلاعات حساب کاربری یافت نشد.";
        return;
      }

      const uData = userDoc.data();
      currentBakeryId = uData.bakeryId;
      currentUserRole = uData.role;
      currentBakeryName = uData.bakeryName || "نانوایی";
      isOwner = (currentUserRole === "owner");

      $("displayBakeryName").textContent = "🥖 نانوایی " + currentBakeryName;
      $("role").textContent = isOwner ? "👑 مالک نانوایی (دسترسی کامل)" : "👤 همکار / شاگرد (فقط مشاهده)";

      $("login").hidden = true;
      $("app").hidden = false;
      $("manager").hidden = !isOwner;

      render();

      // گوش دادن به داده‌های نانوایی مربوطه
      const bakeryEntries = db.collection("bakeries").doc(currentBakeryId).collection("entries");

      unsubscribe = bakeryEntries.onSnapshot({ includeMetadataChanges: true }, snap => {
        records = snap.docs.map(d => ({ ...d.data(), id: d.id, pending: d.metadata.hasPendingWrites }));
        if (snap.metadata.hasPendingWrites) $("status").textContent = "🟡 در حال ارسال...";
        else if (snap.metadata.fromCache) $("status").textContent = "🟠 نمایش آفلاین";
        else $("status").textContent = "🟢 متصل و هماهنگ";
        render();
      });

    } catch (err) {
      toast("خطا در خواندن دسترسی کاربر.");
    }
  });
}

function render() {
  const date = $("selectedDate").value;
  $("persianDate").textContent = persianDate(date);
  const daily = records.filter(r => r.date === date);
  const sales = daily.filter(r => r.type === "sale");

  const money = sales.reduce((s, r) => s + (r.money || 0), 0);
  const bagMoney = sales.reduce((s, r) => s + (r.bags || 0) * (r.bagPrice || 5000), 0);
  const bags = sales.reduce((s, r) => s + (r.bags || 0), 0);
  const bread = sales.reduce((s, r) => s + (r.bread || 0), 0);
  const baked = daily.reduce((s, r) => s + (r.type === "bake" ? r.amount : 0), 0);

  const inventory = records.reduce((s, r) => {
    if (r.type === "receive") return s + r.amount;
    if (r.type === "bake") return s - r.amount;
    return s;
  }, 0);

  const efficiency = baked > 0 ? Math.round(bread / baked) : 0;

  $("total").textContent = format(money + bagMoney);
  $("breadMoney").textContent = format(money) + " ت";
  $("bagMoney").textContent = format(bagMoney) + " ت";
  $("breadCount").textContent = format(bread);
  $("baked").textContent = format(baked);
  $("stock").textContent = format(inventory);
  $("efficiency").textContent = efficiency > 0 ? format(efficiency) : "ـ";

  const isLowStock = inventory < 10;
  $("stockCard").classList.toggle("card-warning", isLowStock);
  $("stockNotice").textContent = isLowStock ? "⚠️ هشدار موجودی کم!" : "گونی آرد موجود";

  // تفکیک روستاها
  const groups = new Map();
  for (const sale of sales) {
    if (!groups.has(sale.village)) groups.set(sale.village, { bread: 0, bags: 0, money: 0, bagMoney: 0 });
    const g = groups.get(sale.village);
    g.bread += sale.bread || 0;
    g.bags += sale.bags || 0;
    g.money += sale.money || 0;
    g.bagMoney += (sale.bags || 0) * (sale.bagPrice || 5000);
  }

  $("villages").replaceChildren();
  const totalSalesMoney = money + bagMoney;

  for (const [name, g] of groups) {
    const vTotal = g.money + g.bagMoney;
    const sharePercent = totalSalesMoney > 0 ? Math.round((vTotal / totalSalesMoney) * 100) : 0;

    const card = document.createElement("article");
    card.className = "village-card";
    card.innerHTML = `
      <div class="village-card-header">
        <h4>🏘️ ${name}</h4>
        <span class="village-share-tag">${sharePercent}% فروش</span>
      </div>
      <div class="village-details">
        <div>🫓 نان: <b>${format(g.bread)}</b> عدد</div>
        <div>🛍️ نایلون: <b>${format(g.bags)}</b> عدد</div>
        <div>💳 کارت‌خوان: <b>${format(g.money)}</b> ت</div>
        <div>💰 نایلون: <b>${format(g.bagMoney)}</b> ت</div>
      </div>
      <div class="village-total">
        <span>مجموع:</span>
        <span>${format(vTotal)} تومان</span>
      </div>
    `;
    $("villages").append(card);
  }

  if (!groups.size) {
    $("villages").innerHTML = `<p style="text-align:center; color:var(--text-muted); font-size:13px; padding:15px;">هیچ پخشی برای این روز ثبت نشده است.</p>`;
  }

  // لیست سوابق روز
  $("records").replaceChildren();
  daily.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  for (const r of daily) {
    const card = document.createElement("div");
    card.className = "record-item";

    const title = r.type === "sale"
      ? `🚚 ${r.village} (${format(r.bread)} نان)`
      : (r.type === "bake" ? `🔥 پخت: ${format(r.amount)} گونی` : `🌾 ورود آرد: ${format(r.amount)} گونی`);

    card.innerHTML = `
      <div>
        <strong>${title}</strong>
        <p style="font-size:11px; color:var(--text-muted);">${new Date(r.createdAt || Date.now()).toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" })}</p>
      </div>
    `;

    if (isOwner) {
      const ops = document.createElement("div");
      ops.className = "record-ops";

      const editBtn = document.createElement("button");
      editBtn.textContent = "✏️";
      editBtn.onclick = () => openEditor(r.type, r);

      const delBtn = document.createElement("button");
      delBtn.textContent = "🗑️";
      delBtn.onclick = () => {
        if (confirm("آیا این مورد حذف شود؟")) {
          db.collection("bakeries").doc(currentBakeryId).collection("entries").doc(r.id).delete();
        }
      };

      ops.append(editBtn, delBtn);
      card.append(ops);
    }
    $("records").append(card);
  }

  if (!daily.length) {
    $("records").innerHTML = `<p style="text-align:center; color:var(--text-muted); font-size:13px; padding:15px;">موردی برای این تاریخ ثبت نشده است.</p>`;
  }

  // اشتراک گذاری
  $("btnShare").onclick = () => {
    if (!daily.length) {
      toast("آماری برای اشتراک وجود ندارد.");
      return;
    }

    let reportText = `🥖 *گزارش نانوایی ${currentBakeryName}*\n📅 تاریخ: ${persianDate(date)}\n\n`;
    reportText += `🔥 پخت امروز: ${format(baked)} گونی\n`;
    reportText += `🫓 کل نان تحویلی: ${format(bread)} عدد\n`;
    if (efficiency > 0) reportText += `⚡ راندمان: ${format(efficiency)} نان در هر گونی\n`;
    reportText += `🌾 مانده انبار: ${format(inventory)} گونی\n\n`;
    reportText += `📊 *تفکیک روستاها:*\n`;

    for (const [name, g] of groups) {
      reportText += `▫️ *${name}*: ${format(g.bread)} نان | ${format(g.money + g.bagMoney)} ت\n`;
    }

    reportText += `\n💰 *جمع کل صندوق:* ${format(money + bagMoney)} تومان\n`;
    reportText += `📱 ثبت در حساب‌یار نانوایی`;

    if (navigator.share) {
      navigator.share({ title: "گزارش نانوایی", text: reportText }).catch(() => {});
    } else {
      navigator.clipboard.writeText(reportText).then(() => {
        toast("متن گزارش کپی شد! در ایتا یا واتساپ الصاق (Paste) کنید.");
      });
    }
  };
}

function updatePreview() {
  const money = Number($("money").value) || 0;
  const bags = Number($("bags").value) || 0;
  $("bagPreview").textContent = format(bags * bagPrice) + " تومان";
  $("sumPreview").textContent = format(money + bags * bagPrice) + " تومان";
}

$("money").addEventListener("input", updatePreview);
$("bags").addEventListener("input", updatePreview);

function openEditor(type, record = null) {
  if (!isOwner) return;
  currentType = type;
  editingId = record ? record.id : null;
  $("entryForm").reset();
  $("formTitle").textContent = record ? "ویرایش اطلاعات" : titles[type];
  $("entryDate").value = record?.date || $("selectedDate").value;

  const sale = type === "sale";
  $("saleFields").hidden = !sale;
  $("flourFields").hidden = sale;

  for (const id of ["village", "bread", "money", "bags"]) {
    $(id).disabled = !sale;
    $(id).required = sale;
  }
  $("amount").disabled = sale;
  $("amount").required = !sale;

  $("village").value = record?.village || "";
  $("bread").value = record?.bread ?? "";
  $("money").value = record?.money ?? "";
  $("bags").value = record?.bags ?? 0;
  $("amount").value = record?.amount ?? "";

  updatePreview();
  if (!$("editor").open) $("editor").showModal();
}

document.querySelectorAll("[data-form]").forEach(b => { b.onclick = () => openEditor(b.dataset.form); });
$("cancel").onclick = () => $("editor").close();

$("entryForm").addEventListener("submit", event => {
  event.preventDefault();
  if (!isOwner || !currentBakeryId) return;

  const old = records.find(r => r.id === editingId);
  const data = {
    type: currentType,
    date: $("entryDate").value,
    createdAt: old?.createdAt ?? Date.now(),
    updatedAt: Date.now()
  };

  if (currentType === "sale") {
    data.village = $("village").value.trim();
    data.bread = Number($("bread").value);
    data.money = Number($("money").value);
    data.bags = Number($("bags").value);
    data.bagPrice = old?.bagPrice ?? bagPrice;
  } else {
    data.amount = Number($("amount").value);
  }

  const entriesRef = db.collection("bakeries").doc(currentBakeryId).collection("entries");
  const ref = editingId ? entriesRef.doc(editingId) : entriesRef.doc();

  ref.set(data).catch(() => toast("خطا در ذخیره اطلاعات"));
  $("selectedDate").value = data.date;
  $("editor").close();
  toast("اطلاعات ذخیره شد.");
});

start();
