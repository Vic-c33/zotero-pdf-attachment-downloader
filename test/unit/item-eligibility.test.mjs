import test from "node:test";
import assert from "node:assert/strict";

import { fakeAnnotation, fakeAttachment, fakeNote, fakeRegularItem } from "../helpers/fakes.mjs";
import { loadScripts } from "../helpers/load-scripts.mjs";

function createEligibility({ editable = true, attachments = [] } = {}) {
  const { ItemEligibility, ResultCode } = loadScripts([
    "content/errors.js",
    "content/item-eligibility.js",
  ]);
  return {
    eligibility: new ItemEligibility({
      getLibrary: () => ({ editable }),
      getItems: async () => attachments,
    }),
    ResultCode,
  };
}

test("an editable regular top-level item remains processable", async () => {
  const item = fakeRegularItem();
  const { eligibility } = createEligibility();

  assert.equal(eligibility.quickCheck(item), true);
  assert.deepEqual({ ...(await eligibility.evaluate(item)) }, { status: "process", code: null });
});

test("attachments, notes, and annotations are ineligible", async () => {
  const items = [fakeAttachment(), fakeNote(), fakeAnnotation()];
  const { eligibility, ResultCode } = createEligibility();

  for (const item of items) {
    assert.equal(eligibility.quickCheck(item), false);
    assert.deepEqual(
      { ...(await eligibility.evaluate(item)) },
      { status: "failed", code: ResultCode.INELIGIBLE_ITEM },
    );
  }
});

test("deleted and child regular items are ineligible", async () => {
  const items = [fakeRegularItem({ deleted: true }), fakeRegularItem({ topLevel: false })];
  const { eligibility, ResultCode } = createEligibility();

  for (const item of items) {
    assert.equal(eligibility.quickCheck(item), false);
    assert.deepEqual(
      { ...(await eligibility.evaluate(item)) },
      { status: "failed", code: ResultCode.INELIGIBLE_ITEM },
    );
  }
});

test("an item in a read-only library fails eligibility", async () => {
  const item = fakeRegularItem();
  const { eligibility, ResultCode } = createEligibility({ editable: false });

  assert.equal(eligibility.quickCheck(item), false);
  assert.deepEqual(
    { ...(await eligibility.evaluate(item)) },
    { status: "failed", code: ResultCode.READ_ONLY_LIBRARY },
  );
});

test("an existing PDF file is skipped without modification", async () => {
  const item = fakeRegularItem({ id: 10, attachmentIDs: [20] });
  const pdf = fakeAttachment({ id: 20, pdf: true, exists: true });
  const { eligibility, ResultCode } = createEligibility({ attachments: [pdf] });

  assert.deepEqual(
    { ...(await eligibility.evaluate(item)) },
    { status: "skipped", code: ResultCode.EXISTING_PDF },
  );
});

test("missing PDF files and non-PDF attachments remain processable", async () => {
  const item = fakeRegularItem({ attachmentIDs: [20, 21] });
  const missingPdf = fakeAttachment({ id: 20, pdf: true, exists: false });
  const nonPdf = fakeAttachment({ id: 21, pdf: false, exists: true });
  const { eligibility } = createEligibility({ attachments: [missingPdf, nonPdf] });

  assert.deepEqual({ ...(await eligibility.evaluate(item)) }, { status: "process", code: null });
});
