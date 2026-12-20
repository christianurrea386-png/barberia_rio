const SERVICES = [
  { id: "corte", name: "Corte clásico", description: "Corte a tijera o máquina, terminado a tu pinta.", price: 12000, duration: 35, icon: "✂" },
  { id: "degradado", name: "Fade / degradado", description: "Degradado preciso, de bajo a alto. Tú eliges.", price: 15000, duration: 45, icon: "◒" },
  { id: "barba", name: "Arreglo de barba", description: "Perfilado, toalla caliente y productos de calidad.", price: 9000, duration: 25, icon: "♧" },
  { id: "corte-barba", name: "Corte + barba", description: "El combo completo para salir renovado.", price: 20000, duration: 60, icon: "✳" },
  { id: "afeitado", name: "Afeitado clásico", description: "Ritual tradicional con navaja y toalla caliente.", price: 10000, duration: 30, icon: "⌁" },
  { id: "diseno", name: "Diseño y líneas", description: "Detalles y líneas para darle el toque final.", price: 5000, duration: 15, icon: "〰" }
];

const BARBERS = [
  { id: "matias", name: "Matías Rojas", specialty: "Fade & cortes modernos", initials: "MR", image: "https://images.unsplash.com/photo-1503951914875-452162b0f3f1?auto=format&fit=crop&w=700&q=80" },
  { id: "benja", name: "Benjamín Soto", specialty: "Corte clásico & barba", initials: "BS", image: "https://images.unsplash.com/photo-1621605815971-fbc98d665033?auto=format&fit=crop&w=700&q=80" },
  { id: "nico", name: "Nicolás Vera", specialty: "Diseño & estilo personal", initials: "NV", image: "https://images.unsplash.com/photo-1599351431202-1e0f0137899a?auto=format&fit=crop&w=700&q=80" }
];

const STORAGE_KEY = "lebuRioBarberia_v1";
const defaultState = {
  users: [],
  appointments: [],
  reviews: [
    { id: "seed-1", name: "Diego M.", barberId: "matias", barberName: "Matías Rojas", rating: 5, text: "El fade quedó impecable y la atención un 7. Ya tengo mi próxima hora lista.", date: "Hace 2 días" },
    { id: "seed-2", name: "Francisca A.", barberId: "benja", barberName: "Benjamín Soto", rating: 5, text: "Buena conversa, puntual y el corte tal como lo pedí. Se agradece el detalle.", date: "Hace 1 semana" }
  ],
  schedules: {}
};

let state = loadState();
let currentUser = null;
let authMode = "login";
let selectedRating = 5;
let reviewPhotoData = "";

const $ = (selector) => document.querySelector(selector);
const escapeHTML = (value) => String(value).replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[character]);
const money = (amount) => `$${amount.toLocaleString("es-CL")}`;

function loadState() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return JSON.parse(JSON.stringify(defaultState));
    const parsed = JSON.parse(saved);
    return {
      ...JSON.parse(JSON.stringify(defaultState)),
      ...parsed,
      users: Array.isArray(parsed.users) ? parsed.users : [],
      appointments: Array.isArray(parsed.appointments) ? parsed.appointments : [],
      reviews: Array.isArray(parsed.reviews) ? parsed.reviews : defaultState.reviews,
      schedules: parsed.schedules && typeof parsed.schedules === "object" ? parsed.schedules : {}
    };
  } catch (error) {
    console.error("No se pudieron leer los datos guardados.", error);
    return JSON.parse(JSON.stringify(defaultState));
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch (error) {
    console.error("No se pudieron guardar los cambios.", error);
    showToast("No se pudo guardar. Puede que el almacenamiento del navegador esté lleno.");
    return false;
  }
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("visible");
  window.clearTimeout(showToast.timeout);
  showToast.timeout = window.setTimeout(() => toast.classList.remove("visible"), 3800);
}

function getBarber(id) {
  return BARBERS.find((barber) => barber.id === id);
}

function getSchedule(barberId) {
  return state.schedules[barberId] || { start: "10:00", end: "20:00" };
}

function timeInMinutes(time) {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

function appointmentsOverlap(barberId, date, time, duration, exceptId) {
  const start = timeInMinutes(time);
  const end = start + duration;
  return state.appointments.some((appointment) => {
    if (appointment.id === exceptId || appointment.barberId !== barberId || appointment.date !== date || appointment.status === "cancelled") return false;
    const bookedStart = timeInMinutes(appointment.time);
    const service = SERVICES.find((item) => item.id === appointment.serviceId);
    const bookedEnd = bookedStart + (service ? service.duration : 30);
    return start < bookedEnd && bookedStart < end;
  });
}

function renderServices() {
  $("#serviceGrid").innerHTML = SERVICES.map((service, index) => `
    <article class="service-card">
      <div class="service-top"><span class="service-icon">${service.icon}</span><span class="service-number">0${index + 1}</span></div>
      <h3>${escapeHTML(service.name)}</h3>
      <p>${escapeHTML(service.description)}</p>
      <div class="service-bottom"><strong>${money(service.price)}</strong><span>· ${service.duration} min</span><button aria-label="Elegir ${escapeHTML(service.name)}" data-select-service="${service.id}">↗</button></div>
    </article>`).join("");
  $("#bookingService").innerHTML = `<option value="">Elige un servicio</option>` + SERVICES.map((service) =>
    `<option value="${service.id}">${escapeHTML(service.name)} · ${money(service.price)}</option>`).join("");
}

function renderBarbers() {
  $("#barberGrid").innerHTML = BARBERS.map((barber, index) => {
    const reviews = state.reviews.filter((review) => review.barberId === barber.id);
    const rating = reviews.length ? (reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length).toFixed(1) : "5.0";
    return `<article class="barber-card">
      <div class="barber-photo" style="background-image:url('${barber.image}')"><span class="barber-number">0${index + 1}</span><span class="barber-rating">★ ${rating}</span></div>
      <div class="barber-info"><div><h3>${escapeHTML(barber.name)}</h3><p>${escapeHTML(barber.specialty)}</p></div><button class="round-arrow" aria-label="Reservar con ${escapeHTML(barber.name)}" data-select-barber="${barber.id}">↗</button></div>
    </article>`;
  }).join("");
  $("#bookingBarber").innerHTML = `<option value="">Elige un barbero</option>` + BARBERS.map((barber) =>
    `<option value="${barber.id}">${escapeHTML(barber.name)}</option>`).join("");
  $("#reviewBarber").innerHTML = `<option value="">¿Quién te atendió?</option>` + BARBERS.map((barber) =>
    `<option value="${barber.id}">${escapeHTML(barber.name)}</option>`).join("");
  $("#authBarber").innerHTML = BARBERS.map((barber) => `<option value="${barber.id}">${escapeHTML(barber.name)}</option>`).join("");
}

function renderReviews() {
  const reviews = [...state.reviews].slice(-3).reverse();
  $("#reviewList").innerHTML = reviews.map((review) => `
    <article class="review-card">
      <div class="review-stars" aria-label="${review.rating} de 5 estrellas">${"★".repeat(review.rating)}${"☆".repeat(5 - review.rating)}</div>
      <blockquote>“${escapeHTML(review.text)}”</blockquote>
      ${review.photo ? `<img class="review-photo" src="${review.photo}" alt="Foto compartida por ${escapeHTML(review.name)}">` : ""}
      <div class="review-author"><span class="avatar">${escapeHTML(review.name.split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase())}</span><span><strong>${escapeHTML(review.name)}</strong><small>${escapeHTML(review.barberName ? `Con ${review.barberName} · ` : "")}${escapeHTML(review.date)}</small></span></div>
    </article>`).join("");
}

function fillTimeOptions() {
  const barberId = $("#bookingBarber").value;
  const date = $("#bookingDate").value;
  const select = $("#bookingTime");
  if (!barberId || !date) {
    select.innerHTML = `<option value="">Elige primero barbero y fecha</option>`;
    return;
  }
  const day = new Date(`${date}T12:00:00`).getDay();
  if (day === 0 || day === 1) {
    select.innerHTML = `<option value="">Cerrado ese día</option>`;
    return;
  }
  const schedule = getSchedule(barberId);
  const [startHour, startMinute] = schedule.start.split(":").map(Number);
  const [endHour, endMinute] = schedule.end.split(":").map(Number);
  const start = startHour * 60 + startMinute;
  const end = endHour * 60 + endMinute;
  const selectedService = SERVICES.find((service) => service.id === $("#bookingService").value);
  const duration = selectedService ? selectedService.duration : 30;
  const now = new Date();
  const today = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const options = [];
  for (let minutes = start; minutes + 30 <= end; minutes += 30) {
    const time = `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
    if (minutes + duration <= end && !(date === today && minutes <= currentMinutes) && !appointmentsOverlap(barberId, date, time, duration)) options.push(time);
  }
  select.innerHTML = options.length
    ? `<option value="">Selecciona un horario</option>${options.map((time) => `<option value="${time}">${time}</option>`).join("")}`
    : `<option value="">No hay horas disponibles</option>`;
}

function updateAccountUI() {
  const accountArea = $("#accountArea");
  if (!currentUser) {
    accountArea.innerHTML = `<button class="button button-outline" data-open-auth>Ingresar</button><button class="button button-gold" data-open-auth>Reservar hora <span aria-hidden="true">↗</span></button>`;
    $("#bookingHint").textContent = "Inicia sesión como cliente para reservar.";
    $("#dashboard").classList.add("hidden");
    return;
  }
  accountArea.innerHTML = `<a class="account-chip" href="#dashboard">${currentUser.photo ? `<img src="${currentUser.photo}" alt="">` : `<span>${escapeHTML(initials(currentUser.name))}</span>`}<span>${escapeHTML(currentUser.name.split(" ")[0])}</span></a><button class="button button-gold" data-dashboard>Mi espacio <span aria-hidden="true">↗</span></button>`;
  $("#bookingHint").textContent = currentUser.role === "client" ? "La reserva quedará pendiente hasta que tu barbero la confirme." : "Las reservas las realizan las cuentas de cliente.";
  $("#dashboard").classList.remove("hidden");
  renderDashboard();
}

function initials(name) {
  return name.trim().split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase();
}

function renderDashboard() {
  if (!currentUser) return;
  const barber = currentUser.role === "barber" ? getBarber(currentUser.barberId) : null;
  $("#dashboardTitle").textContent = currentUser.role === "barber" ? "Tu agenda." : "Mis reservas.";
  $("#profileCard").innerHTML = `
    <div class="profile-avatar">${currentUser.photo ? `<img src="${currentUser.photo}" alt="Foto de perfil">` : `<span>${escapeHTML(initials(currentUser.name))}</span>`}</div>
    <div class="profile-copy"><strong>${escapeHTML(currentUser.name)}</strong><span>${escapeHTML(currentUser.email)} · ${barber ? `Barbero · ${escapeHTML(barber.name)}` : "Cliente"}</span></div>
    <label class="upload-button profile-upload" for="profilePhoto">＋ Cambiar foto<input id="profilePhoto" type="file" accept="image/*"></label>`;
  $("#clientDashboard").classList.toggle("hidden", currentUser.role !== "client");
  $("#barberDashboard").classList.toggle("hidden", currentUser.role !== "barber");
  if (currentUser.role === "client") renderClientDashboard();
  if (currentUser.role === "barber") renderBarberDashboard();
}

function appointmentCard(appointment, barberMode) {
  const service = SERVICES.find((item) => item.id === appointment.serviceId);
  const barber = getBarber(appointment.barberId);
  const client = state.users.find((user) => user.id === appointment.userId);
  const statusLabel = { pending: "Por confirmar", confirmed: "Confirmada", cancelled: "Cancelada" }[appointment.status] || "Por confirmar";
  const actions = barberMode && appointment.status !== "cancelled" ? `
    <div class="appointment-actions">
      ${appointment.status === "pending" ? `<button class="button button-gold button-small" data-appointment-action="confirm" data-appointment-id="${appointment.id}">Confirmar</button>` : ""}
      <label class="time-change">Cambiar hora <input type="time" value="${escapeHTML(appointment.time)}" data-new-time="${appointment.id}"></label>
      <button class="button button-outline button-small" data-appointment-action="reschedule" data-appointment-id="${appointment.id}">Guardar hora</button>
      <button class="button button-quiet button-small" data-appointment-action="cancel" data-appointment-id="${appointment.id}">Cancelar</button>
    </div>` : !barberMode && appointment.status !== "cancelled"
      ? `<button class="button button-quiet button-small" data-appointment-action="cancel" data-appointment-id="${appointment.id}">Cancelar reserva</button>` : "";
  return `<article class="appointment-card">
    <div class="appointment-date"><strong>${escapeHTML(appointment.date.split("-").reverse().slice(0, 2).join("/"))}</strong><span>${escapeHTML(appointment.time)}</span></div>
    <div class="appointment-info"><strong>${escapeHTML(service ? service.name : "Servicio")}</strong><span>${barberMode ? `Cliente: ${escapeHTML(client ? client.name : "Cliente")}` : `Con ${escapeHTML(barber ? barber.name : "barbero")}`} · ${money(service ? service.price : 0)}</span></div>
    <span class="appointment-status status-${appointment.status}">${statusLabel}</span>${actions}
  </article>`;
}

function renderClientDashboard() {
  const appointments = state.appointments.filter((item) => item.userId === currentUser.id).sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
  $("#clientDashboard").innerHTML = `<div class="dashboard-title-row"><h3>Tus próximas visitas</h3><a class="text-link" href="#reservar">＋ Nueva reserva</a></div>
    ${appointments.length ? `<div class="appointment-list">${appointments.map((item) => appointmentCard(item, false)).join("")}</div>` : `<p class="empty-state">Todavía no tienes reservas. ¡Elige tu próximo corte!</p>`}`;
}

function renderBarberDashboard() {
  const barber = getBarber(currentUser.barberId);
  if (!barber) {
    $("#barberDashboard").innerHTML = `<p class="empty-state">No encontramos un perfil de barbero vinculado a esta cuenta.</p>`;
    return;
  }
  const schedule = getSchedule(barber.id);
  const appointments = state.appointments.filter((item) => item.barberId === barber.id).sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
  $("#barberDashboard").innerHTML = `
    <div class="schedule-editor"><div><h3>Tu horario de atención</h3><p>Los clientes podrán reservar dentro de este horario, de martes a sábado.</p></div>
      <label>Desde <input type="time" id="scheduleStart" value="${escapeHTML(schedule.start)}"></label>
      <label>Hasta <input type="time" id="scheduleEnd" value="${escapeHTML(schedule.end)}"></label>
      <button class="button button-dark button-small" id="saveSchedule">Guardar horario</button>
    </div>
    <div class="dashboard-title-row"><h3>Reservas de tus clientes</h3><span class="subtle-count">${appointments.filter((item) => item.status === "pending").length} pendientes</span></div>
    ${appointments.length ? `<div class="appointment-list">${appointments.map((item) => appointmentCard(item, true)).join("")}</div>` : `<p class="empty-state">No tienes reservas todavía. Cuando un cliente te elija, aparecerán aquí.</p>`}`;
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

function setAuthMode(mode) {
  authMode = mode;
  const registering = mode === "register";
  $("#authTitle").textContent = registering ? "Tu lugar está aquí." : "Qué bueno verte.";
  $("#registerFields").classList.toggle("hidden", !registering);
  $("#authSubmit").innerHTML = `${registering ? "Crear cuenta" : "Ingresar"} <span aria-hidden="true">↗</span>`;
  $("#authPassword").autocomplete = registering ? "new-password" : "current-password";
  document.querySelectorAll("[data-auth-mode]").forEach((button) => button.classList.toggle("active", button.dataset.authMode === mode));
}

function readImage(file) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith("image/")) {
      reject(new Error("Elige un archivo de imagen válido."));
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      reject(new Error("La imagen debe pesar 2 MB o menos."));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("No se pudo leer la imagen."));
    reader.readAsDataURL(file);
  });
}

function setDateMinimum() {
  const now = new Date();
  const localDate = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  $("#bookingDate").min = localDate;
  $("#bookingDate").value = localDate;
}

renderServices();
renderBarbers();
renderReviews();
setDateMinimum();
fillTimeOptions();
updateAccountUI();

document.addEventListener("click", (event) => {
  const target = event.target;
  if (!(target instanceof Element)) return;
  if (target.closest("[data-open-auth]")) openAuth("login");
  if (target.closest("[data-dashboard]")) $("#dashboard").scrollIntoView({ behavior: "smooth" });
  const serviceButton = target.closest("[data-select-service]");
  if (serviceButton) {
    $("#bookingService").value = serviceButton.dataset.selectService;
    $("#reservar").scrollIntoView({ behavior: "smooth" });
  }
  const barberButton = target.closest("[data-select-barber]");
  if (barberButton) {
    $("#bookingBarber").value = barberButton.dataset.selectBarber;
    fillTimeOptions();
    $("#reservar").scrollIntoView({ behavior: "smooth" });
  }
  const authTab = target.closest("[data-auth-mode]");
  if (authTab) setAuthMode(authTab.dataset.authMode);
  const actionButton = target.closest("[data-appointment-action]");
  if (actionButton && currentUser) {
    const appointment = state.appointments.find((item) => item.id === actionButton.dataset.appointmentId);
    if (!appointment) return;
    const action = actionButton.dataset.appointmentAction;
    if (action === "confirm") appointment.status = "confirmed";
    if (action === "cancel") appointment.status = "cancelled";
    if (action === "reschedule") {
      const input = document.querySelector(`[data-new-time="${appointment.id}"]`);
      const newTime = input.value;
      const schedule = getSchedule(appointment.barberId);
      const service = SERVICES.find((item) => item.id === appointment.serviceId);
      const duration = service ? service.duration : 30;
      if (!newTime || newTime < schedule.start || timeInMinutes(newTime) + duration > timeInMinutes(schedule.end) || (timeInMinutes(newTime) - timeInMinutes(schedule.start)) % 30 !== 0) {
        showToast(`Elige una hora entre ${schedule.start} y ${schedule.end}.`);
        return;
      }
      const conflict = appointmentsOverlap(appointment.barberId, appointment.date, newTime, duration, appointment.id);
      if (conflict) {
        showToast("Ese horario ya está reservado.");
        return;
      }
      appointment.time = newTime;
      appointment.status = "confirmed";
    }
    if (saveState()) {
      renderDashboard();
      fillTimeOptions();
      showToast(action === "confirm" ? "Reserva confirmada. ¡Listo!" : action === "reschedule" ? "Nueva hora guardada y confirmada." : "Reserva cancelada.");
    }
  }
  if (target.closest("#saveSchedule") && currentUser && currentUser.role === "barber") {
    const start = $("#scheduleStart").value;
    const end = $("#scheduleEnd").value;
    if (!start || !end || start >= end) {
      showToast("La hora de cierre debe ser posterior a la de apertura.");
      return;
    }
    const outsideHours = state.appointments.some((appointment) => {
      if (appointment.barberId !== currentUser.barberId || appointment.status === "cancelled") return false;
      const service = SERVICES.find((item) => item.id === appointment.serviceId);
      return appointment.time < start || timeInMinutes(appointment.time) + (service ? service.duration : 30) > timeInMinutes(end);
    });
    if (outsideHours) {
      showToast("Ajusta o cancela las reservas activas antes de cambiar el horario.");
      return;
    }
    state.schedules[currentUser.barberId] = { start, end };
    if (saveState()) {
      renderDashboard();
      fillTimeOptions();
      showToast("Tu horario quedó actualizado.");
    }
  }
  if (target.closest("#logoutButton")) {
    currentUser = null;
    updateAccountUI();
    showToast("Sesión cerrada.");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  if (target.closest("#closeAuth") || target.id === "authModal") closeAuth();
  if (target.closest("#menuToggle")) {
    const nav = $("#mainNav");
    nav.classList.toggle("open");
    target.closest("#menuToggle").setAttribute("aria-expanded", String(nav.classList.contains("open")));
  }
  if (target.closest("#mainNav a")) $("#mainNav").classList.remove("open");
});

$("#authRole").addEventListener("change", () => $("#barberChoiceWrap").classList.toggle("hidden", $("#authRole").value !== "barber"));

$("#authForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const email = $("#authEmail").value.trim().toLowerCase();
  const password = $("#authPassword").value;
  const error = $("#authError");
  error.textContent = "";
  if (authMode === "register") {
    const name = $("#authName").value.trim();
    const role = $("#authRole").value;
    if (name.length < 2) {
      error.textContent = "Escribe tu nombre para crear la cuenta.";
      return;
    }
    if (state.users.some((user) => user.email === email)) {
      error.textContent = "Ya existe una cuenta con ese correo. Prueba ingresar.";
      return;
    }
    const user = {
      id: `user-${Date.now()}`,
      name,
      email,
      password,
      role,
      barberId: role === "barber" ? $("#authBarber").value : null,
      photo: ""
    };
    state.users.push(user);
    if (!saveState()) {
      state.users.pop();
      return;
    }
    currentUser = user;
  } else {
    const user = state.users.find((item) => item.email === email && item.password === password);
    if (!user) {
      error.textContent = "Correo o contraseña incorrectos.";
      return;
    }
    currentUser = user;
  }
  closeAuth();
  updateAccountUI();
  showToast(`¡Hola, ${currentUser.name.split(" ")[0]}! Ya puedes continuar.`);
});

$("#bookingBarber").addEventListener("change", fillTimeOptions);
$("#bookingDate").addEventListener("change", fillTimeOptions);
$("#bookingService").addEventListener("change", fillTimeOptions);

$("#bookingForm").addEventListener("submit", (event) => {
  event.preventDefault();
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
  const selectedDate = new Date(`${date}T12:00:00`);
  if (selectedDate.getDay() === 0 || selectedDate.getDay() === 1 || date < $("#bookingDate").min) {
    showToast("Elige una fecha disponible de martes a sábado.");
    fillTimeOptions();
    return;
  }
  const service = SERVICES.find((item) => item.id === serviceId);
  const schedule = getSchedule(barberId);
  if (time < schedule.start || timeInMinutes(time) + (service ? service.duration : 30) > timeInMinutes(schedule.end) || appointmentsOverlap(barberId, date, time, service ? service.duration : 30)) {
    fillTimeOptions();
    showToast("Ese horario ya no está disponible. Elige otro.");
    return;
  }
  state.appointments.push({
    id: `booking-${Date.now()}`,
    userId: currentUser.id,
    barberId,
    serviceId,
    date,
    time,
    status: "pending"
  });
  if (!saveState()) {
    state.appointments.pop();
    return;
  }
  renderDashboard();
  fillTimeOptions();
  showToast("¡Reserva solicitada! Tu barbero confirmará la hora.");
  $("#dashboard").scrollIntoView({ behavior: "smooth" });
});

$("#reviewForm").addEventListener("submit", (event) => {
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
  if (!text) {
    showToast("Escribe tu opinión antes de publicar.");
    return;
  }
  if (!barber) {
    showToast("Elige al barbero que te atendió.");
    return;
  }
  const review = {
    id: `review-${Date.now()}`,
    userId: currentUser.id,
    name: currentUser.name,
    barberId: barber.id,
    barberName: barber.name,
    rating: selectedRating,
    text,
    photo: reviewPhotoData,
    date: "Recién"
  };
  state.reviews.push(review);
  if (!saveState()) {
    state.reviews.pop();
    return;
  }
  renderReviews();
  renderBarbers();
  $("#reviewText").value = "";
  $("#reviewPhoto").value = "";
  $("#photoName").textContent = "Opcional · máximo 2 MB";
  reviewPhotoData = "";
  showToast("¡Gracias por compartir tu experiencia!");
});

$("#reviewPhoto").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    reviewPhotoData = await readImage(file);
    $("#photoName").textContent = file.name;
  } catch (error) {
    event.target.value = "";
    reviewPhotoData = "";
    showToast(error.message);
  }
});

document.addEventListener("change", async (event) => {
  if (!(event.target instanceof HTMLInputElement) || event.target.id !== "profilePhoto" || !currentUser) return;
  const file = event.target.files[0];
  if (!file) return;
  try {
    currentUser.photo = await readImage(file);
    if (saveState()) {
      updateAccountUI();
      showToast("Foto de perfil actualizada.");
    }
  } catch (error) {
    event.target.value = "";
    showToast(error.message);
  }
});

$("#ratingInput").innerHTML = [1, 2, 3, 4, 5].map((rating) => `<button type="button" class="rating-star ${rating <= selectedRating ? "selected" : ""}" data-rating="${rating}" aria-label="${rating} estrellas" aria-checked="${rating === selectedRating}" role="radio">★</button>`).join("");
$("#ratingInput").addEventListener("click", (event) => {
  const button = event.target.closest("[data-rating]");
  if (!button) return;
  selectedRating = Number(button.dataset.rating);
  document.querySelectorAll(".rating-star").forEach((star) => {
    const selected = Number(star.dataset.rating) <= selectedRating;
    star.classList.toggle("selected", selected);
    star.setAttribute("aria-checked", String(Number(star.dataset.rating) === selectedRating));
  });
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !$("#authModal").classList.contains("hidden")) closeAuth();
});