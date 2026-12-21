firebase.initializeApp(firebaseConfig);

const auth = firebase.auth();
const db = firebase.firestore();

const $ = id => document.getElementById(id);

const format = n =>
  Number(n).toLocaleString("fa-IR", {
    maximumFractionDigits: 2
  });

const bagPrice = 5000;

let records = [];
let isOwner = false;
let currentType = "";
let editingId = null;
let unsubscribe = null;
let toastTimer;

const entries = db.collection("entries");

const titles = {
  sale: "ثبت فروش روستا",
  bake: "ثبت پخت روزانه",
  receive: "ثبت آرد دریافتی"
};

function localDate() {
  const d = new Date();

  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0")
  ].join("-");
}

function persianDate(value) {
  if (!value) return "";

  return new Intl.DateTimeFormat(
    "fa-IR-u-ca-persian",
    {
      year: "numeric",
      month: "long",
      day: "numeric"
    }
  ).format(new Date(value + "T12:00:00"));
}

function toast(text) {
  $("toast").textContent = text;
  $("toast").hidden = false;

  clearTimeout(toastTimer);

  toastTimer = setTimeout(() => {
    $("toast").hidden = true;
  }, 3500);
}

function node(tag, text, className = "") {
  const item = document.createElement(tag);
  item.textContent = text;
  item.className = className;
  return item;
}

$("selectedDate").value = localDate();
$("today").textContent = persianDate(localDate());

$("selectedDate").addEventListener("change", render);

$("entryDate").addEventListener("change", () => {
  $("entryPersian").textContent =
    persianDate($("entryDate").value);
});

$("loginForm").addEventListener("submit", async event => {
  event.preventDefault();

  $("loginMessage").textContent = "در حال ورود...";

  try {
    await auth.signInWithEmailAndPassword(
      $("email").value.trim(),
      $("password").value
    );

    $("password").value = "";
    $("loginMessage").textContent = "";
  } catch (error) {
    $("loginMessage").textContent =
      "ورود ناموفق بود؛ اینترنت و مشخصات حساب را بررسی کنید.";
  }
});

$("logout").onclick = async () => {
  if (records.some(r => r.pending)) {
    toast("ابتدا اجازه دهید اطلاعات ارسال شوند.");
    return;
  }

  await auth.signOut();
};

async function start() {
  try {
    await db.enablePersistence({
      synchronizeTabs: true
    });
  } catch (error) {
    toast("ذخیره آفلاین دائمی در این مرورگر فعال نشد.");
  }

  auth.onAuthStateChanged(user => {
    if (unsubscribe) {
      unsubscribe();
      unsubscribe = null;
    }

    records = [];
    isOwner = false;

    $("manager").hidden = true;
    $("editor").close();

    if (!user) {
      $("app").hidden = true;
      $("login").hidden = false;
      return;
    }

    if (user.uid !== OWNER_UID &&
        user.uid !== VIEWER_UID) {
      auth.signOut();
      $("loginMessage").textContent =
        "این حساب اجازه ورود ندارد.";
      return;
    }

    isOwner = user.uid === OWNER_UID;

    $("login").hidden = true;
    $("app").hidden = false;

    $("manager").hidden = !isOwner;

    $("role").textContent = isOwner
      ? "👑 مدیر نانوایی"
      : "👁️ مشاهده‌گر";

    render();

    unsubscribe = entries.onSnapshot(
      { includeMetadataChanges: true },

      snapshot => {
        records = snapshot.docs.map(doc => ({
          ...doc.data(),
          id: doc.id,
          pending: doc.metadata.hasPendingWrites
        }));

        if (snapshot.metadata.hasPendingWrites) {
          $("status").textContent =
            "🟡 اطلاعات در انتظار ارسال";
        } else if (snapshot.metadata.fromCache) {
          $("status").textContent =
            "🟠 نمایش اطلاعات ذخیره‌شده";
        } else {
          $("status").textContent =
            "🟢 اطلاعات همگام‌سازی شده";
        }

        render();
      },

      () => {
        $("status").textContent =
          "🔴 خطای دریافت اطلاعات یا دسترسی";
      }
    );
  });
}

function render() {
  const date = $("selectedDate").value;

  $("persianDate").textContent = persianDate(date);

  const daily = records.filter(r => r.date === date);

  const sales = daily.filter(r => r.type === "sale");

  const money = sales.reduce(
    (sum, r) => sum + r.money, 0
  );

  const bagMoney = sales.reduce(
    (sum, r) => sum + r.bags * r.bagPrice, 0
  );

  const bags = sales.reduce(
    (sum, r) => sum + r.bags, 0
  );

  const bread = sales.reduce(
    (sum, r) => sum + r.bread, 0
  );

  const baked = daily.reduce((sum, r) =>
    sum + (r.type === "bake" ? r.amount : 0), 0
  );

  const inventory = records.reduce((sum, r) => {
    if (r.type === "receive") return sum + r.amount;
    if (r.type === "bake") return sum - r.amount;
    return sum;
  }, 0);

  $("total").textContent = format(money + bagMoney);
  $("breadMoney").textContent = format(money);
  $("bagMoney").textContent = format(bagMoney);
  $("bagCount").textContent = format(bags);
  $("breadCount").textContent = format(bread);
  $("baked").textContent = format(baked);
  $("stock").textContent = format(inventory);

  $("stock").style.color =
    inventory < 10 ? "#c43d31" : "";

  const groups = new Map();

  for (const sale of sales) {
    if (!groups.has(sale.village)) {
      groups.set(sale.village, {
        bread: 0,
        bags: 0,
        money: 0,
        bagMoney: 0
      });
    }

    const g = groups.get(sale.village);

    g.bread += sale.bread;
    g.bags += sale.bags;
    g.money += sale.money;
    g.bagMoney += sale.bags * sale.bagPrice;
  }

  $("villages").replaceChildren();

  for (const [name, g] of groups) {
    const card = document.createElement("article");
    card.className = "report";

    card.append(
      node("h3", "🏘️ " + name),

      node("p",
        "🫓 تعداد نان: " + format(g.bread)),

      node("p",
        "🛍️ تعداد نایلون: " + format(g.bags)),

      node("p",
        "مبلغ نان: " + format(g.money) + " تومان"),

      node("p",
        "مبلغ نایلون: " +
        format(g.bagMoney) + " تومان"),

      node("strong",
        "جمع کل: " +
        format(g.money + g.bagMoney) + " تومان")
    );

    $("villages").append(card);
  }

  if (!groups.size) {
    $("villages").append(
      node("p", "برای این روز فروشی ثبت نشده است.")
    );
  }

  $("villageList").replaceChildren();

  const names = new Set(
    records.filter(r => r.type === "sale")
      .map(r => r.village)
  );

  for (const name of names) {
    const option = document.createElement("option");
    option.value = name;
    $("villageList").append(option);
  }

  $("records").replaceChildren();

  daily.sort((a, b) => b.createdAt - a.createdAt);

  for (const r of daily) {
    const card = document.createElement("article");
    card.className = "record";

    const text = r.type === "sale"
      ? "🚚 " + r.village + " — " +
        format(r.money + r.bags * r.bagPrice) +
        " تومان"
      : (r.type === "bake"
          ? "🔥 پخت: "
          : "🌾 دریافت آرد: ") +
        format(r.amount) + " گونی";

    card.append(node("p", text));

    card.append(
      node("small",
        new Date(r.createdAt).toLocaleTimeString(
          "fa-IR",
          { hour: "2-digit", minute: "2-digit" }
        ) + (r.pending ? " — در انتظار ارسال" : ""))
    );

    if (isOwner) {
      const row = document.createElement("div");
      row.className = "edit-row";

      const edit = node("button", "ویرایش");
      edit.onclick = () => openEditor(r.type, r);

      const del = node("button", "حذف", "delete");

      del.onclick = () => {
        if (!isOwner) return;

        if (confirm("این اطلاعات حذف شود؟")) {
          entries.doc(r.id).delete().catch(() => {
            toast("حذف اطلاعات انجام نشد.");
          });
        }
      };

      row.append(edit, del);
      card.append(row);
    }

    $("records").append(card);
  }

  if (!daily.length) {
    $("records").append(
      node("p", "هنوز اطلاعاتی ثبت نشده است.")
    );
  }
}

function updatePreview() {
  const money = Number($("money").value) || 0;
  const bags = Number($("bags").value) || 0;

  $("bagPreview").textContent =
    format(bags * bagPrice) + " تومان";

  $("sumPreview").textContent =
    format(money + bags * bagPrice) + " تومان";
}

$("money").addEventListener("input", updatePreview);
$("bags").addEventListener("input", updatePreview);

function openEditor(type, record = null) {
  if (!isOwner) return;

  currentType = type;
  editingId = record ? record.id : null;

  $("entryForm").reset();

  $("formTitle").textContent = record
    ? "ویرایش اطلاعات"
    : titles[type];

  $("entryDate").value =
    record?.date || $("selectedDate").value;

  $("entryPersian").textContent =
    persianDate($("entryDate").value);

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

  $("editor").showModal();
}

document.querySelectorAll("[data-form]").forEach(button => {
  button.onclick = () => openEditor(button.dataset.form);
});

$("cancel").onclick = () => $("editor").close();

$("entryForm").addEventListener("submit", event => {
  event.preventDefault();

  if (!isOwner || auth.currentUser?.uid !== OWNER_UID) {
    return;
  }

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

    if (!data.village ||
        ![data.bread, data.money, data.bags].every(
          n => Number.isSafeInteger(n) && n >= 0
        )) {
      alert("اطلاعات فروش را درست وارد کنید.");
      return;
    }
  } else {
    data.amount = Number($("amount").value);

    if (!Number.isFinite(data.amount) ||
        data.amount <= 0) {
      alert("مقدار گونی معتبر نیست.");
      return;
    }
  }

  const ref = editingId
    ? entries.doc(editingId)
    : entries.doc();

  ref.set(data).catch(() => {
    toast("ذخیره در سرور انجام نشد؛ اطلاعات را بررسی کنید.");
  });

  $("selectedDate").value = data.date;

  $("editor").close();

  toast("درخواست ذخیره ثبت شد.");
});

start();

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js")
    .catch(() => {
      toast("بارگذاری آفلاین فعال نشد.");
    });
}
