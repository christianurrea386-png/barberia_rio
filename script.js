const DEFAULT_SERVICES = [
  { id: "corte", name: "Corte clásico", description: "Corte a tijera o máquina, terminado a tu pinta.", price_clp: 12000, duration_minutes: 35, icon: "✂", sort_order: 1 },
  { id: "degradado", name: "Fade / degradado", description: "Degradado preciso, de bajo a alto. Tú eliges.", price_clp: 15000, duration_minutes: 45, icon: "◒", sort_order: 2 },
  { id: "barba", name: "Arreglo de barba", description: "Perfilado, toalla caliente y productos de calidad.", price_clp: 9000, duration_minutes: 25, icon: "♧", sort_order: 3 },
  { id: "corte-barba", name: "Corte + barba", description: "El combo completo para salir renovado.", price_clp: 20000, duration_minutes: 60, icon: "✳", sort_order: 4 },
  { id: "afeitado", name: "Afeitado clásico", description: "Ritual tradicional con navaja y toalla caliente.", price_clp: 10000, duration_minutes: 30, icon: "⌁", sort_order: 5 },
  { id: "diseno", name: "Diseño y líneas", description: "Detalles y líneas para darle el toque final.", price_clp: 5000, duration_minutes: 15, icon: "〰", sort_order: 6 }
];

const MEDIA_BUCKET = "barber-media";
let configurationReady = false;
let db = null;

let state = {
  services: [...DEFAULT_SERVICES],
  barbers: [],
  appointments: [],
  reviews: [],
  posts: [],
  schedules: {},
  shifts: {}
};
let currentUser = null;
let supabaseProjectUrl = "";
let authMode = "login";
let selectedRating = 5;
let reviewPhotoFile = null;
let slotRequest = 0;

const $ = (selector) => document.querySelector(selector);
const escapeHTML = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[character]);
const money = (amount) => `$${Number(amount || 0).toLocaleString("es-CL")}`;

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("visible");
  window.clearTimeout(showToast.timeout);
  showToast.timeout = window.setTimeout(() => toast.classList.remove("visible"), 3800);
}

function showError(context, error) {
  console.error(context, error);
  showToast(`${context} ${error && error.message ? error.message : "Intenta nuevamente."}`);
}

function unwrap(result) {
  if (result.error) throw result.error;
  return result.data;
}

function getBarber(id) {
  return state.barbers.find((barber) => barber.id === id);
}

function initials(name) {
  return String(name || "").trim().split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase();
}

function todayInChile() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Santiago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());
  const value = (type) => parts.find((part) => part.type === type).value;
  return `${value("year")}-${value("month")}-${value("day")}`;
}

function formatAppointmentDate(value) {
  return new Intl.DateTimeFormat("es-CL", {
    timeZone: "America/Santiago",
    day: "2-digit",
    month: "2-digit"
  }).format(new Date(value));
}

function formatAppointmentTime(value) {
  return new Intl.DateTimeFormat("es-CL", {
    timeZone: "America/Santiago",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).format(new Date(value));
}

function chileWallTimeToISO(date, time) {
  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  const desiredWallTime = Date.UTC(year, month - 1, day, hour, minute);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Santiago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).formatToParts(new Date(desiredWallTime));
  const value = (type) => Number(parts.find((part) => part.type === type).value);
  const observedWallTime = Date.UTC(value("year"), value("month") - 1, value("day"), value("hour"), value("minute"));
  return new Date(desiredWallTime - (observedWallTime - desiredWallTime)).toISOString();
}

function renderServices() {
  $("#serviceGrid").innerHTML = state.services.map((service, index) => `
    <article class="service-card">
      <div class="service-top"><span class="service-icon">${escapeHTML(service.icon)}</span><span class="service-number">0${index + 1}</span></div>
      <h3>${escapeHTML(service.name)}</h3>
      <p>${escapeHTML(service.description)}</p>
      <div class="service-bottom"><strong>${money(service.price_clp)}</strong><span>· ${service.duration_minutes} min</span><button aria-label="Elegir ${escapeHTML(service.name)}" data-select-service="${escapeHTML(service.id)}">↗</button></div>
    </article>`).join("");
  $("#bookingService").innerHTML = `<option value="">Elige un servicio</option>` + state.services.map((service) =>
    `<option value="${escapeHTML(service.id)}">${escapeHTML(service.name)} · ${money(service.price_clp)}</option>`).join("");
}

function renderBarbers() {
  const activeBarbers = state.barbers.filter((barber) => barber.active !== false);
  const cards = activeBarbers.map((barber, index) => {
    const reviews = state.reviews.filter((review) => review.barber_id === barber.id);
    const rating = reviews.length
      ? (reviews.reduce((sum, review) => sum + Number(review.rating), 0) / reviews.length).toFixed(1)
      : "5.0";
    return `<article class="barber-card">
      <div class="barber-photo">${barber.image_url ? `<img src="${escapeHTML(barber.image_url)}" alt="Perfil de ${escapeHTML(barber.name)}" loading="lazy">` : ""}
        <span class="barber-number">0${index + 1}</span><span class="barber-rating">★ ${rating}</span>
      </div>
      <div class="barber-info"><div><h3>${escapeHTML(barber.name)}</h3><p>${escapeHTML(barber.specialty)}</p></div><button class="round-arrow" aria-label="Reservar con ${escapeHTML(barber.name)}" data-select-barber="${escapeHTML(barber.id)}">↗</button></div>
    </article>`;
  }).join("");
  $("#barberGrid").innerHTML = cards || `<p class="empty-state barber-empty-state">Aún no hay perfiles de barberos para mostrar.</p>`;

  $("#bookingBarber").innerHTML = `<option value="">Elige un barbero</option>` + activeBarbers.map((barber) =>
    `<option value="${escapeHTML(barber.id)}">${escapeHTML(barber.name)}</option>`).join("");
  $("#reviewBarber").innerHTML = `<option value="">¿Quién te atendió?</option>` + activeBarbers.map((barber) =>
    `<option value="${escapeHTML(barber.id)}">${escapeHTML(barber.name)}</option>`).join("");
  renderBarberProfiles(activeBarbers);
}

function renderBarberProfiles(barbers) {
  $("#barberProfiles").innerHTML = barbers.map((barber) => {
    const posts = state.posts.filter((post) => post.barber_id === barber.id);
    const socialLinks = [
      ["Instagram", barber.instagram_url],
      ["TikTok", barber.tiktok_url],
      ["Facebook", barber.facebook_url]
    ].filter(([, url]) => url).map(([label, url]) =>
      `<a class="social-link" href="${escapeHTML(url)}" target="_blank" rel="noopener noreferrer">${label} ↗</a>`
    ).join("");
    const gallery = posts.length ? posts.map((post) => `
      <article class="work-post">
        ${post.media_type === "video"
          ? `<video controls preload="metadata" playsinline src="${escapeHTML(post.media_url)}"></video>`
          : `<img src="${escapeHTML(post.media_url)}" alt="Trabajo de ${escapeHTML(barber.name)}" loading="lazy">`}
        ${post.caption ? `<p>${escapeHTML(post.caption)}</p>` : ""}
      </article>`).join("") : `<p class="empty-state">Pronto compartirá aquí sus trabajos.</p>`;
    return `<article class="barber-profile-card" id="perfil-${escapeHTML(barber.id)}">
      <div class="barber-profile-heading">
        ${barber.image_url ? `<img src="${escapeHTML(barber.image_url)}" alt="" loading="lazy">` : `<span class="avatar">${escapeHTML(initials(barber.name))}</span>`}
        <div><h3>${escapeHTML(barber.name)}</h3><p>${escapeHTML(barber.specialty)}</p></div>
        <button class="button button-outline button-small" data-select-barber="${escapeHTML(barber.id)}">Agendar</button>
      </div>
      ${socialLinks ? `<nav class="barber-social-links" aria-label="Redes sociales de ${escapeHTML(barber.name)}">${socialLinks}</nav>` : ""}
      <div class="work-gallery">${gallery}</div>
    </article>`;
  }).join("");
}

function renderReviews() {
  const reviews = [...state.reviews].slice(-3).reverse();
  $("#reviewList").innerHTML = reviews.map((review) => `
    <article class="review-card">
      <div class="review-stars" aria-label="${Number(review.rating)} de 5 estrellas">${"★".repeat(Number(review.rating))}${"☆".repeat(5 - Number(review.rating))}</div>
      <blockquote>“${escapeHTML(review.text)}”</blockquote>
      ${review.photo_url ? `<img class="review-photo" src="${escapeHTML(review.photo_url)}" alt="Foto compartida por ${escapeHTML(review.author_name)}">` : ""}
      <div class="review-author"><span class="avatar">${escapeHTML(initials(review.author_name))}</span><span><strong>${escapeHTML(review.author_name)}</strong><small>${escapeHTML(review.barber ? `Con ${review.barber.name} · ` : "")}${new Date(review.created_at).toLocaleDateString("es-CL")}</small></span></div>
    </article>`).join("");
}

async function loadPublicData() {
  if (!db) {
    renderServices();
    renderBarbers();
    renderReviews();
    return;
  }
  const [services, barbers, reviews, posts, schedules, shifts] = await Promise.all([
    db.from("services").select("*").eq("active", true).order("sort_order"),
    db.from("barbers").select("*").eq("active", true).order("name"),
    db.from("reviews").select("*, barber:barbers(name)").order("created_at", { ascending: true }),
    db.from("barber_posts").select("*").order("created_at", { ascending: false }),
    db.from("schedules").select("*"),
    db.from("barber_shifts").select("*").eq("status", "closed")
  ]);
  state.services = unwrap(services) || [];
  state.barbers = unwrap(barbers) || [];
  state.reviews = unwrap(reviews) || [];
  state.posts = unwrap(posts) || [];
  state.schedules = Object.fromEntries((unwrap(schedules) || []).map((item) => [item.barber_id, item]));
  state.shifts = Object.fromEntries((unwrap(shifts) || []).map((item) => [`${item.barber_id}:${item.shift_date}`, item]));
  renderServices();
  renderBarbers();
  renderReviews();
  fillTimeOptions().catch((error) => showError("No se pudieron consultar las horas disponibles.", error));
}

async function fillTimeOptions() {
  const request = ++slotRequest;
  const barberId = $("#bookingBarber").value;
  const date = $("#bookingDate").value;
  const service = state.services.find((item) => item.id === $("#bookingService").value);
  const select = $("#bookingTime");
  if (!barberId || !date || !service) {
    select.innerHTML = `<option value="">Elige servicio, barbero y fecha</option>`;
    return;
  }
  if (!db) {
    select.innerHTML = `<option value="">Configura Supabase para habilitar reservas</option>`;
    return;
  }
  select.innerHTML = `<option value="">Buscando horas...</option>`;
  const result = await db.rpc("get_available_slots", {
    p_barber_id: barberId,
    p_date: date,
    p_duration_minutes: service.duration_minutes
  });
  const slots = unwrap(result) || [];
  if (request !== slotRequest) return;
  select.innerHTML = slots.length
    ? `<option value="">Selecciona un horario</option>${slots.map((item) => {
      const time = String(item.slot).slice(0, 5);
      return `<option value="${escapeHTML(time)}">${escapeHTML(time)}</option>`;
    }).join("")}`
    : `<option value="">No hay horas disponibles</option>`;
}

function updateAccountUI() {
  const accountArea = $("#accountArea");
  if (!currentUser) {
    accountArea.innerHTML = `<button class="button button-outline" data-open-auth>Ingresar</button><button class="button button-gold" data-open-auth>Reservar hora <span aria-hidden="true">↗</span></button>`;
    $("#bookingHint").textContent = configurationReady
      ? "Inicia sesión como cliente para reservar."
      : "El administrador debe configurar Supabase para activar las reservas.";
    $("#dashboard").classList.add("hidden");
    return;
  }
  const roleLabel = currentUser.role === "owner" ? "Jefe" : currentUser.role === "barber" ? "Barbero" : "Cliente";
  accountArea.innerHTML = `<a class="account-chip" href="#dashboard">${currentUser.avatar_url ? `<img src="${escapeHTML(currentUser.avatar_url)}" alt="">` : `<span>${escapeHTML(initials(currentUser.name))}</span>`}<span>${escapeHTML(currentUser.name.split(" ")[0])}</span></a><button class="button button-gold" data-dashboard>Mi espacio <span aria-hidden="true">↗</span></button>`;
  $("#bookingHint").textContent = currentUser.role === "client"
    ? "La reserva quedará pendiente hasta que tu barbero la confirme."
    : `${roleLabel}: las reservas las realizan las cuentas de cliente.`;
  $("#dashboard").classList.remove("hidden");
  renderDashboard().catch((error) => showError("No se pudo cargar tu panel.", error));
}

async function syncSession(session) {
  if (!session) {
    currentUser = null;
    updateAccountUI();
    return;
  }
  const profile = unwrap(await db.from("profiles").select("*").eq("id", session.user.id).single());
  currentUser = { ...profile, email: session.user.email };
  await loadPublicData();
  updateAccountUI();
}

function setDateMinimum() {
  const today = todayInChile();
  $("#bookingDate").min = today;
  $("#bookingDate").value = today;
}

function setAuthMode(mode = "login") {
  authMode = mode;
  const registering = mode === "register";
  $("#authTitle").textContent = registering ? "Tu lugar está aquí." : "Qué bueno verte.";
  $("#registerFields").classList.toggle("hidden", !registering);
  $("#authSubmit").innerHTML = `${registering ? "Crear cuenta" : "Ingresar"} <span aria-hidden="true">↗</span>`;
  $("#authPassword").autocomplete = registering ? "new-password" : "current-password";
  document.querySelectorAll("[data-auth-mode]").forEach((button) => button.classList.toggle("active", button.dataset.authMode === mode));
}

function openAuth(mode = "login") {
  setAuthMode(mode);
  $("#authModal").classList.remove("hidden");
  document.body.classList.add("modal-open");
  window.setTimeout(() => $("#authEmail").focus(), 50);
}

function closeAuth() {
  $("#authModal").classList.add("hidden");
  document.body.classList.remove("modal-open");
  $("#authError").textContent = "";
}

async function uploadMedia(file, path, maxBytes, acceptedPrefix) {
  const contentType = getMediaContentType(file);
  if (!file || !contentType || !contentType.startsWith(acceptedPrefix)) {
    throw new Error(acceptedPrefix === "image/" ? "Elige un archivo de imagen válido." : "Elige una imagen o video válido.");
  }
  if (file.size > maxBytes) {
    throw new Error(`El archivo supera el límite de ${Math.round(maxBytes / (1024 * 1024))} MB.`);
  }
  const allowedTypes = ["image/jpeg", "image/png", "image/webp", "image/gif", "video/mp4", "video/webm", "video/quicktime"];
  if (!allowedTypes.includes(contentType)) {
    throw new Error("Formato no compatible. Usa JPG, PNG, WebP, GIF, MP4, WebM o MOV.");
  }
  const result = await db.storage.from(MEDIA_BUCKET).upload(path, file, {
    contentType,
    upsert: false
  });
  unwrap(result);
  return db.storage.from(MEDIA_BUCKET).getPublicUrl(path).data.publicUrl;
}

function getMediaContentType(file) {
  if (!file) return "";
  const allowedTypes = ["image/jpeg", "image/png", "image/webp", "image/gif", "video/mp4", "video/webm", "video/quicktime"];
  if (allowedTypes.includes(file.type)) return file.type;
  const extension = file.name.includes(".") ? file.name.split(".").pop().toLowerCase() : "";
  const typesByExtension = {
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
    gif: "image/gif",
    mp4: "video/mp4",
    webm: "video/webm",
    mov: "video/quicktime"
  };
  return typesByExtension[extension] || "";
}

function normalizeSocialUrl(value, platform) {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url;
  try {
    url = new URL(candidate);
  } catch (error) {
    throw new Error(`El enlace de ${platform} no es válido.`);
  }
  const allowedHosts = {
    instagram: ["instagram.com", "www.instagram.com"],
    tiktok: ["tiktok.com", "www.tiktok.com"],
    facebook: ["facebook.com", "www.facebook.com", "m.facebook.com", "fb.com"]
  };
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error(`El enlace de ${platform} debe ser una dirección web.`);
  }
  if (!allowedHosts[platform].includes(url.hostname.toLowerCase())) {
    throw new Error(`Usa un enlace válido de ${platform}.`);
  }
  url.protocol = "https:";
  return url.toString();
}

function uniqueMediaPath(folder, file) {
  const extension = file.name.includes(".") ? file.name.split(".").pop().replace(/[^a-zA-Z0-9]/g, "") : "";
  const id = window.crypto && window.crypto.randomUUID ? window.crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `${folder}/${id}${extension ? `.${extension}` : ""}`;
}

async function renderDashboard() {
  if (!currentUser) return;
  const barber = state.barbers.find((item) => item.user_id === currentUser.id);
  const roleLabels = { client: "Cliente", barber: "Barbero", owner: "Jefe" };
  $("#dashboardTitle").textContent = currentUser.role === "owner"
    ? "Panel del jefe."
    : currentUser.role === "barber" ? "Tu agenda." : "Mis reservas.";
  $("#profileCard").innerHTML = `
    <div class="profile-avatar">${currentUser.avatar_url ? `<img src="${escapeHTML(currentUser.avatar_url)}" alt="Foto de perfil">` : `<span>${escapeHTML(initials(currentUser.name))}</span>`}</div>
    <div class="profile-copy"><strong>${escapeHTML(currentUser.name)}</strong><span>${escapeHTML(currentUser.email)} · ${roleLabels[currentUser.role] || "Cliente"}${barber ? ` · ${escapeHTML(barber.name)}` : ""}</span></div>
    <label class="upload-button profile-upload" for="profilePhoto">＋ Cambiar foto<input id="profilePhoto" type="file" accept="image/jpeg,image/png,image/webp,image/gif"></label>`;
  $("#clientDashboard").classList.toggle("hidden", currentUser.role !== "client");
  $("#barberDashboard").classList.toggle("hidden", currentUser.role !== "barber");
  $("#ownerDashboard").classList.toggle("hidden", currentUser.role !== "owner");
  if (currentUser.role === "client") await renderClientDashboard();
  if (currentUser.role === "barber") await renderBarberDashboard(barber);
  if (currentUser.role === "owner") await renderOwnerDashboard();
}

function appointmentCard(appointment, mode) {
  const service = state.services.find((item) => item.id === appointment.service_id);
  const barber = getBarber(appointment.barber_id);
  const labels = { pending: "Por confirmar", confirmed: "Confirmada", completed: "Realizada", cancelled: "Cancelada" };
  let actions = "";
  if (mode === "barber" && ["pending", "confirmed"].includes(appointment.status)) {
    actions = `<div class="appointment-actions">
      ${appointment.status === "pending" ? `<button class="button button-gold button-small" data-appointment-action="confirm" data-appointment-id="${appointment.id}">Confirmar</button>` : `<button class="button button-dark button-small" data-appointment-action="complete" data-appointment-id="${appointment.id}">Trabajo realizado</button>`}
      <label class="time-change">Cambiar hora <input type="time" value="${escapeHTML(formatAppointmentTime(appointment.starts_at))}" data-new-time="${appointment.id}"></label>
      <button class="button button-outline button-small" data-appointment-action="reschedule" data-appointment-id="${appointment.id}">Guardar hora</button>
      <button class="button button-quiet button-small" data-appointment-action="cancel" data-appointment-id="${appointment.id}">Cancelar</button>
    </div>`;
  } else if (mode === "client" && ["pending", "confirmed"].includes(appointment.status)) {
    actions = `<button class="button button-quiet button-small" data-appointment-action="cancel" data-appointment-id="${appointment.id}">Cancelar reserva</button>`;
  }
  return `<article class="appointment-card">
    <div class="appointment-date"><strong>${escapeHTML(formatAppointmentDate(appointment.starts_at))}</strong><span>${escapeHTML(formatAppointmentTime(appointment.starts_at))}</span></div>
    <div class="appointment-info"><strong>${escapeHTML(service ? service.name : "Servicio")}</strong><span>${mode === "barber" ? `Cliente: ${escapeHTML(appointment.client_name)}` : `Con ${escapeHTML(barber ? barber.name : "barbero")}`} · ${money(appointment.price_clp)}</span></div>
    <span class="appointment-status status-${escapeHTML(appointment.status)}">${labels[appointment.status] || "Por confirmar"}</span>${actions}
  </article>`;
}

async function fetchAppointments(filters = {}) {
  let query = db.from("appointments").select("*").order("starts_at", { ascending: true });
  for (const [column, value] of Object.entries(filters)) query = query.eq(column, value);
  return unwrap(await query) || [];
}

async function renderClientDashboard() {
  const appointments = await fetchAppointments({ client_id: currentUser.id });
  state.appointments = appointments;
  $("#clientDashboard").innerHTML = `<div class="dashboard-title-row"><h3>Tus visitas</h3><a class="text-link" href="#reservar">＋ Nueva reserva</a></div>
    ${appointments.length ? `<div class="appointment-list">${appointments.map((item) => appointmentCard(item, "client")).join("")}</div>` : `<p class="empty-state">Todavía no tienes reservas. ¡Elige tu próximo corte!</p>`}`;
}

async function renderBarberDashboard(barber) {
  if (!barber) {
    $("#barberDashboard").innerHTML = `<p class="empty-state">No encontramos un perfil de barbero vinculado a esta cuenta. Contacta al jefe.</p>`;
    return;
  }
  const appointments = await fetchAppointments({ barber_id: barber.id });
  state.appointments = appointments;
  const schedule = state.schedules[barber.id] || { opens_at: "10:00", closes_at: "20:00" };
  const today = todayInChile();
  const shift = state.shifts[`${barber.id}:${today}`];
  const posts = state.posts.filter((post) => post.barber_id === barber.id).length;
  $("#barberDashboard").innerHTML = `
    <div class="schedule-editor"><div><h3>Tu horario de atención</h3><p>Horario semanal de martes a sábado. Cerrar la jornada de hoy detiene nuevas reservas para el día.</p></div>
      <label>Desde <input type="time" id="scheduleStart" value="${escapeHTML(String(schedule.opens_at).slice(0, 5))}"></label>
      <label>Hasta <input type="time" id="scheduleEnd" value="${escapeHTML(String(schedule.closes_at).slice(0, 5))}"></label>
      <button class="button button-dark button-small" id="saveSchedule">Guardar horario</button>
      <button class="button ${shift ? "button-quiet" : "button-gold"} button-small" id="closeShift" ${shift ? "disabled" : ""}>${shift ? "Jornada cerrada" : "Cerrar jornada de hoy"}</button>
    </div>
    <form class="social-links-form" id="barberSocialForm">
      <div><h3>Tus redes sociales</h3><p>Agrega los enlaces que aparecerán en tu perfil público. Puedes dejar campos vacíos.</p></div>
      <div class="social-fields">
        <label for="barberInstagram">Instagram<input id="barberInstagram" name="instagram" type="text" inputmode="url" autocomplete="url" maxlength="300" placeholder="instagram.com/tuusuario" value="${escapeHTML(barber.instagram_url || "")}"></label>
        <label for="barberTikTok">TikTok<input id="barberTikTok" name="tiktok" type="text" inputmode="url" autocomplete="url" maxlength="300" placeholder="tiktok.com/@tuusuario" value="${escapeHTML(barber.tiktok_url || "")}"></label>
        <label for="barberFacebook">Facebook<input id="barberFacebook" name="facebook" type="text" inputmode="url" autocomplete="url" maxlength="300" placeholder="facebook.com/tuusuario" value="${escapeHTML(barber.facebook_url || "")}"></label>
      </div>
      <button class="button button-dark button-small" type="submit">Guardar enlaces</button>
    </form>
    <form class="post-form" id="postForm">
      <div><h3>Comparte tu trabajo</h3><p>Selecciona una o varias fotos o videos cortos para tu perfil. Máximo 50 MB por archivo; se aceptan MP4, WebM y MOV.</p></div>
      <textarea id="postCaption" rows="2" maxlength="400" placeholder="Describe este corte (opcional)"></textarea>
      <div class="post-form-bottom"><label class="upload-button" for="postMedia">＋ Fotos o videos<input id="postMedia" type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime,.mov" multiple required></label><span class="photo-name" id="postFileName">${posts} publicaciones · máximo 50 MB por archivo</span><button class="button button-dark button-small" type="submit">Publicar trabajo</button></div>
    </form>
    <div class="dashboard-title-row"><h3>Reservas de tus clientes</h3><span class="subtle-count">${appointments.filter((item) => item.status === "pending").length} pendientes</span></div>
    ${appointments.length ? `<div class="appointment-list">${appointments.map((item) => appointmentCard(item, "barber")).join("")}</div>` : `<p class="empty-state">No tienes reservas todavía. Cuando un cliente te elija, aparecerán aquí.</p>`}`;
}

async function renderOwnerDashboard() {
  const [profiles, barbers, appointments] = await Promise.all([
    db.from("profiles").select("id,name,email,role,created_at").order("created_at", { ascending: false }),
    db.from("barbers").select("*").order("name"),
    db.from("appointments").select("*").order("starts_at", { ascending: false })
  ]);
  const users = unwrap(profiles) || [];
  state.barbers = unwrap(barbers) || [];
  state.appointments = unwrap(appointments) || [];
  const completed = state.appointments.filter((item) => item.status === "completed");
  const reserved = state.appointments.filter((item) => ["pending", "confirmed"].includes(item.status));
  const totalIncome = completed.reduce((sum, item) => sum + Number(item.price_clp), 0);
  const reservedAmount = reserved.reduce((sum, item) => sum + Number(item.price_clp), 0);
  const assignableUsers = users.filter((user) => user.role === "client" || user.role === "barber");
  const barberOptions = state.barbers.map((item) => `<option value="${escapeHTML(item.id)}">${escapeHTML(item.name)}${item.active ? "" : " · inactivo"}</option>`).join("");
  const userOptions = assignableUsers.map((user) => `<option value="${user.id}">${escapeHTML(user.name)} · ${escapeHTML(user.email)}${user.role === "barber" ? " · barbero" : ""}</option>`).join("");
  const barberRows = state.barbers.map((barber) => {
    const assigned = users.find((user) => user.id === barber.user_id);
    return `<form class="manager-barber-row barber-edit-form" data-edit-barber="${escapeHTML(barber.id)}">
      <div class="barber-edit-fields">
        <label>Nombre<input name="name" value="${escapeHTML(barber.name)}" maxlength="60" required></label>
        <label>Especialidad<input name="specialty" value="${escapeHTML(barber.specialty)}" maxlength="100"></label>
        <span>${assigned ? escapeHTML(assigned.email) : "Sin cuenta asignada"} · ${barber.active ? "Activo" : "Inactivo"}</span>
      </div>
      <div class="manager-barber-actions"><button class="button button-dark button-small" type="submit">Guardar cambios</button>
        ${barber.active
          ? `<button class="button button-quiet button-small" type="button" data-remove-barber="${escapeHTML(barber.id)}">Retirar</button>`
          : `<button class="button button-danger button-small" type="button" data-delete-barber="${escapeHTML(barber.id)}">Eliminar definitivamente</button>`}
      </div>
    </form>`;
  }).join("");
  const recent = state.appointments.slice(0, 8);
  $("#ownerDashboard").innerHTML = `
    <div class="owner-summary">
      <article><span>Ingresos realizados</span><strong>${money(totalIncome)}</strong><small>${completed.length} trabajos completados</small></article>
      <article><span>Reservas pendientes</span><strong>${reserved.length}</strong><small>${money(reservedAmount)} por cobrar si se completan</small></article>
      <article><span>Clientes registrados</span><strong>${users.filter((user) => user.role === "client").length}</strong><small>Balance bruto de servicios realizados</small></article>
    </div>
    <div class="owner-management">
      <div class="dashboard-title-row"><h3>Equipo de barberos</h3></div>
      <p class="manager-help">Agrega perfiles con nombre sin ocupar los existentes. Si el barbero necesita gestionar su agenda, asígnale su cuenta después. Retirar a alguien conserva su historial.</p>
      <form class="assign-barber-form new-barber-form" id="createBarberForm">
        <label>Nombre del nuevo barbero<input id="newBarberName" maxlength="60" required placeholder="Ej. Martín Pérez"></label>
        <label>Especialidad<input id="newBarberSpecialty" maxlength="100" placeholder="Ej. Fade y cortes clásicos"></label>
        <button class="button button-gold button-small" type="submit">＋ Agregar perfil</button>
      </form>
      <form class="assign-barber-form" id="assignBarberForm">
        <label>Cuenta<select id="assignBarberUser" required><option value="">Elige una cuenta</option>${userOptions}</select></label>
        <label>Perfil<select id="assignBarberProfile" required><option value="">Elige un perfil</option>${barberOptions}</select></label>
        <label>Especialidad<input id="assignBarberSpecialty" maxlength="100" placeholder="Ej. Fade y cortes clásicos"></label>
        <button class="button button-dark button-small" type="submit">Asignar barbero</button>
      </form>
      <div class="manager-barber-list">${barberRows || `<p class="empty-state">No hay perfiles de barbero.</p>`}</div>
    </div>
    <div class="owner-appointments"><div class="dashboard-title-row"><h3>Actividad reciente</h3><span class="subtle-count">Los ingresos se suman al marcar el trabajo realizado.</span></div>
      ${recent.length ? `<div class="appointment-list">${recent.map((item) => appointmentCard(item, "owner")).join("")}</div>` : `<p class="empty-state">Todavía no hay reservas.</p>`}
    </div>`;
}

async function handleAppointmentAction(button) {
  if (!currentUser) return;
  const appointment = state.appointments.find((item) => item.id === button.dataset.appointmentId);
  if (!appointment) return;
  const action = button.dataset.appointmentAction;
  const changes = {};
  if (action === "confirm" && currentUser.role === "barber") changes.status = "confirmed";
  if (action === "complete" && currentUser.role === "barber") changes.status = "completed";
  if (action === "cancel" && ["barber", "client"].includes(currentUser.role)) changes.status = "cancelled";
  if (action === "reschedule" && currentUser.role === "barber") {
    const input = document.querySelector(`[data-new-time="${appointment.id}"]`);
    const time = input && input.value;
    if (!time) {
      showToast("Elige una hora para cambiar la reserva.");
      return;
    }
    const date = formatDateISOInChile(appointment.starts_at);
    changes.starts_at = chileWallTimeToISO(date, time);
  }
  if (!Object.keys(changes).length) return;
  unwrap(await db.from("appointments").update(changes).eq("id", appointment.id).select().single());
  await renderDashboard();
  await fillTimeOptions();
  showToast(action === "confirm" ? "Reserva confirmada." : action === "complete" ? "Trabajo realizado. El ingreso quedó sumado al balance." : action === "reschedule" ? "Nueva hora guardada." : "Reserva cancelada.");
}

function formatDateISOInChile(value) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Santiago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date(value));
  const get = (type) => parts.find((part) => part.type === type).value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

async function handleAuthSubmit(event) {
  event.preventDefault();
  const error = $("#authError");
  error.textContent = "";
  if (!db) {
    error.textContent = "Falta conectar Supabase. Sigue la guía de configuración del proyecto.";
    return;
  }
  const email = $("#authEmail").value.trim().toLowerCase();
  const password = $("#authPassword").value;
  try {
    if (authMode === "register") {
      const name = $("#authName").value.trim();
      if (name.length < 2) {
        error.textContent = "Escribe tu nombre para crear la cuenta.";
        return;
      }
      const result = unwrap(await db.auth.signUp({ email, password, options: { data: { name } } }));
      if (result.session) {
        await syncSession(result.session);
        closeAuth();
        showToast(`¡Hola, ${currentUser.name.split(" ")[0]}! Tu cuenta está lista.`);
      } else {
        error.textContent = "Revisa tu correo y confirma la cuenta para poder ingresar.";
      }
    } else {
      const result = unwrap(await db.auth.signInWithPassword({ email, password }));
      await syncSession(result.session);
      closeAuth();
      showToast(`¡Hola, ${currentUser.name.split(" ")[0]}! Ya puedes continuar.`);
    }
  } catch (authError) {
    console.error("No se pudo autenticar la cuenta.", authError);
    error.textContent = authError.message || "No se pudo iniciar sesión. Intenta nuevamente.";
  }
}

async function handleGoogleAuth() {
  const error = $("#authError");
  const button = $("#googleAuthButton");
  error.textContent = "";
  if (!db) {
    error.textContent = "Falta conectar Supabase. Sigue la guía de configuración del proyecto.";
    return;
  }
  button.disabled = true;
  try {
    unwrap(await db.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/` }
    }));
  } catch (authError) {
    console.error("No se pudo iniciar sesión con Google.", authError);
    error.textContent = authError.message || "No se pudo iniciar sesión con Google. Intenta nuevamente.";
    button.disabled = false;
  }
}

async function handleBookingSubmit(event) {
  event.preventDefault();
  if (!db) {
    showToast("El administrador debe configurar Supabase para activar las reservas.");
    return;
  }
  if (!currentUser) {
    openAuth("login");
    return;
  }
  if (currentUser.role !== "client") {
    showToast("Las reservas se realizan desde una cuenta de cliente.");
    return;
  }
  const serviceId = $("#bookingService").value;
  const barberId = $("#bookingBarber").value;
  const date = $("#bookingDate").value;
  const time = $("#bookingTime").value;
  if (!serviceId || !barberId || !date || !time) {
    showToast("Completa todos los datos para reservar.");
    return;
  }
  try {
    unwrap(await db.from("appointments").insert({
      client_id: currentUser.id,
      client_name: currentUser.name,
      barber_id: barberId,
      service_id: serviceId,
      starts_at: chileWallTimeToISO(date, time),
      status: "pending"
    }));
    await renderDashboard();
    await fillTimeOptions();
    showToast("¡Reserva solicitada! Tu barbero confirmará la hora.");
    $("#dashboard").scrollIntoView({ behavior: "smooth" });
  } catch (error) {
    showError("No se pudo reservar esa hora. Puede que ya esté ocupada.", error);
    await fillTimeOptions();
  }
}

async function handleReviewSubmit(event) {
  event.preventDefault();
  if (!currentUser) {
    openAuth("login");
    showToast("Ingresa como cliente para dejar tu opinión.");
    return;
  }
  if (currentUser.role !== "client") {
    showToast("Solo las cuentas de cliente pueden publicar opiniones.");
    return;
  }
  const text = $("#reviewText").value.trim();
  const barber = getBarber($("#reviewBarber").value);
  if (!text || !barber) {
    showToast(text ? "Elige al barbero que te atendió." : "Escribe tu opinión antes de publicar.");
    return;
  }
  try {
    const photoUrl = reviewPhotoFile
      ? await uploadMedia(reviewPhotoFile, uniqueMediaPath(`reviews/${currentUser.id}`, reviewPhotoFile), 2 * 1024 * 1024, "image/")
      : null;
    unwrap(await db.from("reviews").insert({
      user_id: currentUser.id,
      author_name: currentUser.name,
      barber_id: barber.id,
      rating: selectedRating,
      text,
      photo_url: photoUrl
    }));
    $("#reviewText").value = "";
    $("#reviewPhoto").value = "";
    $("#photoName").textContent = "Opcional · máximo 2 MB";
    reviewPhotoFile = null;
    await loadPublicData();
    showToast("¡Gracias por compartir tu experiencia!");
  } catch (error) {
    showError("No se pudo publicar la opinión.", error);
  }
}

async function handleProfilePhoto(input) {
  const file = input.files[0];
  if (!file || !currentUser) return;
  try {
    const path = uniqueMediaPath(`profiles/${currentUser.id}`, file);
    const avatarUrl = await uploadMedia(file, path, 2 * 1024 * 1024, "image/");
    unwrap(await db.from("profiles").update({ avatar_url: avatarUrl }).eq("id", currentUser.id));
    currentUser.avatar_url = avatarUrl;
    updateAccountUI();
    showToast("Foto de perfil actualizada.");
  } catch (error) {
    input.value = "";
    showError("No se pudo actualizar la foto de perfil.", error);
  }
}

async function handlePostSubmit(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const barber = state.barbers.find((item) => item.user_id === currentUser.id);
  const input = $("#postMedia");
  const files = Array.from(input.files || []);
  if (!barber) {
    showToast("Tu cuenta aún no está vinculada a un perfil activo de barbero. Contacta al jefe.");
    return;
  }
  if (!files.length) {
    showToast("Elige al menos una foto o video para publicar.");
    return;
  }
  const maxBytes = 50 * 1024 * 1024;
  for (const file of files) {
    const contentType = getMediaContentType(file);
    if (!contentType || !(contentType.startsWith("image/") || contentType.startsWith("video/"))) {
      showToast(`Formato no compatible: ${file.name}. Usa JPG, PNG, WebP, GIF, MP4, WebM o MOV.`);
      return;
    }
    if (file.size > maxBytes) {
      showToast(`${file.name} supera el límite de 50 MB.`);
      return;
    }
  }
  const submitButton = form.querySelector('button[type="submit"]');
  const originalButtonText = submitButton.textContent;
  const fileName = $("#postFileName");
  submitButton.disabled = true;
  try {
    const uploaded = [];
    try {
      for (let index = 0; index < files.length; index += 1) {
        const file = files[index];
        submitButton.textContent = `Subiendo ${index + 1}/${files.length}...`;
        fileName.textContent = `Subiendo ${file.name} (${index + 1}/${files.length})`;
        const path = uniqueMediaPath(barber.id, file);
        const mediaUrl = await uploadMedia(file, path, maxBytes, getMediaContentType(file).startsWith("image/") ? "image/" : "video/");
        uploaded.push({
          path,
          row: {
            barber_id: barber.id,
            media_url: mediaUrl,
            media_type: getMediaContentType(file).startsWith("video/") ? "video" : "image",
            caption: $("#postCaption").value.trim()
          }
        });
      }
      unwrap(await db.from("barber_posts").insert(uploaded.map((item) => item.row)));
    } catch (error) {
      const uploadedPaths = uploaded.map((item) => item.path);
      if (uploadedPaths.length) {
        try {
          unwrap(await db.storage.from(MEDIA_BUCKET).remove(uploadedPaths));
        } catch (cleanupError) {
          console.error("No se pudieron limpiar los archivos de una publicación fallida.", cleanupError);
        }
      }
      throw error;
    }
    $("#postCaption").value = "";
    input.value = "";
    await loadPublicData();
    await renderDashboard();
    showToast(`${uploaded.length === 1 ? "Trabajo publicado" : `${uploaded.length} trabajos publicados`} en tu perfil.`);
  } catch (error) {
    showError("No se pudo publicar el trabajo. Comprueba que Supabase tenga el esquema actualizado y tu perfil esté activo.", error);
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = originalButtonText;
    if (fileName.isConnected && input.files.length) {
      fileName.textContent = `${input.files.length} archivos seleccionados · ${Array.from(input.files).map((file) => file.name).join(", ")}`;
    }
  }
}

async function handleBarberSocialSubmit(event) {
  event.preventDefault();
  const barber = state.barbers.find((item) => item.user_id === currentUser.id);
  if (!barber) {
    showToast("No encontramos tu perfil de barbero vinculado. Contacta al jefe.");
    return;
  }
  try {
    const formData = new FormData(event.currentTarget);
    unwrap(await db.rpc("update_barber_social_links", {
      p_barber_id: barber.id,
      p_instagram_url: normalizeSocialUrl(String(formData.get("instagram") || ""), "instagram"),
      p_tiktok_url: normalizeSocialUrl(String(formData.get("tiktok") || ""), "tiktok"),
      p_facebook_url: normalizeSocialUrl(String(formData.get("facebook") || ""), "facebook")
    }));
    await loadPublicData();
    await renderDashboard();
    showToast("Enlaces sociales actualizados en tu perfil.");
  } catch (error) {
    showError("No se pudieron guardar los enlaces.", error);
  }
}

async function saveBarberSchedule() {
  const barber = state.barbers.find((item) => item.user_id === currentUser.id);
  const opensAt = $("#scheduleStart").value;
  const closesAt = $("#scheduleEnd").value;
  if (!barber || !opensAt || !closesAt || opensAt >= closesAt) {
    showToast("La hora de cierre debe ser posterior a la de apertura.");
    return;
  }
  const activeAppointments = state.appointments.filter((appointment) =>
    ["pending", "confirmed"].includes(appointment.status) && appointment.barber_id === barber.id);
  const outsideHours = activeAppointments.some((appointment) => {
    const service = state.services.find((item) => item.id === appointment.service_id);
    const localTime = formatAppointmentTime(appointment.starts_at);
    const [hour, minute] = localTime.split(":").map(Number);
    const endMinutes = hour * 60 + minute + (service ? service.duration_minutes : appointment.duration_minutes);
    const [closeHour, closeMinute] = closesAt.split(":").map(Number);
    return localTime < opensAt || endMinutes > closeHour * 60 + closeMinute;
  });
  if (outsideHours) {
    showToast("Ajusta o cancela las reservas activas antes de cambiar el horario.");
    return;
  }
  try {
    unwrap(await db.from("schedules").update({ opens_at: opensAt, closes_at: closesAt }).eq("barber_id", barber.id));
    state.schedules[barber.id] = { barber_id: barber.id, opens_at: opensAt, closes_at: closesAt };
    await fillTimeOptions();
    await renderDashboard();
    showToast("Tu horario quedó actualizado.");
  } catch (error) {
    showError("No se pudo guardar el horario.", error);
  }
}

async function closeBarberShift() {
  const barber = state.barbers.find((item) => item.user_id === currentUser.id);
  if (!barber) return;
  const date = todayInChile();
  try {
    unwrap(await db.from("barber_shifts").upsert({
      barber_id: barber.id,
      shift_date: date,
      status: "closed",
      closed_at: new Date().toISOString()
    }));
    state.shifts[`${barber.id}:${date}`] = { status: "closed" };
    await loadPublicData();
    await renderDashboard();
    showToast("Jornada cerrada. Ya no se aceptan nuevas reservas para hoy.");
  } catch (error) {
    showError("No se pudo cerrar la jornada.", error);
  }
}

async function handleLogout() {
  try {
    unwrap(await db.auth.signOut());
    currentUser = null;
    updateAccountUI();
    showToast("Sesión cerrada.");
  } catch (error) {
    showError("No se pudo cerrar la sesión.", error);
  }
}

async function handleAssignBarber(event) {
  event.preventDefault();
  const userId = $("#assignBarberUser").value;
  const barberId = $("#assignBarberProfile").value;
  const specialty = $("#assignBarberSpecialty").value.trim() || null;
  if (!userId || !barberId) {
    showToast("Elige la cuenta y el perfil de barbero.");
    return;
  }
  try {
    unwrap(await db.rpc("assign_barber", {
      p_user_id: userId,
      p_barber_id: barberId,
      p_specialty: specialty
    }));
    await loadPublicData();
    await renderDashboard();
    showToast("Cuenta asignada al equipo de barberos.");
  } catch (error) {
    showError("No se pudo asignar el barbero.", error);
  }
}

async function handleCreateBarberProfile(event) {
  event.preventDefault();
  const name = $("#newBarberName").value.trim();
  const specialty = $("#newBarberSpecialty").value.trim() || null;
  if (name.length < 2) {
    showToast("El nombre del barbero debe tener al menos 2 caracteres.");
    return;
  }
  try {
    unwrap(await db.rpc("create_barber_profile", {
      p_name: name,
      p_specialty: specialty
    }));
    await loadPublicData();
    await renderDashboard();
    showToast("Perfil de barbero agregado. Puedes asignarle una cuenta cuando esté listo.");
  } catch (error) {
    showError("No se pudo agregar el perfil. Revisa que la actualización SQL esté aplicada.", error);
  }
}

async function handleBarberProfileUpdate(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const barberId = form.dataset.editBarber;
  const formData = new FormData(form);
  const name = String(formData.get("name") || "").trim();
  const specialty = String(formData.get("specialty") || "").trim();
  if (name.length < 2) {
    showToast("El nombre del barbero debe tener al menos 2 caracteres.");
    return;
  }
  try {
    const result = await db.from("barbers")
      .update({ name, specialty })
      .eq("id", barberId)
      .select("id")
      .single();
    if (result.error && result.error.code === "42501") {
      throw new Error("Supabase denegó el cambio. Ejecuta: grant update on public.barbers to authenticated;");
    }
    if (result.error && result.error.code === "PGRST116") {
      throw new Error("No se actualizó ningún perfil. Verifica que tu cuenta tenga rol de jefe y permisos en Supabase.");
    }
    unwrap(result);
    await loadPublicData();
    await renderDashboard();
    showToast("Perfil del barbero actualizado.");
  } catch (error) {
    showError("No se pudo actualizar el perfil. Verifica los permisos de Supabase.", error);
  }
}

async function handleRemoveBarber(barberId) {
  if (!window.confirm("¿Retirar este barbero? Su perfil dejará de aceptar reservas, pero el historial se conservará.")) return;
  try {
    unwrap(await db.rpc("remove_barber", { p_barber_id: barberId }));
    await loadPublicData();
    await renderDashboard();
    showToast("Barbero retirado. Su historial se conservó.");
  } catch (error) {
    showError("No se pudo retirar al barbero.", error);
  }
}

function getMediaPath(publicUrl) {
  try {
    const url = new URL(publicUrl);
    const prefix = `/storage/v1/object/public/${MEDIA_BUCKET}/`;
    if (url.origin !== new URL(supabaseProjectUrl).origin || !url.pathname.startsWith(prefix)) return null;
    return decodeURIComponent(url.pathname.slice(prefix.length));
  } catch (error) {
    console.error("No se pudo interpretar la URL del archivo para eliminarlo.", error);
    return null;
  }
}

async function removeBarberMedia(barberId) {
  const [posts, reviews] = await Promise.all([
    db.from("barber_posts").select("media_url").eq("barber_id", barberId),
    db.from("reviews").select("photo_url").eq("barber_id", barberId).not("photo_url", "is", null)
  ]);
  const paths = [...(unwrap(posts) || []).map((post) => getMediaPath(post.media_url)),
    ...(unwrap(reviews) || []).map((review) => getMediaPath(review.photo_url))]
    .filter(Boolean);
  const uniquePaths = [...new Set(paths)];
  for (let index = 0; index < uniquePaths.length; index += 100) {
    unwrap(await db.storage.from(MEDIA_BUCKET).remove(uniquePaths.slice(index, index + 100)));
  }
}

async function handleDeleteBarber(barberId) {
  const barber = state.barbers.find((item) => item.id === barberId);
  if (!barber || barber.active) {
    showToast("Solo puedes eliminar perfiles que ya estén inactivos.");
    return;
  }
  const confirmed = window.confirm(
    `Eliminar definitivamente a ${barber.name}? Se borrarán sus reservas, incluidos trabajos realizados e ingresos, además de publicaciones y opiniones. Esta acción no se puede deshacer.`
  );
  if (!confirmed) return;
  try {
    await removeBarberMedia(barberId);
    unwrap(await db.rpc("delete_inactive_barber", { p_barber_id: barberId }));
    await loadPublicData();
    await renderDashboard();
    showToast("Perfil inactivo y sus datos asociados eliminados.");
  } catch (error) {
    showError("No se pudo eliminar el perfil. Verifica los permisos y la actualización SQL de Supabase.", error);
  }
}

function initializeRating() {
  $("#ratingInput").innerHTML = [1, 2, 3, 4, 5].map((rating) =>
    `<button type="button" class="rating-star ${rating <= selectedRating ? "selected" : ""}" data-rating="${rating}" aria-label="${rating} estrellas" aria-checked="${rating === selectedRating}" role="radio">★</button>`).join("");
}

function applyTheme(theme, persist) {
  const isDark = theme === "dark";
  document.documentElement.dataset.theme = isDark ? "dark" : "light";
  $("#themeToggle").textContent = isDark ? "☀" : "☾";
  $("#themeToggle").setAttribute("aria-label", isDark ? "Cambiar a modo claro" : "Cambiar a modo oscuro");
  $("#themeToggle").setAttribute("aria-pressed", String(isDark));
  if (!persist) return;
  try {
    localStorage.setItem("barberiaBlessedTheme", isDark ? "dark" : "light");
  } catch (error) {
    console.error("No se pudo guardar la preferencia del tema.", error);
    showToast("El tema cambió, pero no se pudo guardar la preferencia.");
  }
}

function initializeTheme() {
  let theme = "light";
  try {
    const savedTheme = localStorage.getItem("barberiaBlessedTheme");
    if (savedTheme === "light" || savedTheme === "dark") theme = savedTheme;
  } catch (error) {
    console.error("No se pudo leer la preferencia del tema.", error);
  }
  applyTheme(theme, false);
  $("#themeToggle").addEventListener("click", () => {
    const nextTheme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    applyTheme(nextTheme, true);
  });
}

async function loadBackendConfiguration() {
  let url = window.LEBU_SUPABASE_URL || "";
  let anonKey = window.LEBU_SUPABASE_ANON_KEY || "";
  if (window.location.protocol !== "file:") {
    const response = await fetch("/api/config", { cache: "no-store" });
    if (response.ok) {
      const config = await response.json();
      url = config.supabaseUrl || url;
      anonKey = config.supabaseAnonKey || anonKey;
    } else if (response.status !== 404) {
      throw new Error(`No se pudo leer la configuración del sitio (HTTP ${response.status}).`);
    }
  }
  return { url, anonKey };
}

async function initializeBackend() {
  try {
    const config = await loadBackendConfiguration();
    configurationReady = Boolean(config.url && config.anonKey && window.supabase && window.supabase.createClient);
    if (!configurationReady) {
      $("#authNotice").textContent = "Falta conectar Supabase. Configura SUPABASE_URL y SUPABASE_ANON_KEY en Vercel.";
      updateAccountUI();
      fillTimeOptions();
      return;
    }
    supabaseProjectUrl = config.url;
    db = window.supabase.createClient(config.url, config.anonKey);
    $("#authNotice").textContent = "Crea tu cuenta de cliente. El jefe asigna los perfiles de barbero.";
    await loadPublicData();
    const session = unwrap(await db.auth.getSession()).session;
    await syncSession(session);
  } catch (error) {
    showError("No se pudo conectar con Supabase.", error);
    updateAccountUI();
  }
}

document.addEventListener("click", (event) => {
  const target = event.target;
  if (!(target instanceof Element)) return;
  if (target.closest("[data-open-auth]")) openAuth("login");
  if (target.closest("[data-dashboard]")) $("#dashboard").scrollIntoView({ behavior: "smooth" });
  const serviceButton = target.closest("[data-select-service]");
  if (serviceButton) {
    $("#bookingService").value = serviceButton.dataset.selectService;
    fillTimeOptions().catch((error) => showError("No se pudieron consultar las horas.", error));
    $("#reservar").scrollIntoView({ behavior: "smooth" });
  }
  const barberButton = target.closest("[data-select-barber]");
  if (barberButton) {
    $("#bookingBarber").value = barberButton.dataset.selectBarber;
    fillTimeOptions().catch((error) => showError("No se pudieron consultar las horas.", error));
    $("#reservar").scrollIntoView({ behavior: "smooth" });
  }
  const authTab = target.closest("[data-auth-mode]");
  if (authTab) setAuthMode(authTab.dataset.authMode);
  const actionButton = target.closest("[data-appointment-action]");
  if (actionButton) handleAppointmentAction(actionButton).catch((error) => showError("No se pudo actualizar la reserva.", error));
  const removeButton = target.closest("[data-remove-barber]");
  if (removeButton) handleRemoveBarber(removeButton.dataset.removeBarber);
  const deleteButton = target.closest("[data-delete-barber]");
  if (deleteButton) handleDeleteBarber(deleteButton.dataset.deleteBarber);
  if (target.closest("#saveSchedule")) saveBarberSchedule();
  if (target.closest("#closeShift")) closeBarberShift();
  if (target.closest("#logoutButton")) handleLogout();
  if (target.closest("#closeAuth") || target.id === "authModal") closeAuth();
  if (target.closest("#menuToggle")) {
    const nav = $("#mainNav");
    nav.classList.toggle("open");
    target.closest("#menuToggle").setAttribute("aria-expanded", String(nav.classList.contains("open")));
  }
  if (target.closest("#mainNav a")) $("#mainNav").classList.remove("open");
});

$("#authForm").addEventListener("submit", handleAuthSubmit);
$("#googleAuthButton").addEventListener("click", handleGoogleAuth);
$("#bookingForm").addEventListener("submit", handleBookingSubmit);
$("#reviewForm").addEventListener("submit", handleReviewSubmit);
$("#bookingBarber").addEventListener("change", () => fillTimeOptions().catch((error) => showError("No se pudieron consultar las horas.", error)));
$("#bookingDate").addEventListener("change", () => fillTimeOptions().catch((error) => showError("No se pudieron consultar las horas.", error)));
$("#bookingService").addEventListener("change", () => fillTimeOptions().catch((error) => showError("No se pudieron consultar las horas.", error)));
$("#reviewPhoto").addEventListener("change", (event) => {
  reviewPhotoFile = event.target.files[0] || null;
  $("#photoName").textContent = reviewPhotoFile ? reviewPhotoFile.name : "Opcional · máximo 2 MB";
});
$("#ratingInput").addEventListener("click", (event) => {
  const button = event.target instanceof Element ? event.target.closest("[data-rating]") : null;
  if (!button) return;
  selectedRating = Number(button.dataset.rating);
  document.querySelectorAll(".rating-star").forEach((star) => {
    const selected = Number(star.dataset.rating) <= selectedRating;
    star.classList.toggle("selected", selected);
    star.setAttribute("aria-checked", String(Number(star.dataset.rating) === selectedRating));
  });
});
document.addEventListener("change", (event) => {
  if (event.target instanceof HTMLInputElement && event.target.id === "profilePhoto") {
    handleProfilePhoto(event.target);
  }
  if (event.target instanceof HTMLInputElement && event.target.id === "postMedia") {
    const files = Array.from(event.target.files || []);
    $("#postFileName").textContent = files.length
      ? `${files.length} archivos seleccionados · ${files.map((file) => file.name).join(", ")}`
      : "Máximo 50 MB por archivo";
  }
});
document.addEventListener("submit", (event) => {
  if (event.target.id === "postForm") handlePostSubmit(event);
  if (event.target.id === "barberSocialForm") handleBarberSocialSubmit(event);
  if (event.target.id === "assignBarberForm") handleAssignBarber(event);
  if (event.target.id === "createBarberForm") handleCreateBarberProfile(event);
  if (event.target.matches("[data-edit-barber]")) handleBarberProfileUpdate(event);
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !$("#authModal").classList.contains("hidden")) closeAuth();
});

renderServices();
renderBarbers();
renderReviews();
initializeRating();
setDateMinimum();
initializeTheme();
initializeBackend();
