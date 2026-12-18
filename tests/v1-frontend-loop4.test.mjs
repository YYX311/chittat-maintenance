import assert from "node:assert/strict";
import test from "node:test";
import { normalizeFeedbackItems } from "../src/features/structured-return/WorkerReturnNavigator.tsx";
import { canResubmitReturnedCase, isReturnableFieldKey } from "../src/features/structured-return/returnCatalog.ts";

test("historical signature returns are omitted while active field returns still require a response", () => {
  const items = normalizeFeedbackItems([
    { id: "archived-signature", field: "customerSignature", resolved: false },
    { id: "field-return", fieldKey: "tower", instruction: "請核對座數", resolved: false },
  ]);
  assert.equal(isReturnableFieldKey("customerSignature"), false);
  assert.deepEqual(items.map(({ id }) => id), ["field-return"]);
  assert.equal(canResubmitReturnedCase(items, {}), false);
  assert.equal(canResubmitReturnedCase(items, { "field-return": { addressed: true, fieldChanged: true, workerReply: "" } }), true);
});
