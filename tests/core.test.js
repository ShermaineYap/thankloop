// Run with: node --test tests/
const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../core.js");

const NOW = new Date("2026-12-01T12:00:00Z");
const ago = (h) => new Date(NOW - h * 3600e3).toISOString();

test("hoursLeft counts down from 48", () => {
  assert.equal(C.hoursLeft(ago(0), NOW), 48);
  assert.equal(C.hoursLeft(ago(10), NOW), 38);
  assert.equal(C.hoursLeft(ago(50), NOW), -2);
});

test("urgency bands", () => {
  assert.equal(C.urgency(30), "ok");
  assert.equal(C.urgency(24), "soon");
  assert.equal(C.urgency(6), "due");
  assert.equal(C.urgency(-0.1), "overdue");
});

test("formatLeft reads naturally", () => {
  assert.equal(C.formatLeft(31.7), "31h left");
  assert.equal(C.formatLeft(0.5), "30m left");
  assert.equal(C.formatLeft(-5.2), "Overdue by 5h");
  assert.equal(C.formatLeft(-100), "Overdue by 4d");
});

test("sortQueue: unthanked only, first-timers first, then least time left", () => {
  const list = [
    { id: "a", receivedAt: ago(40) },
    { id: "b", receivedAt: ago(5), firstTime: true },
    { id: "c", receivedAt: ago(45) },
    { id: "d", receivedAt: ago(30), firstTime: true },
    { id: "e", receivedAt: ago(47), thankedAt: ago(1) },
  ];
  assert.deepEqual(C.sortQueue(list, NOW).map((s) => s.id), ["d", "b", "c", "a"]);
});

test("impact line uses the organisation's rate", () => {
  const org = { impactPerRM: 5, impactUnit: "hot meals", impactUnitMs: "hidangan panas" };
  assert.equal(C.impactText({ type: "donor", amount: 50 }, org, "en"), "10 hot meals");
  assert.equal(C.impactText({ type: "donor", amount: 52 }, org, "ms"), "10 hidangan panas");
  assert.equal(C.impactText({ type: "donor", amount: 3 }, org, "en"), "our work");
  assert.equal(C.impactText({ type: "donor", amount: 50 }, {}, "en"), "our work");
});

test("default message fills every placeholder (EN and BM, donor and volunteer)", () => {
  const org = { name: "Kampung Kitchen", sender: "Aisyah", impactPerRM: 5, impactUnit: "hot meals", impactUnitMs: "hidangan panas" };
  for (const lang of ["en", "ms"]) {
    for (const s of [
      { name: "Siti Aminah", type: "donor", amount: 50, firstTime: true },
      { name: "Rajesh Kumar", type: "volunteer", amount: 6 },
    ]) {
      const msg = C.defaultMessage(s, org, lang);
      assert.ok(!/\{\w+\}/.test(msg), `unfilled placeholder in ${lang}: ${msg}`);
      assert.ok(msg.includes(s.name.split(" ")[0]));
      assert.ok(msg.includes("Kampung Kitchen"));
      assert.ok(msg.endsWith("Aisyah"));
    }
  }
  const first = C.defaultMessage({ name: "Siti", type: "donor", amount: 50, firstTime: true }, org, "en");
  assert.ok(first.includes("RM50") && first.includes("10 hot meals") && first.includes("first time"));
  const repeat = C.defaultMessage({ name: "Siti", type: "donor", amount: 50 }, org, "en");
  assert.ok(!repeat.includes("first time"));
});

test("Malaysian phone numbers normalise for wa.me", () => {
  assert.equal(C.normalisePhone("012-345 6789"), "60123456789");
  assert.equal(C.normalisePhone("+60 11-2345 6789"), "601123456789");
  assert.equal(C.normalisePhone("0060123456789"), "60123456789");
  assert.equal(C.normalisePhone("+65 9123 4567"), "6591234567");
});

test("WhatsApp link keeps line breaks and non-ASCII text intact", () => {
  const text = "Hai Siti,\n\nTerima kasih! RM50 ❤";
  const url = C.whatsappLink("012-345 6789", text);
  assert.ok(url.startsWith("https://wa.me/60123456789?text="));
  assert.equal(decodeURIComponent(url.split("?text=")[1]), text);
});

test("mailto link encodes subject and body", () => {
  const url = C.mailtoLink("a@b.com", "Thank you & more", "Line 1\nLine 2");
  assert.equal(url, "mailto:a@b.com?subject=Thank%20you%20%26%20more&body=Line%201%0ALine%202");
});

test("stats: on-time percentage, overdue and average", () => {
  const list = [
    { receivedAt: ago(70), thankedAt: ago(60) }, // 10h: on time
    { receivedAt: ago(100), thankedAt: ago(40) }, // 60h: late
    { receivedAt: ago(50) }, // waiting, overdue
    { receivedAt: ago(2) }, // waiting
  ];
  const s = C.stats(list, NOW);
  assert.deepEqual(s, { total: 4, thanked: 2, waiting: 2, overdue: 1, onTimePct: 50, avgHoursToThank: 35 });
  assert.equal(C.stats([], NOW).onTimePct, null);
});

test("CSV round trip keeps tricky values", () => {
  const original = [{
    id: "x", name: 'Tan "Ah" Kow, Jr', type: "donor", amount: 75.5, receivedAt: ago(3),
    phone: "012-345 6789", email: "", firstTime: true, onWall: false, note: "line1\nline2", thankedAt: null,
  }];
  const { supporters, errors } = C.fromCSV(C.toCSV(original));
  assert.deepEqual(errors, []);
  const s = supporters[0];
  assert.equal(s.name, original[0].name);
  assert.equal(s.amount, 75.5);
  assert.equal(s.note, "line1\nline2");
  assert.equal(s.firstTime, true);
  assert.equal(s.onWall, false);
  assert.equal(s.receivedAt, original[0].receivedAt);
  assert.equal(s.thankedAt, null);
});

test("CSV import is forgiving about spreadsheet exports", () => {
  const csv = "﻿Name,Type,Amount,ReceivedAt,FirstTime\r\nSiti,Donor,RM 50,2026-11-29 10:00,Yes\r\n,donor,10,,\r\nRaj,Volunteer,6,not a date,no\r\n";
  const { supporters, errors } = C.fromCSV(csv);
  assert.equal(supporters.length, 1);
  assert.equal(supporters[0].amount, 50);
  assert.equal(supporters[0].firstTime, true);
  assert.equal(errors.length, 2);
  assert.match(C.fromCSV("phone,amount\n1,2").errors[0], /name/);
});

test("greeting name respects surname-first names", () => {
  assert.equal(C.greetingName({ name: "Tan Wei Ling", greetName: "Wei Ling" }), "Wei Ling");
  assert.equal(C.greetingName({ name: "Siti Aminah" }), "Siti");
  const msg = C.defaultMessage({ name: "Tan Wei Ling", greetName: "Wei Ling", type: "donor", amount: 10 }, {}, "en");
  assert.ok(msg.startsWith("Hi Wei Ling,"));
});
