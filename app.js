/* ThankLoop UI. Plain JavaScript, no build step. Data lives in localStorage. */
(function () {
  "use strict";
  const C = window.TLCore;
  const KEY = "thankloop.v1";
  const $ = (id) => document.getElementById(id);

  const DEFAULT_ORG = { name: "Your organisation", sender: "", impactPerRM: "", impactUnit: "", impactUnitMs: "", lang: "en" };

  // ---------- state ----------
  let state = load();
  let selectedId = null;
  let lang = state.org.lang || "en";
  let lastUndo = null;

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const s = JSON.parse(raw);
        return { org: Object.assign({}, DEFAULT_ORG, s.org), supporters: Array.isArray(s.supporters) ? s.supporters : [] };
      }
    } catch (e) { /* storage blocked or corrupt: start fresh in memory */ }
    return { org: Object.assign({}, DEFAULT_ORG), supporters: [] };
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch (e) { toast("This browser would not save. Download a CSV so you do not lose your list."); }
  }
  const byId = (id) => state.supporters.find((s) => s.id === id);
  const isNarrow = () => window.matchMedia("(max-width: 860px)").matches;

  // ---------- sample data ----------
  function sampleData() {
    const now = Date.now(), h = 3600e3;
    const at = (hoursAgo) => new Date(now - hoursAgo * h).toISOString();
    const mk = (o) => Object.assign({ id: C.makeId(), phone: "", email: "", note: "", onWall: true, firstTime: false, thankedAt: null }, o);
    return {
      org: { name: "Kampung Kitchen Food Bank", sender: "Aisyah, for the Kampung Kitchen team", impactPerRM: 5, impactUnit: "hot meals", impactUnitMs: "hidangan panas", lang: "en" },
      supporters: [
        mk({ name: "Siti Aminah", type: "donor", amount: 50, receivedAt: at(41), phone: "012-000 0101", firstTime: true, note: "Gave at the Saturday drive" }),
        mk({ name: "Tan Wei Ling", greetName: "Wei Ling", type: "donor", amount: 200, receivedAt: at(20), email: "weiling@example.com", firstTime: true }),
        mk({ name: "Rajesh Kumar", type: "volunteer", amount: 6, receivedAt: at(30), phone: "+60 11-0000 0202", note: "Packed boxes all morning" }),
        mk({ name: "Nurul Huda", type: "donor", amount: 30, receivedAt: at(52), phone: "013-000 0303" }),
        mk({ name: "Jason Lim", type: "donor", amount: 100, receivedAt: at(3), email: "jason@example.com" }),
        mk({ name: "Priya Devi", type: "volunteer", amount: 4, receivedAt: at(70), thankedAt: at(60) }),
        mk({ name: "Ahmad Faiz", type: "donor", amount: 25, receivedAt: at(96), thankedAt: at(80), firstTime: true }),
        mk({ name: "Mei Chen", type: "donor", amount: 80, receivedAt: at(150), thankedAt: at(90), onWall: false }),
        mk({ name: "Farah Iskandar", type: "donor", amount: 60, receivedAt: at(120), thankedAt: at(110) }),
      ],
    };
  }

  // ---------- rendering ----------
  function render() {
    const now = Date.now();
    $("orgName").textContent = state.org.name;
    renderSummary(now);
    renderQueue(now);
    renderDone(now);
    renderComposer(now);
    renderWall();
  }

  function renderSummary(now) {
    const s = C.stats(state.supporters, now);
    const el = $("summary");
    if (!s.total) { el.innerHTML = ""; el.hidden = true; return; }
    el.hidden = false;
    let lead;
    if (s.onTimePct === null) lead = `<p class="summary-lead">No thank-yous sent yet. <span class="num">${s.waiting}</span> ${s.waiting === 1 ? "person is" : "people are"} waiting.</p>`;
    else lead = `<p class="summary-lead${s.onTimePct < 70 ? " bad" : ""}"><span class="num">${s.onTimePct}%</span> of thank-yous went out within 48 hours.</p>`;
    const facts = [
      `<p class="summary-fact"><b>${s.waiting}</b> waiting</p>`,
      `<p class="summary-fact"><b>${s.overdue}</b> overdue</p>`,
      `<p class="summary-fact"><b>${s.thanked}</b> thanked</p>`,
      s.avgHoursToThank !== null ? `<p class="summary-fact">Average time to thank: <b>${fmtHours(s.avgHoursToThank)}</b></p>` : "",
    ];
    el.innerHTML = lead + facts.join("");
  }

  function fmtHours(h) { return h < 1 ? Math.round(h * 60) + " min" : (Math.round(h * 10) / 10) + " h"; }

  function rowPct(left) { return Math.max(0, Math.min(100, (left / C.WINDOW_HOURS) * 100)); }

  function renderQueue(now) {
    const list = $("queueList");
    const queue = C.sortQueue(state.supporters, now);
    list.innerHTML = "";
    queue.forEach((s) => {
      const left = C.hoursLeft(s.receivedAt, now);
      const band = C.urgency(left);
      const li = document.createElement("li");
      const b = document.createElement("button");
      b.type = "button";
      b.className = "row " + band;
      b.dataset.id = s.id;
      b.style.setProperty("--pct", rowPct(left) + "%");
      b.setAttribute("aria-pressed", String(s.id === selectedId));
      b.innerHTML =
        `<span class="row-name">${esc(s.name)}${s.firstTime ? '<span class="tag">First time</span>' : ""}${s.type === "volunteer" ? '<span class="tag vol">Volunteer</span>' : ""}</span>` +
        `<span class="row-gift">${esc(C.giftText(s, "en"))} · received ${esc(when(s.receivedAt))}</span>` +
        `<span class="row-left">${C.formatLeft(left)}<small>${band === "overdue" ? "still worth sending" : "of 48 hours"}</small></span>`;
      b.setAttribute("aria-label", `${s.name}, ${C.giftText(s, "en")}, ${C.formatLeft(left)}${s.firstTime ? ", first time" : ""}`);
      b.addEventListener("click", () => select(s.id));
      li.appendChild(b);
      list.appendChild(li);
    });
    const empty = !queue.length;
    $("queueEmpty").hidden = !empty;
    if (empty && state.supporters.length) {
      $("emptyTitle").textContent = "Everyone has been thanked.";
      $("emptyBody").textContent = "Add the next supporter when a gift comes in.";
      $("demoBtn").hidden = true;
    } else {
      $("emptyTitle").textContent = "No one is waiting for a thank-you.";
      $("emptyBody").textContent = "Add a donor or volunteer when a gift comes in, or load sample data to see how it works.";
      $("demoBtn").hidden = false;
    }
  }

  function renderDone() {
    const done = state.supporters.filter((s) => s.thankedAt).sort((a, b) => new Date(b.thankedAt) - new Date(a.thankedAt));
    $("doneCount").textContent = done.length;
    $("doneBox").hidden = !done.length;
    const list = $("doneList");
    list.innerHTML = "";
    done.forEach((s) => {
      const took = (new Date(s.thankedAt) - new Date(s.receivedAt)) / 3600e3;
      const li = document.createElement("li");
      li.innerHTML =
        `<div class="row">` +
        `<span class="row-name">${esc(s.name)}</span>` +
        `<span class="row-gift">${esc(C.giftText(s, "en"))} · thanked ${esc(when(s.thankedAt))}</span>` +
        `<span class="row-left" style="${took > C.WINDOW_HOURS ? "color:var(--clay)" : ""}">after ${fmtHours(took)}<small><button class="undo" data-undo="${s.id}">Move back to waiting</button></small></span>` +
        `</div>`;
      list.appendChild(li);
    });
  }

  function renderComposer(now) {
    const s = selectedId && byId(selectedId);
    const ws = document.querySelector(".workspace");
    if (!s || s.thankedAt) {
      $("composer").hidden = true;
      ws.classList.add("solo");
      return;
    }
    ws.classList.remove("solo");
    $("composer").hidden = false;
    const left = C.hoursLeft(s.receivedAt, now);
    $("composerName").textContent = s.name;
    const bits = [C.giftText(s, "en") + (s.type === "volunteer" ? " volunteered" : " donated"), "received " + when(s.receivedAt), C.formatLeft(left)];
    if (s.note) bits.push(s.note);
    $("composerMeta").textContent = bits.join(" · ");
    document.querySelectorAll(".lang button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.lang === lang)));
    updateLinks();
  }

  function updateLinks() {
    const s = byId(selectedId);
    if (!s) return;
    const text = $("message").value;
    $("waBtn").href = s.phone ? C.whatsappLink(s.phone, text) : "https://wa.me/?text=" + encodeURIComponent(text);
    const subject = lang === "ms" ? "Terima kasih daripada " + state.org.name : "Thank you from " + state.org.name;
    $("mailBtn").href = C.mailtoLink(s.email || "", subject, text);
    const notes = [];
    if (!s.phone) notes.push("No WhatsApp number saved, so WhatsApp will ask you to pick the chat.");
    if (!s.email) notes.push("No email saved; your mail app will open with the address blank.");
    $("sendNote").textContent = notes.join(" ");
  }

  function renderWall() {
    const people = state.supporters.filter((s) => s.onWall);
    $("wallTitle").textContent = lang === "ms" ? "Terima kasih" : "Thank you";
    $("wallSub").textContent = people.length
      ? `${state.org.name} is grateful to ${people.length} ${people.length === 1 ? "supporter" : "supporters"}.`
      : "";
    const list = $("wallList");
    list.innerHTML = "";
    people.forEach((s) => {
      const li = document.createElement("li");
      const what = s.type === "volunteer" ? `gave ${C.giftText(s, "en")} of their time` : (() => {
        const imp = C.impactText(s, state.org, "en");
        return imp === "our work" ? "gave to our work" : `gave ${imp}`;
      })();
      li.innerHTML = `<p class="wall-name">${esc(C.greetingName(s))}</p><p class="wall-what">${esc(what)}</p>`;
      list.appendChild(li);
    });
    $("wallEmpty").hidden = !!people.length;
  }

  // ---------- actions ----------
  function select(id) {
    selectedId = id;
    const s = byId(id);
    $("message").value = C.defaultMessage(s, state.org, lang);
    render();
    if (isNarrow()) { document.body.style.overflow = "hidden"; $("composerName").focus?.(); }
    else $("message").focus({ preventScroll: true });
  }

  function closeComposer() {
    selectedId = null;
    document.body.style.overflow = "";
    render();
  }

  function autoSelect() {
    if (isNarrow()) return;
    const q = C.sortQueue(state.supporters, Date.now());
    if (q.length && (!selectedId || !byId(selectedId) || byId(selectedId).thankedAt)) {
      selectedId = q[0].id;
      $("message").value = C.defaultMessage(q[0], state.org, lang);
    }
  }

  function markThanked() {
    const s = byId(selectedId);
    if (!s) return;
    s.thankedAt = new Date().toISOString();
    save();
    lastUndo = s.id;
    toast(`Marked as thanked: ${s.name}`, true);
    selectedId = null;
    document.body.style.overflow = "";
    autoSelect();
    render();
  }

  function undoThanked(id) {
    const s = byId(id);
    if (!s) return;
    s.thankedAt = null;
    save();
    selectedId = id;
    $("message").value = C.defaultMessage(s, state.org, lang);
    hideToast();
    render();
  }

  async function copyMessage() {
    const text = $("message").value;
    try { await navigator.clipboard.writeText(text); }
    catch (e) {
      const ta = $("message");
      ta.select();
      try { document.execCommand("copy"); } catch (e2) { toast("Copy is blocked here. Select the message and copy it yourself."); return; }
    }
    toast("Message copied");
  }

  function printCard() {
    $("pcThanks").textContent = lang === "ms" ? "Terima kasih" : "Thank you";
    $("pcBody").textContent = $("message").value;
    window.print();
  }

  // ---------- supporter dialog ----------
  let editingId = null;
  function toLocalInput(iso) {
    const d = new Date(iso);
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  }
  function syncAmountLabel() {
    const vol = $("supporterForm").elements.type.value === "volunteer";
    $("amountLabel").textContent = vol ? "Hours given" : "Amount (RM)";
  }
  function openSupporter(id) {
    editingId = id || null;
    const f = $("supporterForm");
    f.reset();
    $("supporterError").textContent = "";
    const s = id ? byId(id) : null;
    $("supporterTitle").textContent = s ? "Edit supporter" : "Add supporter";
    $("saveSupporter").textContent = s ? "Save changes" : "Add supporter";
    $("deleteSupporter").hidden = !s;
    f.elements.receivedAt.value = toLocalInput(s ? s.receivedAt : new Date().toISOString());
    if (s) {
      f.elements.name.value = s.name;
      f.elements.greetName.value = s.greetName || "";
      f.elements.type.value = s.type;
      f.elements.amount.value = s.amount;
      f.elements.phone.value = s.phone || "";
      f.elements.email.value = s.email || "";
      f.elements.firstTime.checked = !!s.firstTime;
      f.elements.onWall.checked = !!s.onWall;
      f.elements.note.value = s.note || "";
    }
    syncAmountLabel();
    $("supporterDialog").showModal();
    f.elements.name.focus();
  }
  function saveSupporter(e) {
    const f = $("supporterForm");
    if (e.submitter && e.submitter.value === "cancel") return;
    const name = f.elements.name.value.trim();
    const amount = Number(f.elements.amount.value);
    const received = new Date(f.elements.receivedAt.value);
    const errs = [];
    if (!name) errs.push("Add their name.");
    if (!(amount > 0)) errs.push(f.elements.type.value === "volunteer" ? "Add how many hours they gave." : "Add how much they gave.");
    if (isNaN(received)) errs.push("Add when the gift came in.");
    else if (received - Date.now() > 5 * 60e3) errs.push("The received time is in the future. Check the date.");
    if (errs.length) { e.preventDefault(); $("supporterError").textContent = errs.join("\n"); return; }
    const data = {
      name, greetName: f.elements.greetName.value.trim(), type: f.elements.type.value, amount, receivedAt: received.toISOString(),
      phone: f.elements.phone.value.trim(), email: f.elements.email.value.trim(),
      firstTime: f.elements.firstTime.checked, onWall: f.elements.onWall.checked, note: f.elements.note.value.trim(),
    };
    if (editingId) {
      Object.assign(byId(editingId), data);
      toast("Changes saved");
    } else {
      const s = Object.assign({ id: C.makeId(), thankedAt: null }, data);
      state.supporters.push(s);
      editingId = s.id;
      toast(`Added ${name}`);
    }
    save();
    selectedId = editingId;
    $("message").value = C.defaultMessage(byId(editingId), state.org, lang);
    render();
    if (isNarrow()) document.body.style.overflow = "hidden";
  }
  function deleteSupporter() {
    state.supporters = state.supporters.filter((s) => s.id !== editingId);
    save();
    $("supporterDialog").close();
    toast("Supporter deleted");
    selectedId = null;
    document.body.style.overflow = "";
    autoSelect();
    render();
  }

  // ---------- settings ----------
  function openSettings() {
    const f = $("settingsForm");
    ["name", "sender", "impactPerRM", "impactUnit", "impactUnitMs"].forEach((k) => (f.elements[k].value = state.org[k] || ""));
    f.elements.lang.value = state.org.lang || "en";
    $("settingsDialog").showModal();
  }
  function saveSettings(e) {
    if (e.submitter && e.submitter.value === "cancel") return;
    const f = $("settingsForm");
    state.org = {
      name: f.elements.name.value.trim() || "Your organisation",
      sender: f.elements.sender.value.trim(),
      impactPerRM: Number(f.elements.impactPerRM.value) || "",
      impactUnit: f.elements.impactUnit.value.trim(),
      impactUnitMs: f.elements.impactUnitMs.value.trim(),
      lang: f.elements.lang.value,
    };
    lang = state.org.lang;
    save();
    if (selectedId && byId(selectedId)) $("message").value = C.defaultMessage(byId(selectedId), state.org, lang);
    toast("Settings saved");
    render();
  }

  // ---------- import / export ----------
  function exportCSV() {
    if (!state.supporters.length) { toast("There is nothing to download yet."); return; }
    const blob = new Blob(["﻿" + C.toCSV(state.supporters)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "thankloop-" + new Date().toISOString().slice(0, 10) + ".csv";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast("CSV downloaded");
  }
  function openImport() {
    $("importForm").reset();
    $("importError").textContent = "";
    $("importDialog").showModal();
  }
  async function doImport(e) {
    if (e.submitter && e.submitter.value === "cancel") return;
    e.preventDefault();
    const file = $("importFile").files[0];
    const text = file ? await file.text() : $("importText").value;
    if (!text.trim()) { $("importError").textContent = "Choose a CSV file or paste some rows."; return; }
    const { supporters, errors } = C.fromCSV(text);
    if (!supporters.length) { $("importError").textContent = errors.join("\n") || "No supporters found in those rows."; return; }
    state.supporters.push(...supporters);
    save();
    $("importDialog").close();
    toast(`Imported ${supporters.length} ${supporters.length === 1 ? "supporter" : "supporters"}` + (errors.length ? `; ${errors.length} skipped` : ""));
    autoSelect();
    render();
  }

  function loadDemo() {
    if (state.supporters.length && !confirmReplace()) return;
    state = sampleData();
    lang = "en";
    save();
    selectedId = null;
    autoSelect();
    render();
    toast("Sample data loaded");
  }
  function confirmReplace() {
    // Sample data only replaces an empty list, so real data is never overwritten by accident.
    toast("Sample data only loads into an empty list. Delete all data first if you want to try it.");
    return false;
  }
  function clearAll(e) {
    if ($("clearDialog").returnValue !== "clear") return;
    state = { org: Object.assign({}, DEFAULT_ORG), supporters: [] };
    lang = "en";
    selectedId = null;
    try { localStorage.removeItem(KEY); } catch (err) { /* ignore */ }
    document.body.style.overflow = "";
    render();
    toast("All data deleted");
  }

  // ---------- views ----------
  function showView() {
    const v = location.hash === "#wall" ? "wall" : "queue";
    $("view-queue").hidden = v !== "queue";
    $("view-wall").hidden = v !== "wall";
    document.querySelectorAll(".tab").forEach((t) => {
      if (t.dataset.view === v) t.setAttribute("aria-current", "page"); else t.removeAttribute("aria-current");
    });
  }

  // ---------- helpers ----------
  function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
  function when(iso) {
    const d = new Date(iso), now = new Date();
    const time = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
    const days = Math.floor((new Date(now.toDateString()) - new Date(d.toDateString())) / 864e5);
    if (days === 0) return "today " + time;
    if (days === 1) return "yesterday " + time;
    return d.toLocaleDateString(undefined, { day: "numeric", month: "short" }) + " " + time;
  }
  let toastTimer;
  function toast(msg, withUndo) {
    const t = $("toast");
    t.innerHTML = "";
    t.append(document.createTextNode(msg));
    if (withUndo) {
      const u = document.createElement("button");
      u.textContent = "Undo";
      u.className = "undo";
      u.style.cssText = "color:#fff;margin-left:.9rem;font-weight:700";
      u.addEventListener("click", () => undoThanked(lastUndo));
      t.append(u);
    }
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, withUndo ? 6000 : 3000);
  }
  function hideToast() { $("toast").hidden = true; }

  // ---------- wire up ----------
  $("addBtn").addEventListener("click", () => openSupporter());
  $("emptyAdd").addEventListener("click", () => openSupporter());
  $("editBtn").addEventListener("click", () => openSupporter(selectedId));
  $("supporterForm").addEventListener("submit", saveSupporter);
  $("supporterForm").addEventListener("change", (e) => { if (e.target.name === "type") syncAmountLabel(); });
  $("deleteSupporter").addEventListener("click", deleteSupporter);
  $("settingsForm").addEventListener("submit", saveSettings);
  $("importForm").addEventListener("submit", doImport);
  $("clearDialog").addEventListener("close", clearAll);
  $("demoBtn").addEventListener("click", loadDemo);
  $("message").addEventListener("input", updateLinks);
  $("copyBtn").addEventListener("click", copyMessage);
  $("printBtn").addEventListener("click", printCard);
  $("markBtn").addEventListener("click", markThanked);
  $("composerClose").addEventListener("click", closeComposer);
  $("doneList").addEventListener("click", (e) => { const id = e.target.dataset && e.target.dataset.undo; if (id) undoThanked(id); });
  document.querySelectorAll(".lang button").forEach((b) => b.addEventListener("click", () => {
    lang = b.dataset.lang;
    const s = byId(selectedId);
    if (s) $("message").value = C.defaultMessage(s, state.org, lang);
    renderComposer(Date.now());
    renderWall();
  }));
  document.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => {
    location.hash = t.dataset.view === "wall" ? "#wall" : "";
    showView();
  }));
  window.addEventListener("hashchange", showView);

  // "More" menu
  const more = $("moreBtn"), menu = $("moreMenu");
  function closeMenu() { menu.hidden = true; more.setAttribute("aria-expanded", "false"); }
  more.addEventListener("click", (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; more.setAttribute("aria-expanded", String(!menu.hidden)); });
  document.addEventListener("click", (e) => { if (!menu.contains(e.target)) closeMenu(); });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { if (!menu.hidden) { closeMenu(); more.focus(); } else if (isNarrow() && selectedId) closeComposer(); }
  });
  $("settingsBtn").addEventListener("click", () => { closeMenu(); openSettings(); });
  $("importBtn").addEventListener("click", () => { closeMenu(); openImport(); });
  $("exportBtn").addEventListener("click", () => { closeMenu(); exportCSV(); });
  $("demoBtn2").addEventListener("click", () => { closeMenu(); loadDemo(); });
  $("clearBtn").addEventListener("click", () => { closeMenu(); $("clearDialog").returnValue = ""; $("clearDialog").showModal(); });

  // Countdowns move on their own.
  setInterval(() => { renderSummary(Date.now()); renderQueue(Date.now()); }, 60e3);

  // ?demo in the URL loads sample data into an empty list (handy for judges).
  if (/[?&]demo\b/.test(location.search) && !state.supporters.length) {
    state = sampleData(); lang = "en"; save();
  }
  showView();
  autoSelect();
  render();
})();
