/* ThankLoop core logic. Pure functions, no DOM, so they can be unit-tested in Node. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TLCore = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const WINDOW_HOURS = 48;
  const HOUR = 3600 * 1000;

  /** Hours left in the 48-hour thank-you window (negative once overdue). */
  function hoursLeft(receivedAt, now) {
    const elapsed = (new Date(now) - new Date(receivedAt)) / HOUR;
    return WINDOW_HOURS - elapsed;
  }

  /** Urgency band for a supporter who has not been thanked yet. */
  function urgency(left) {
    if (left < 0) return "overdue";
    if (left <= 6) return "due";
    if (left <= 24) return "soon";
    return "ok";
  }

  /** "31h left", "45m left", "Overdue by 5h", "Overdue by 2d". */
  function formatLeft(left) {
    const abs = Math.abs(left);
    let span;
    if (abs < 1) span = Math.max(1, Math.round(abs * 60)) + "m";
    else if (abs < 72) span = Math.floor(abs) + "h";
    else span = Math.floor(abs / 24) + "d";
    return left < 0 ? "Overdue by " + span : span + " left";
  }

  /** Waiting list order: first-time supporters first, then least time left. */
  function sortQueue(supporters, now) {
    return supporters
      .filter((s) => !s.thankedAt)
      .slice()
      .sort((a, b) => {
        if (!!a.firstTime !== !!b.firstTime) return a.firstTime ? -1 : 1;
        return hoursLeft(a.receivedAt, now) - hoursLeft(b.receivedAt, now);
      });
  }

  function firstName(name) {
    return String(name || "").trim().split(/\s+/)[0] || "friend";
  }

  /** How to greet someone. Uses their chosen greeting name if set (e.g. "Wei Ling" for Tan Wei Ling, since
   *  many Malaysian Chinese names put the family name first), otherwise the first word of their name. */
  function greetingName(s) {
    return (s && String(s.greetName || "").trim()) || firstName(s && s.name);
  }

  function formatRM(amount) {
    const n = Number(amount) || 0;
    return "RM" + (Number.isInteger(n) ? n : n.toFixed(2));
  }

  /** What the gift was, in words: "RM50" or "6 hours". */
  function giftText(s, lang) {
    if (s.type === "volunteer") {
      const h = Number(s.amount) || 0;
      if (lang === "ms") return h + " jam";
      return h + (h === 1 ? " hour" : " hours");
    }
    return formatRM(s.amount);
  }

  /** What the gift made possible, using the organisation's impact rate. */
  function impactText(s, org, lang) {
    if (s.type === "volunteer") {
      return lang === "ms" ? "masa dan tenaga anda" : "your time and energy";
    }
    const per = Number(org && org.impactPerRM) || 0;
    const unit = (lang === "ms" ? org && org.impactUnitMs : org && org.impactUnit) || "";
    if (!per || !unit) return lang === "ms" ? "kerja kami" : "our work";
    const qty = Math.floor((Number(s.amount) || 0) / per);
    if (qty < 1) return lang === "ms" ? "kerja kami" : "our work";
    return qty + " " + unit;
  }

  const TEMPLATES = {
    en: {
      donor:
        "Hi {firstName},\n\nThank you so much for your gift of {gift} to {org}. It covers {impact}, and that makes a real difference to the families we serve this week.\n\n{firstTimeLine}With gratitude,\n{sender}",
      volunteer:
        "Hi {firstName},\n\nThank you for giving {gift} to {org}. We could not have done it without {impact}.\n\n{firstTimeLine}With gratitude,\n{sender}",
      firstTime: "It means a lot that you chose to support us for the first time. Welcome to the family.\n\n",
    },
    ms: {
      donor:
        "Hai {firstName},\n\nTerima kasih banyak atas sumbangan {gift} anda kepada {org}. Sumbangan ini menampung {impact}, dan ia sangat bermakna kepada keluarga yang kami bantu minggu ini.\n\n{firstTimeLine}Dengan penuh penghargaan,\n{sender}",
      volunteer:
        "Hai {firstName},\n\nTerima kasih kerana menyumbang {gift} kepada {org}. Kami tidak dapat melakukannya tanpa {impact}.\n\n{firstTimeLine}Dengan penuh penghargaan,\n{sender}",
      firstTime: "Kami amat menghargai sokongan pertama anda. Selamat datang ke keluarga kami.\n\n",
    },
  };

  /** Fill a template's {placeholders} for one supporter. Unknown placeholders are left as-is. */
  function fillTemplate(template, s, org, lang) {
    const t = TEMPLATES[lang] || TEMPLATES.en;
    const values = {
      name: s.name || "",
      firstName: greetingName(s),
      gift: giftText(s, lang),
      impact: impactText(s, org, lang),
      org: (org && org.name) || "our team",
      sender: (org && org.sender) || (org && org.name) || "",
      firstTimeLine: s.firstTime ? t.firstTime : "",
    };
    return template.replace(/\{(\w+)\}/g, (m, k) => (k in values ? values[k] : m));
  }

  function defaultMessage(s, org, lang) {
    const t = TEMPLATES[lang] || TEMPLATES.en;
    return fillTemplate(s.type === "volunteer" ? t.volunteer : t.donor, s, org, lang);
  }

  /** Normalise a phone number for wa.me. Malaysian local numbers (01x...) get the 60 country code. */
  function normalisePhone(phone) {
    let d = String(phone || "").replace(/[^\d+]/g, "");
    if (d.startsWith("+")) return d.slice(1).replace(/\D/g, "");
    d = d.replace(/\D/g, "");
    if (d.startsWith("00")) return d.slice(2);
    if (d.startsWith("0")) return "60" + d.slice(1);
    return d;
  }

  function whatsappLink(phone, text) {
    const n = normalisePhone(phone);
    return "https://wa.me/" + n + "?text=" + encodeURIComponent(text);
  }

  function mailtoLink(email, subject, body) {
    return (
      "mailto:" + encodeURIComponent(email || "").replace(/%40/g, "@") +
      "?subject=" + encodeURIComponent(subject) +
      "&body=" + encodeURIComponent(body)
    );
  }

  /** Dashboard numbers over everyone received so far. */
  function stats(supporters, now) {
    const thanked = supporters.filter((s) => s.thankedAt);
    const waiting = supporters.filter((s) => !s.thankedAt);
    const onTime = thanked.filter((s) => (new Date(s.thankedAt) - new Date(s.receivedAt)) / HOUR <= WINDOW_HOURS);
    const overdue = waiting.filter((s) => hoursLeft(s.receivedAt, now) < 0);
    const hoursTo = thanked.map((s) => (new Date(s.thankedAt) - new Date(s.receivedAt)) / HOUR);
    const avg = hoursTo.length ? hoursTo.reduce((a, b) => a + b, 0) / hoursTo.length : null;
    return {
      total: supporters.length,
      thanked: thanked.length,
      waiting: waiting.length,
      overdue: overdue.length,
      onTimePct: thanked.length ? Math.round((onTime.length / thanked.length) * 100) : null,
      avgHoursToThank: avg === null ? null : Math.round(avg * 10) / 10,
    };
  }

  // ---------- CSV ----------
  const CSV_FIELDS = ["name", "greetName", "type", "amount", "receivedAt", "phone", "email", "firstTime", "onWall", "note", "thankedAt"];

  function csvEscape(v) {
    const s = v === undefined || v === null ? "" : String(v);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function toCSV(supporters) {
    const rows = [CSV_FIELDS.join(",")];
    for (const s of supporters) rows.push(CSV_FIELDS.map((f) => csvEscape(s[f])).join(","));
    return rows.join("\n");
  }

  function parseCSVRows(text) {
    const rows = [];
    let row = [], field = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
        else if (c === '"') q = false;
        else field += c;
      } else if (c === '"') q = true;
      else if (c === ",") { row.push(field); field = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(field); rows.push(row); row = []; field = "";
      } else field += c;
    }
    if (field !== "" || row.length) { row.push(field); rows.push(row); }
    return rows.filter((r) => r.some((x) => x.trim() !== ""));
  }

  function truthy(v) {
    return /^(1|true|yes|y|ya)$/i.test(String(v || "").trim());
  }

  /** Parse CSV with a header row into supporter objects. Returns { supporters, errors }. */
  function fromCSV(text) {
    const rows = parseCSVRows(String(text || "").replace(/^﻿/, ""));
    if (!rows.length) return { supporters: [], errors: ["The file is empty."] };
    const header = rows[0].map((h) => h.trim());
    const idx = (k) => header.findIndex((h) => h.toLowerCase() === k.toLowerCase());
    if (idx("name") < 0) return { supporters: [], errors: ['The first row needs a "name" column.'] };
    const supporters = [], errors = [];
    rows.slice(1).forEach((r, i) => {
      const get = (k) => (idx(k) >= 0 ? (r[idx(k)] || "").trim() : "");
      const name = get("name");
      if (!name) { errors.push("Row " + (i + 2) + " has no name, so it was skipped."); return; }
      const received = get("receivedAt") ? new Date(get("receivedAt")) : new Date();
      if (isNaN(received)) { errors.push("Row " + (i + 2) + ' has a date ThankLoop cannot read: "' + get("receivedAt") + '".'); return; }
      const thanked = get("thankedAt") ? new Date(get("thankedAt")) : null;
      supporters.push({
        id: makeId(),
        name,
        greetName: get("greetName"),
        type: /^vol/i.test(get("type")) ? "volunteer" : "donor",
        amount: Number(get("amount").replace(/[^\d.]/g, "")) || 0,
        receivedAt: received.toISOString(),
        phone: get("phone"),
        email: get("email"),
        firstTime: truthy(get("firstTime")),
        onWall: truthy(get("onWall")),
        note: get("note"),
        thankedAt: thanked && !isNaN(thanked) ? thanked.toISOString() : null,
      });
    });
    return { supporters, errors };
  }

  let counter = 0;
  function makeId() {
    counter += 1;
    return "s" + Date.now().toString(36) + counter.toString(36) + Math.random().toString(36).slice(2, 6);
  }

  return {
    WINDOW_HOURS, hoursLeft, urgency, formatLeft, sortQueue, firstName, formatRM, giftText, impactText,
    greetingName, TEMPLATES, fillTemplate, defaultMessage, normalisePhone, whatsappLink, mailtoLink, stats,
    toCSV, fromCSV, parseCSVRows, makeId, CSV_FIELDS,
  };
});
