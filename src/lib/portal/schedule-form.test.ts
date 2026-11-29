import assert from "node:assert/strict";
import { test } from "node:test";
import { laDate, laTime } from "./schedule-rules.ts";
import { laLocalToIso, scheduleNote, slotProblem } from "./schedule-form.ts";

test("LA wall-clock time becomes an exact ISO instant (standard time, UTC-8)", () => {
  const iso = laLocalToIso("2026-12-03", "09:00");
  assert.equal(iso, "2026-12-03T09:00:00-08:00");
  assert.equal(laDate(iso), "2026-12-03");
  assert.equal(laTime(iso), "09:00");
});

test("LA wall-clock time in daylight time is UTC-7", () => {
  const iso = laLocalToIso("2026-07-15", "14:30");
  assert.equal(iso, "2026-07-15T14:30:00-07:00");
  assert.equal(laTime(iso), "14:30");
});

test("times right after the DST switches keep the LA day and time", () => {
  for (const [day, time] of [["2026-03-08", "10:00"], ["2026-11-01", "10:00"], ["2026-03-07", "23:30"], ["2026-11-01", "00:15"]]) {
    const iso = laLocalToIso(day, time);
    assert.equal(laDate(iso), day, `${day} ${time}`);
    assert.equal(laTime(iso), time, `${day} ${time}`);
  }
});

test("bad date or time gives an empty string", () => {
  assert.equal(laLocalToIso("2026-13-40", "09:00"), "");
  assert.equal(laLocalToIso("2026-12-03", "9am"), "");
  assert.equal(laLocalToIso("", ""), "");
});

test("a slot needs a valid start and an end after it", () => {
  assert.equal(slotProblem("2026-12-03T09:00:00-08:00", "2026-12-03T10:00:00-08:00"), "");
  assert.match(slotProblem("", "2026-12-03T10:00:00-08:00"), /start/i);
  assert.match(slotProblem("2026-12-03T09:00:00-08:00", ""), /end/i);
  assert.match(slotProblem("2026-12-03T10:00:00-08:00", "2026-12-03T09:00:00-08:00"), /after/i);
  assert.match(slotProblem("2026-12-03T10:00:00-08:00", "2026-12-03T10:00:00-08:00"), /after/i);
});

test("internal note describes the booked slot in LA time", () => {
  const note = scheduleNote("scheduled", {
    title: "Replace switch",
    startsAt: "2026-12-03T09:00:00-08:00",
    endsAt: "2026-12-03T10:30:00-08:00",
    technicians: ["Earl", "Yossi"],
    siteAddress: "12 Main St",
    by: "Yossi",
  });
  assert.equal(
    note,
    "Scheduled: Replace switch\nThu Dec 3, 2026 · 09:00–10:30 (America/Los_Angeles)\nTechnicians: Earl, Yossi\nSite: 12 Main St\nBy Yossi in the MTS portal.",
  );
});

test("rescheduled and cancelled notes say so; empty parts are left out", () => {
  const base = { title: "", startsAt: "2026-12-03T09:00:00-08:00", endsAt: "2026-12-03T10:00:00-08:00", technicians: [], siteAddress: "", by: "Earl" };
  assert.match(scheduleNote("rescheduled", base), /^Rescheduled: visit\n/);
  const cancelled = scheduleNote("cancelled", base);
  assert.match(cancelled, /^Cancelled: visit\n/);
  assert.doesNotMatch(cancelled, /Technicians|Site/);
});
