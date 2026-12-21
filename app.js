firebase.initializeApp(firebaseConfig);
const auth = firebase.auth();
const db = firebase.firestore();

const $ = id => document.getElementById(id);
const format = n => Number(n).toLocaleString("fa-IR", { maximumFractionDigits: 2 });
const bagPrice = 5000;

const ownerAllowed = typeof OWNER_EMAIL !== "undefined" ? String(OWNER_EMAIL).toLowerCase().trim() : "";
const viewerAllowed = typeof VIEWER_EMAIL !== "undefined" ? String(VIEWER_EMAIL).toLowerCase().trim() : "";

let records = [];
let isOwner = false;
let currentType = "";
let editingId = null;
let unsubscribe = null;
let toastTimer;

const entries = db.collection("entries");
const titles = { sale: "ثبت فروش روستا", bake: "ثبت پخت روزانه", receive: "ثبت آرد دریافتی" };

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

function node(tag, text, cls = "") {
  const e = document.createElement(tag);
  e.textContent = text;
  e.className = cls;
  return e;
}

$("selectedDate").value = localDate();
$("today").textContent = persianDate(localDate());
$("selectedDate").addEventListener("change", render);
$("entryDate").addEventListener("change", () => { $("entryPersian").textContent = persianDate($("entryDate").value); });

// تغییر بین تب ورود و ساخت حساب
function switchTab(toLogin) {
  $("loginForm").hidden = !toLogin;
  $("signupForm").hidden = toLogin;
  $("tabLogin").classList.toggle("active", toLogin);
  $("tabSignup").classList.toggle("active", !toLogin);
  $("loginMessage").textContent = "";
}

$("tabLogin").onclick = () => switchTab(true);
$("tabSignup").onclick = () => switchTab(false);

// فرم ورود
$("loginForm").addEventListener("submit", async e => {
  e.preventDefault();
  $("loginMessage").textContent = "در حال ورود...";
  try {
    await auth.signInWithEmailAndPassword($("email").value.trim().toLowerCase(), $("password").value);
    $("password").value = "";
    $("loginMessage").textContent = "";
  } catch (err) {
    let m = "ورود ناموفق بود؛ اتصال اینترنت و مشخصات را بررسی کنید.";
    if (err.code === "auth/invalid-credential" || err.code === "auth/wrong-password") m = "ایمیل یا رمز عبور اشتباه است.";
    if (err.code === "auth/user-not-found") m = "این حساب وجود ندارد؛ اول روی «ساخت حساب» بزنید.";
    if (err.code === "auth/invalid-email") m = "فرمت ایمیل صحیح نیست.";
    $("loginMessage").textContent = m;
  }
});

// فرم ساخت حساب
$("signupForm").addEventListener("submit", async e => {
  e.preventDefault();
  const email = $("signupEmail").value.trim().toLowerCase();
  const p1 = $("signupPassword").value;
  const p2 = $("signupPassword2").value;

  if (email !== ownerAllowed && email !== viewerAllowed) {
    $("loginMessage").textContent = "این ایمیل اجازه ثبت‌نام ندارد. فقط ایمیل مدیر و همکار مجاز است.";
    return;
  }
  if (p1.length < 6) {
    $("loginMessage").textContent = "رمز عبور باید حداقل ۶ حرف باشد.";
    return;
  }
  if (p1 !== p2) {
    $("loginMessage").textContent = "تکرار رمز عبور مطابقت ندارد.";
    return;
  }

  $("loginMessage").textContent = "در حال ساخت حساب...";
  try {
    await auth.createUserWithEmailAndPassword(email, p1);
    $("signupPassword").value = "";
    $("signupPassword2").value = "";
    $("loginMessage").textContent = "";
    toast("حساب با موفقیت ساخته شد و وارد شدید.");
  } catch (err) {
    let m = "ساخت حساب انجام نشد.";
    if (err.code === "auth/email-already-in-use") {
      m = "این حساب قبلاً ساخته شده؛ لطفاً از تب ورود وارد شوید.";
      switchTab(true);
    }
    if (err.code === "auth/weak-password") m = "رمز عبور باید حداقل ۶ رقم یا کاراکتر باشد.";
    $("loginMessage").textContent = m;
  }
});

$("logout").onclick = async () => {
  await auth.signOut();
};

async function start() {
  try { await db.enablePersistence({ synchronizeTabs: true }); } catch (e) {}

  auth.onAuthStateChanged(user => {
    if (unsubscribe) { unsubscribe(); unsubscribe = null; }
    records = [];
    isOwner = false;
    $("manager").hidden = true;
    try { $("editor").close(); } catch (e) {}

    if (!user) {
      $("app").hidden = true;
      $("login").hidden = false;
      return;
    }

    const email = (user.email || "").toLowerCase().trim();
    if (email !== ownerAllowed && email !== viewerAllowed) {
      auth.signOut();
      $("loginMessage").textContent = "این ایمیل در لیست دسترسی قرار ندارد.";
      return;
    }

    isOwner = email === ownerAllowed;
    $("login").hidden = true;
    $("app").hidden = false;
    $("manager").hidden = !isOwner;
    $("role").textContent = isOwner ? "👑 مدیر نانوایی" : "👁️ مشاهده‌گر";

    render();

    unsubscribe = entries.onSnapshot({ includeMetadataChanges: true }, snap => {
      records = snap.docs.map(d => ({ ...d.data(), id: d.id, pending: d.metadata.hasPendingWrites }));
      if (snap.metadata.hasPendingWrites) $("status").textContent = "🟡 اطلاعات در انتظار ارسال";
      else if (snap.metadata.fromCache) $("status").textContent = "🟠 نمایش آفلاین";
      else $("status").textContent = "🟢 متصل و هماهنگ";
      render();
    }, () => {
      $("status").textContent = "🔴 خطا در دریافت اطلاعات";
    });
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

  $("total").textContent = format(money + bagMoney);
  $("breadMoney").textContent = format(money);
  $("bagMoney").textContent = format(bagMoney);
  $("bagCount").textContent = format(bags);
  $("breadCount").textContent = format(bread);
  $("baked").textContent = format(baked);
  $("stock").textContent = format(inventory);
  $("stock").style.color = inventory < 10 ? "#c43d31" : "";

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
  for (const [name, g] of groups) {
    const card = document.createElement("article");
    card.className = "report";
    card.append(
      node("h3", "🏘️ " + name),
      node("p", "🫓 تعداد نان: " + format(g.bread)),
      node("p", "🛍️ تعداد نایلون: " + format(g.bags)),
      node("p", "مبلغ نان: " + format(g.money) + " تومان"),
      node("p", "مبلغ نایلون: " + format(g.bagMoney) + " تومان"),
      node("strong", "جمع کل: " + format(g.money + g.bagMoney) + " تومان")
    );
    $("villages").append(card);
  }
  if (!groups.size) $("villages").append(node("p", "برای این روز فروشی ثبت نشده است."));

  $("villageList").replaceChildren();
  const names = new Set(records.filter(r => r.type === "sale").map(r => r.village));
  for (const n of names) {
    const o = document.createElement("option");
    o.value = n;
    $("villageList").append(o);
  }

  $("records").replaceChildren();
  daily.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  for (const r of daily) {
    const card = document.createElement("article");
    card.className = "record";
    const text = r.type === "sale"
      ? "🚚 " + r.village + " — " + format((r.money || 0) + (r.bags || 0) * (r.bagPrice || 5000)) + " تومان"
      : (r.type === "bake" ? "🔥 پخت: " : "🌾 دریافت آرد: ") + format(r.amount || 0) + " گونی";

    card.append(node("p", text));
    card.append(node("small", new Date(r.createdAt || Date.now()).toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" }) + (r.pending ? " — در انتظار ارسال" : "")));

    if (isOwner) {
      const row = document.createElement("div");
      row.className = "edit-row";
      const edit = node("button", "ویرایش");
      edit.onclick = () => openEditor(r.type, r);
      const del = node("button", "حذف", "delete");
      del.onclick = () => {
        if (!isOwner) return;
        if (confirm("این اطلاعات حذف شود؟")) {
          entries.doc(r.id).delete().catch(() => toast("حذف انجام نشد."));
        }
      };
      row.append(edit, del);
      card.append(row);
    }
    $("records").append(card);
  }
  if (!daily.length) $("records").append(node("p", "هنوز اطلاعاتی ثبت نشده است."));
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
  $("entryPersian").textContent = persianDate($("entryDate").value);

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
  const curEmail = (auth.currentUser?.email || "").toLowerCase().trim();
  if (!isOwner || curEmail !== ownerAllowed) return;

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

    if (!data.village || ![data.bread, data.money, data.bags].every(n => Number.isSafeInteger(n) && n >= 0)) {
      alert("اطلاعات فروش را درست وارد کنید.");
      return;
    }
  } else {
    data.amount = Number($("amount").value);
    if (!Number.isFinite(data.amount) || data.amount <= 0) {
      alert("مقدار گونی معتبر نیست.");
      return;
    }
  }

  const ref = editingId ? entries.doc(editingId) : entries.doc();
  ref.set(data).catch(() => toast("ذخیره در سرور انجام نشد."));
  $("selectedDate").value = data.date;
  $("editor").close();
  toast("درخواست ذخیره ثبت شد.");
});

start();
