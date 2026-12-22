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
  modal: null,
  notice: "",
  missedDismissed: false,
  requestNumber: "",
  draft: {},
  records: [],
  documentTypes: [],
  schedules: [],
  requests: [],
  paymentRequests: [],
  editingRecord: -1,
  reservationsFilter: "All",
  reservationSearch: "",
  reservationDate: new Date(),
  reservations: [],
  refunds: [],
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

function loginView() {
  const identifierLabel = state.loginRole === "staff" ? "Admin email" : "Student ID";
  return `
    <main class="login ${state.loginRole || "student"}" style="--login-background-image: url('${assetUrl("7de7043484fbaaf4.png")}')">
      <div class="login-tint"></div>
      <section class="login-wrap">
        <img class="ustp-logo" src="${assetUrl("9351a8069d56d06b.png")}" alt="USTP">
        <form class="login-card" id="login-form">
          ${brand()}
          ${state.notice ? `<p class="wizard-notice" role="alert">${escapeHtml(state.notice)}</p>` : ""}
          <label class="login-field"><span class="field-icon">${assetIcon("77781ba04c06c4f5.png")}</span><input aria-label="${identifierLabel}" name="identifier" placeholder="${identifierLabel}" autocomplete="username" required></label>
          <label class="login-field"><span class="field-icon">${assetIcon("ad48d1be35f371d0.png")}</span><input id="login-password" aria-label="Password" name="password" placeholder="Password" type="password" autocomplete="current-password" required>
            <button type="button" data-action="toggle-password" aria-label="Show password" aria-pressed="false">${assetIcon("62c2b87dcb788df2.png")}</button>
          </label>
          <button class="login-submit" type="submit">Log In</button>
          <button class="role-switch" type="button" data-action="switch-role">Switch to ${state.loginRole === "staff" ? "Student / Alumni" : "Staff / Admin"}</button>
        </form>
      </section>
    </main>`;
}

function sidebar() {
  const isAdmin = String(state.user?.Role).toLowerCase() === "admin";
  const links = state.role === "student"
    ? studentNav
    : isAdmin
      ? [...staffNav, ["accounts", "Accounts", "b36150c398756307.png"]]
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
      label: type.DocTypeName,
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

function initializeCalendar(calendarId) {
  const calendar = state.calendars[calendarId];
  if (!state.schedules.length) {
    calendar.scheduleId = null;
    return;
  }
  if (!calendar.initialized) {
    const sameDate = state.schedules.some((slot) => slot.AvailableDate === dateKey(calendar.selectedDate));
    if (!sameDate && !state.schedules.some((slot) => Number(slot.ScheduleID) === Number(calendar.scheduleId))) {
      const first = state.schedules[0];
      calendar.selectedDate = new Date(`${first.AvailableDate}T12:00:00`);
    }
    calendar.initialized = true;
  }
  const currentDate = dateKey(calendar.selectedDate);
  const daySlots = state.schedules.filter((slot) => slot.AvailableDate === currentDate);
  if (!daySlots.some((slot) => Number(slot.ScheduleID) === Number(calendar.scheduleId))) {
    calendar.scheduleId = daySlots[0]?.ScheduleID ?? null;
  }
}

function calendarView(role, calendarId = "schedule", includeSummary = true) {
  const calendar = state.calendars[calendarId];
  initializeCalendar(calendarId);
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
    const hasSlots = state.schedules.some((slot) => slot.AvailableDate === dateValue);
    return `<button type="button" class="${selected ? "selected" : ""}" data-action="select-day" data-calendar="${calendarId}" data-date="${dateValue}"${role === "student" && !hasSlots ? " disabled" : ""}><small>${formatDate(date, { weekday: "short" }).toUpperCase()}</small><strong>${date.getDate()}</strong></button>`;
  }).join("");
  const monthButtons = months.map((name, index) => `<button type="button" class="${month === index ? "selected" : ""}" data-action="select-month" data-calendar="${calendarId}" data-month="${index}">${name}</button>`).join("");
  const daySlots = state.schedules.filter((slot) => slot.AvailableDate === dateKey(selectedDate));
  const selectedSlot = daySlots.find((slot) => Number(slot.ScheduleID) === Number(calendar.scheduleId));
  const timeButtons = daySlots.map((slot) => {
    const selected = Number(slot.ScheduleID) === Number(calendar.scheduleId);
    const isClosed = Boolean(Number(slot.IsClosed));
    const isFull = Number(slot.SlotsLeft) <= 0;
    return `<button type="button" class="${selected ? "selected" : ""}${isClosed || isFull ? " full" : ""}" data-action="select-time" data-calendar="${calendarId}" data-schedule-id="${slot.ScheduleID}"${role === "student" && (isClosed || isFull) ? " disabled" : ""}>${scheduleLabel(slot)}<small>${role === "staff" ? `${slot.CurrentBookings}/${slot.MaxSlots}${isClosed ? " · Closed" : ""}` : `${slot.SlotsLeft} left`}</small></button>`;
  }).join("") || `<p class="empty-list">${state.schedules.length ? "No schedule slots for this date." : "No open claim slots right now. The registrar has not released new dates yet, please check again later."}</p>`;
  const isClosed = selectedSlot ? Boolean(Number(selectedSlot.IsClosed)) : true;
  const count = !selectedSlot ? "No slot selected" : isClosed ? "Slot closed" : role === "staff"
    ? `${selectedSlot.CurrentBookings} of ${selectedSlot.MaxSlots} booked`
    : `${selectedSlot.SlotsLeft} of ${selectedSlot.MaxSlots} left`;
  const continueAction = calendarId === "schedule" && role === "student" ? "start-request" : "schedule-continue";
  return `<div class="calendar card" data-calendar-view="${calendarId}">
    <b class="select-date">Select Date <span>- ${formatDate(selectedDate, { month: "long", year: "numeric" })}</span></b>
    <div class="months">${monthButtons}</div>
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
  return `<div class="page-scroll"><h1>Schedule Available</h1>${calendarView(state.role)}</div>`;
}

const isAdminUser = () => String(state.user?.Role).toLowerCase() === "admin";
const refundLabels = { Pending: "Refund pending", Approved: "Refunded", Rejected: "Refund rejected" };

function reservationCard(reservation) {
  const date = reservation.date
    ? formatDate(new Date(`${reservation.date}T12:00:00`), { weekday: "long", month: "long", day: "numeric", year: "numeric" })
    : "Date unavailable";
  const staff = state.role === "staff";
  const refundLocked = ["Pending", "Approved"].includes(reservation.refundStatus);
  const canRefund = !staff && reservation.status === "Reserved" && reservation.paid && !refundLocked;
  const canConfirmClaim = isAdminUser() && reservation.status === "Reserved" && reservation.paid && reservation.refundStatus !== "Pending";
  return `<article class="reservation-card${reservation.archived ? " archived" : ""}${reservation.missed ? " missed" : ""}" data-reservation="${reservation.id}">
    <div><small>${escapeHtml(reservation.docTypeName || "Document")} × ${escapeHtml(reservation.copies || 1)}</small>
      <b>${staff ? `${escapeHtml(reservation.fullName || "Requester")} · ${escapeHtml(reservation.studentId || "")}` : date} · ${escapeHtml(formatSlotTime(reservation.time) || "Time unavailable")}</b>
      <small>${escapeHtml(reservation.purpose || "")} · Request #${escapeHtml(reservation.requestId)}</small></div>
    <div class="badges">${staff ? `<span class="paid">${escapeHtml(reservation.paymentStatus || (reservation.paid ? "Paid" : "Unpaid"))} · ${escapeHtml(reservation.paymentMethod || "")}</span>` : ""}<span>${escapeHtml(reservation.status === "Archived" ? "Claimed" : reservation.status)}</span>${reservation.refundStatus ? `<span class="refund-${escapeHtml(reservation.refundStatus.toLowerCase())}">${escapeHtml(refundLabels[reservation.refundStatus] || reservation.refundStatus)}</span>` : ""}${reservation.missed ? `<span class="missed-badge">Not claimed</span>` : ""}</div>
    <div class="row-actions">
      ${canConfirmClaim ? `<button type="button" class="primary" data-action="open-modal" data-name="Confirm Claim Window" data-reservation="${reservation.id}">Confirm Claimed</button>` : ""}
      ${canRefund ? `<button type="button" class="outline" data-action="open-modal" data-name="Refund Request Window" data-reservation="${reservation.id}" data-request="${reservation.requestId}">Request Refund</button>` : ""}
      ${reservation.status === "Reserved" && !refundLocked ? `<button type="button" class="primary" data-action="open-modal" data-name="Reservations Edit Window" data-reservation="${reservation.id}">Reschedule</button>
      <button type="button" class="outline" data-action="open-modal" data-name="Reservation Cancel Window" data-reservation="${reservation.id}">Cancel</button>` : ""}
      ${reservation.status === "Cancelled" && reservation.paid && !staff && !refundLocked ? `<button type="button" class="primary" data-action="open-modal" data-name="Reservations Edit Window" data-reservation="${reservation.id}">Reschedule</button>` : ""}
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

function reservationsPage() {
  const staff = state.role === "staff";
  const filters = ["All", "Reserved", "Archived", "Cancelled"];
  const query = state.reservationSearch.trim().toLowerCase();
  const visible = state.reservations.filter((reservation) => {
    const matchesSearch = !query || `${reservation.docTypeName} ${reservation.purpose} ${reservation.fullName} ${reservation.requestId} ${reservation.status}`.toLowerCase().includes(query);
    const matchesFilter = state.reservationsFilter === "All" || reservation.status === state.reservationsFilter;
    return matchesSearch && matchesFilter;
  });
  const startOfWeek = new Date(state.reservationDate);
  startOfWeek.setDate(state.reservationDate.getDate() - ((state.reservationDate.getDay() + 6) % 7));
  const miniCalendar = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(startOfWeek);
    date.setDate(startOfWeek.getDate() + index);
    const selected = date.toDateString() === state.reservationDate.toDateString();
    const value = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    return `<button type="button" class="${selected ? "selected" : ""}" data-action="reservation-date" data-date="${value}"><small>${formatDate(date, { weekday: "short" }).toUpperCase()}</small><strong>${date.getDate()}</strong></button>`;
  }).join("");
  const pendingRequests = (staff ? state.paymentRequests : state.requests)
    .filter((request) => ["Pending", "Unpaid"].includes(request.paymentStatus));
  const pendingRefunds = state.refunds.filter((refund) => refund.status === "Pending");
  const refundSection = pendingRefunds.length ? `<section class="reservation-list"><h2>${staff ? "Refund requests awaiting confirmation" : "Your pending refund requests"}</h2>${pendingRefunds.map((refund) => `<article class="reservation-card">
    <div><small>Request #${escapeHtml(refund.requestId)} · ${escapeHtml(refund.paymentMethod || "")}</small>
      <b>${staff ? `${escapeHtml(refund.fullName || "Requester")} · ${escapeHtml(refund.studentId || "")}` : "Refund of"} ${formatCurrency(refund.amount)}</b>
      <small>${escapeHtml(refund.reason)}</small></div>
    <div class="badges"><span class="refund-pending">Waiting for admin</span></div>
    <div class="row-actions">${isAdminUser() ? `<button type="button" class="primary" data-action="open-modal" data-name="Review Refund Window" data-refund="${refund.refundId}">Review Refund</button>` : ""}</div>
  </article>`).join("")}</section>` : "";
  const nextClaim = state.reservations
    .filter((reservation) => reservation.status === "Reserved" && !reservation.missed)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))[0];
  return `<div class="page-scroll reservations"><h1>Reservations</h1>
    ${!staff ? `<div class="next-claim"><small>NEXT CLAIM</small><strong>${nextClaim ? formatDate(new Date(`${nextClaim.date}T12:00:00`), { weekday: "long", month: "long", day: "numeric" }) : "No active claim"}</strong><span>${nextClaim ? formatSlotTime(nextClaim.time) : "Submit a request to book a slot"}</span><em>${nextClaim ? escapeHtml(nextClaim.status) : "—"}</em></div>` : `<div class="mini-calendar"><b>Select Date <span>- ${formatDate(state.reservationDate, { month: "long", year: "numeric" })}</span></b><div>${miniCalendar}</div></div>`}
    ${refundSection}
    ${pendingRequests.length ? `<section class="reservation-list"><h2>${staff ? "Requests awaiting payment review" : "Requests awaiting payment"}</h2>${pendingRequests.map((request) => requestCard(request, staff)).join("")}</section>` : ""}
    <div class="filters"><input type="search" placeholder="Search" aria-label="Search reservations" data-search="reservations" value="${escapeHtml(state.reservationSearch)}">
      ${filters.map((filter) => `<button type="button" class="${state.reservationsFilter === filter ? "selected" : ""}" data-action="reservation-filter" data-value="${escapeHtml(filter)}">${filter}</button>`).join("")}
    </div>
    <div class="reservation-list">${visible.length ? visible.map(reservationCard).join("") : "<p>No reservations match your search.</p>"}</div>
  </div>`;
}

function profilePage() {
  const tabs = ["Recent Activity", "Account Info", "Personal Info"];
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

function logsPage() {
  const filters = ["All", "Pending", "Approved", "Rejected"];
  const query = (state.logSearch || "").trim().toLowerCase();
  const visibleLogs = state.logs.filter((row) => {
    const matchesFilter = state.logFilter === "All" || row.decision === state.logFilter;
    const matchesSearch = !query || `${row.staffName} ${row.action} ${row.targetType} ${row.reason} ${row.decision}`.toLowerCase().includes(query);
    return matchesFilter && matchesSearch;
  });
  const canReview = String(state.user?.Role).toLowerCase() === "admin";
  return `<div class="logs page-scroll"><h1>Action Logs</h1><div class="log-tools">
    <div>${filters.map((filter) => `<button type="button" class="${state.logFilter === filter ? "selected" : ""}" data-action="log-filter" data-value="${filter}">${filter}</button>`).join("")}</div>
    <input type="search" placeholder="Search" aria-label="Search action logs" data-search="logs" value="${escapeHtml(state.logSearch || "")}">
  </div><div class="log-table"><div class="log-head"><b>STAFF</b><b>ACTION</b><b>TYPE</b><b>DETAILS</b><b>DATE</b><b>DECISION</b></div>
    ${visibleLogs.map((row) => `<div class="log-row"><span><i>${escapeHtml(String(row.staffName || "S").slice(0, 1))}</i>${escapeHtml(row.staffName || "Staff")}</span><b>${escapeHtml(row.action)}</b><b>${escapeHtml(row.targetType)}</b><span>${escapeHtml(row.reason)}</span><span>${escapeHtml(row.loggedAt || "")}</span><span>
      ${canReview && row.decision === "Pending" ? `<button type="button" class="primary" data-action="log-decision" data-log-id="${row.logId}" data-decision="Approved">Approve</button><button type="button" class="outline" data-action="log-decision" data-log-id="${row.logId}" data-decision="Rejected">Reject</button>` : `<em class="${escapeHtml(String(row.decision).toLowerCase())}">${escapeHtml(row.decision)}</em>`}
    </span></div>`).join("") || "<p>No action logs match your search.</p>"}
  </div></div>`;
}

function accountsPage() {
  const draft = state.accountDraft;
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
  </div>`;
}

function modalView() {
  if (!state.modal) return "";
  const { name, reservationId, requestId, logId } = state.modal;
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
    return `<div class="modal-backdrop" data-action="backdrop"><div class="modal schedule-modal" role="dialog" aria-modal="true" aria-label="${title}"><button type="button" class="modal-x" data-action="close-modal" aria-label="Close">×</button><h2>${title}</h2>${name === "Reservations Edit Window" ? "<p>Pick a new slot. An administrator must approve the change before it takes effect.</p>" : ""}${calendarView("student", "modal")}</div></div>`;
  }
  if (name === "Refund Request Window") {
    const reservation = state.reservations.find((item) => Number(item.id) === Number(reservationId));
    const request = state.requests.find((item) => Number(item.requestId) === Number(requestId));
    if (!reservation || !request) return "";
    const total = request.items.reduce((amount, item) => amount + Number(item.processingFee || 0) * Number(item.copies || 0), 0);
    const notice = state.notice ? `<p class="payment-error" role="alert">${escapeHtml(state.notice)}</p>` : "";
    const gcash = request.paymentMethod === "GCash";
    return `<div class="modal-backdrop" data-action="backdrop"><div class="modal payment-modal" role="dialog" aria-modal="true" aria-labelledby="modal-heading">
      <section class="payment-summary">
        <h2 id="modal-heading">Request a refund</h2>
        <small>Request #${escapeHtml(request.requestId)} · ${escapeHtml(request.items.map((item) => `${item.docTypeName} × ${item.copies}`).join(", "))}</small>
        <p>An administrator must confirm your refund. Your claim slot will be released once it is approved.</p>
        <label><b>Reason for refund</b><textarea name="refundReason" maxlength="255" aria-label="Reason for refund"></textarea></label>
        ${gcash ? `<label><b>GCash number for the refund</b><input type="text" name="refundContact" maxlength="50" inputmode="tel" aria-label="GCash number"></label>` : `<p>You paid in person, so the refund will be given in person at the registrar.</p>`}
      </section>
      <div class="payment-details"><span>Method<b>${escapeHtml(request.paymentMethod || "")}</b></span><span>Reference no.<b>${escapeHtml(request.paymentRef || "In-person payment")}</b></span><span>Refund amount<b>${formatCurrency(total)}</b></span></div>
      ${notice}
      <footer><button type="button" class="outline" data-action="close-modal">Cancel</button><button type="button" class="primary" data-action="submit-refund" data-request="${request.requestId}">Submit Refund Request</button></footer>
    </div></div>`;
  }
  if (name === "Review Refund Window") {
    const refund = state.refunds.find((item) => Number(item.refundId) === Number(state.modal.refundId));
    if (!refund) return "";
    const notice = state.notice ? `<p class="payment-error" role="alert">${escapeHtml(state.notice)}</p>` : "";
    return `<div class="modal-backdrop" data-action="backdrop"><div class="modal payment-modal" role="dialog" aria-modal="true" aria-labelledby="modal-heading">
      <section class="payment-summary">
        <h2 id="modal-heading">Confirm Refund</h2>
        <small>Request #${escapeHtml(refund.requestId)} · ${escapeHtml(refund.fullName || "")} · ${escapeHtml(refund.studentId || "")}</small>
        <p><b>Student's reason:</b> ${escapeHtml(refund.reason)}</p>
        <label><b>Admin note</b><textarea name="refundNote" maxlength="255" aria-label="Admin note" placeholder="Required only when rejecting"></textarea></label>
      </section>
      <div class="payment-details"><span>Method<b>${escapeHtml(refund.paymentMethod || "")}</b></span><span>Send refund to<b>${escapeHtml(refund.refundContact || "In person")}</b></span><span>Refund amount<b>${formatCurrency(refund.amount)}</b></span><span>Submitted<b>${escapeHtml(refund.createdAt || "")}</b></span></div>
      ${notice}
      <footer><button type="button" class="outline" data-action="close-modal">Cancel</button><button type="button" class="danger" data-action="review-refund" data-value="Rejected" data-refund="${refund.refundId}">Reject</button><button type="button" class="primary" data-action="review-refund" data-value="Approved" data-refund="${refund.refundId}">Confirm Refunded</button></footer>
    </div></div>`;
  }
  if (name === "Confirm Claim Window") {
    const reservation = state.reservations.find((item) => Number(item.id) === Number(reservationId));
    if (!reservation) return "";
    const notice = state.notice ? `<p class="payment-error" role="alert">${escapeHtml(state.notice)}</p>` : "";
    return `<div class="modal-backdrop" data-action="backdrop"><div class="modal alert-modal" role="dialog" aria-modal="true" aria-labelledby="modal-heading">
      <h2 id="modal-heading">Confirm document claimed</h2>
      <p>${escapeHtml(reservation.fullName || "The requester")} (${escapeHtml(reservation.studentId || "")}) picked up ${escapeHtml(reservation.docTypeName || "the document")} × ${escapeHtml(reservation.copies || 1)}. This archives the reservation and the request can no longer be refunded.</p>
      ${notice}
      <footer><button type="button" class="outline" data-action="close-modal">Cancel</button><button type="button" class="primary" data-action="claim-reservation" data-reservation="${reservation.id}">Confirm Claimed</button></footer>
    </div></div>`;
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
  const notice = state.notice && !["Review Payment", "Refund Request Window", "Review Refund Window", "Confirm Claim Window"].includes(state.modal?.name) && !(state.page === "request" && state.wizard)
    ? `<p class="wizard-notice" role="status">${escapeHtml(state.notice)}</p>`
    : "";
  app.innerHTML = `<main class="portal ${state.role}">${sidebar()}<section class="content">${missedAlert()}${notice}${pageView()}</section>${modalView()}</main>`;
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
    initializeCalendar("schedule");
  } else if (page === "reservations") {
    const [reservations, requests, refunds] = await Promise.all([
      apiRequest("/api/reservations"),
      apiRequest("/api/requests"),
      apiRequest("/api/refunds").catch(() => []),
    ]);
    state.reservations = reservations;
    state.requests = requests;
    state.refunds = refunds;
    state.paymentRequests = state.role === "staff" ? await apiRequest("/api/payment-review") : [];
  } else if (page === "profile") {
    const [profile, requests] = await Promise.all([
      apiRequest("/api/profile"),
      apiRequest("/api/requests"),
    ]);
    state.profileData = profile.user;
    state.user = profile.user;
    state.requests = requests;
  } else if (page === "logs") {
    state.logs = await apiRequest("/api/logs");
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
  if (target.matches("[data-search='reservations']")) {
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
  if (target.name === "confirmation") {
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
  } else if (action === "select-month") {
    const calendar = state.calendars[button.dataset.calendar];
    const day = calendar.selectedDate.getDate();
    const year = calendar.selectedDate.getFullYear();
    const month = Number(button.dataset.month);
    calendar.selectedDate = new Date(year, month, Math.min(day, new Date(year, month + 1, 0).getDate()));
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
  } else if (action === "schedule-continue") {
    state.notice = "";
    if (state.role === "staff") {
      const selectedSlot = state.schedules.find((slot) => Number(slot.ScheduleID) === Number(state.calendars.schedule.scheduleId));
      if (selectedSlot) state.modal = { name: "Schedule Edit Window", scheduleId: selectedSlot.ScheduleID };
    } else if (button.dataset.calendar === "modal" && state.modal?.reservationId) {
      const scheduleId = state.calendars.modal.scheduleId;
      if (!scheduleId) {
        state.notice = "Choose an available schedule slot.";
      } else {
        let rescheduled = false;
        try {
          const result = await apiRequest("/api/reservations", {
            method: "POST",
            body: {
              action: "reschedule",
              reservationId: state.modal.reservationId,
              scheduleId,
            },
          });
          state.notice = result?.pending
            ? "Reschedule request sent to an administrator for approval."
            : "Reservation rescheduled.";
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
    render();
  } else if (action === "open-modal") {
    state.notice = "";
    if (button.dataset.name === "Reservations Edit Window") {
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
      refundId: button.dataset.refund ? Number(button.dataset.refund) : null,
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
    } else if (state.modal.name === "Reservation Deletion Window" || state.modal.name === "Reservation Cancel Window") {
      try {
        await apiRequest("/api/reservations", {
          method: "POST",
          body: { action: "cancel", reservationId: state.modal.reservationId },
        });
        state.notice = "Reservation cancelled.";
      } catch (error) {
        state.notice = error.message;
      }
      if (state.notice === "Reservation cancelled.") {
        try {
          await loadPageData("reservations");
        } catch (error) {
          state.notice += ` Reservation list could not be refreshed: ${error.message}`;
        }
      }
    }
    state.modal = null;
    render();
  } else if (["submit-refund", "review-refund", "claim-reservation"].includes(action)) {
    const label = button.textContent;
    button.disabled = true;
    button.textContent = "Saving...";
    let saved = false;
    try {
      if (action === "submit-refund") {
        await apiRequest("/api/refunds", {
          method: "POST",
          body: {
            action: "request",
            requestId: Number(button.dataset.request),
            reason: document.querySelector("[name='refundReason']")?.value.trim() || "",
            refundContact: document.querySelector("[name='refundContact']")?.value.trim() || "",
          },
        });
        state.notice = "Refund request sent. An administrator will confirm it.";
      } else if (action === "review-refund") {
        await apiRequest("/api/refunds", {
          method: "POST",
          body: {
            action: "review",
            refundId: Number(button.dataset.refund),
            decision: button.dataset.value,
            note: document.querySelector("[name='refundNote']")?.value.trim() || "",
          },
        });
        state.notice = button.dataset.value === "Approved" ? "Refund confirmed. The claim slot was released." : "Refund rejected.";
      } else {
        await apiRequest("/api/reservations", {
          method: "POST",
          body: { action: "claim", reservationId: Number(button.dataset.reservation) },
        });
        state.notice = "Marked as claimed.";
      }
      state.modal = null;
      saved = true;
    } catch (error) {
      state.notice = error.message;
      button.disabled = false;
      button.textContent = label;
    }
    if (saved) {
      try {
        await loadPageData("reservations");
      } catch (error) {
        state.notice += ` The list could not be refreshed: ${error.message}`;
      }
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
  } else if (action === "reservation-filter") {
    state.reservationsFilter = button.dataset.value;
    render();
  } else if (action === "log-filter") {
    state.logFilter = button.dataset.value;
    render();
  } else if (action === "profile-tab") {
    state.profileTab = button.dataset.value;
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
