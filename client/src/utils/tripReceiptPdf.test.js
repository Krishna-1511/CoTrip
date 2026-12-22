import assert from "node:assert/strict";
import test from "node:test";
import { createTripReceiptPdf } from "./tripReceiptPdf.js";

test("completed trip receipt generates a downloadable PDF", async () => {
  const pdf = createTripReceiptPdf({
    trip: { name: "Goa weekend", memberNames: ["Aarav", "Diya"] },
    budget: { planned: 1000, actual: 400, remaining: 600 },
    categoryTotals: [{ category: "TRANSPORT", amount: 300 }],
    stops: [{ name: "Panaji", scheduledTime: "2026-12-24T08:30:00Z", estimatedCost: 250 }],
    expenses: [{ description: "Taxi", category: "TRANSPORT", amount: 300, paidBy: "Aarav" }],
    settlements: { whoOwesWhom: [{ from: "Diya", to: "Aarav", amount: 100 }] },
    dataNotes: ["Settlement comes from the existing ledger."],
    generatedAt: "2026-12-22T06:00:00Z",
  });

  assert.equal(pdf.type, "application/pdf");
  const header = new TextDecoder().decode(new Uint8Array(await pdf.arrayBuffer()).slice(0, 5));
  assert.equal(header, "%PDF-");
});

test("receipt PDF rejects incomplete payloads instead of downloading a blank file", () => {
  assert.throws(() => createTripReceiptPdf({}), /incomplete/i);
});
