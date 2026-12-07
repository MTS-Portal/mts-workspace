import assert from "node:assert/strict";
import test from "node:test";
import { SUPPORT_CATEGORIES, BUSINESS_IMPACTS, classifyIntake, needsDevice } from "./smart-ticket.ts";

test("all 48 category/impact combinations return valid priority and tags", () => {
  for (const c of SUPPORT_CATEGORIES) for (const i of BUSINESS_IMPACTS) {
    const result = classifyIntake(c.id, i.id);
    assert.equal(result.priority, c.id === "security_issue" && ["low", "normal"].includes(i.priority) ? "high" : i.priority);
    assert.ok(result.tags.includes(`issue_${c.id}`));
    assert.ok(result.tags.includes(`route_${c.route}`));
    if (i.id === "critical_outage") assert.ok(result.tags.includes("critical_escalation"));
  }
});
test("invalid input fails closed", () => {
  assert.throws(() => classifyIntake("invalid", "can_continue"));
  assert.throws(() => classifyIntake("other", "invalid"));
});
test("only relevant categories ask for device", () => {
  assert.deepEqual(SUPPORT_CATEGORIES.filter(c => needsDevice(c.id)).map(c => c.id), ["computer_laptop", "printer_scanner"]);
});
