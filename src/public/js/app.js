/**
 * FESTIVAL HUB v2 - frontend logic
 * All dynamic actions use fetch() + JSON (no page reloads for data actions).
 */
const APP = window.__APP__ || { user: null, csrfToken: "", settings: {} };

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function toast(message, type = "info") {
  const wrap = $("#toastWrap");
  if (!wrap) return;
  const el = document.createElement("div");
  el.className = `toast toast--${type}`;
  el.textContent = message;
  wrap.appendChild(el);
  setTimeout(() => { el.remove(); }, 3600);
}

function setMessage(el, text, type = "info") {
  if (!el) return;
  el.className = `form-message is-${type}`.replace("form-message", el.classList.contains("inline-message") ? "inline-message" : "form-message");
  if (el.classList.contains("inline-message")) el.className = `inline-message is-${type}`;
  else el.className = `form-message is-${type}`;
  el.textContent = text || "";
}

function setInlineMessage(el, text, type = "info") {
  if (!el) return;
  el.className = `inline-message is-${type}`;
  el.textContent = text || "";
}

function fmtDateTime(iso) {
  if (!iso) return "—";
  const d = new Date(String(iso).replace(" ", "T"));
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString("ru-RU", { day: "2-digit", month: "long", hour: "2-digit", minute: "2-digit" });
}

function fmtDate(iso) {
  if (!iso) return "—";
  const d = new Date(String(iso).replace(" ", "T"));
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString("ru-RU", { day: "2-digit", month: "long", year: "numeric" });
}

function fmtDateShort(iso) {
  if (!iso) return "—";
  const d = new Date(String(iso).replace(" ", "T"));
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric" });
}

function fmtDateRange(starts, ends) {
  const s = new Date(String(starts).replace(" ", "T"));
  const e = new Date(String(ends).replace(" ", "T"));
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return fmtDateTime(starts);
  const sameDay = s.toDateString() === e.toDateString();
  const day = s.toLocaleDateString("ru-RU", { day: "2-digit", month: "long" });
  const st = s.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
  const et = e.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
  if (sameDay) return `${day}, ${st}–${et}`;
  return `${fmtDateTime(starts)} — ${fmtDateTime(ends)}`;
}

function toDateTimeLocal(value) {
  if (!value) return "";
  // "YYYY-MM-DD HH:MM:SS" -> "YYYY-MM-DDTHH:MM"
  const v = String(value).replace(" ", "T");
  return v.slice(0, 16);
}

function debounce(fn, ms = 350) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

async function api(url, options = {}) {
  const opts = { ...options };
  opts.headers = new Headers(options.headers || {});
  opts.credentials = "same-origin";

  // CSRF for mutating requests
  const method = (opts.method || "GET").toUpperCase();
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    opts.headers.set("X-CSRF-Token", APP.csrfToken || "");
  }

  // JSON body convenience
  if (opts.body && !(opts.body instanceof FormData) && typeof opts.body === "object") {
    opts.headers.set("Content-Type", "application/json");
    opts.body = JSON.stringify(opts.body);
  }

  let res;
  try {
    res = await fetch(url, opts);
  } catch (err) {
    return { ok: false, error: "Ошибка сети. Проверьте подключение и попробуйте снова.", code: "NETWORK_ERROR" };
  }

  let data;
  try {
    data = await res.json();
  } catch {
    return { ok: false, error: "Сервер вернул некорректный ответ.", code: "BAD_RESPONSE" };
  }
  return data;
}

function getUser() { return APP.user; }
function isLoggedIn() { return !!APP.user; }
function isOrganizer() { return APP.user && APP.user.role === "organizer"; }

function updateAuthUI() {
  const user = getUser();
  const navLogin = $("#navLogin");
  const navRegister = $("#navRegister");
  const navAccount = $("#navAccount");
  const navLogout = $("#navLogout");
  const navOrganizer = $("#navOrganizer");
  const heroRegisterBtn = $("#heroRegisterBtn");

  if (user) {
    if (navLogin) navLogin.style.display = "none";
    if (navRegister) navRegister.style.display = "none";
    if (navAccount) { navAccount.style.display = ""; navAccount.textContent = "МОЙ КАБИНЕТ"; }
    if (navLogout) navLogout.style.display = "";
    if (navOrganizer) navOrganizer.style.display = user.role === "organizer" ? "" : "none";
    if (heroRegisterBtn) { heroRegisterBtn.textContent = "МОЙ КАБИНЕТ"; heroRegisterBtn.href = "/account"; }
  } else {
    if (navLogin) navLogin.style.display = "";
    if (navRegister) navRegister.style.display = "";
    if (navAccount) navAccount.style.display = "none";
    if (navLogout) navLogout.style.display = "none";
    if (navOrganizer) navOrganizer.style.display = "none";
  }
}

function setupNav() {
  const toggle = $("#navToggle");
  const nav = $("#mainNav");
  const actions = $("#headerActions");
  if (toggle && nav) {
    toggle.addEventListener("click", () => {
      const open = nav.classList.toggle("is-open");
      actions?.classList.toggle("is-open", open);
      toggle.setAttribute("aria-expanded", String(open));
    });
  }

  const logout = $("#navLogout");
  if (logout) {
    logout.addEventListener("click", async () => {
      logout.disabled = true;
      const res = await api("/api/auth/logout", { method: "POST" });
      if (res.ok) {
        APP.user = null;
        updateAuthUI();
        toast("Вы вышли из аккаунта.", "success");
        // If on protected page, go home.
        if (location.pathname.startsWith("/account") || location.pathname.startsWith("/organizer")) {
          location.href = "/";
        } else {
          // Refresh blocks that depend on auth
          loadMyUpcoming();
          // update register buttons on event page
          const btn = $("#registerBtn");
          if (btn) btn.textContent = "ЗАПИСАТЬСЯ";
        }
      } else {
        toast(res.error || "Не удалось выйти.", "error");
      }
      logout.disabled = false;
    });
  }
}

/* -------------------- HOME: catalog -------------------- */
function seatsLabel(free, capacity) {
  if (free <= 0) return `<span class="seats-none">Мест нет</span>`;
  if (free <= Math.max(2, Math.ceil(capacity * 0.15))) return `<span class="seats-low">Осталось ${free}</span>`;
  return `<span class="seats-ok">Свободно ${free}</span>`;
}

function eventCardHtml(ev) {
  const img = ev.image_path
    ? `<img src="${escapeHtml(ev.image_path)}" alt="${escapeHtml(ev.title)}" loading="lazy">`
    : `<div class="card-placeholder"><span class="placeholder-mark">festival hub</span></div>`;
  const badge = ev.free_seats <= 0
    ? `<span class="card-badge card-badge--danger">МЕСТ НЕТ</span>`
    : (new Date(ev.starts_at.replace(" ", "T")) < new Date() ? `<span class="card-badge card-badge--muted">ПРОШЛО</span>` : "");

  return `
    <article class="event-card">
      <a class="event-card-link" href="/events/${encodeURIComponent(ev.slug)}">
        <div class="event-card-media">
          ${img}
          ${badge}
        </div>
        <div class="event-card-body">
          <p class="card-meta">${escapeHtml(fmtDateRange(ev.starts_at, ev.ends_at))}</p>
          <h3 class="card-title">${escapeHtml(ev.title)}</h3>
          <p class="card-excerpt">${escapeHtml(ev.description)}</p>
          <div class="card-footer">
            <div class="card-venue">
              ${escapeHtml(ev.venue_name)}
              <span>${escapeHtml(ev.category_name)}</span>
            </div>
            <div class="card-seats">${seatsLabel(ev.free_seats, ev.capacity)}</div>
          </div>
        </div>
      </a>
    </article>
  `;
}

async function loadMyUpcoming() {
  const section = $("#my-events-section");
  const list = $("#myUpcomingList");
  if (!section || !list) return;
  if (!isLoggedIn()) { section.style.display = "none"; return; }

  section.style.display = "";
  list.innerHTML = `<div class="skeleton-card"></div><div class="skeleton-card"></div><div class="skeleton-card"></div>`;
  const res = await api("/api/my/upcoming");
  if (!res.ok) {
    list.innerHTML = `<div class="state-message state-message--error">Не удалось загрузить ваши мероприятия. ${escapeHtml(res.error || "")}</div>`;
    return;
  }
  const items = res.data || [];
  if (items.length === 0) {
    list.innerHTML = `
      <div class="state-message" style="grid-column:1/-1">
        <p class="state-title">Пока пусто</p>
        <p>Вы не записаны ни на одно ближайшее мероприятие. Выберите событие в афише ниже.</p>
      </div>`;
    return;
  }
  list.innerHTML = items.map((r) => {
    const ev = {
      slug: r.event_slug,
      title: r.event_title,
      description: `Площадка: ${r.venue_name}. Запись подтверждена.`,
      starts_at: r.starts_at,
      ends_at: r.ends_at,
      image_path: r.image_path,
      venue_name: r.venue_name,
      category_name: "Моя запись",
      free_seats: 1,
      capacity: 1
    };
    return eventCardHtml(ev);
  }).join("");
}

function readCatalogFilters() {
  return {
    q: $("#searchInput")?.value.trim() || "",
    category: $("#filterCategory")?.value || "",
    venue: $("#filterVenue")?.value || "",
    date: $("#filterDate")?.value || "",
    sort: $("#filterSort")?.value || "date_asc",
  };
}

let catalogPage = 1;
let catalogLoading = false;

async function loadCatalog(page = 1) {
  const grid = $("#eventsGrid");
  const state = $("#catalogState");
  const count = $("#resultsCount");
  const pagination = $("#pagination");
  if (!grid) return;

  catalogPage = page;
  catalogLoading = true;
  grid.setAttribute("aria-busy", "true");
  state.innerHTML = `<div class="state-message state-message--loading">Загружаем мероприятия…</div>`;

  const f = readCatalogFilters();
  const params = new URLSearchParams();
  if (f.q) params.set("q", f.q);
  if (f.category) params.set("category", f.category);
  if (f.venue) params.set("venue", f.venue);
  if (f.date) params.set("date", f.date);
  if (f.sort) params.set("sort", f.sort);
  params.set("page", String(page));
  params.set("limit", "9");

  const res = await api(`/api/events?${params.toString()}`);
  catalogLoading = false;
  grid.setAttribute("aria-busy", "false");

  if (!res.ok) {
    state.innerHTML = `<div class="state-message state-message--error"><p class="state-title">Не удалось загрузить афишу</p><p>${escapeHtml(res.error || "Ошибка запроса.")} <button class="text-link" id="retryCatalog" type="button">Попробовать ещё раз</button></p></div>`;
    $("#retryCatalog")?.addEventListener("click", () => loadCatalog(catalogPage));
    grid.innerHTML = "";
    pagination.innerHTML = "";
    if (count) count.textContent = "Ошибка";
    return;
  }

  const { items, total, totalPages } = res.data;
  if (count) count.textContent = `Найдено: ${total}`;

  if (!items.length) {
    state.innerHTML = `<div class="state-message"><p class="state-title">Ничего не найдено</p><p>Попробуйте изменить запрос или сбросить фильтры.</p></div>`;
    grid.innerHTML = "";
    pagination.innerHTML = "";
    return;
  }

  state.innerHTML = "";
  grid.innerHTML = items.map(eventCardHtml).join("");
  renderPagination(pagination, page, totalPages, (p) => loadCatalog(p));
}

function renderPagination(container, page, totalPages, onPage) {
  if (!container) return;
  if (totalPages <= 1) { container.innerHTML = ""; return; }
  const buttons = [];
  const add = (label, p, opts = {}) => {
    const dis = opts.disabled ? "disabled" : "";
    const active = opts.active ? "is-active" : "";
    return `<button class="page-btn ${active}" data-page="${p}" ${dis}>${label}</button>`;
  };
  buttons.push(add("←", page - 1, { disabled: page <= 1 }));
  const windowSize = 5;
  let start = Math.max(1, page - Math.floor(windowSize / 2));
  let end = Math.min(totalPages, start + windowSize - 1);
  start = Math.max(1, end - windowSize + 1);
  for (let p = start; p <= end; p++) buttons.push(add(String(p), p, { active: p === page }));
  buttons.push(add("→", page + 1, { disabled: page >= totalPages }));
  container.innerHTML = buttons.join("");
  $$(".page-btn[data-page]", container).forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.disabled) return;
      const p = Number(btn.dataset.page);
      if (p && p !== page) onPage(p);
      // scroll to catalog top on page change
      const catalog = $("#catalog");
      if (catalog) catalog.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });
}

async function initHomePage() {
  const grid = $("#eventsGrid");
  if (!grid) return;

  // Load filters data
  const [cats, venues] = await Promise.all([api("/api/categories"), api("/api/venues")]);
  if (cats.ok) {
    const sel = $("#filterCategory");
    for (const c of cats.data) {
      const opt = document.createElement("option");
      opt.value = c.slug;
      opt.textContent = c.name;
      sel.appendChild(opt);
    }
  }
  if (venues.ok) {
    const sel = $("#filterVenue");
    for (const v of venues.data) {
      const opt = document.createElement("option");
      opt.value = String(v.id);
      opt.textContent = `${v.name} (${v.city})`;
      sel.appendChild(opt);
    }
  }

  // Listeners
  const onFilterChange = debounce(() => loadCatalog(1), 250);
  $("#searchInput")?.addEventListener("input", onFilterChange);
  $("#filterCategory")?.addEventListener("change", () => loadCatalog(1));
  $("#filterVenue")?.addEventListener("change", () => loadCatalog(1));
  $("#filterDate")?.addEventListener("change", () => loadCatalog(1));
  $("#filterSort")?.addEventListener("change", () => loadCatalog(1));
  $("#resetFilters")?.addEventListener("click", () => {
    $("#searchInput").value = "";
    $("#filterCategory").value = "";
    $("#filterVenue").value = "";
    $("#filterDate").value = "";
    $("#filterSort").value = "date_asc";
    loadCatalog(1);
  });

  await Promise.all([loadCatalog(1), loadMyUpcoming()]);
}

/* -------------------- EVENT PAGE -------------------- */
async function initEventPage() {
  const layout = $("#eventLayout");
  const state = $("#eventState");
  if (!layout || !state) return;

  const parts = location.pathname.split("/").filter(Boolean);
  const slug = parts[1];
  if (!parts[0] || parts[0] !== "events" || !slug) {
    state.innerHTML = `<div class="state-message state-message--error">Некорректная ссылка на мероприятие.</div>`;
    return;
  }

  state.innerHTML = `<div class="state-message state-message--loading">Загружаем мероприятие…</div>`;
  const res = await api(`/api/events/${encodeURIComponent(slug)}`);
  if (!res.ok) {
    const msg = res.code === "NOT_FOUND" ? "Мероприятие не найдено. Возможно, оно было удалено." : (res.error || "Ошибка загрузки.");
    state.innerHTML = `<div class="state-message state-message--error"><p class="state-title">Не удалось открыть мероприятие</p><p>${escapeHtml(msg)}</p><p style="margin-top:14px"><a class="btn btn-ghost btn-small" href="/#catalog">К АФИШЕ</a></p></div>`;
    return;
  }

  const { event: ev, myRegistration } = res.data;
  state.innerHTML = "";
  layout.style.display = "";

  document.title = `${ev.title} — FESTIVAL HUB`;
  $("#eventDateLabel").textContent = fmtDateRange(ev.starts_at, ev.ends_at);
  $("#eventTitle").textContent = ev.title;
  $("#eventDescription").textContent = ev.description;
  $("#eventCategory").textContent = ev.category_name;
  $("#eventVenue").textContent = ev.venue_name;
  $("#eventAddress").textContent = `${ev.venue_city}, ${ev.venue_address}`;
  $("#eventStart").textContent = fmtDateTime(ev.starts_at);
  $("#eventEnd").textContent = fmtDateTime(ev.ends_at);
  $("#eventCapacity").textContent = String(ev.capacity);
  $("#eventFreeSeats").textContent = String(ev.free_seats);

  const img = $("#eventImage");
  const ph = $("#eventImagePlaceholder");
  if (ev.image_path) {
    img.src = ev.image_path;
    img.alt = ev.title;
    img.classList.add("is-visible");
    ph.classList.add("is-hidden");
  } else {
    img.classList.remove("is-visible");
    ph.classList.remove("is-hidden");
  }

  const registerBtn = $("#registerBtn");
  const cancelBtn = $("#cancelMyRegistrationBtn");
  const boxTitle = $("#registerBoxTitle");
  const boxText = $("#registerBoxText");
  const msg = $("#eventMessage");

  function updateRegisterUI(eventData, reg) {
    const free = eventData.free_seats;
    $("#eventFreeSeats").textContent = String(free);

    const isConfirmed = reg && reg.status === "confirmed";
    if (isConfirmed) {
      registerBtn.style.display = "none";
      cancelBtn.style.display = "";
      cancelBtn.dataset.regId = String(reg.id);
      boxTitle.textContent = "Вы записаны";
      boxText.textContent = "Место забронировано за вами. Если планы изменились, запись можно отменить.";
      return;
    }

    cancelBtn.style.display = "none";
    registerBtn.style.display = "";
    registerBtn.disabled = false;

    if (!isLoggedIn()) {
      registerBtn.textContent = "ВОЙТИ, ЧТОБЫ ЗАПИСАТЬСЯ";
      boxTitle.textContent = "Нужен аккаунт";
      boxText.textContent = "Запись доступна авторизованным посетителям. Войдите или зарегистрируйтесь — это займёт минуту.";
      return;
    }

    if (free <= 0) {
      registerBtn.disabled = true;
      registerBtn.textContent = "МЕСТ НЕТ";
      boxTitle.textContent = "Свободных мест нет";
      boxText.textContent = "Все места на это мероприятие уже заняты. Загляните в другие события афиши.";
      return;
    }

    registerBtn.textContent = "ЗАПИСАТЬСЯ";
    boxTitle.textContent = "Записаться на мероприятие";
    boxText.textContent = "Место бронируется сразу после подтверждения. Отменить запись можно в личном кабинете.";
  }

  updateRegisterUI(ev, myRegistration);

  registerBtn.addEventListener("click", async () => {
    if (!isLoggedIn()) {
      location.href = `/login?next=${encodeURIComponent(location.pathname)}`;
      return;
    }
    registerBtn.disabled = true;
    registerBtn.textContent = "ЗАПИСЫВАЕМ…";
    setInlineMessage(msg, "", "info");

    const res = await api(`/api/events/${ev.id}/register`, { method: "POST" });
    if (res.ok) {
      setInlineMessage(msg, res.message || "Вы записаны!", "success");
      toast("Место забронировано.", "success");
      // Refresh event data
      const refreshed = await api(`/api/events/${encodeURIComponent(slug)}`);
      if (refreshed.ok) updateRegisterUI(refreshed.data.event, refreshed.data.myRegistration);
      else updateRegisterUI({ ...ev, free_seats: Math.max(0, ev.free_seats - 1) }, { id: res.data.registrationId, status: "confirmed" });
    } else {
      setInlineMessage(msg, res.error || "Не удалось записаться.", "error");
      // refresh to get actual seats/status
      const refreshed = await api(`/api/events/${encodeURIComponent(slug)}`);
      if (refreshed.ok) updateRegisterUI(refreshed.data.event, refreshed.data.myRegistration);
      else {
        registerBtn.disabled = false;
        registerBtn.textContent = "ЗАПИСАТЬСЯ";
      }
    }
  });

  cancelBtn.addEventListener("click", async () => {
    const regId = cancelBtn.dataset.regId;
    if (!regId) return;
    if (!confirm("Отменить запись на это мероприятие?")) return;
    cancelBtn.disabled = true;
    cancelBtn.textContent = "ОТМЕНЯЕМ…";
    setInlineMessage(msg, "", "info");
    const res = await api(`/api/registrations/${encodeURIComponent(regId)}/cancel`, { method: "POST" });
    if (res.ok) {
      setInlineMessage(msg, "Запись отменена. Место снова доступно для других.", "success");
      toast("Запись отменена.", "success");
      const refreshed = await api(`/api/events/${encodeURIComponent(slug)}`);
      if (refreshed.ok) updateRegisterUI(refreshed.data.event, refreshed.data.myRegistration);
    } else {
      setInlineMessage(msg, res.error || "Не удалось отменить запись.", "error");
    }
    cancelBtn.disabled = false;
    cancelBtn.textContent = "ОТМЕНИТЬ ЗАПИСЬ";
  });
}

/* -------------------- AUTH PAGES -------------------- */
function initLoginPage() {
  const form = $("#loginForm");
  if (!form) return;
  if (isLoggedIn()) { location.href = "/account"; return; }
  const msg = $("#loginMessage");
  const submit = $("#loginSubmit");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    submit.disabled = true;
    setMessage(msg, "Входим…", "info");
    const email = $("#loginEmail").value;
    const password = $("#loginPassword").value;
    const res = await api("/api/auth/login", { method: "POST", body: { email, password } });
    if (res.ok) {
      APP.user = res.data.user;
      setMessage(msg, "Успешно. Перенаправляем…", "success");
      const next = new URLSearchParams(location.search).get("next");
      location.href = next && next.startsWith("/") ? next : (APP.user.role === "organizer" ? "/organizer" : "/account");
    } else {
      setMessage(msg, res.error || "Не удалось войти.", "error");
      submit.disabled = false;
    }
  });
}

function initRegisterPage() {
  const form = $("#registerForm");
  if (!form) return;
  if (isLoggedIn()) { location.href = "/account"; return; }
  const msg = $("#registerMessage");
  const submit = $("#registerSubmit");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    submit.disabled = true;
    setMessage(msg, "Создаём аккаунт…", "info");
    const name = $("#regName").value;
    const email = $("#regEmail").value;
    const password = $("#regPassword").value;
    const res = await api("/api/auth/register", { method: "POST", body: { name, email, password } });
    if (res.ok) {
      APP.user = res.data.user;
      setMessage(msg, "Аккаунт создан. Перенаправляем…", "success");
      location.href = "/account";
    } else {
      setMessage(msg, res.error || "Не удалось зарегистрироваться.", "error");
      submit.disabled = false;
    }
  });
}

/* -------------------- ACCOUNT -------------------- */
async function loadMyRegistrations() {
  const body = $("#myRegsBody");
  const cards = $("#myRegsCards");
  const state = $("#myRegsState");
  if (!body) return;
  state.innerHTML = `<div class="state-message state-message--loading">Загружаем ваши записи…</div>`;
  body.innerHTML = "";
  if (cards) cards.innerHTML = "";

  const res = await api("/api/my/registrations");
  if (!res.ok) {
    state.innerHTML = `<div class="state-message state-message--error">${escapeHtml(res.error || "Не удалось загрузить записи.")}</div>`;
    return;
  }
  const items = res.data || [];
  if (!items.length) {
    state.innerHTML = `<div class="state-message"><p class="state-title">Записей пока нет</p><p>После записи мероприятие появится здесь.</p></div>`;
    return;
  }
  state.innerHTML = "";
  body.innerHTML = items.map((r) => {
    const status = r.status === "confirmed"
      ? `<span class="status-pill status-pill--confirmed">подтверждена</span>`
      : `<span class="status-pill status-pill--cancelled">отменена</span>`;
    const action = r.status === "confirmed"
      ? `<button class="btn-danger-text" data-cancel-reg="${r.id}" type="button">Отменить</button>`
      : `<span class="table-muted">—</span>`;
    return `<tr>
      <td><a class="table-link" href="/events/${encodeURIComponent(r.event_slug)}">${escapeHtml(r.event_title)}</a></td>
      <td>${escapeHtml(fmtDateTime(r.starts_at))}</td>
      <td>${escapeHtml(r.venue_name)}</td>
      <td>${status}</td>
      <td>${action}</td>
    </tr>`;
  }).join("");

  $$("[data-cancel-reg]", body).forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.cancelReg;
      if (!confirm("Отменить запись? Место вернётся в доступные.")) return;
      btn.disabled = true;
      const res = await api(`/api/registrations/${encodeURIComponent(id)}/cancel`, { method: "POST" });
      if (res.ok) { toast("Запись отменена.", "success"); loadMyRegistrations(); }
      else { toast(res.error || "Не удалось отменить.", "error"); btn.disabled = false; }
    });
  });
}

async function initAccountPage() {
  const form = $("#profileForm");
  if (!form) return;
  if (!isLoggedIn()) { location.href = "/login?next=/account"; return; }

  $("#accountTitle").textContent = `Привет, ${APP.user.name.split(" ")[0]}`;
  $("#profileName").value = APP.user.name || "";
  $("#profileEmail").value = APP.user.email || "";

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const submit = $("#profileSubmit");
    const msg = $("#profileMessage");
    submit.disabled = true;
    setMessage(msg, "Сохраняем…", "info");
    const payload = {
      name: $("#profileName").value,
      email: $("#profileEmail").value,
      password: $("#profilePassword").value,
    };
    const res = await api("/api/auth/profile", { method: "POST", body: payload });
    if (res.ok) {
      APP.user = res.data.user;
      $("#profilePassword").value = "";
      $("#accountTitle").textContent = `Привет, ${APP.user.name.split(" ")[0]}`;
      setMessage(msg, "Профиль сохранён.", "success");
      toast("Профиль обновлён.", "success");
    } else {
      setMessage(msg, res.error || "Не удалось сохранить.", "error");
    }
    submit.disabled = false;
  });

  $("#refreshRegsBtn")?.addEventListener("click", loadMyRegistrations);
  await loadMyRegistrations();
}

/* -------------------- ORGANIZER -------------------- */
function initAdminTabs() {
  const tabs = $$(".admin-tab");
  if (!tabs.length) return;
  tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      tabs.forEach((t) => { t.classList.remove("is-active"); t.setAttribute("aria-selected", "false"); });
      tab.classList.add("is-active");
      tab.setAttribute("aria-selected", "true");
      const name = tab.dataset.tab;
      $$(".admin-panel").forEach((p) => { p.style.display = p.id === `tab-${name}` ? "" : "none"; });
      // lazy load
      if (name === "registrations") loadAdminRegistrations(1);
      if (name === "catalogs") loadCatalogs();
      if (name === "stats") loadStats();
      if (name === "settings") loadSettingsForm();
    });
  });
}

async function adminLoadEventOptions() {
  const [cats, venues] = await Promise.all([api("/api/categories"), api("/api/venues")]);
  const catSel = $("#eventCategoryInput");
  const venueSel = $("#eventVenueInput");
  if (catSel && cats.ok) {
    catSel.innerHTML = `<option value="">Выберите категорию</option>` + cats.data.map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join("");
  }
  if (venueSel && venues.ok) {
    venueSel.innerHTML = `<option value="">Выберите площадку</option>` + venues.data.map((v) => `<option value="${v.id}">${escapeHtml(v.name)} — ${escapeHtml(v.city)}</option>`).join("");
  }
  // also fill registrations event filter
  const regEventFilter = $("#regEventFilter");
  if (regEventFilter) {
    const evs = await api("/api/admin/events?limit=100&sort=date_desc");
    if (evs.ok) {
      regEventFilter.innerHTML = `<option value="">Все мероприятия</option>` + evs.data.items.map((e) => `<option value="${e.id}">${escapeHtml(e.title)}</option>`).join("");
    }
  }
}

let adminEventsPage = 1;
async function loadAdminEvents(page = 1) {
  adminEventsPage = page;
  const body = $("#adminEventsBody");
  const state = $("#adminEventsState");
  const pag = $("#adminEventsPagination");
  if (!body) return;
  state.innerHTML = `<div class="state-message state-message--loading">Загружаем…</div>`;
  const q = $("#adminEventSearch")?.value.trim() || "";
  const params = new URLSearchParams({ page: String(page), limit: "10", sort: "date_desc" });
  if (q) params.set("q", q);
  const res = await api(`/api/admin/events?${params.toString()}`);
  if (!res.ok) { state.innerHTML = `<div class="state-message state-message--error">${escapeHtml(res.error || "Ошибка загрузки.")}</div>`; return; }
  const { items, totalPages } = res.data;
  if (!items.length) {
    state.innerHTML = `<div class="state-message">Мероприятий не найдено.</div>`;
    body.innerHTML = ""; pag.innerHTML = ""; return;
  }
  state.innerHTML = "";
  body.innerHTML = items.map((ev) => `
    <tr>
      <td>
        <a class="table-link" href="/events/${encodeURIComponent(ev.slug)}" target="_blank" rel="noopener">${escapeHtml(ev.title)}</a>
        <div class="table-muted">${escapeHtml(ev.category_name)} · ${escapeHtml(ev.venue_name)}</div>
      </td>
      <td>${escapeHtml(fmtDateTime(ev.starts_at))}</td>
      <td>${ev.booked_count} / ${ev.capacity}<div class="table-muted">свободно ${ev.free_seats}</div></td>
      <td>
        <div class="table-actions">
          <button class="btn-danger-text" data-edit-event="${ev.id}" type="button">Редактировать</button>
          <button class="btn-danger-text" data-delete-event="${ev.id}" type="button">Удалить</button>
        </div>
      </td>
    </tr>`).join("");
  renderPagination(pag, page, totalPages, (p) => loadAdminEvents(p));

  $$("[data-edit-event]", body).forEach((btn) => btn.addEventListener("click", () => openEventForEdit(Number(btn.dataset.editEvent), items)));
  $$("[data-delete-event]", body).forEach((btn) => btn.addEventListener("click", () => deleteEventById(Number(btn.dataset.deleteEvent))));
}

function openEventForEdit(id, items) {
  const ev = items.find((x) => x.id === id);
  if (!ev) return;
  $("#eventFormTitle").textContent = "Редактирование мероприятия";
  $("#eventId").value = String(ev.id);
  $("#eventTitleInput").value = ev.title;
  $("#eventCategoryInput").value = String(ev.category_id);
  $("#eventVenueInput").value = String(ev.venue_id);
  $("#eventDescriptionInput").value = ev.description;
  $("#eventStartInput").value = toDateTimeLocal(ev.starts_at);
  $("#eventEndInput").value = toDateTimeLocal(ev.ends_at);
  $("#eventCapacityInput").value = String(ev.capacity);
  $("#eventImageInput").value = "";
  $("#removeImageCheck").checked = false;
  $("#removeImageWrap").style.display = ev.image_path ? "" : "none";
  const preview = $("#imagePreview");
  const previewImg = $("#imagePreviewImg");
  if (ev.image_path) { preview.style.display = ""; previewImg.src = ev.image_path; }
  else { preview.style.display = "none"; previewImg.src = ""; }
  setMessage($("#eventFormMessage"), `Редактируем: «${ev.title}».`, "info");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function resetEventForm() {
  $("#eventFormTitle").textContent = "Новое мероприятие";
  $("#eventForm").reset();
  $("#eventId").value = "";
  $("#removeImageWrap").style.display = "none";
  $("#removeImageCheck").checked = false;
  $("#imagePreview").style.display = "none";
  $("#imagePreviewImg").src = "";
  setMessage($("#eventFormMessage"), "", "info");
}

async function deleteEventById(id) {
  if (!confirm("Удалить мероприятие? Это действие нельзя отменить. Записи на мероприятие тоже будут удалены.")) return;
  const res = await api(`/api/admin/events/${id}/delete`, { method: "POST" });
  if (res.ok) {
    toast("Мероприятие удалено.", "success");
    const currentId = Number($("#eventId").value);
    if (currentId === id) resetEventForm();
    loadAdminEvents(adminEventsPage);
    loadStats();
  } else {
    toast(res.error || "Не удалось удалить.", "error");
  }
}

function initEventForm() {
  const form = $("#eventForm");
  if (!form) return;
  $("#eventFormReset").addEventListener("click", resetEventForm);

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const submit = $("#eventFormSubmit");
    const msg = $("#eventFormMessage");
    submit.disabled = true;
    setMessage(msg, "Сохраняем…", "info");

    const id = $("#eventId").value.trim();
    const fd = new FormData();
    fd.set("title", $("#eventTitleInput").value.trim());
    fd.set("category_id", $("#eventCategoryInput").value);
    fd.set("venue_id", $("#eventVenueInput").value);
    fd.set("description", $("#eventDescriptionInput").value.trim());
    fd.set("starts_at", $("#eventStartInput").value);
    fd.set("ends_at", $("#eventEndInput").value);
    fd.set("capacity", $("#eventCapacityInput").value);
    const file = $("#eventImageInput").files[0];
    if (file) fd.set("image", file);
    if ($("#removeImageCheck").checked) fd.set("remove_image", "true");

    const url = id ? `/api/admin/events/${encodeURIComponent(id)}` : "/api/admin/events";
    const res = await api(url, { method: "POST", body: fd });

    if (res.ok) {
      toast(id ? "Мероприятие обновлено." : "Мероприятие создано.", "success");
      setMessage(msg, id ? "Изменения сохранены." : "Мероприятие создано.", "success");
      if (!id) resetEventForm();
      else {
        // keep form in edit mode but update preview if image changed
        if (res.data.image_path) {
          $("#imagePreview").style.display = "";
          $("#imagePreviewImg").src = res.data.image_path;
          $("#removeImageWrap").style.display = "";
          $("#removeImageCheck").checked = false;
        } else {
          $("#imagePreview").style.display = "none";
          $("#removeImageWrap").style.display = "none";
        }
        $("#eventImageInput").value = "";
      }
      await loadAdminEvents(adminEventsPage);
      await adminLoadEventOptions(); // refresh event filter list
    } else {
      setMessage(msg, res.error || "Не удалось сохранить.", "error");
    }
    submit.disabled = false;
  });
}

/* -------------------- ADMIN REGISTRATIONS -------------------- */
let adminRegsPage = 1;
async function loadAdminRegistrations(page = 1) {
  adminRegsPage = page;
  const body = $("#adminRegsBody");
  const state = $("#adminRegsState");
  const pag = $("#adminRegsPagination");
  if (!body) return;
  state.innerHTML = `<div class="state-message state-message--loading">Загружаем записи…</div>`;
  const q = $("#regSearch")?.value.trim() || "";
  const eventId = $("#regEventFilter")?.value || "";
  const date = $("#regDateFilter")?.value || "";
  const params = new URLSearchParams({ page: String(page), limit: "20" });
  if (q) params.set("q", q);
  if (eventId) params.set("eventId", eventId);
  if (date) params.set("date", date);
  const res = await api(`/api/admin/registrations?${params.toString()}`);
  if (!res.ok) { state.innerHTML = `<div class="state-message state-message--error">${escapeHtml(res.error || "Ошибка.")}</div>`; return; }
  const { items, totalPages, total } = res.data;
  if (!items.length) { state.innerHTML = `<div class="state-message">Записей не найдено.</div>`; body.innerHTML = ""; pag.innerHTML = ""; return; }
  state.innerHTML = `<p class="results-count">Всего записей: ${total}</p>`;
  body.innerHTML = items.map((r) => {
    const status = r.status === "confirmed"
      ? `<span class="status-pill status-pill--confirmed">подтверждена</span>`
      : `<span class="status-pill status-pill--cancelled">отменена</span>`;
    const action = r.status === "confirmed"
      ? `<button class="btn-danger-text" data-admin-cancel-reg="${r.id}">Отменить</button>`
      : `<span class="table-muted">—</span>`;
    return `<tr>
      <td>${escapeHtml(r.user_name)}<div class="table-muted">${escapeHtml(r.user_email)}</div></td>
      <td>${escapeHtml(r.event_title)}<div class="table-muted">${escapeHtml(fmtDateTime(r.starts_at))}</div></td>
      <td>${escapeHtml(fmtDateTime(r.created_at))}</td>
      <td>${status}</td>
      <td>${action}</td>
    </tr>`;
  }).join("");
  renderPagination(pag, page, totalPages, (p) => loadAdminRegistrations(p));
  $$("[data-admin-cancel-reg]", body).forEach((btn) => btn.addEventListener("click", async () => {
    const id = btn.dataset.adminCancelReg;
    if (!confirm("Отменить запись участника?")) return;
    btn.disabled = true;
    const res = await api(`/api/admin/registrations/${id}/cancel`, { method: "POST" });
    if (res.ok) { toast("Запись отменена.", "success"); loadAdminRegistrations(adminRegsPage); loadStats(); }
    else { toast(res.error || "Ошибка.", "error"); btn.disabled = false; }
  }));
}

function initAdminRegistrations() {
  $("#regSearchBtn")?.addEventListener("click", () => loadAdminRegistrations(1));
  $("#regSearch")?.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); loadAdminRegistrations(1); } });
  $("#regEventFilter")?.addEventListener("change", () => loadAdminRegistrations(1));
  $("#regDateFilter")?.addEventListener("change", () => loadAdminRegistrations(1));
}

/* -------------------- ADMIN CATALOGS -------------------- */
async function loadCatalogs() {
  await Promise.all([loadCategories(), loadVenues()]);
}

async function loadCategories() {
  const body = $("#categoriesBody");
  if (!body) return;
  const res = await api("/api/categories");
  if (!res.ok) { body.innerHTML = `<tr><td colspan="3">Ошибка загрузки</td></tr>`; return; }
  body.innerHTML = res.data.map((c) => `
    <tr>
      <td>${escapeHtml(c.name)}</td>
      <td class="table-muted">${escapeHtml(c.slug)}</td>
      <td class="table-actions">
        <button class="btn-danger-text" data-edit-cat="${c.id}" data-cat-name="${escapeHtml(c.name)}">Изменить</button>
        <button class="btn-danger-text" data-del-cat="${c.id}">Удалить</button>
      </td>
    </tr>`).join("");
  $$("[data-edit-cat]", body).forEach((btn) => btn.addEventListener("click", () => {
    $("#categoryId").value = btn.dataset.editCat;
    $("#categoryName").value = btn.dataset.catName;
    $("#categoryName").focus();
  }));
  $$("[data-del-cat]", body).forEach((btn) => btn.addEventListener("click", async () => {
    if (!confirm("Удалить категорию?")) return;
    const res = await api(`/api/admin/categories/${btn.dataset.delCat}/delete`, { method: "POST" });
    if (res.ok) { toast("Категория удалена.", "success"); loadCategories(); adminLoadEventOptions(); }
    else toast(res.error || "Ошибка.", "error");
  }));
}

function initCategoryForm() {
  const form = $("#categoryForm");
  if (!form) return;
  $("#categoryReset").addEventListener("click", () => { $("#categoryId").value = ""; $("#categoryName").value = ""; setMessage($("#categoryMessage"), ""); });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = $("#categoryId").value.trim();
    const name = $("#categoryName").value.trim();
    const msg = $("#categoryMessage");
    const url = id ? `/api/admin/categories/${id}` : "/api/admin/categories";
    const res = await api(url, { method: "POST", body: { name } });
    if (res.ok) {
      toast(id ? "Категория обновлена." : "Категория добавлена.", "success");
      setMessage(msg, res.message || "Сохранено.", "success");
      $("#categoryId").value = ""; $("#categoryName").value = "";
      loadCategories(); adminLoadEventOptions();
    } else setMessage(msg, res.error || "Ошибка.", "error");
  });
}

async function loadVenues() {
  const body = $("#venuesBody");
  if (!body) return;
  const res = await api("/api/venues");
  if (!res.ok) { body.innerHTML = `<tr><td colspan="3">Ошибка загрузки</td></tr>`; return; }
  body.innerHTML = res.data.map((v) => `
    <tr>
      <td>${escapeHtml(v.name)}<div class="table-muted">${escapeHtml(v.city)}</div></td>
      <td>${escapeHtml(v.address)}</td>
      <td class="table-actions">
        <button class="btn-danger-text" data-edit-venue="${v.id}" data-vname="${escapeHtml(v.name)}" data-vcity="${escapeHtml(v.city)}" data-vaddr="${escapeHtml(v.address)}">Изменить</button>
        <button class="btn-danger-text" data-del-venue="${v.id}">Удалить</button>
      </td>
    </tr>`).join("");
  $$("[data-edit-venue]", body).forEach((btn) => btn.addEventListener("click", () => {
    $("#venueId").value = btn.dataset.editVenue;
    $("#venueName").value = btn.dataset.vname;
    $("#venueCity").value = btn.dataset.vcity;
    $("#venueAddress").value = btn.dataset.vaddr;
  }));
  $$("[data-del-venue]", body).forEach((btn) => btn.addEventListener("click", async () => {
    if (!confirm("Удалить площадку?")) return;
    const res = await api(`/api/admin/venues/${btn.dataset.delVenue}/delete`, { method: "POST" });
    if (res.ok) { toast("Площадка удалена.", "success"); loadVenues(); adminLoadEventOptions(); }
    else toast(res.error || "Ошибка.", "error");
  }));
}

function initVenueForm() {
  const form = $("#venueForm");
  if (!form) return;
  $("#venueReset").addEventListener("click", () => { form.reset(); $("#venueId").value = ""; setMessage($("#venueMessage"), ""); });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = $("#venueId").value.trim();
    const payload = { name: $("#venueName").value.trim(), city: $("#venueCity").value.trim(), address: $("#venueAddress").value.trim() };
    const url = id ? `/api/admin/venues/${id}` : "/api/admin/venues";
    const res = await api(url, { method: "POST", body: payload });
    const msg = $("#venueMessage");
    if (res.ok) {
      toast(id ? "Площадка обновлена." : "Площадка добавлена.", "success");
      setMessage(msg, res.message || "Сохранено.", "success");
      form.reset(); $("#venueId").value = "";
      loadVenues(); adminLoadEventOptions();
    } else setMessage(msg, res.error || "Ошибка.", "error");
  });
}

/* -------------------- STATS -------------------- */
async function loadStats() {
  const res = await api("/api/admin/stats");
  if (!res.ok) return;
  const d = res.data;
  $("#statEvents").textContent = d.totalEvents;
  $("#statRegs").textContent = d.totalRegistrations;
  $("#statUsers").textContent = d.totalUsers;
  $("#statWeek").textContent = d.registrationsLast7Days;

  const topBody = $("#topEventsBody");
  topBody.innerHTML = d.topEvents.length ? d.topEvents.map((e) => `
    <tr>
      <td>${escapeHtml(e.title)}</td>
      <td>${e.booked_count}</td>
      <td>${e.capacity}</td>
    </tr>`).join("") : `<tr><td colspan="3" class="table-muted">Нет данных</td></tr>`;

  const occBody = $("#occupancyBody");
  occBody.innerHTML = d.occupancy.length ? d.occupancy.map((e) => {
    const pct = e.occupancy_percent;
    const cls = pct >= 80 ? "" : (pct >= 40 ? "occupancy-bar-fill--mid" : "occupancy-bar-fill--low");
    return `<tr>
      <td>${escapeHtml(e.title)}<div class="table-muted">${escapeHtml(fmtDateShort(e.starts_at))}</div></td>
      <td>${e.booked_count} / ${e.capacity}</td>
      <td style="min-width:140px">
        <div>${pct}%</div>
        <div class="occupancy-bar"><div class="occupancy-bar-fill ${cls}" style="width:${Math.min(100,pct)}%"></div></div>
      </td>
    </tr>`;
  }).join("") : `<tr><td colspan="3" class="table-muted">Нет данных</td></tr>`;
}

/* -------------------- SETTINGS -------------------- */
async function loadSettingsForm() {
  const res = await api("/api/settings");
  if (!res.ok) return;
  const s = res.data || {};
  $("#settingFestivalName").value = s.festival_name || "";
  $("#settingFestivalDates").value = s.festival_dates || "";
  $("#settingFestivalCity").value = s.festival_city || "";
}

function initSettingsForm() {
  const form = $("#settingsForm");
  if (!form) return;
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const msg = $("#settingsMessage");
    setMessage(msg, "Сохраняем…", "info");
    const res = await api("/api/admin/settings", {
      method: "POST",
      body: {
        settings: {
          festival_name: $("#settingFestivalName").value.trim(),
          festival_dates: $("#settingFestivalDates").value.trim(),
          festival_city: $("#settingFestivalCity").value.trim(),
        }
      }
    });
    if (res.ok) {
      APP.settings = res.data;
      // Update visible footer immediately
      $("#footerDates").textContent = res.data.festival_dates || "";
      $("#footerCity").textContent = res.data.festival_city || "";
      const aboutDates = $("#aboutDates"); if (aboutDates) aboutDates.textContent = res.data.festival_dates || "";
      const aboutCity = $("#aboutCity"); if (aboutCity) aboutCity.textContent = res.data.festival_city || "";
      const heroDates = $("#heroDates"); if (heroDates) heroDates.textContent = res.data.festival_dates || "";
      setMessage(msg, "Настройки сохранены. Дата/название обновятся на всех страницах.", "success");
      toast("Настройки сохранены.", "success");
    } else {
      setMessage(msg, res.error || "Не удалось сохранить настройки.", "error");
    }
  });
}

async function initOrganizerPage() {
  const badge = $("#adminUserBadge");
  if (!badge) return; // not organizer page
  if (!isLoggedIn() || !isOrganizer()) {
    location.href = "/login?next=/organizer";
    return;
  }
  badge.textContent = `${APP.user.name} · организатор`;
  initAdminTabs();
  initEventForm();
  initAdminRegistrations();
  initCategoryForm();
  initVenueForm();
  initSettingsForm();
  await adminLoadEventOptions();
  await loadAdminEvents(1);
}

/* -------------------- BOOT -------------------- */
document.addEventListener("DOMContentLoaded", () => {
  updateAuthUI();
  setupNav();
  initHomePage();
  initEventPage();
  initLoginPage();
  initRegisterPage();
  initAccountPage();
  initOrganizerPage();
});
