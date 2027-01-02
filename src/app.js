"use strict";

const app = document.querySelector("#app");
const assetUrl = (fileName) => {
  const assetDirectory = window.location.protocol === "file:" ? "./public/assets/" : "/assets/";
  return `${assetDirectory}${fileName}`;
};
const assetIcon = (fileName) => `<img src="${assetUrl(fileName)}" alt="" aria-hidden="true">`;
const months = [
  "JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE",
  "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER",
];
const studentNav = [
  ["request", "Request", "fd28684c8a77070b.png"],
  ["schedule", "Schedule", "1d55b2665522cf68.png"],
  ["reservations", "Reservations", "2f6f5204dde55c25.png"],
  ["profile", "Profile", "b36150c398756307.png"],
];
const staffNav = [
  ["schedule", "Schedule", "1d55b2665522cf68.png"],
  ["reservations", "Reservations", "2f6f5204dde55c25.png"],
  ["logs", "Action Logs", "8360917b2a9c2969.png"],
  ["resets", "Password Help", "b36150c398756307.png"],
  ["profile", "Profile", "b36150c398756307.png"],
];
const topics = [
  ["Account", "Get help with logging in, account status and who can use DocUSTP."],
  ["Requesting", "Learn how to file a request, add multiple records and track its status."],
  ["Payment", "See how to pay through GCash or in person, and when processing begins."],
  ["Claiming", "Find out how to pick a claim slot, what to bring and what happens if you miss it."],
];

const state = {
  role: null,
  user: null,
  page: "request",
  wizard: false,
  step: 1,
  payment: "gcash",
  confirmed: false,
  topic: null,
  profileTab: "Recent Activity",
  profileData: null,
  accountDraft: {},
  accounts: [],
  docForm: {},
  scheduleDocType: null, // null = not chosen yet (defaults to the first type), "" = all documents
  accountSearch: "",
  modal: null,
  notice: "",
  missedDismissed: false,
  refunds: [],
  refundFilter: "All",
  requestNumber: "",
  draft: {},
  records: [],
  documentTypes: [],
  schedules: [],
  requests: [],
  paymentRequests: [],
  editingRecord: -1,
  reservationsFilter: "All",
  reservationSort: "desc", // "desc" = latest claim first, "asc" = earliest first
  reservationSearch: "",
  reservationDate: new Date(),
  rescheduleReason: "",
  logType: "",
  reservationDateFilter: null, // "YYYY-MM-DD" while a day is picked in the reservations strip
  reservations: [],
  logFilter: "All",
  logSearch: "",
  logs: [],
  calendars: {
    schedule: { selectedDate: new Date(), scheduleId: null, initialized: false },
    modal: { selectedDate: new Date(), scheduleId: null, initialized: false },
  },
};

function loginRoleForPath() {
  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  if (path === "/student-login") return "student";
  if (path === "/admin-login") return "staff";
  return "student";
}

function selectLoginPortal(portal) {
  const role = portal === "student" || portal === "staff" ? portal : null;
  const path = role === "student" ? "/student-login" : role === "staff" ? "/admin-login" : "/";
  if (window.location.pathname !== path) window.history.pushState(null, "", path);
  state.loginRole = role;
  state.notice = "";
  render();
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function brand() {
  return `<div class="brand"><strong>DocUSTP</strong><span>Document Request and Reservation System for USTP</span></div>`;
}

function field(label, name, options = {}) {
  const { wide = false, type = "text", required = false, choices = null, value = "" } = options;
  const id = `field-${name}`;
  const control = choices
    ? `<select id="${id}" name="${name}"${required ? " required" : ""}>
        <option value="">Select an option</option>
        ${choices.map((choice) => {
          const optionValue = typeof choice === "string" ? choice : choice.value;
          const labelText = typeof choice === "string" ? choice : choice.label;
          return `<option value="${escapeHtml(optionValue)}"${String(value) === String(optionValue) ? " selected" : ""}>${escapeHtml(labelText)}</option>`;
        }).join("")}
      </select>`
    : `<input id="${id}" name="${name}" type="${type}" value="${escapeHtml(value)}"${required ? " required" : ""}>`;
  return `<label class="field${wide ? " wide" : ""}" for="${id}"><span>${escapeHtml(label)}</span>${control}</label>`;
}

const RESET_WINDOW_MS = 24 * 60 * 60 * 1000;
const RESET_KEY = "docustp_reset";

// Remembered on this device only, so the 24-hour progress survives a refresh.
function savedReset() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(RESET_KEY));
    return saved && Date.now() - saved.sentAt < RESET_WINDOW_MS ? saved : null;
  } catch {
    return null;
  }
}

function forgotView() {
  const saved = state.resetSent || savedReset();
  let body = `
    <p class="reset-help">Enter your Student ID. A staff member or admin will check it and reset your password.</p>
    <label class="login-field"><span class="field-icon">${assetIcon("77781ba04c06c4f5.png")}</span><input aria-label="Student ID" name="studentId" placeholder="Student ID" maxlength="30" required></label>
    <button class="login-submit" type="submit">Send request</button>`;
  if (saved) {
    const elapsed = Date.now() - saved.sentAt;
    const hours = Math.max(1, Math.ceil((RESET_WINDOW_MS - elapsed) / 3600000));
    const sent = new Date(saved.sentAt).toLocaleString("en-PH", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
    body = `
    <ol class="reset-steps">
      <li class="done">Request sent<small>${escapeHtml(sent)}</small></li>
      <li class="current">Staff checks your Student ID<small>About ${hours} hour${hours === 1 ? "" : "s"} left of 24</small></li>
      <li>You receive a temporary password</li>
    </ol>
    <progress max="${RESET_WINDOW_MS}" value="${elapsed}" aria-label="24-hour processing time"></progress>
    <p class="reset-help">If ID <b>${escapeHtml(saved.studentId)}</b> matches an account, the Registrar will contact you. No reply after 24 hours? Visit the Registrar’s Office.</p>
    <button class="role-switch" type="button" data-action="forgot-again">Use a different Student ID</button>`;
  }
  return `
    <form class="login-card" id="forgot-form">
      ${brand()}
      ${state.notice ? `<p class="wizard-notice" role="alert">${escapeHtml(state.notice)}</p>` : ""}
      ${body}
      <button class="role-switch" type="button" data-action="forgot-close">Back to log in</button>
    </form>`;
}

function loginView() {
  const identifierLabel = state.loginRole === "staff" ? "Admin email" : "Student ID";
  return `
    <main class="login ${state.loginRole || "student"}" style="--login-background-image: url('${assetUrl("7de7043484fbaaf4.png")}')">
      <div class="login-tint"></div>
      <section class="login-wrap">
        <img class="ustp-logo" src="${assetUrl("9351a8069d56d06b.png")}" alt="USTP">
        ${state.forgot && state.loginRole !== "staff" ? forgotView() : `<form class="login-card" id="login-form">
          ${brand()}
          ${state.notice ? `<p class="wizard-notice" role="alert">${escapeHtml(state.notice)}</p>` : ""}
          <label class="login-field"><span class="field-icon">${assetIcon("77781ba04c06c4f5.png")}</span><input aria-label="${identifierLabel}" name="identifier" placeholder="${identifierLabel}" autocomplete="username" required></label>
          <label class="login-field"><span class="field-icon">${assetIcon("ad48d1be35f371d0.png")}</span><input id="login-password" aria-label="Password" name="password" placeholder="Password" type="password" autocomplete="current-password" required>
            <button type="button" data-action="toggle-password" aria-label="Show password" aria-pressed="false">${assetIcon("62c2b87dcb788df2.png")}</button>
          </label>
          <button class="login-submit" type="submit">Log In</button>
          <button class="role-switch" type="button" data-action="switch-role">Switch to ${state.loginRole === "staff" ? "Student / Alumni" : "Staff / Admin"}</button>
          ${state.loginRole === "staff" ? "" : `<button class="role-switch" type="button" data-action="forgot-open">Forgot password?</button>`}
        </form>`}
      </section>
    </main>`;
}

function sidebar() {
  const isAdmin = String(state.user?.Role).toLowerCase() === "admin";
  const links = state.role === "student"
    ? studentNav
    : isAdmin
      ? [...staffNav, ["refunds", "Refunds", "8360917b2a9c2969.png"], ["documents", "Documents", "b36150c398756307.png"], ["reports", "Reports", "8360917b2a9c2969.png"], ["accounts", "Accounts", "b36150c398756307.png"]]
      : staffNav;
  return `
    <aside class="sidebar">
      ${brand()}
      <div class="side-rule"></div>
      <nav aria-label="Main navigation">
        ${links.map(([page, label, icon]) => `<button type="button" class="${state.page === page ? "active" : ""}" data-action="navigate" data-page="${page}"><span class="nav-icon">${assetIcon(icon)}</span>${label}${page === "reservations" && missedReservations().length ? `<span class="nav-dot" aria-label="${missedReservations().length} unclaimed">${missedReservations().length}</span>` : ""}</button>`).join("")}
      </nav>
      <div class="side-rule lower"></div>
      ${state.role === "student" ? `<button type="button" class="side-action${state.page === "help" ? " active" : ""}" data-action="navigate" data-page="help"><span class="nav-icon">${assetIcon("85eed9daf79b9b65.png")}</span>Help</button>` : ""}
      <button type="button" class="side-action" data-action="open-modal" data-name="Log Out?"><span class="nav-icon">${assetIcon("8818ede6174f9528.png")}</span>Log Out</button>
    </aside>`;
}

function requestHome() {
  const pendingRequests = state.requests.filter((request) => ["Pending", "Unpaid"].includes(request.paymentStatus)).length;
  return `<div class="request-home">
    <h2>Want to Request for your records?</h2>
    ${pendingRequests ? `<p class="wizard-notice">${pendingRequests} request${pendingRequests === 1 ? " is" : "s are"} awaiting payment review.</p>` : ""}
    <button class="primary large" data-action="start-request">Start a request</button>
    <button class="outline large" data-action="navigate" data-page="reservations">Track your requests</button>
  </div>`;
}

function steps() {
  const labels = ["Credentials", "Records", "Payment", "Review"];
  return `<div class="steps">${labels.map((label, index) => {
    const number = index + 1;
    const className = `${state.step > number ? "done" : ""} ${state.step === number ? "current" : ""}`.trim();
    return `<div class="step ${className}"><b>${state.step > number ? "✓" : number}</b><span>${label}</span></div>`;
  }).join("")}</div>`;
}

function recordList() {
  if (!state.records.length) {
    return `<div class="empty-list"><b>No records added yet</b><div>Add a document above to continue.</div></div>`;
  }
  return `<div class="empty-list">
    <b>List of Records Needed</b>
    <div class="document-list">${state.records.map((record, index) => `
      <div class="document-row"><span>${escapeHtml(record.type)} × ${escapeHtml(record.copies)} copies<br><small>${escapeHtml(record.slotLabel || "")}</small></span>
        <span><button type="button" class="outline" data-action="edit-record" data-index="${index}">Edit</button>
        <button type="button" class="outline" data-action="remove-record" data-index="${index}">Remove</button></span>
      </div>`).join("")}</div>
  </div>`;
}

function wizardView() {
  if (state.step === 5) {
    return `<div class="wizard complete">
      <header><h1>New Record Request</h1><small>Request Complete</small></header>
      ${steps()}
      ${state.notice ? `<p class="wizard-notice" role="status">${escapeHtml(state.notice)}</p>` : ""}
      <h2>Request Complete!</h2>
      <div class="request-number"><span>Your request number is</span><strong>${escapeHtml(state.requestNumber)}</strong></div>
      <button class="primary large" data-action="finish-request">Go Back</button>
    </div>`;
  }

  let contents = "";
  if (state.step === 1) {
    contents = `<div class="form-grid">
      ${field("Last Name", "lastName", { required: true, value: state.draft.lastName || state.user?.LastName })}
      ${field("First Name", "firstName", { required: true, value: state.draft.firstName || state.user?.FirstName })}
      ${field("Middle Name", "middleName", { value: state.draft.middleName })}
      ${field("Suffix (Keep blank if none)", "suffix", { value: state.draft.suffix })}
      ${field("Student ID", "studentId", { required: true, value: state.draft.studentId || state.user?.StudentID })}
      ${field("University Affiliation (Student/Alumni)", "affiliation", { choices: ["Student", "Alumni"], required: true, value: state.draft.affiliation || state.user?.Affiliation })}
      ${field("Year Graduated", "yearGraduated", { type: "number", value: state.draft.yearGraduated })}
      ${field("College", "college", { choices: ["College of Engineering and Architecture", "College of Science and Mathematics", "College of Information Technology and Computing", "Other"], value: state.draft.college || state.user?.College })}
      ${field("Degree/Program Completed", "degree", { value: state.draft.degree || state.user?.Degree })}
      ${field("Course", "course", { choices: ["Bachelor's degree", "Master's degree", "Doctoral degree", "Other"], value: state.draft.course || state.user?.Course })}
      ${field("Year Level", "yearLevel", { choices: ["1st Year", "2nd Year", "3rd Year", "4th Year", "5th Year"], value: state.draft.yearLevel || state.user?.YearLevel })}
      ${field("Name in Record (If name has changed)", "recordName", { value: state.draft.recordName || state.user?.RecordName })}
      <label class="field wide" for="field-email"><span>Email</span><input id="field-email" type="email" value="${escapeHtml(state.user?.Email || "")}" readonly required></label>
      ${field("Contact Number", "contactNumber", { type: "tel", value: state.draft.contactNumber || state.user?.ContactNumber })}
      ${field("Address", "address", { wide: true, value: state.draft.address || state.user?.Address })}
    </div>`;
  } else if (state.step === 2) {
    const typeChoices = state.documentTypes.map((type) => ({
      value: String(type.DocTypeID),
      label: `${type.DocTypeName} — ${formatCurrency(type.ProcessingFee)}`,
    }));
    const selectedTypeId = Number(state.draft.docTypeId);
    const slotChoices = state.schedules
      .filter((slot) => Number(slot.DocTypeID) === selectedTypeId && !Number(slot.IsClosed) && Number(slot.SlotsLeft) > 0)
      .map((slot) => ({
        value: String(slot.ScheduleID),
        label: `${formatDate(new Date(`${slot.AvailableDate}T12:00:00`), { weekday: "short", month: "short", day: "numeric" })} · ${formatSlotTime(slot.SlotStart)} · ${slot.SlotsLeft} left`,
      }));
    contents = `<div class="records-layout">
      <div>
        <div class="form-grid compact">
          ${field("Record Needed", "docTypeId", { wide: true, choices: typeChoices, required: true, value: state.draft.docTypeId })}
          ${field("Number of Copies", "copies", { type: "number", required: true, value: state.draft.copies || "1" })}
          ${field("Purpose of Record", "purpose", { wide: true, required: true, value: state.draft.purpose })}
          ${field("Available Schedule Slot", "scheduleId", { wide: true, choices: slotChoices, required: true, value: state.draft.scheduleId })}
        </div>
        ${recordList()}
      </div>
      <aside><b>Document requirements</b><small>${escapeHtml(state.documentTypes.find((type) => Number(type.DocTypeID) === selectedTypeId)?.Requirements || "Select a document to see its requirements.")}</small>
        <div class="summary"><b>Your request</b><span>Total <strong>${formatCurrency(requestTotal())}</strong></span></div>
      </aside>
    </div>`;
  } else if (state.step === 3) {
    const total = formatCurrency(requestTotal());
    contents = `<div class="payment-layout"><div>
      <b>Payment Method</b>
      <div class="payment-options">
        <button type="button" class="${state.payment === "gcash" ? "selected" : ""}" data-action="payment-method" data-value="gcash"><i></i><span><strong>GCash</strong><small>Pay using the registrar’s official instructions and enter the reference number.</small></span></button>
        <button type="button" class="${state.payment === "person" ? "selected" : ""}" data-action="payment-method" data-value="person"><i></i><span><strong>Pay in person</strong><small>Pay at the Cashier’s Office, then show your receipt.</small></span></button>
      </div>
      ${state.payment === "gcash" ? `
        <div class="payment-note">Amount due<strong>${total}</strong><span>Use the Registrar’s verified payment instructions.</span></div>
        ${field("GCash Reference Number", "paymentRef", { wide: true, required: true, value: state.draft.paymentRef })}
      ` : `
        <div class="payment-note instructions"><strong>How to pay in person</strong><span>Pay at the Cashier’s Office and keep your Official Receipt. Registrar staff will update your payment status.</span></div>
      `}
    </div><aside class="amount"><b>Amount Due</b><span>Total <strong>${total}</strong></span></aside></div>`;
  } else {
    contents = `<div class="review-grid">
      <section><b>Records</b><button type="button" data-action="edit-step" data-step="2">Edit</button>
        <ul>${state.records.map((record) => `<li>${escapeHtml(record.type)} × ${escapeHtml(record.copies)} · ${escapeHtml(record.slotLabel || "")}</li>`).join("")}</ul>
      </section>
      <section><b>Credentials</b><button type="button" data-action="edit-step" data-step="1">Edit</button>
        <p>${escapeHtml([state.draft.firstName, state.draft.middleName, state.draft.lastName, state.draft.suffix].filter(Boolean).join(" "))}<br>${escapeHtml(state.user?.Email || "")}</p>
      </section>
      <section class="payment-review"><b>Payment</b><button type="button" data-action="edit-step" data-step="3">Edit</button>
        <p>${state.payment === "gcash" ? `GCash · ${escapeHtml(state.draft.paymentRef || "")}` : "Pay in person"}</p><span>Total <strong>${formatCurrency(requestTotal())}</strong></span>
      </section>
      <aside><b>Account Check Passed</b><small>Your signed-in account is active.</small></aside>
      <label><input type="checkbox" name="confirmation" ${state.confirmed ? "checked" : ""}> I confirm the details above are correct.</label>
    </div>`;
  }

  return `<form class="wizard" id="request-form" novalidate>
    <header><h1>New Record Request</h1><small>Step ${state.step} of 4</small></header>
    ${steps()}
    ${state.notice ? `<p class="wizard-notice" role="alert">${escapeHtml(state.notice)}</p>` : ""}
    ${contents}
    <footer class="wizard-actions">
      <button type="button" class="outline large" data-action="wizard-back">BACK</button>
      ${state.step === 2 ? `<button type="button" class="outline large" data-action="add-record">${state.editingRecord < 0 ? "+ Add document" : "Save document"}</button>` : ""}
      <button type="submit" class="primary large" ${state.step === 4 && !state.confirmed ? "disabled" : ""}>${state.step === 4 ? "Submit" : "Continue"}</button>
    </footer>
  </form>`;
}

function formatDate(date, options = {}) {
  return new Intl.DateTimeFormat("en", options).format(date);
}

function dateKey(value) {
  const date = value instanceof Date ? value : new Date(`${value}T12:00:00`);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function formatSlotTime(value) {
  const [hour, minute] = String(value || "").split(":").map(Number);
  if (!Number.isInteger(hour) || !Number.isInteger(minute)) return String(value || "");
  return new Date(2000, 0, 1, hour, minute).toLocaleTimeString("en", {
    hour: "numeric",
    minute: "2-digit",
  });
}

function scheduleLabel(slot) {
  const date = formatDate(new Date(`${slot.AvailableDate}T12:00:00`), {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
  const end = slot.SlotEnd ? `–${formatSlotTime(slot.SlotEnd)}` : "";
  return `${date} · ${formatSlotTime(slot.SlotStart)}${end}`;
}

function requestTotal() {
  return state.records.reduce((total, record) => {
    const type = state.documentTypes.find((item) => Number(item.DocTypeID) === Number(record.docTypeId));
    return total + Number(type?.ProcessingFee || 0) * Number(record.copies || 0);
  }, 0);
}

function formatCurrency(value) {
  return new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(value);
}

// The Schedule page lists every document type's slots; this narrows it to one type.
function visibleSchedules(calendarId) {
  if (calendarId === "schedule" && state.scheduleDocType) {
    return state.schedules.filter((slot) => String(slot.DocTypeID) === String(state.scheduleDocType));
  }
  return state.schedules;
}

function initializeCalendar(calendarId) {
  const calendar = state.calendars[calendarId];
  const schedules = visibleSchedules(calendarId);
  if (!schedules.length) {
    calendar.scheduleId = null;
    return;
  }
  if (!calendar.initialized) {
    const sameDate = schedules.some((slot) => slot.AvailableDate === dateKey(calendar.selectedDate));
    if (!sameDate && !schedules.some((slot) => Number(slot.ScheduleID) === Number(calendar.scheduleId))) {
      const first = state.schedules[0];
      calendar.selectedDate = new Date(`${first.AvailableDate}T12:00:00`);
    }
    calendar.initialized = true;
  }
  const currentDate = dateKey(calendar.selectedDate);
  const daySlots = schedules.filter((slot) => slot.AvailableDate === currentDate);
  if (!daySlots.some((slot) => Number(slot.ScheduleID) === Number(calendar.scheduleId))) {
    calendar.scheduleId = daySlots[0]?.ScheduleID ?? null;
  }
}

function calendarView(role, calendarId = "schedule", includeSummary = true) {
  const calendar = state.calendars[calendarId];
  initializeCalendar(calendarId);
  const schedules = visibleSchedules(calendarId);
  const selectedDate = calendar.selectedDate;
  const year = selectedDate.getFullYear();
  const month = selectedDate.getMonth();
  const startOfWeek = new Date(selectedDate);
  startOfWeek.setDate(selectedDate.getDate() - ((selectedDate.getDay() + 6) % 7));
  const daysMarkup = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(startOfWeek);
    date.setDate(startOfWeek.getDate() + index);
    const selected = date.toDateString() === selectedDate.toDateString();
    const dateValue = dateKey(date);
    const hasSlots = schedules.some((slot) => slot.AvailableDate === dateValue);
    const dayBooked = schedules.filter((slot) => slot.AvailableDate === dateValue).reduce((sum, slot) => sum + Number(slot.CurrentBookings || 0), 0);
    return `<button type="button" class="${selected ? "selected" : ""}" data-action="select-day" data-calendar="${calendarId}" data-date="${dateValue}"${role === "student" && !hasSlots ? " disabled" : ""}><small>${formatDate(date, { weekday: "short" }).toUpperCase()}</small><strong>${date.getDate()}</strong>${role === "staff" && calendarId === "schedule" ? `<em class="day-count">${dayBooked} booked</em>` : ""}</button>`;
  }).join("");
  const monthButtons = months.map((name, index) => `<button type="button" class="${month === index ? "selected" : ""}" data-action="select-month" data-calendar="${calendarId}" data-month="${index}" data-year="${year}">${name}</button>`).join("");
  const yearSwitch = `<div class="year-switch"><button type="button" data-action="shift-year" data-calendar="${calendarId}" data-dir="-1" aria-label="Previous year">‹</button><strong>${year}</strong><button type="button" data-action="shift-year" data-calendar="${calendarId}" data-dir="1" aria-label="Next year">›</button></div>`;
  const daySlots = schedules.filter((slot) => slot.AvailableDate === dateKey(selectedDate));
  const selectedSlot = daySlots.find((slot) => Number(slot.ScheduleID) === Number(calendar.scheduleId));
  const timeButtons = daySlots.map((slot) => {
    const selected = Number(slot.ScheduleID) === Number(calendar.scheduleId);
    const isClosed = Boolean(Number(slot.IsClosed));
    const isFull = Number(slot.SlotsLeft) <= 0;
    return `<button type="button" class="${selected ? "selected" : ""}${isClosed || isFull ? " full" : ""}" data-action="select-time" data-calendar="${calendarId}" data-schedule-id="${slot.ScheduleID}"${role === "student" && (isClosed || isFull) ? " disabled" : ""}>${scheduleLabel(slot)}${calendarId === "schedule" && !state.scheduleDocType ? `<small>${escapeHtml(slot.DocTypeName || "")}</small>` : ""}<small>${role === "staff" ? `${slot.CurrentBookings} of ${slot.MaxSlots} booked${isClosed ? " · Closed" : ""}` : `${slot.SlotsLeft} left`}</small></button>`;
  }).join("") || `<p class="empty-list">${schedules.length ? "No schedule slots for this date." : "No open claim slots right now. The registrar has not released new dates yet, please check again later."}</p>`;
  const isClosed = selectedSlot ? Boolean(Number(selectedSlot.IsClosed)) : true;
  const count = !selectedSlot ? "No slot selected" : isClosed ? "Slot closed" : role === "staff"
    ? `${selectedSlot.CurrentBookings} of ${selectedSlot.MaxSlots} booked`
    : `${selectedSlot.SlotsLeft} of ${selectedSlot.MaxSlots} left`;
  const continueAction = calendarId === "schedule" && role === "student" ? "start-request" : "schedule-continue";
  return `<div class="calendar card" data-calendar-view="${calendarId}">
    <b class="select-date">Select Date <span>- ${formatDate(selectedDate, { month: "long", year: "numeric" })}</span></b>
    ${yearSwitch}<div class="months">${monthButtons}</div>
    <div class="days">
      <button type="button" class="arrow" data-action="shift-week" data-calendar="${calendarId}" data-offset="-7" aria-label="Previous week">‹</button>
      ${daysMarkup}
      <button type="button" class="arrow" data-action="shift-week" data-calendar="${calendarId}" data-offset="7" aria-label="Next week">›</button>
    </div>
    <hr><b class="select-time">Select Time</b><div class="times">${timeButtons}</div>
  </div>
  ${includeSummary ? `<div class="schedule-summary card">
    <div><small>${role === "staff" ? "Booked" : "Availability"}</small><span>${count}</span></div>
    <div><b>${role === "staff" ? "Manage this slot" : "Found the time for you?"}</b><div>
      ${role === "staff" ? `<button type="button" class="primary" data-action="open-modal" data-name="Schedule Edit Window" data-schedule="${selectedSlot?.ScheduleID || ""}"${selectedSlot ? "" : " disabled"}>Edit</button>` : ""}
      <button type="button" class="${role === "staff" ? "outline" : "primary"}" data-action="${continueAction}" data-calendar="${calendarId}"${selectedSlot ? "" : " disabled"}>${role === "staff" ? isClosed ? "Reopen" : "Close" : calendarId === "schedule" ? "Start a request" : "Continue Here"}</button>
    </div></div>
    <div><small>Date ${role === "staff" ? "Selected" : "Chosen"}</small><b>${selectedSlot ? `${scheduleLabel(selectedSlot)} ${formatDate(selectedDate, { weekday: "short" })}` : "No available slot"}</b></div>
  </div>` : ""}`;
}

function schedulePage() {
  const types = [...new Map(state.schedules.map((slot) => [String(slot.DocTypeID), slot.DocTypeName])).entries()]
    .sort((a, b) => String(a[1]).localeCompare(String(b[1])));
  const filter = types.length > 1
    ? `<label class="schedule-filter"><span>Document type</span><select data-schedule-doctype>
        <option value="">All documents</option>
        ${types.map(([id, name]) => `<option value="${escapeHtml(id)}"${String(state.scheduleDocType) === id ? " selected" : ""}>${escapeHtml(name)}</option>`).join("")}
      </select></label>`
    : "";
  const addButton = state.role === "staff"
    ? `<button type="button" class="primary add-slot-button" data-action="open-add-slot">+ Add schedule slot</button>`
    : "";
  return `<div class="page-scroll"><div class="schedule-head"><h1>Schedule Available</h1>${addButton}</div>${filter}${calendarView(state.role)}</div>`;
}

function reservationCard(reservation) {
  const date = reservation.date
    ? formatDate(new Date(`${reservation.date}T12:00:00`), { weekday: "long", month: "long", day: "numeric", year: "numeric" })
    : "Date unavailable";
  const staff = state.role === "staff";
  return `<article class="reservation-card${reservation.archived ? " archived" : ""}${reservation.missed ? " missed" : ""}" data-reservation="${reservation.id}">
    <div><small>${escapeHtml(reservation.docTypeName || "Document")} × ${escapeHtml(reservation.copies || 1)}</small>
      <b>${date} · ${escapeHtml(formatSlotTime(reservation.time) || "Time unavailable")}</b>
      <small>${staff ? `${escapeHtml([reservation.fullName || "Requester", reservation.studentId, isNotClaimed(reservation) ? reservation.email : ""].filter(Boolean).join(" · "))} · ` : ""}${escapeHtml(reservation.purpose || "")} · Request #${escapeHtml(reservation.requestId)}</small></div>
    <div class="badges">${staff ? `<span class="paid">${escapeHtml(reservation.paymentStatus || (reservation.paid ? "Paid" : "Unpaid"))} · ${escapeHtml(reservation.paymentMethod || "")}</span>` : ""}<span>${escapeHtml(reservation.status === "Claimed" ? "Released" : reservation.status)}</span>${reservation.missed ? `<span class="missed-badge">Not claimed${staff ? ` · ${daysOverdue(reservation)} day${daysOverdue(reservation) === 1 ? "" : "s"} overdue` : ""}</span>` : ""}${reservation.pendingChange ? `<span class="pending-badge">Awaiting admin approval</span>` : ""}${reservation.refundStatus && !staff ? `<span class="refund-badge ${escapeHtml(reservation.refundStatus.toLowerCase())}">Refund ${escapeHtml(reservation.refundStatus.toLowerCase())}</span>` : ""}</div>
    <div class="row-actions">
      ${staff && reservation.status === "Reserved" ? `<button type="button" class="primary" data-action="open-modal" data-name="Release Document?" data-reservation="${reservation.id}">Released</button>` : ""}
      ${reservation.status === "Reserved" ? `${reservation.pendingChange ? "" : `<button type="button" class="primary" data-action="open-modal" data-name="Reservations Edit Window" data-reservation="${reservation.id}">Reschedule</button>`}
      <button type="button" class="outline" data-action="open-modal" data-name="Reservation Cancel Window" data-reservation="${reservation.id}">Cancel</button>` : ""}
      ${!staff && reservation.refundable ? `<button type="button" class="primary" data-action="open-refund-request" data-item="${reservation.requestItemId}">Request refund</button>` : ""}
    </div>
  </article>`;
}

function requestCard(request, staff = false) {
  const total = request.items.reduce((amount, item) => amount + Number(item.processingFee || 0) * Number(item.copies || 0), 0);
  const items = request.items.map((item) => `${item.docTypeName} × ${item.copies}`).join(", ");
  const requester = request.requester || {};
  return `<article class="reservation-card">
    <div><small>Request #${escapeHtml(request.requestId)}</small>
      <b>${staff ? `${escapeHtml(requester.fullName || "Requester")} · ${escapeHtml(requester.studentId || "")}` : escapeHtml(items || "Request")}</b>
      <small>${escapeHtml(items)} · ${formatCurrency(total)} · ${escapeHtml(request.paymentMethod || "")}</small></div>
    <div class="badges"><span>${escapeHtml(request.paymentStatus)}</span></div>
    <div class="row-actions">
      ${staff ? `<button type="button" class="primary" data-action="open-modal" data-name="Review Payment" data-request="${request.requestId}">Review Payment</button>` : ""}
    </div>
  </article>`;
}

const NOT_CLAIMED = "Not claimed";

// Reserved past its claim date (missed) or already archived as a no-show.
function isNotClaimed(reservation) {
  return Boolean(reservation.missed) || reservation.status === "Archived";
}

function daysOverdue(reservation) {
  if (!reservation.date) return 0;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
  const diff = Math.round((new Date(`${today}T12:00:00`) - new Date(`${String(reservation.date).slice(0, 10)}T12:00:00`)) / 86400000);
  return Math.max(diff, 0);
}

function csvCell(value) {
  const text = String(value ?? "");
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function notClaimedCsv(rows) {
  const header = ["Name", "Student ID", "Email", "Document", "Copies", "Claim date", "Claim time", "Days overdue", "Status", "Request #"];
  const lines = rows.map((row) => [
    row.fullName, row.studentId, row.email, row.docTypeName, row.copies,
    String(row.date || "").slice(0, 10), String(row.time || "").slice(0, 5), daysOverdue(row),
    row.status === "Archived" ? "Archived" : "Not claimed", row.requestId,
  ].map(csvCell).join(","));
  return [header.join(","), ...lines].join("\r\n");
}

function reservationsPage() {
  const staff = state.role === "staff";
  const filters = staff ? ["All", "Reserved", "Released", NOT_CLAIMED, "Archived", "Cancelled"] : ["All", "Reserved", "Released", "Archived", "Cancelled"];
  const query = state.reservationSearch.trim().toLowerCase();
  const visible = state.reservations.filter((reservation) => {
    const matchesSearch = !query || `${reservation.docTypeName} ${reservation.purpose} ${reservation.fullName} ${reservation.requestId} ${reservation.status}`.toLowerCase().includes(query);
    const matchesFilter = state.reservationsFilter === "All"
      || (state.reservationsFilter === NOT_CLAIMED ? isNotClaimed(reservation) : reservation.status === (state.reservationsFilter === "Released" ? "Claimed" : state.reservationsFilter));
    const matchesDate = !state.reservationDateFilter || reservation.date === state.reservationDateFilter;
    return matchesSearch && matchesFilter && matchesDate;
  }).sort((a, b) => (state.reservationSort === "asc" ? 1 : -1) * (`${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`) || a.id - b.id));
  const startOfWeek = new Date(state.reservationDate);
  startOfWeek.setDate(state.reservationDate.getDate() - ((state.reservationDate.getDay() + 6) % 7));
  const miniCalendar = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(startOfWeek);
    date.setDate(startOfWeek.getDate() + index);
    const value = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    const selected = state.reservationDateFilter === value;
    return `<button type="button" class="${selected ? "selected" : ""}" data-action="reservation-date" data-date="${value}"><small>${formatDate(date, { weekday: "short" }).toUpperCase()}</small><strong>${date.getDate()}</strong></button>`;
  }).join("");
  const pendingRequests = (staff ? state.paymentRequests : state.requests)
    .filter((request) => ["Pending", "Unpaid"].includes(request.paymentStatus));
  const nextClaim = state.reservations
    .filter((reservation) => reservation.status === "Reserved" && !reservation.missed)
    .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`))[0];
  return `<div class="page-scroll reservations"><h1>Reservations</h1>
    ${!staff ? `<div class="next-claim"><small>NEXT CLAIM</small><strong>${nextClaim ? formatDate(new Date(`${nextClaim.date}T12:00:00`), { weekday: "long", month: "long", day: "numeric" }) : "No active claim"}</strong><span>${nextClaim ? formatSlotTime(nextClaim.time) : "Submit a request to book a slot"}</span><em>${nextClaim ? escapeHtml(nextClaim.status) : "—"}</em></div>` : `<div class="mini-calendar"><b>Select Date <span>- ${formatDate(state.reservationDate, { month: "long", year: "numeric" })}</span></b><div class="week-strip"><button type="button" class="week-arrow" data-action="reservation-week" data-dir="-1" aria-label="Previous week">‹</button><button type="button" class="all-dates${state.reservationDateFilter ? "" : " selected"}" data-action="reservation-date-clear"><small>ALL</small><strong>•</strong></button>${miniCalendar}<button type="button" class="week-arrow" data-action="reservation-week" data-dir="1" aria-label="Next week">›</button></div><label class="date-jump"><span>Go to date</span><input type="date" data-date-jump value="${state.reservationDateFilter || ""}" aria-label="Pick a date"></label>${state.reservationDateFilter ? `<p class="date-filter-note">Showing ${escapeHtml(formatDate(new Date(`${state.reservationDateFilter}T12:00:00`), { weekday: "long", month: "long", day: "numeric", year: "numeric" }))} only · click <b>ALL</b> or the same day again to see every date.</p>` : ""}</div>`}
    ${pendingRequests.length ? `<section class="reservation-list"><h2>${staff ? "Requests awaiting payment review" : "Requests awaiting payment"}</h2>${pendingRequests.map((request) => requestCard(request, staff)).join("")}</section>` : ""}
    <div class="filters"><input type="search" placeholder="Search" aria-label="Search reservations" data-search="reservations" value="${escapeHtml(state.reservationSearch)}">
      ${filters.map((filter) => `<button type="button" class="${state.reservationsFilter === filter ? "selected" : ""}" data-action="reservation-filter" data-value="${escapeHtml(filter)}">${filter}${filter === NOT_CLAIMED ? ` (${state.reservations.filter(isNotClaimed).length})` : ""}</button>`).join("")}
      <label class="schedule-filter"><span>Sort by date</span><select data-reservation-sort>
        <option value="desc"${state.reservationSort === "desc" ? " selected" : ""}>Descending (latest first)</option>
        <option value="asc"${state.reservationSort === "asc" ? " selected" : ""}>Ascending (earliest first)</option>
      </select></label>
    </div>
    ${staff && state.reservationsFilter === NOT_CLAIMED ? `<div class="no-show-bar"><span>${visible.length} ${visible.length === 1 ? "person has" : "people have"} not claimed their document.</span><button type="button" class="outline" data-action="export-not-claimed"${visible.length ? "" : " disabled"}>Download list (CSV)</button></div>` : ""}
    <div class="reservation-list">${visible.length ? visible.map(reservationCard).join("") : "<p>No reservations match your search.</p>"}</div>
    ${!staff && state.refunds.length ? `<section class="reservation-list refund-list"><h2>My refund requests</h2>${state.refunds.map(refundCard).join("")}</section>` : ""}
  </div>`;
}

function refundCard(refund) {
  const note = refund.status === "Rejected" ? refund.adminNote : refund.status === "Approved" ? `Refund reference: ${refund.refundRef}` : "Waiting for the admin to review it.";
  return `<article class="reservation-card refund-card">
    <div><small>Request #${escapeHtml(refund.requestId)} · ${escapeHtml(refund.requestedAt || "")}</small>
      <b>${escapeHtml(refund.docTypeName)} × ${escapeHtml(refund.copies)} · ${formatCurrency(refund.amount)}</b>
      <small>${escapeHtml(refund.reason)}</small>
      <small>${escapeHtml(note || "")}</small></div>
    <div class="badges"><span class="refund-badge ${escapeHtml(refund.status.toLowerCase())}">${escapeHtml(refund.status)}</span></div>
  </article>`;
}

const peso = (value) => `₱${Number(value || 0).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function manilaDate(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(d);
}

async function loadReport() {
  const range = state.reportRange || { from: manilaDate(-29), to: manilaDate() };
  state.reportRange = range;
  state.report = await apiRequest(`/api/logs?report=1&from=${range.from}&to=${range.to}`);
}

function reportCsv(report) {
  const rows = [
    ["DocUSTP report", `${report.from} to ${report.to}`],
    [],
    ["Requests", report.requests], ["Paid requests", report.paidRequests],
    ["Gross revenue", report.gross], ["Refunded", report.refunded], ["Net revenue", report.net],
    ["Claimed", report.attendance.claimed], ["Not claimed", report.attendance.notClaimed],
    ["Show rate %", report.attendance.showRate ?? ""],
    [],
    ["Document type", "Items", "Copies", "Revenue"],
    ...report.byDoc.map((row) => [row.name, row.items, row.copies, row.revenue]),
    [],
    ["Date", "Requests", "Revenue"],
    ...report.byDay.map((row) => [row.day, row.requests, row.revenue]),
  ];
  return rows.map((line) => line.map(csvCell).join(",")).join("\r\n");
}

function reportsPage() {
  const range = state.reportRange || { from: manilaDate(-29), to: manilaDate() };
  const report = state.report;
  const preset = (label, from, to) => `<button type="button" class="outline" data-action="report-preset" data-from="${from}" data-to="${to}">${label}</button>`;
  const monthStart = `${manilaDate().slice(0, 8)}01`;
  const controls = `<div class="report-controls">
    <label>From <input type="date" id="report-from" value="${range.from}"></label>
    <label>To <input type="date" id="report-to" value="${range.to}"></label>
    <button type="button" class="primary" data-action="report-apply">Apply</button>
    ${preset("Last 7 days", manilaDate(-6), manilaDate())}${preset("Last 30 days", manilaDate(-29), manilaDate())}${preset("This month", monthStart, manilaDate())}
    ${report ? `<button type="button" class="outline" data-action="report-csv">Download CSV</button>` : ""}
  </div>`;
  if (!report) return `<div class="page-scroll"><h1>Reports</h1>${controls}<p class="account-note">No report loaded.</p></div>`;
  const att = report.attendance;
  const maxItems = Math.max(1, ...report.byDoc.map((row) => row.items));
  const maxDay = Math.max(1, ...report.byDay.map((row) => row.revenue));
  const card = (label, value, hint = "") => `<div class="report-card"><span>${label}</span><b>${value}</b>${hint ? `<small>${hint}</small>` : ""}</div>`;
  return `<div class="page-scroll"><h1>Reports</h1>
    <p class="account-note">Requests filed from ${escapeHtml(report.from)} to ${escapeHtml(report.to)}. Revenue counts paid requests only (fee × copies).</p>
    ${controls}
    <div class="report-cards">
      ${card("Requests", report.requests, `${report.paidRequests} paid`)}
      ${card("Gross revenue", peso(report.gross))}
      ${card("Refunded", peso(report.refunded), `${report.refundCount} approved`)}
      ${card("Net revenue", peso(report.net))}
      ${card("Show rate", att.showRate === null ? "—" : `${att.showRate}%`, `${att.claimed} claimed · ${att.notClaimed} not claimed`)}
    </div>
    <h2 class="account-list-title">Volume per document type</h2>
    ${report.byDoc.length ? `<div class="report-table">${report.byDoc.map((row) => `<div class="report-row"><span>${escapeHtml(row.name)}</span><span class="report-bar"><i style="width:${Math.round((row.items / maxItems) * 100)}%"></i></span><span>${row.items} request${row.items === 1 ? "" : "s"} · ${row.copies} cop${row.copies === 1 ? "y" : "ies"}</span><b>${peso(row.revenue)}</b></div>`).join("")}</div>` : `<p class="account-note">No requests in this range.</p>`}
    <h2 class="account-list-title">Claim attendance</h2>
    <div class="report-cards">${card("Claimed", att.claimed)}${card("Not claimed", att.notClaimed, "missed or archived")}${card("Upcoming", att.upcoming)}${card("Cancelled", att.cancelled)}</div>
    <h2 class="account-list-title">Revenue by day</h2>
    ${report.byDay.length ? `<div class="report-table">${report.byDay.map((row) => `<div class="report-row"><span>${escapeHtml(row.day)}</span><span class="report-bar"><i style="width:${Math.round((row.revenue / maxDay) * 100)}%"></i></span><span>${row.requests} request${row.requests === 1 ? "" : "s"}</span><b>${peso(row.revenue)}</b></div>`).join("")}</div>` : `<p class="account-note">No activity in this range.</p>`}
  </div>`;
}

function refundsPage() {
  const filters = ["All", "Pending", "Approved", "Rejected"];
  const visible = state.refunds.filter((row) => state.refundFilter === "All" || row.status === state.refundFilter);
  const pending = state.refunds.filter((row) => row.status === "Pending").length;
  return `<div class="logs page-scroll"><h1>Refunds</h1>
    <p>${pending ? `${pending} refund request${pending === 1 ? " is" : "s are"} waiting for your decision.` : "No refund requests are waiting."}</p>
    <div class="log-tools"><div>${filters.map((filter) => `<button type="button" class="${state.refundFilter === filter ? "selected" : ""}" data-action="refund-filter" data-value="${filter}">${filter}</button>`).join("")}</div></div>
    <div class="log-table"><div class="log-head"><b>REQUESTER</b><b>DOCUMENT</b><b>AMOUNT</b><b>REASON</b><b>DATE</b><b>DECISION</b></div>
    ${visible.map((row) => `<div class="log-row"><span><i>${escapeHtml(String(row.fullName || "S").slice(0, 1))}</i>${escapeHtml(row.fullName || "Requester")}</span><b>${escapeHtml(row.docTypeName)} × ${escapeHtml(row.copies)}</b><b>${formatCurrency(row.amount)}</b><span>${escapeHtml(row.reason)}</span><span>${escapeHtml(row.requestedAt || "")}</span><span>
      ${row.status === "Pending" ? `<button type="button" class="primary" data-action="open-refund-review" data-refund="${row.refundId}">Review</button>` : `<em class="${escapeHtml(row.status.toLowerCase())}">${escapeHtml(row.status)}</em>`}
    </span></div>`).join("") || "<p>No refund requests match.</p>"}
    </div></div>`;
}

function profilePage() {
  const tabs = ["Recent Activity", "Account Info", "Personal Info", "Password"];
  const user = state.profileData || state.user || {};
  let body = "";
  if (state.profileTab === "Recent Activity") {
    body = `<table><thead><tr><th>Date and Time</th><th>Activities</th></tr></thead><tbody>${state.requests.map((request) => `<tr><td>${escapeHtml(request.dateFiled || "")}</td><td>Request #${escapeHtml(request.requestId)} · ${escapeHtml(request.paymentStatus)}</td></tr>`).join("") || `<tr><td colspan="2">No recent requests.</td></tr>`}</tbody></table>`;
  } else if (state.profileTab === "Account Info") {
    body = `<form class="info-form" id="profile-form">
      ${state.role === "staff" ? "" : field("Student ID", "studentId", { value: user.StudentID || "", required: state.role === "student" })}
      <label class="field"><span>Email Address</span><input type="email" value="${escapeHtml(user.Email || "")}" readonly></label>
      <button type="submit" class="primary">Save Changes</button>
    </form>`;
  } else if (state.profileTab === "Password") {
    body = `<form class="info-form" id="password-form">
      <label class="field"><span>Current password</span><input name="currentPassword" type="password" autocomplete="current-password" required></label>
      <label class="field"><span>New password (at least 8 characters)</span><input name="newPassword" type="password" autocomplete="new-password" minlength="8" maxlength="72" required></label>
      <label class="field"><span>Confirm new password</span><input name="confirmPassword" type="password" autocomplete="new-password" minlength="8" maxlength="72" required></label>
      ${state.notice ? `<p class="account-note" role="status">${escapeHtml(state.notice)}</p>` : ""}
      <button type="submit" class="primary">Change Password</button>
    </form>`;
  } else {
    body = `<form class="info-form" id="profile-form">
      ${field("First Name", "firstName", { value: user.FirstName || "" })}
      ${field("Middle Name", "middleName", { value: user.MiddleName || "" })}
      ${field("Last Name", "lastName", { value: user.LastName || "" })}
      ${field("Suffix", "suffix", { value: user.Suffix || "" })}
      ${field("Affiliation", "affiliation", { choices: ["Student", "Alumni"], value: user.Affiliation || user.Role })}
      ${field("Year Graduated", "yearGraduated", { type: "number", value: user.YearGraduated || "" })}
      ${field("College", "college", { value: user.College || "" })}
      ${field("Degree/Program Completed", "degree", { value: user.Degree || "" })}
      ${field("Course", "course", { value: user.Course || "" })}
      ${field("Year Level", "yearLevel", { value: user.YearLevel || "" })}
      ${field("Name in Record", "recordName", { value: user.RecordName || "" })}
      ${field("Contact Number", "contactNumber", { type: "tel", value: user.ContactNumber || "" })}
      ${field("Address", "address", { wide: true, value: user.Address || "" })}
      <button type="submit" class="primary">Save Changes</button>
    </form>`;
  }
  return `<div class="profile page-scroll"><h1>Profile</h1><div class="profile-layout">
    <aside class="profile-card"><div class="avatar"><span></span></div><strong>${escapeHtml(user.FullName || "")}</strong><em>${escapeHtml(user.Role || "")}</em><small>${state.role === "staff" ? "" : `${escapeHtml(user.StudentID || "")}<br>`}${escapeHtml(user.Email || "")}</small></aside>
    <div class="profile-data"><div class="tabs">${tabs.map((tab) => `<button type="button" class="${state.profileTab === tab ? "active" : ""}" data-action="profile-tab" data-value="${tab}">${tab}</button>`).join("")}</div><section>${body}</section></div>
  </div></div>`;
}

function helpPage() {
  const title = state.topic;
  const filteredTopics = topics.filter(([, description]) => !state.helpSearch || description.toLowerCase().includes(state.helpSearch.toLowerCase()));
  return `<div class="help-page page-scroll">
    <header><h1>${title || "HELP CENTER"}</h1><p>${title ? "Answers to the most common questions." : "Confused? Let’s find the answers you need here. Just type your questions or explore the page."}</p></header>
    <input class="help-search" type="search" placeholder="Search for answers..." aria-label="Search help topics" data-search="help" value="${escapeHtml(state.helpSearch || "")}">
    ${title ? `<div class="faq"><button type="button" data-action="help-back">← Back to Help Center</button>
      ${["How do I get started?", "What information do I need?", "How long does this take?", "Who can I contact?"].map((question) => `<details><summary>${question}</summary><p>Follow the instructions shown in DocUSTP. Keep your request number for tracking and contact the Registrar’s Office if you need assistance.</p></details>`).join("")}
      </div>` : `<div class="topic-grid">${filteredTopics.map(([name, description]) => `<button type="button" data-action="help-topic" data-value="${name}"><strong>${name}</strong><span>${description}</span><b>Browse questions →</b></button>`).join("") || "<p>No help topics match your search.</p>"}</div>`}
    <footer class="help-footer"><div><b>Still need help?</b><span>Contact the Registrar’s Office and we’ll get back to you.</span></div>
      <div><b>Email</b><span>Registrar@ustp.edu.ph</span></div><div><b>Office Hours</b><span>Mon-Sat, 8:00 AM - 6:00 PM</span></div>
      <a class="primary" href="mailto:Registrar@ustp.edu.ph">Email the Registrar</a>
    </footer>
  </div>`;
}

function parseLogData(row) {
  let data = row.actionData;
  if (typeof data === "string") {
    try { data = JSON.parse(data); } catch { data = null; }
  }
  return data && typeof data === "object" ? data : null;
}

function logSlotLabel(slot) {
  return slot ? `${formatDate(new Date(`${slot.date}T12:00:00`), { month: "short", day: "numeric" })} ${formatSlotTime(slot.time)}` : "—";
}

// Plain-language title and detail line for an Action Logs row.
function logSummary(row) {
  const data = parseLogData(row) || {};
  const who = data.requester ? ` · ${data.requester}` : "";
  const when = data.date ? `${logSlotLabel(data)}` : "";
  if (data.kind === "reschedule") {
    return { title: `Reschedule reservation #${data.reservationId}`, detail: `${logSlotLabel(data.from)} → ${logSlotLabel(data.to)}` };
  }
  if (data.kind === "release") {
    return { title: `Released document${who}`, detail: `${data.document || ""} · request #${data.requestId || ""} · ${when}` };
  }
  if (data.kind === "cancel-request") {
    return { title: `Cancel reservation #${data.reservationId}${who}`, detail: `${data.document || ""} · request #${data.requestId || ""} · ${when}` };
  }
  if (data.kind === "cancel") {
    return { title: `Cancelled reservation #${data.reservationId}${who}`, detail: `${data.document || ""} · request #${data.requestId || ""} · ${when}` };
  }
  if (data.kind === "payment") {
    return { title: `Payment ${String(data.status || "").toLowerCase()} · request #${data.requestId}${who}`, detail: data.method || "" };
  }
  if (row.targetType === "Schedule" && data.maxSlots !== undefined) {
    return { title: `Schedule slot #${row.targetId}`, detail: `Capacity ${data.maxSlots} · ${data.isClosed ? "closed" : "open"}` };
  }
  return { title: `${row.action} ${String(row.targetType).toLowerCase()} #${row.targetId}`, detail: "" };
}

function logDetails(row) {
  const { title, detail } = logSummary(row);
  const reason = escapeHtml(row.reason || "");
  return `<b>${escapeHtml(title)}</b>${detail ? `<br>${escapeHtml(detail)}` : ""}<br><small>${reason}</small>`;
}

function logsPage() {
  const filters = ["All", "Pending", "Approved", "Rejected"];
  const query = (state.logSearch || "").trim().toLowerCase();
  const visibleLogs = state.logs.filter((row) => {
    const matchesFilter = state.logFilter === "All" || row.decision === state.logFilter;
    const summary = logSummary(row);
    const matchesSearch = !query || `${row.staffName} ${row.action} ${row.targetType} ${row.reason} ${row.decision} ${summary.title} ${summary.detail}`.toLowerCase().includes(query);
    const matchesType = !state.logType || row.targetType === state.logType;
    return matchesFilter && matchesSearch && matchesType;
  });
  const canReview = String(state.user?.Role).toLowerCase() === "admin";
  return `<div class="logs page-scroll"><h1>Action Logs</h1><div class="log-tools">
    <div>${filters.map((filter) => `<button type="button" class="${state.logFilter === filter ? "selected" : ""}" data-action="log-filter" data-value="${filter}">${filter}</button>`).join("")}</div>
    <select data-log-type aria-label="Filter by type">${[["", "All types"], ["Request", "Payments"], ["Reservation", "Reservations"], ["Schedule", "Schedules"]].map(([value, label]) => `<option value="${value}"${state.logType === value ? " selected" : ""}>${label}</option>`).join("")}</select>
    <input type="search" placeholder="Search" aria-label="Search action logs" data-search="logs" value="${escapeHtml(state.logSearch || "")}">
  </div><div class="log-table"><div class="log-head"><b>STAFF</b><b>ACTION</b><b>TYPE</b><b>DETAILS</b><b>DATE</b><b>DECISION</b></div>
    ${visibleLogs.map((row) => `<div class="log-row"><span><i>${escapeHtml(String(row.staffName || "S").slice(0, 1))}</i>${escapeHtml(row.staffName || "Staff")}</span><b>${escapeHtml(row.action)}</b><b>${escapeHtml(row.targetType)}</b><span>${logDetails(row)}</span><span>${escapeHtml(row.loggedAt || "")}</span><span>
      ${canReview && row.decision === "Pending" ? `<button type="button" class="primary" data-action="log-decision" data-log-id="${row.logId}" data-decision="Approved">${parseLogData(row)?.applied ? "Acknowledge" : "Approve"}</button><button type="button" class="outline" data-action="log-decision" data-log-id="${row.logId}" data-decision="Rejected">${parseLogData(row)?.applied ? "Flag" : "Reject"}</button>` : `<em class="${escapeHtml(String(row.decision).toLowerCase())}">${escapeHtml(row.decision)}</em>`}
    </span></div>`).join("") || "<p>No action logs match your search.</p>"}
  </div></div>`;
}

function documentsPage() {
  return `<div class="page-scroll account-page doc-page">
    <h1>Document Types &amp; Fees</h1>
    <p>Add, rename or re-price the documents students can request. The fee is charged per copy.</p>
    <form class="info-form account-form" id="doctype-form">
      ${field("Document name", "docName", { required: true })}
      ${field("Fee per copy (PHP)", "docFee", { type: "number", required: true })}
      <label class="field wide"><span>Requirements (shown to students)</span><input name="docRequirements" maxlength="255"></label>
      <button class="primary" type="submit">Add Document Type</button>
    </form>
    <div class="account-table doc-table"><div class="doc-head"><b>DOCUMENT</b><b>REQUIREMENTS</b><b>FEE / COPY</b><b>ACTIONS</b></div>
      ${state.documentTypes.map((row) => `<div class="doc-row"><span>${escapeHtml(row.DocTypeName)}</span><span>${escapeHtml(row.Requirements || "—")}</span><b>${formatCurrency(row.ProcessingFee)}</b><span class="account-actions">
        <button type="button" class="outline" data-action="doc-edit" data-id="${row.DocTypeID}">Edit</button>
        <button type="button" class="outline" data-action="doc-delete" data-id="${row.DocTypeID}">Delete</button></span></div>`).join("") || "<p>No document types yet.</p>"}
    </div>
  </div>`;
}

function accountsPage() {
  const draft = state.accountDraft;
  const accountQuery = (state.accountSearch || "").trim().toLowerCase();
  const visibleAccounts = (state.accounts || []).filter((row) => !accountQuery || `${row.FullName} ${row.Email} ${row.StudentID || ""} ${row.Role} ${row.AccountStatus}`.toLowerCase().includes(accountQuery));
  return `<div class="page-scroll account-page">
    <h1>Manage Accounts</h1>
    <p>Create an active account. Passwords are securely hashed before they are stored.</p>
    <form class="info-form account-form" id="account-form">
      ${field("Full name", "fullName", { required: true, value: draft.fullName || "" })}
      ${field("Email address", "email", { type: "email", required: true, value: draft.email || "" })}
      ${field("Role", "role", {
        choices: ["Student", "Alumni", "Staff", "Admin"],
        required: true,
        value: draft.role || "Student",
      })}
      ${field("Student ID (required for students/alumni)", "studentId", { value: draft.studentId || "" })}
      <label class="field"><span>Initial password (at least 8 characters)</span><input name="password" type="password" autocomplete="new-password" minlength="8" maxlength="72" required></label>
      <p class="account-note">Student IDs may be left blank for staff and admin accounts. Share initial passwords privately.</p>
      <button class="primary" type="submit">Create Account</button>
    </form>
    <h2 class="account-list-title">All accounts</h2>
    <input class="account-search" type="search" placeholder="Search name, email, ID or role" aria-label="Search accounts" data-search="accounts" value="${escapeHtml(state.accountSearch || "")}">
    <div class="account-table"><div class="account-head"><b>NAME</b><b>EMAIL</b><b>ROLE</b><b>STATUS</b><b>ACTIONS</b></div>
      ${visibleAccounts.map((row) => `<div class="account-row"><span>${escapeHtml(row.FullName)}${row.StudentID ? `<small>${escapeHtml(row.StudentID)}</small>` : ""}</span><span>${escapeHtml(row.Email)}</span><span>${escapeHtml(row.Role)}</span><em class="acct-${escapeHtml(String(row.AccountStatus).toLowerCase())}">${escapeHtml(row.AccountStatus)}</em><span class="account-actions">
        <button type="button" class="outline" data-action="account-reset" data-user="${row.UserID}">Reset password</button>
        ${Number(row.UserID) === Number(state.user?.UserID) ? "" : `<button type="button" class="outline" data-action="account-status" data-user="${row.UserID}" data-value="${row.AccountStatus === "Active" ? "Inactive" : "Active"}">${row.AccountStatus === "Active" ? "Deactivate" : "Activate"}</button>`}
      </span></div>`).join("") || "<p>No accounts match your search.</p>"}
    </div>
  </div>`;
}

function resetsPage() {
  const rows = state.resets || [];
  const timeLeft = (row) => row.Status !== "Pending" ? "—"
    : row.MinutesLeft > 0 ? `${Math.ceil(row.MinutesLeft / 60)}h left` : "Overdue";
  return `<div class="page-scroll account-page">
    <h1>Password Help</h1>
    <p>Students who forgot their password. Handle each request within 24 hours.</p>
    <div class="account-table"><div class="account-head"><b>STUDENT</b><b>CONTACT</b><b>TIME LEFT</b><b>STATUS</b><b>ACTIONS</b></div>
      ${rows.map((row) => `<div class="account-row"><span>${escapeHtml(row.FullName)}<small>${escapeHtml(row.StudentID)}</small></span><span>${escapeHtml(row.Email)}<small>${escapeHtml(row.ContactNumber || "")}</small></span><span>${timeLeft(row)}</span><em>${escapeHtml(row.Status)}</em><span class="account-actions">
        ${row.Status === "Pending" ? `<button type="button" class="outline" data-action="reset-review" data-id="${row.ResetID}">Review</button>` : ""}
      </span></div>`).join("") || "<p>No password requests.</p>"}
    </div>
  </div>`;
}

function modalView() {
  if (!state.modal) return "";
  const { name, reservationId, requestId, logId } = state.modal;
  if (name === "Add Schedule Slot") {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
    const isAdmin = String(state.user?.Role).toLowerCase() === "admin";
    const draft = state.modal.draft || {};
    const types = state.modal.types || [];
    const error = state.notice ? `<p class="payment-error" role="alert">${escapeHtml(state.notice)}</p>` : "";
    return `<div class="modal-backdrop" data-action="backdrop"><div class="modal alert-modal schedule-edit-modal" role="dialog" aria-modal="true" aria-labelledby="modal-heading">
      <h2 id="modal-heading">Add schedule slot</h2>
      <p>Open a new one-hour claim slot for a document.${isAdmin ? "" : " The admin must approve it before students can book it."}</p>
      <form id="schedule-add-form">
        <label class="field" for="add-doc"><span>Document type</span><select id="add-doc" name="docTypeId" required>
          ${types.map((type) => `<option value="${type.DocTypeID}"${String(draft.docTypeId ?? state.scheduleDocType) === String(type.DocTypeID) ? " selected" : ""}>${escapeHtml(type.DocTypeName)}</option>`).join("")}
        </select></label>
        <label class="field" for="add-date"><span>Date</span><input id="add-date" type="date" name="date" min="${today}" value="${escapeHtml(draft.date || today)}" required></label>
        <label class="field" for="add-time"><span>Start time (one hour long)</span><input id="add-time" type="time" name="time" step="900" value="${escapeHtml(draft.time || "09:00")}" required></label>
        <label class="field" for="add-cap"><span>Capacity (1–50 students)</span><input id="add-cap" type="number" name="maxSlots" min="1" max="50" value="${escapeHtml(draft.maxSlots || 30)}" required></label>
        <label class="field" for="add-reason"><span>Reason${isAdmin ? " (optional)" : " (required)"}</span><textarea id="add-reason" name="reason" maxlength="150"${isAdmin ? "" : " required"}>${escapeHtml(draft.reason || "")}</textarea></label>
        ${error}
        <footer><button type="button" class="outline" data-action="close-modal">Cancel</button><button type="submit" class="primary">${isAdmin ? "Create slot" : "Send for approval"}</button></footer>
      </form>
    </div></div>`;
  }
  if (name === "Schedule Edit Window") {
    const slot = state.schedules.find((item) => Number(item.ScheduleID) === Number(state.modal.scheduleId));
    if (!slot) return "";
    return `<div class="modal-backdrop" data-action="backdrop"><div class="modal alert-modal schedule-edit-modal" role="dialog" aria-modal="true" aria-labelledby="modal-heading">
      <h2 id="modal-heading">Edit schedule slot</h2><p>Update availability for the selected date and time.</p>
      <form id="schedule-edit-form">
        <label class="field" for="slot-capacity"><span>Capacity</span><input id="slot-capacity" type="number" name="maxSlots" min="${slot.CurrentBookings}" max="500" value="${slot.MaxSlots}" required></label>
        <label class="field" for="slot-closed"><span>Close this slot</span><input id="slot-closed" type="checkbox" name="isClosed"${Number(slot.IsClosed) ? " checked" : ""}></label>
        <label class="field" for="slot-reason"><span>Reason for change</span><textarea id="slot-reason" name="reason" maxlength="255" required></textarea></label>
        <footer><button type="button" class="outline" data-action="close-modal">Cancel</button><button type="submit" class="primary">Save changes</button></footer>
      </form>
    </div></div>`;
  }
  if (name === "Schedule Window" || name === "Reservations Edit Window") {
    const title = name === "Reservations Edit Window" ? "Reschedule reservation" : "Select a schedule";
    return `<div class="modal-backdrop" data-action="backdrop"><div class="modal schedule-modal" role="dialog" aria-modal="true" aria-label="${title}"><button type="button" class="modal-x" data-action="close-modal" aria-label="Close">×</button><h2>${title}</h2>${name === "Reservations Edit Window" && String(state.user?.Role).toLowerCase() === "staff" ? `<label class="field"><span>Reason for rescheduling (required)</span><textarea name="rescheduleReason" maxlength="255">${escapeHtml(state.rescheduleReason)}</textarea></label>` : ""}${state.notice ? `<p class="payment-error" role="alert">${escapeHtml(state.notice)}</p>` : ""}${calendarView("student", "modal")}</div></div>`;
  }
  if (name === "Review Payment") {
    const request = [...state.paymentRequests, ...state.requests].find((item) => Number(item.requestId) === Number(requestId));
    if (!request) return "";
    const total = request.items.reduce((amount, item) => amount + Number(item.processingFee || 0) * Number(item.copies || 0), 0);
    const itemSummary = request.items.map((item) => `${item.docTypeName} × ${item.copies}`).join(", ");
    const paymentError = state.notice ? `<p class="payment-error" role="alert">${escapeHtml(state.notice)}</p>` : "";
    const missingSchedule = request.items.some((item) => !item.scheduleId);
    return `<div class="modal-backdrop" data-action="backdrop"><div class="modal payment-modal" role="dialog" aria-modal="true" aria-labelledby="modal-heading">
      <section class="payment-summary">
        <h2 id="modal-heading">Review Payment</h2>
        <small>Request #${escapeHtml(request.requestId)} · ${escapeHtml(request.requester?.fullName || "")}</small>
        <p>${escapeHtml(itemSummary)}</p>
        ${missingSchedule ? `<p class="payment-warning" role="status">At least one item has no saved claim schedule.</p>` : ""}
        <label><b>Reason for rejection</b><textarea name="paymentReason" aria-label="Reason for rejection" placeholder="Required only when rejecting"></textarea></label>
      </section>
      <div class="payment-details"><span>Method<b>${escapeHtml(request.paymentMethod || "")}</b></span><span>Reference no.<b>${escapeHtml(request.paymentRef || "In-person payment")}</b></span><span>Amount due<b>${formatCurrency(total)}</b></span><span>Submitted<b>${escapeHtml(request.dateFiled || "")}</b></span></div>
      ${paymentError}
      <footer><button type="button" class="outline" data-action="close-modal">Cancel</button><button type="button" class="danger" data-action="payment-review" data-value="reject" data-request="${request.requestId}">Reject</button><button type="button" class="primary" data-action="payment-review" data-value="paid" data-request="${request.requestId}">Mark as Paid</button></footer>
    </div></div>`;
  }
  if (name === "Edit Document") {
    const row = state.documentTypes.find((item) => Number(item.DocTypeID) === Number(state.modal.docTypeId));
    if (!row) return "";
    const error = state.notice ? `<p class="payment-error" role="alert">${escapeHtml(state.notice)}</p>` : "";
    return `<div class="modal-backdrop" data-action="backdrop"><div class="modal action-modal refund-modal" role="dialog" aria-modal="true" aria-labelledby="modal-heading">
      <h2 id="modal-heading">Edit document type</h2>
      <label class="field"><span>Document name</span><input name="editName" maxlength="80" value="${escapeHtml(row.DocTypeName)}"></label>
      <label class="field"><span>Fee per copy (PHP)</span><input name="editFee" type="number" min="0" step="0.01" value="${escapeHtml(row.ProcessingFee)}"></label>
      <label class="field"><span>Requirements</span><textarea name="editReq" maxlength="255">${escapeHtml(row.Requirements || "")}</textarea></label>
      <p>New fees apply to future requests. Requests already filed are priced at the current fee when shown.</p>
      ${error}
      <footer><button type="button" class="outline" data-action="close-modal">Cancel</button><button type="button" class="primary" data-action="doc-save" data-id="${row.DocTypeID}">Save changes</button></footer>
    </div></div>`;
  }
  if (name === "Password Request") {
    const row = (state.resets || []).find((item) => Number(item.ResetID) === Number(state.modal.resetId));
    if (!row) return "";
    const error = state.notice ? `<p class="payment-error" role="alert">${escapeHtml(state.notice)}</p>` : "";
    return `<div class="modal-backdrop" data-action="backdrop"><div class="modal action-modal refund-modal" role="dialog" aria-modal="true" aria-labelledby="modal-heading">
      <h2 id="modal-heading">Verify and reset password</h2>
      <p>Ask <b>${escapeHtml(row.FullName)}</b> to show or send their school ID, then type the Student ID from it.</p>
      <label class="field"><span>Student ID from their school ID</span><input name="verifyStudentId" maxlength="30" autocomplete="off" value="${escapeHtml(state.modal.studentId || "")}"></label>
      <label class="field"><span>Temporary password (at least 8 characters)</span><input name="tempPassword" type="text" maxlength="72" autocomplete="off" value="${escapeHtml(state.modal.password || "")}"></label>
      <p>Send the password privately and ask them to change it from their Profile.</p>
      ${error}
      <footer><button type="button" class="outline" data-action="close-modal">Cancel</button><button type="button" class="danger" data-action="reset-resolve" data-value="reject" data-id="${row.ResetID}">Reject</button><button type="button" class="primary" data-action="reset-resolve" data-value="complete" data-id="${row.ResetID}">Reset password</button></footer>
    </div></div>`;
  }
  if (name === "Reset Password") {
    const target = (state.accounts || []).find((row) => Number(row.UserID) === Number(state.modal.userId));
    if (!target) return "";
    const error = state.notice ? `<p class="payment-error" role="alert">${escapeHtml(state.notice)}</p>` : "";
    return `<div class="modal-backdrop" data-action="backdrop"><div class="modal action-modal refund-modal" role="dialog" aria-modal="true" aria-labelledby="modal-heading">
      <h2 id="modal-heading">Reset password</h2>
      <p>Set a new temporary password for <b>${escapeHtml(target.FullName)}</b>. Share it privately and ask them to change it from their Profile.</p>
      <label class="field"><span>New password (at least 8 characters)</span><input name="resetPassword" type="text" autocomplete="off" minlength="8" maxlength="72"></label>
      ${error}
      <footer><button type="button" class="outline" data-action="close-modal">Cancel</button><button type="button" class="primary" data-action="account-reset-save" data-user="${target.UserID}">Save password</button></footer>
    </div></div>`;
  }
  if (name === "Refund Request") {
    const item = state.reservations.find((row) => Number(row.requestItemId) === Number(state.modal.requestItemId));
    if (!item) return "";
    const error = state.notice ? `<p class="payment-error" role="alert">${escapeHtml(state.notice)}</p>` : "";
    return `<div class="modal-backdrop" data-action="backdrop"><div class="modal action-modal refund-modal" role="dialog" aria-modal="true" aria-labelledby="modal-heading">
      <h2 id="modal-heading">Request a refund</h2>
      <dl><dt>Document</dt><dd>${escapeHtml(item.docTypeName)} × ${escapeHtml(item.copies)}</dd><dt>Request</dt><dd>#${escapeHtml(item.requestId)}</dd><dt>Refund amount</dt><dd><b>${formatCurrency(item.refundAmount)}</b></dd></dl>
      <label class="field"><span>Why do you want a refund?</span><textarea name="refundReason" maxlength="255" placeholder="Tell the registrar the reason"></textarea></label>
      <p>The admin reviews your request. If it is approved, you get the full amount back using the way you paid.</p>
      ${error}
      <footer><button type="button" class="outline" data-action="close-modal">Cancel</button><button type="button" class="primary" data-action="refund-submit" data-item="${escapeHtml(item.requestItemId)}">Send request</button></footer>
    </div></div>`;
  }
  if (name === "Refund Review") {
    const refund = state.refunds.find((row) => Number(row.refundId) === Number(state.modal.refundId));
    if (!refund) return "";
    const gcash = /gcash/i.test(refund.paymentMethod || "");
    const error = state.notice ? `<p class="payment-error" role="alert">${escapeHtml(state.notice)}</p>` : "";
    return `<div class="modal-backdrop" data-action="backdrop"><div class="modal action-modal refund-modal" role="dialog" aria-modal="true" aria-labelledby="modal-heading">
      <h2 id="modal-heading">Review refund</h2>
      <dl><dt>Requester</dt><dd>${escapeHtml(refund.fullName || "")}</dd><dt>Document</dt><dd>${escapeHtml(refund.docTypeName)} × ${escapeHtml(refund.copies)} (Request #${escapeHtml(refund.requestId)})</dd>
        <dt>Paid with</dt><dd>${escapeHtml(refund.paymentMethod || "")} · ${escapeHtml(refund.paymentRef || "")}</dd><dt>Refund amount</dt><dd><b>${formatCurrency(refund.amount)}</b></dd></dl>
      <b>Reason of the requester</b><div class="reason">${escapeHtml(refund.reason)}</div>
      <label class="field"><span>${gcash ? "GCash refund reference no. (required to approve)" : "Refund reference (optional, cash refund at the registrar)"}</span><input name="refundRef" maxlength="60"></label>
      <label class="field"><span>Note to the requester (required to reject)</span><textarea name="refundNote" maxlength="255"></textarea></label>
      ${error}
      <footer><button type="button" class="outline" data-action="close-modal">Cancel</button><button type="button" class="danger" data-action="refund-decide" data-value="Rejected" data-refund="${escapeHtml(refund.refundId)}">Reject</button><button type="button" class="primary" data-action="refund-decide" data-value="Approved" data-refund="${escapeHtml(refund.refundId)}">Approve refund</button></footer>
    </div></div>`;
  }
  if (["Approve?", "Reject?"].includes(name)) {
    const log = state.logs.find((item) => Number(item.logId) === Number(logId));
    const confirmLabel = name === "Approve?" ? "Approve" : name === "Reject?" ? "Reject" : "Confirm";
    return `<div class="modal-backdrop" data-action="backdrop"><div class="modal action-modal" role="dialog" aria-modal="true" aria-labelledby="modal-heading">
      <h2 id="modal-heading">Review Action</h2><div class="modal-pills"><span>${escapeHtml(log?.targetType || "")}</span><span>${escapeHtml(log?.action || "")}</span><span>${escapeHtml(log?.decision || "")}</span></div>
      <dl><dt>Submitted by</dt><dd>${escapeHtml(log?.staffName || "")}</dd><dt>Submitted</dt><dd>${escapeHtml(log?.loggedAt || "")}</dd><dt>Target</dt><dd>${escapeHtml(log?.targetId || "")}</dd></dl>
      <b>Reason</b><div class="reason">${escapeHtml(log?.reason || "")}</div>
      <footer><button type="button" class="outline" data-action="close-modal">Cancel</button><button type="button" class="primary" data-action="confirm-modal">${confirmLabel}</button></footer>
    </div></div>`;
  }
  if (name === "Reservation Cancel Window" && state.role === "staff" && String(state.user?.Role).toLowerCase() === "staff") {
    const error = state.notice ? `<p class="payment-error" role="alert">${escapeHtml(state.notice)}</p>` : "";
    return `<div class="modal-backdrop" data-action="backdrop"><div class="modal alert-modal schedule-edit-modal" role="dialog" aria-modal="true" aria-labelledby="modal-heading">
      <h2 id="modal-heading">Cancel reservation</h2><p>The admin must approve this cancellation before it takes effect.</p>
      <label class="field"><span>Reason for cancelling (required)</span><textarea name="cancelReason" maxlength="255"></textarea></label>
      ${error}
      <footer><button type="button" class="outline" data-action="close-modal">Back</button><button type="button" class="primary" data-action="confirm-modal">Send for approval</button></footer>
    </div></div>`;
  }
  const logout = name === "Log Out?";
  return `<div class="modal-backdrop" data-action="backdrop"><div class="modal alert-modal" role="dialog" aria-modal="true" aria-labelledby="modal-heading">
    <h2 id="modal-heading">${escapeHtml(name)}</h2>${logout ? `<footer><button type="button" class="outline" data-action="close-modal">Cancel</button><button type="button" class="primary" data-action="confirm-modal">Log Out</button></footer>` : `<footer><button type="button" class="outline" data-action="close-modal">Cancel</button><button type="button" class="primary" data-action="confirm-modal">Confirm</button></footer>`}
  </div></div>`;
}

function pageView() {
  if (state.page === "request") return state.wizard ? wizardView() : requestHome();
  if (state.page === "schedule") return schedulePage();
  if (state.page === "reservations") return reservationsPage();
  if (state.page === "profile") return profilePage();
  if (state.page === "help") return helpPage();
  if (state.page === "logs") return logsPage();
  if (state.page === "resets" && state.role === "staff") return resetsPage();
  if (state.page === "refunds" && String(state.user?.Role).toLowerCase() === "admin") return refundsPage();
  if (state.page === "documents" && String(state.user?.Role).toLowerCase() === "admin") return documentsPage();
  if (state.page === "reports" && String(state.user?.Role).toLowerCase() === "admin") return reportsPage();
  if (state.page === "accounts" && String(state.user?.Role).toLowerCase() === "admin") return accountsPage();
  return requestHome();
}

function missedReservations() {
  return state.role === "student" ? state.reservations.filter((reservation) => reservation.missed) : [];
}

function missedAlert() {
  const missed = missedReservations();
  if (!missed.length || state.missedDismissed) return "";
  const describe = (reservation) => `${escapeHtml(reservation.docTypeName || "document")} (${escapeHtml(formatDate(new Date(`${reservation.date}T12:00:00`), { month: "short", day: "numeric" }))})`;
  const list = missed.slice(0, 3).map(describe).join(", ") + (missed.length > 3 ? `, and ${missed.length - 3} more` : "");
  return `<div class="missed-alert" role="alert">
    <div><strong>${missed.length === 1 ? "You did not claim your document." : `You did not claim ${missed.length} documents.`}</strong>
      <span>${list}. Please reschedule to choose a new claim slot.</span></div>
    <div class="missed-actions">
      <button type="button" class="primary" data-action="navigate" data-page="reservations">Reschedule</button>
      <button type="button" class="outline" data-action="dismiss-missed">Dismiss</button>
    </div>
  </div>`;
}

function render() {
  if (!state.role) {
    app.innerHTML = loginView();
    return;
  }
  const notice = state.notice && !["Review Payment", "Refund Request", "Refund Review", "Reset Password", "Password Request", "Edit Document", "Reservation Cancel Window", "Add Schedule Slot"].includes(state.modal?.name) && !(state.page === "request" && state.wizard)
    ? toastMarkup(state.notice)
    : "";
  app.innerHTML = `<main class="portal ${state.role}">${sidebar()}<section class="content">${missedAlert()}${pageView()}</section>${modalView()}${notice}</main>`;
  scheduleToastDismiss();
}

let toastTimer = null;
function toastMarkup(message) {
  const isError = /\b(must|cannot|can't|could not|couldn't|not |no more|invalid|required|already|failed|error|unable|does not|doesn't|mismatch)/i.test(message);
  return `<div class="toast ${isError ? "toast-error" : "toast-ok"}" role="${isError ? "alert" : "status"}"><span class="toast-icon" aria-hidden="true">${isError ? "!" : "✓"}</span><span class="toast-text">${escapeHtml(message)}</span><button type="button" class="toast-close" data-action="toast-close" aria-label="Dismiss">×</button></div>`;
}
function scheduleToastDismiss() {
  clearTimeout(toastTimer);
  const toast = app.querySelector(".toast");
  if (!toast) return;
  const message = state.notice;
  toastTimer = setTimeout(() => {
    if (state.notice === message) state.notice = "";
    toast.remove();
  }, 7000);
}

async function apiRequest(path, options = {}) {
  const response = await fetch(path, {
    method: options.method || "GET",
    credentials: "same-origin",
    headers: options.body ? { "Content-Type": "application/json" } : {},
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const contentType = response.headers.get("content-type") || "";
  if (response.ok && !contentType.includes("application/json")) {
    throw new Error("The API is unavailable. Run `vercel dev` with the database environment configured.");
  }
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    if (response.ok) throw new Error("The server returned an invalid response.");
  }
  if (!response.ok) {
    const error = new Error(payload?.error || `The server returned ${response.status}.`);
    error.status = response.status;
    throw error;
  }
  return payload;
}

function portalRole(user) {
  return ["staff", "admin"].includes(String(user.Role).toLowerCase()) ? "staff" : "student";
}

async function loadPageData(page = state.page) {
  if (page === "request") {
    state.requests = await apiRequest("/api/requests");
  } else if (page === "schedule") {
    const includeClosed = state.role === "staff" ? "?includeClosed=true" : "";
    state.schedules = await apiRequest(`/api/schedules${includeClosed}`);
    if (state.scheduleDocType === null && state.schedules.length) {
      // Start on one document type so the slot list is not 10 near-identical rows.
      const first = [...state.schedules].sort((a, b) => String(a.DocTypeName).localeCompare(String(b.DocTypeName)))[0];
      state.scheduleDocType = String(first.DocTypeID);
    }
    initializeCalendar("schedule");
  } else if (page === "reservations") {
    const [reservations, requests] = await Promise.all([
      apiRequest("/api/reservations"),
      apiRequest("/api/requests"),
    ]);
    state.reservations = reservations;
    state.requests = requests;
    state.paymentRequests = state.role === "staff" ? await apiRequest("/api/payment-review") : [];
    state.refunds = state.role === "student" ? await apiRequest("/api/refunds").catch(() => []) : [];
  } else if (page === "refunds") {
    state.refunds = await apiRequest("/api/refunds");
  } else if (page === "reports" && String(state.user?.Role).toLowerCase() === "admin") {
    await loadReport();
  } else if (page === "profile") {
    const [profile, requests] = await Promise.all([
      apiRequest("/api/profile"),
      apiRequest("/api/requests"),
    ]);
    state.profileData = profile.user;
    state.user = profile.user;
    state.requests = requests;
  } else if (page === "resets" && state.role === "staff") {
    state.resets = await apiRequest("/api/login");
  } else if (page === "logs") {
    state.logs = await apiRequest("/api/logs");
  } else if (page === "documents" && String(state.user?.Role).toLowerCase() === "admin") {
    state.documentTypes = await apiRequest("/api/doctypes");
  } else if (page === "accounts" && String(state.user?.Role).toLowerCase() === "admin") {
    state.accounts = await apiRequest("/api/users");
  }
  if (state.role === "student" && page !== "reservations") {
    // Keeps the "you did not claim" notice and sidebar badge current on every page.
    try {
      state.reservations = await apiRequest("/api/reservations");
    } catch {
      /* the notice is optional; never block the page */
    }
  }
}

async function loadWizardData() {
  const [documentTypes, schedules] = await Promise.all([
    apiRequest("/api/doctypes"),
    apiRequest("/api/schedules"),
  ]);
  state.documentTypes = documentTypes;
  state.schedules = schedules;
}

async function restoreSession() {
  try {
    const result = await apiRequest("/api/me");
    state.user = result.user;
    state.role = portalRole(result.user);
    state.page = state.role === "staff" ? "schedule" : "request";
    await loadPageData();
  } catch (error) {
    if (error.status !== 401) state.notice = error.message;
  }
  render();
}

async function startRequest() {
  state.notice = "";
  try {
    await loadWizardData();
  } catch (error) {
    state.notice = error.message;
    render();
    return;
  }
  state.wizard = true;
  state.step = 1;
  state.payment = "gcash";
  state.confirmed = false;
  state.notice = "";
  state.records = [];
  state.editingRecord = -1;
  state.requestNumber = "";
  state.draft = {
    copies: "1",
    firstName: state.user?.FirstName || "",
    middleName: state.user?.MiddleName || "",
    lastName: state.user?.LastName || "",
    suffix: state.user?.Suffix || "",
    studentId: state.user?.StudentID || "",
    affiliation: state.user?.Affiliation || state.user?.Role || "",
    yearGraduated: state.user?.YearGraduated || "",
    college: state.user?.College || "",
    degree: state.user?.Degree || "",
    course: state.user?.Course || "",
    yearLevel: state.user?.YearLevel || "",
    recordName: state.user?.RecordName || "",
    contactNumber: state.user?.ContactNumber || "",
    address: state.user?.Address || "",
  };
  render();
}

function finishRequest() {
  state.wizard = false;
  state.step = 1;
  state.records = [];
  state.draft = {};
  state.notice = "";
  render();
}

function validateWizardStep() {
  const form = document.querySelector("#request-form");
  const requiredFields = [...form.querySelectorAll("[required]")];
  if (state.step === 2) {
    if (state.records.length === 0) {
      state.notice = "Add at least one document before continuing.";
      render();
      return false;
    }
    if (state.editingRecord >= 0) {
      const invalid = requiredFields.find((input) => !input.checkValidity());
      if (invalid) {
        invalid.focus();
        invalid.reportValidity();
        return false;
      }
    }
    return true;
  }
  const invalid = requiredFields.find((input) => !input.checkValidity());
  if (invalid) {
    invalid.focus();
    invalid.reportValidity();
    return false;
  }
  if (state.step === 4 && !state.confirmed) {
    state.notice = "Confirm that your details are correct before submitting.";
    render();
    return false;
  }
  return true;
}

app.addEventListener("input", (event) => {
  const target = event.target;
  if (target.name === "rescheduleReason") {
    state.rescheduleReason = target.value;
  } else if (target.matches("[data-search='reservations']")) {
    state.reservationSearch = target.value;
    const cursor = target.selectionStart;
    render();
    const replacement = app.querySelector("[data-search='reservations']");
    replacement.focus();
    replacement.setSelectionRange(cursor, cursor);
  } else if (target.matches("[data-search='logs']")) {
    state.logSearch = target.value;
    const cursor = target.selectionStart;
    render();
    const replacement = app.querySelector("[data-search='logs']");
    replacement.focus();
    replacement.setSelectionRange(cursor, cursor);
  } else if (target.matches("[data-search='accounts']")) {
    state.accountSearch = target.value;
    const cursor = target.selectionStart;
    render();
    const replacement = app.querySelector("[data-search='accounts']");
    replacement.focus();
    replacement.setSelectionRange(cursor, cursor);
  } else if (target.matches("[data-search='help']")) {
    state.helpSearch = target.value;
    const cursor = target.selectionStart;
    render();
    const replacement = app.querySelector("[data-search='help']");
    replacement.focus();
    replacement.setSelectionRange(cursor, cursor);
  } else if (target.name && state.wizard) {
    state.draft[target.name] = target.value;
    state.notice = "";
  }
});

app.addEventListener("change", (event) => {
  const target = event.target;
  if (target.matches("[data-date-jump]")) {
    if (target.value) {
      state.reservationDate = new Date(`${target.value}T12:00:00`);
      state.reservationDateFilter = target.value;
    } else {
      state.reservationDateFilter = null;
    }
    render();
    return;
  }
  if (target.matches("[data-reservation-sort]")) {
    state.reservationSort = target.value;
    render();
    return;
  }
  if (target.matches("[data-log-type]")) {
    state.logType = target.value;
    render();
  } else if (target.matches("[data-schedule-doctype]")) {
    state.scheduleDocType = target.value;
    state.calendars.schedule.scheduleId = null;
    render();
  } else if (target.name === "confirmation") {
    state.confirmed = target.checked;
    const submit = document.querySelector('#request-form button[type="submit"]');
    if (submit) submit.disabled = !state.confirmed;
  } else if (target.name && state.wizard) {
    state.draft[target.name] = target.value;
    if (target.name === "docTypeId") {
      state.draft.scheduleId = "";
      render();
    }
  }
});

app.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (event.target.id === "forgot-form") {
    const form = event.target;
    const studentId = String(new FormData(form).get("studentId") || "").trim();
    if (!studentId) return;
    const submit = form.querySelector('[type="submit"]');
    submit.disabled = true;
    try {
      await apiRequest("/api/login", { method: "POST", body: { action: "forgot", studentId } });
      state.resetSent = { studentId, sentAt: Date.now() };
      try {
        window.localStorage.setItem(RESET_KEY, JSON.stringify(state.resetSent));
      } catch {
        /* storage blocked: progress still shows until the page is refreshed */
      }
      state.notice = "";
    } catch (error) {
      state.notice = error.message;
    }
    render();
    return;
  }
  if (event.target.id === "schedule-add-form") {
    const form = event.target;
    if (!form.reportValidity()) return;
    const data = new FormData(form);
    const draft = Object.fromEntries(data.entries());
    try {
      const result = await apiRequest("/api/schedules", {
        method: "POST",
        body: {
          action: "create",
          docTypeId: Number(draft.docTypeId),
          date: draft.date,
          time: draft.time,
          maxSlots: Number(draft.maxSlots),
          reason: draft.reason,
        },
      });
      state.modal = null;
      state.scheduleDocType = String(draft.docTypeId);
      state.notice = result.pending
        ? "New slot sent to an administrator for approval."
        : "Schedule slot created.";
    } catch (error) {
      state.modal = { ...state.modal, draft };
      state.notice = error.message;
      render();
      return;
    }
    try {
      await loadPageData("schedule");
    } catch (error) {
      state.notice += ` Availability could not be refreshed: ${error.message}`;
    }
    render();
    return;
  }
  if (event.target.id === "schedule-edit-form") {
    const form = event.target;
    if (!form.reportValidity()) return;
    const formData = new FormData(form);
    try {
      const result = await apiRequest("/api/schedules", {
        method: "POST",
        body: {
          scheduleId: Number(state.modal.scheduleId),
          maxSlots: Number(formData.get("maxSlots")),
          isClosed: formData.get("isClosed") === "on",
          reason: formData.get("reason"),
        },
      });
      state.modal = null;
      state.notice = result.pending
        ? "Schedule change sent to an administrator for review."
        : "Schedule updated.";
    } catch (error) {
      state.notice = error.message;
      render();
      return;
    }
    try {
      await loadPageData("schedule");
    } catch (error) {
      state.notice += ` Availability could not be refreshed: ${error.message}`;
    }
    render();
    return;
  }
  if (event.target.id === "login-form") {
    const data = new FormData(event.target);
    state.notice = "";
    try {
      const result = await apiRequest("/api/login", {
        method: "POST",
        body: {
          identifier: data.get("identifier"),
          password: data.get("password"),
          portal: state.loginRole || "student",
        },
      });
      state.user = result.user;
      state.role = portalRole(result.user);
      state.page = state.role === "staff" ? "schedule" : "request";
    } catch (error) {
      state.notice = error.message;
      render();
      return;
    }
    try {
      await loadPageData();
    } catch (error) {
      state.notice = `Signed in, but page data could not be loaded: ${error.message}`;
    }
    render();
    return;
  }
  if (event.target.id === "account-form") {
    if (!event.target.reportValidity()) return;
    const data = new FormData(event.target);
    const account = {
      fullName: data.get("fullName"),
      email: data.get("email"),
      studentId: data.get("studentId"),
      role: data.get("role"),
      password: data.get("password"),
    };
    state.accountDraft = {
      fullName: account.fullName,
      email: account.email,
      studentId: account.studentId,
      role: account.role,
    };
    state.notice = "";
    try {
      const result = await apiRequest("/api/users", { method: "POST", body: account });
      state.notice = `Account created for ${result.user.FullName}. Share the initial password privately.`;
      state.accountDraft = {};
      state.accounts = await apiRequest("/api/users").catch(() => state.accounts);
    } catch (error) {
      state.notice = error.message;
    }
    render();
    return;
  }
  if (event.target.id === "doctype-form") {
    const data = new FormData(event.target);
    try {
      await apiRequest("/api/doctypes", { method: "POST", body: { DocTypeName: data.get("docName"), ProcessingFee: data.get("docFee"), Requirements: data.get("docRequirements") } });
      state.documentTypes = await apiRequest("/api/doctypes");
      state.notice = "Document type added.";
    } catch (error) {
      state.notice = error.message;
    }
    render();
    return;
  }
  if (event.target.id === "password-form") {
    const data = new FormData(event.target);
    const newPassword = String(data.get("newPassword") || "");
    if (newPassword !== String(data.get("confirmPassword") || "")) {
      state.notice = "The new passwords do not match.";
      render();
      return;
    }
    try {
      await apiRequest("/api/profile", { method: "POST", body: { currentPassword: data.get("currentPassword"), newPassword } });
      state.notice = "Your password was changed.";
    } catch (error) {
      state.notice = error.message;
    }
    render();
    return;
  }
  if (event.target.id === "profile-form") {
    const data = new FormData(event.target);
    const current = state.user || {};
    const profile = {
      firstName: data.get("firstName") ?? current.FirstName ?? "",
      middleName: data.get("middleName") ?? current.MiddleName ?? "",
      lastName: data.get("lastName") ?? current.LastName ?? "",
      suffix: data.get("suffix") ?? current.Suffix ?? "",
      studentId: data.get("studentId") ?? current.StudentID ?? "",
      affiliation: data.get("affiliation") ?? current.Affiliation ?? "",
      yearGraduated: data.get("yearGraduated") ?? current.YearGraduated ?? "",
      college: data.get("college") ?? current.College ?? "",
      degree: data.get("degree") ?? current.Degree ?? "",
      course: data.get("course") ?? current.Course ?? "",
      yearLevel: data.get("yearLevel") ?? current.YearLevel ?? "",
      recordName: data.get("recordName") ?? current.RecordName ?? "",
      contactNumber: data.get("contactNumber") ?? current.ContactNumber ?? "",
      address: data.get("address") ?? current.Address ?? "",
    };
    try {
      const result = await apiRequest("/api/profile", { method: "PUT", body: profile });
      state.user = result.user;
      state.profileData = result.user;
      state.notice = "Profile changes saved.";
    } catch (error) {
      state.notice = error.message;
    }
    render();
    return;
  }
  if (event.target.id !== "request-form" || !validateWizardStep()) return;
  if (state.step < 4) {
    state.step += 1;
    state.notice = "";
    render();
    return;
  }
  try {
    const result = await apiRequest("/api/requests", {
      method: "POST",
      body: {
        profile: state.draft,
        items: state.records,
        paymentMethod: state.payment,
        paymentRef: state.draft.paymentRef,
      },
    });
    state.requestNumber = result.requestNumber;
    state.step = 5;
    state.notice = "";
    state.user = {
      ...state.user,
      StudentID: state.draft.studentId,
      FirstName: state.draft.firstName,
      MiddleName: state.draft.middleName,
      LastName: state.draft.lastName,
      Suffix: state.draft.suffix,
      Affiliation: state.draft.affiliation,
      YearGraduated: state.draft.yearGraduated,
      College: state.draft.college,
      Degree: state.draft.degree,
      Course: state.draft.course,
      YearLevel: state.draft.yearLevel,
      RecordName: state.draft.recordName,
      ContactNumber: state.draft.contactNumber,
      Address: state.draft.address,
    };
  } catch (error) {
    state.notice = error.message;
    render();
    return;
  }
  try {
    state.requests = await apiRequest("/api/requests");
  } catch (error) {
    state.notice = `Request ${state.requestNumber} was submitted, but the request list could not be refreshed: ${error.message}`;
  }
  render();
});

function saveRecord() {
  const form = document.querySelector("#request-form");
  const names = ["docTypeId", "copies", "purpose", "scheduleId"];
  const invalid = names.map((name) => form.elements.namedItem(name)).find((input) => !input.value.trim());
  if (invalid) {
    invalid.focus();
    invalid.reportValidity();
    return;
  }
  const copies = Number(state.draft.copies);
  if (!Number.isInteger(copies) || copies < 1 || copies > 100) {
    const input = form.elements.namedItem("copies");
    input.setCustomValidity("Enter a whole number between 1 and 100.");
    input.reportValidity();
    input.setCustomValidity("");
    return;
  }
  const type = state.documentTypes.find((item) => Number(item.DocTypeID) === Number(state.draft.docTypeId));
  const slot = state.schedules.find((item) => Number(item.ScheduleID) === Number(state.draft.scheduleId));
  if (!type || !slot || Number(slot.SlotsLeft) < 1 || Number(slot.IsClosed)) {
    state.notice = "Choose a schedule slot that is still available.";
    render();
    return;
  }
  const record = {
    docTypeId: Number(type.DocTypeID),
    type: type.DocTypeName,
    copies: String(copies),
    purpose: state.draft.purpose,
    scheduleId: Number(slot.ScheduleID),
    slotLabel: scheduleLabel(slot),
  };
  if (state.editingRecord >= 0) {
    state.records[state.editingRecord] = record;
    state.editingRecord = -1;
  } else {
    state.records.push(record);
  }
  state.draft.docTypeId = "";
  state.draft.scheduleId = "";
  state.draft.copies = "1";
  state.draft.purpose = "";
  state.notice = "";
  render();
}

app.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const action = button.dataset.action;

  if (action === "backdrop" && event.target !== button) return;
  if (action === "toggle-password") {
    const input = document.querySelector("#login-password");
    const visible = input.type === "password";
    input.type = visible ? "text" : "password";
    button.setAttribute("aria-label", visible ? "Hide password" : "Show password");
    button.setAttribute("aria-pressed", String(visible));
  } else if (action === "forgot-open" || action === "forgot-close") {
    state.forgot = action === "forgot-open";
    state.notice = "";
    render();
  } else if (action === "forgot-again") {
    state.resetSent = null;
    try {
      window.localStorage.removeItem(RESET_KEY);
    } catch {
      /* nothing saved */
    }
    render();
  } else if (action === "reset-review") {
    state.modal = { name: "Password Request", resetId: Number(button.dataset.id) };
    state.notice = "";
    render();
  } else if (action === "reset-resolve") {
    const complete = button.dataset.value === "complete";
    const studentId = document.querySelector('[name="verifyStudentId"]').value.trim();
    const password = document.querySelector('[name="tempPassword"]').value;
    try {
      await apiRequest("/api/login", {
        method: "PATCH",
        body: { action: button.dataset.value, resetId: Number(button.dataset.id), studentId, password },
      });
      state.modal = null;
      state.notice = complete ? "Password reset. Send it to the student privately." : "Request rejected.";
      await loadPageData("resets");
    } catch (error) {
      state.notice = error.message;
      // Keep what was typed when the modal redraws with the error.
      if (state.modal) state.modal = { ...state.modal, studentId, password };
    }
    render();
  } else if (action === "toast-close") {
    state.notice = "";
    app.querySelector(".toast")?.remove();
  } else if (action === "switch-role") {
    selectLoginPortal(state.loginRole === "staff" ? "student" : "staff");
  } else if (action === "dismiss-missed") {
    state.missedDismissed = true;
    render();
  } else if (action === "navigate") {
    state.page = button.dataset.page;
    state.wizard = false;
    state.topic = null;
    state.modal = null;
    state.notice = "";
    try {
      await loadPageData();
    } catch (error) {
      state.notice = error.message;
    }
    render();
  } else if (action === "start-request") {
    state.page = "request";
    await startRequest();
  } else if (action === "wizard-back") {
    if (state.step === 1) {
      state.wizard = false;
      state.notice = "";
    } else {
      state.step -= 1;
      state.notice = "";
      state.confirmed = false;
    }
    render();
  } else if (action === "add-record") {
    saveRecord();
  } else if (action === "remove-record") {
    state.records.splice(Number(button.dataset.index), 1);
    state.editingRecord = -1;
    state.notice = "";
    render();
  } else if (action === "edit-record") {
    const index = Number(button.dataset.index);
    const record = state.records[index];
    state.draft = { ...state.draft, ...record };
    state.draft.recordType = record.type;
    state.editingRecord = index;
    render();
  } else if (action === "edit-step") {
    state.step = Number(button.dataset.step);
    state.confirmed = false;
    state.notice = "";
    render();
  } else if (action === "payment-method") {
    state.payment = button.dataset.value;
    state.notice = "";
    render();
  } else if (action === "finish-request") {
    finishRequest();
  } else if (action === "select-month" || action === "shift-year") {
    const calendarId = button.dataset.calendar;
    const calendar = state.calendars[calendarId];
    const current = calendar.selectedDate;
    const year = action === "shift-year" ? current.getFullYear() + Number(button.dataset.dir) : Number(button.dataset.year || current.getFullYear());
    const month = action === "shift-year" ? current.getMonth() : Number(button.dataset.month);
    const prefix = `${year}-${String(month + 1).padStart(2, "0")}-`;
    // Jump to the first day that has a slot in that month; otherwise keep the same day number.
    const firstSlot = visibleSchedules(calendarId).map((slot) => slot.AvailableDate).filter((date) => date.startsWith(prefix)).sort()[0];
    calendar.selectedDate = firstSlot
      ? new Date(`${firstSlot}T12:00:00`)
      : new Date(year, month, Math.min(current.getDate(), new Date(year, month + 1, 0).getDate()), 12);
    calendar.initialized = true;
    render();
  } else if (action === "select-day") {
    const calendar = state.calendars[button.dataset.calendar];
    calendar.selectedDate = new Date(`${button.dataset.date}T12:00:00`);
    calendar.initialized = true;
    render();
  } else if (action === "shift-week") {
    const calendar = state.calendars[button.dataset.calendar];
    const date = calendar.selectedDate;
    date.setDate(date.getDate() + Number(button.dataset.offset));
    calendar.initialized = true;
    render();
  } else if (action === "select-time") {
    state.calendars[button.dataset.calendar].scheduleId = Number(button.dataset.scheduleId);
    render();
  } else if (action === "open-add-slot") {
    state.notice = "";
    try {
      const types = await apiRequest("/api/doctypes");
      state.modal = { name: "Add Schedule Slot", types };
    } catch (error) {
      state.notice = error.message;
    }
    render();
  } else if (action === "schedule-continue") {
    state.notice = "";
    const reschedulingReservation = button.dataset.calendar === "modal" && state.modal?.reservationId;
    if (state.role === "staff" && !reschedulingReservation) {
      const selectedSlot = state.schedules.find((slot) => Number(slot.ScheduleID) === Number(state.calendars.schedule.scheduleId));
      if (selectedSlot) state.modal = { name: "Schedule Edit Window", scheduleId: selectedSlot.ScheduleID };
    } else if (button.dataset.calendar === "modal" && state.modal?.reservationId) {
      const scheduleId = state.calendars.modal.scheduleId;
      if (!scheduleId) {
        state.notice = "Choose an available schedule slot.";
      } else if (String(state.user?.Role).toLowerCase() === "staff" && !state.rescheduleReason.trim()) {
        state.notice = "Add a reason for rescheduling this reservation.";
      } else {
        let rescheduled = false;
        try {
          const result = await apiRequest("/api/reservations", {
            method: "POST",
            body: {
              action: "reschedule",
              reason: state.rescheduleReason,
              reservationId: state.modal.reservationId,
              scheduleId,
              reason: state.rescheduleReason,
            },
          });
          state.notice = result.pending
            ? "Sent to the admin for approval. The reservation moves once it is approved."
            : "Reservation rescheduled.";
          state.rescheduleReason = "";
          state.modal = null;
          rescheduled = true;
        } catch (error) {
          state.notice = error.message;
        }
        if (rescheduled) {
          try {
            await loadPageData("reservations");
          } catch (error) {
            state.notice += ` Reservation list could not be refreshed: ${error.message}`;
          }
        }
      }
    } else {
      state.modal = null;
    }
    render();
  } else if (action === "reservation-date") {
    state.reservationDate = new Date(`${button.dataset.date}T12:00:00`);
    // Clicking the highlighted day again clears the date filter.
    state.reservationDateFilter = state.reservationDateFilter === button.dataset.date ? null : button.dataset.date;
    render();
  } else if (action === "reservation-week") {
    const next = new Date(state.reservationDate);
    next.setDate(next.getDate() + 7 * Number(button.dataset.dir));
    state.reservationDate = next;
    render();
  } else if (action === "reservation-date-clear") {
    state.reservationDateFilter = null;
    render();
  } else if (action === "open-modal") {
    state.notice = "";
    if (button.dataset.name === "Reservations Edit Window") {
      state.rescheduleReason = "";
      const reservation = state.reservations.find((item) => item.id === Number(button.dataset.reservation));
      try {
        // Only slots for the same document type can be used to reschedule it.
        const filter = reservation?.docTypeId ? `?docTypeId=${reservation.docTypeId}` : "";
        state.schedules = await apiRequest(`/api/schedules${filter}`);
      } catch (error) {
        state.notice = error.message;
        render();
        return;
      }
      // Start from today and jump to the first date that really has a slot.
      state.calendars.modal.selectedDate = new Date();
      state.calendars.modal.scheduleId = null;
      state.calendars.modal.initialized = false;
      initializeCalendar("modal");
    }
    state.modal = {
      name: button.dataset.name,
      reservationId: button.dataset.reservation ? Number(button.dataset.reservation) : null,
      requestId: button.dataset.request ? Number(button.dataset.request) : null,
      scheduleId: button.dataset.schedule ? Number(button.dataset.schedule) : null,
    };
    render();
  } else if (action === "close-modal") {
    state.modal = null;
    render();
  } else if (action === "confirm-modal") {
    if (state.modal.name === "Log Out?") {
      try {
        await apiRequest("/api/logout", { method: "POST" });
        state.user = null;
        state.role = null;
        state.loginRole = "student";
        state.accountDraft = {};
        window.history.replaceState(null, "", "/student-login");
        state.page = "request";
        state.wizard = false;
        state.requests = [];
        state.reservations = [];
        state.paymentRequests = [];
        state.logs = [];
        state.profileData = null;
        state.notice = "";
      } catch (error) {
        state.notice = error.message;
      }
    } else if (state.modal.logId) {
      let decisionSaved = false;
      try {
        await apiRequest("/api/logs", {
          method: "POST",
          body: { logId: state.modal.logId, decision: state.modal.decision },
        });
        state.notice = `Action ${state.modal.decision.toLowerCase()}.`;
        decisionSaved = true;
      } catch (error) {
        state.notice = error.message;
      }
      if (decisionSaved) {
        try {
          state.logs = await apiRequest("/api/logs");
        } catch (error) {
          state.notice += ` Logs could not be refreshed: ${error.message}`;
        }
      }
    } else if (state.modal.name === "Release Document?") {
      let released = false;
      try {
        await apiRequest("/api/reservations", {
          method: "POST",
          body: { action: "release", reservationId: state.modal.reservationId },
        });
        state.notice = "Document marked as released.";
        released = true;
      } catch (error) {
        state.notice = error.message;
      }
      if (released) {
        try {
          await loadPageData("reservations");
        } catch (error) {
          state.notice += ` Reservation list could not be refreshed: ${error.message}`;
        }
      }
    } else if (state.modal.name === "Reservation Deletion Window" || state.modal.name === "Reservation Cancel Window") {
      try {
        const result = await apiRequest("/api/reservations", {
          method: "POST",
          body: { action: "cancel", reservationId: state.modal.reservationId, reason: app.querySelector('[name="cancelReason"]')?.value || "" },
        });
        state.notice = result.pending ? "Cancellation sent to the admin for approval." : "Reservation cancelled.";
      } catch (error) {
        state.notice = error.message;
        if (app.querySelector('[name="cancelReason"]')) { render(); return; }
      }
      if (state.notice === "Reservation cancelled." || state.notice.startsWith("Cancellation sent")) {
        try {
          await loadPageData("reservations");
        } catch (error) {
          state.notice += ` Reservation list could not be refreshed: ${error.message}`;
        }
      }
    }
    state.modal = null;
    render();
  } else if (action === "open-refund-request") {
    state.notice = "";
    state.modal = { name: "Refund Request", requestItemId: Number(button.dataset.item) };
    render();
  } else if (action === "open-refund-review") {
    state.notice = "";
    state.modal = { name: "Refund Review", refundId: Number(button.dataset.refund) };
    render();
  } else if (action === "refund-filter") {
    state.refundFilter = button.dataset.value;
    render();
  } else if (action === "refund-submit") {
    const reason = document.querySelector("[name='refundReason']")?.value.trim() || "";
    if (reason.length < 5) {
      state.notice = "Tell the registrar why you are asking for a refund.";
      render();
      return;
    }
    button.disabled = true;
    button.textContent = "Sending...";
    try {
      await apiRequest("/api/refunds", { method: "POST", body: { action: "request", requestItemId: Number(button.dataset.item), reason } });
      state.modal = null;
      state.notice = "Refund request sent. The admin will review it.";
      try {
        await loadPageData("reservations");
      } catch (error) {
        state.notice += ` The list could not be refreshed: ${error.message}`;
      }
    } catch (error) {
      state.notice = error.message;
    }
    render();
  } else if (action === "refund-decide") {
    const decision = button.dataset.value;
    const note = document.querySelector("[name='refundNote']")?.value.trim() || "";
    const reference = document.querySelector("[name='refundRef']")?.value.trim() || "";
    button.disabled = true;
    button.textContent = "Saving...";
    try {
      await apiRequest("/api/refunds", { method: "POST", body: { action: "decide", refundId: Number(button.dataset.refund), decision, note, reference } });
      state.modal = null;
      state.notice = `Refund ${decision.toLowerCase()}.`;
      try {
        await loadPageData("refunds");
      } catch (error) {
        state.notice += ` The list could not be refreshed: ${error.message}`;
      }
    } catch (error) {
      state.notice = error.message;
    }
    render();
  } else if (action === "payment-review") {
    const reason = document.querySelector("[name='paymentReason']")?.value.trim() || "";
    let decisionSaved = false;
    button.disabled = true;
    button.textContent = "Saving...";
    try {
      await apiRequest("/api/payment-review", {
        method: "POST",
        body: {
          requestId: Number(button.dataset.request),
          decision: button.dataset.value,
          reason,
        },
      });
      state.modal = null;
      state.notice = button.dataset.value === "paid" ? "Payment marked as paid." : "Payment rejected.";
      decisionSaved = true;
    } catch (error) {
      state.notice = error.message;
    }
    if (decisionSaved) {
      try {
        await loadPageData("reservations");
      } catch (error) {
        state.notice += ` Request list could not be refreshed: ${error.message}`;
      }
    }
    render();
  } else if (action === "report-apply" || action === "report-preset") {
    const from = action === "report-preset" ? button.dataset.from : app.querySelector("#report-from")?.value;
    const to = action === "report-preset" ? button.dataset.to : app.querySelector("#report-to")?.value;
    state.notice = "";
    state.reportRange = { from, to };
    try {
      await loadReport();
    } catch (error) {
      state.notice = error.message;
    }
    render();
  } else if (action === "report-csv") {
    const blob = new Blob(["\ufeff", reportCsv(state.report)], { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `docustp-report-${state.report.from}_to_${state.report.to}.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  } else if (action === "export-not-claimed") {
    const query = state.reservationSearch.trim().toLowerCase();
    const rows = state.reservations.filter((row) => isNotClaimed(row)
      && (!state.reservationDateFilter || row.date === state.reservationDateFilter)
      && (!query || `${row.docTypeName} ${row.purpose} ${row.fullName} ${row.requestId} ${row.status}`.toLowerCase().includes(query)));
    const blob = new Blob(["\ufeff", notClaimedCsv(rows)], { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `not-claimed-${new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date())}.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  } else if (action === "reservation-filter") {
    state.reservationsFilter = button.dataset.value;
    render();
  } else if (action === "log-filter") {
    state.logFilter = button.dataset.value;
    render();
  } else if (action === "profile-tab") {
    state.profileTab = button.dataset.value;
    state.notice = "";
    render();
  } else if (action === "account-status") {
    try {
      await apiRequest("/api/users", { method: "PATCH", body: { action: "status", userId: Number(button.dataset.user), status: button.dataset.value } });
      state.accounts = await apiRequest("/api/users");
      state.notice = `Account ${button.dataset.value === "Active" ? "activated" : "deactivated"}.`;
    } catch (error) {
      state.notice = error.message;
    }
    render();
  } else if (action === "doc-edit") {
    state.notice = "";
    state.modal = { name: "Edit Document", docTypeId: Number(button.dataset.id) };
    render();
  } else if (action === "doc-save") {
    const get = (n) => document.querySelector(`[name='${n}']`)?.value ?? "";
    try {
      await apiRequest("/api/doctypes", { method: "PATCH", body: { DocTypeID: Number(button.dataset.id), DocTypeName: get("editName"), ProcessingFee: get("editFee"), Requirements: get("editReq") } });
      state.documentTypes = await apiRequest("/api/doctypes");
      state.modal = null;
      state.notice = "Document type updated.";
    } catch (error) {
      state.notice = error.message;
    }
    render();
  } else if (action === "doc-delete") {
    const row = state.documentTypes.find((item) => Number(item.DocTypeID) === Number(button.dataset.id));
    if (!window.confirm(`Delete "${row?.DocTypeName}"? This cannot be undone.`)) return;
    try {
      await apiRequest("/api/doctypes", { method: "DELETE", body: { DocTypeID: Number(button.dataset.id) } });
      state.documentTypes = await apiRequest("/api/doctypes");
      state.notice = "Document type deleted.";
    } catch (error) {
      state.notice = error.message;
    }
    render();
  } else if (action === "account-reset") {
    state.notice = "";
    state.modal = { name: "Reset Password", userId: Number(button.dataset.user) };
    render();
  } else if (action === "account-reset-save") {
    const password = document.querySelector("[name='resetPassword']")?.value || "";
    if (password.length < 8) {
      state.notice = "Password must be at least 8 characters.";
      render();
      return;
    }
    try {
      await apiRequest("/api/users", { method: "PATCH", body: { action: "password", userId: Number(button.dataset.user), password } });
      state.modal = null;
      state.notice = "Password reset. Share it privately with the user.";
    } catch (error) {
      state.notice = error.message;
    }
    render();
  } else if (action === "profile-photo") {
    state.modal = { name: "Photo upload is not connected in this preview." };
    render();
  } else if (action === "help-topic") {
    state.topic = button.dataset.value;
    render();
  } else if (action === "help-back") {
    state.topic = null;
    render();
  } else if (action === "log-decision") {
    state.notice = "";
    state.modal = {
      name: button.dataset.decision === "Approved" ? "Approve?" : "Reject?",
      logId: Number(button.dataset.logId),
      decision: button.dataset.decision,
    };
    render();
  } else if (action === "backdrop" && event.target === button) {
    state.modal = null;
    render();
  }
});

window.addEventListener("popstate", () => {
  if (state.role) return;
  state.loginRole = loginRoleForPath();
  state.notice = "";
  render();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && state.modal) {
    state.modal = null;
    render();
  }
});

state.loginRole = loginRoleForPath();
render();
restoreSession();
