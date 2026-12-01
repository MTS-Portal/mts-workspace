import assert from "node:assert/strict";
import test from "node:test";
import { conversationsApiUrl } from "./zendesk-conversations.ts";

test("Conversations API uses the global Sunshine endpoint and encodes the app id", () => {
  assert.equal(
    conversationsApiUrl("app/id", "/integrations"),
    "https://api.smooch.io/v2/apps/app%2Fid/integrations",
  );
});
