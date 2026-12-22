import { jsPDF } from "jspdf";

const formatMoney = (value) => `INR ${Number(value || 0).toFixed(2)}`;

const formatDate = (value) => {
  if (!value) return "Unavailable";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? "Unavailable"
    : parsed.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
};

export const createTripReceiptPdf = (receipt) => {
  if (!receipt?.trip?.name || !receipt?.budget || !Array.isArray(receipt.expenses)) {
    throw new Error("Trip receipt data is incomplete.");
  }

  const doc = new jsPDF({ format: "a4", unit: "mm" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;
  const lineHeight = 5;
  let y = 18;

  const ensureRoom = (height) => {
    if (y + height > pageHeight - margin) {
      doc.addPage();
      y = margin;
    }
  };

  const write = (value, { size = 9, bold = false, color = [52, 61, 55], gap = 1 } = {}) => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(size);
    doc.setTextColor(...color);
    const lines = doc.splitTextToSize(String(value ?? "Unavailable"), contentWidth);
    ensureRoom(lines.length * lineHeight + gap);
    doc.text(lines, margin, y);
    y += lines.length * lineHeight + gap;
  };

  const section = (title) => {
    y += 2;
    write(title.toUpperCase(), { size: 10, bold: true, color: [135, 101, 35], gap: 2 });
  };

  doc.setFillColor(34, 47, 40);
  doc.rect(0, 0, pageWidth, 43, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(19);
  doc.text("TRIPPER | TRIP RECEIPT", margin, 19);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(13);
  doc.text(doc.splitTextToSize(receipt.trip.name, contentWidth), margin, 29);
  doc.setFontSize(8);
  doc.setTextColor(232, 205, 143);
  doc.text(`Generated ${formatDate(receipt.generatedAt)}`, margin, 37);
  y = 51;

  section("Trip details");
  write(`Description: ${receipt.trip.description || "Unavailable"}`);
  write(`Created: ${formatDate(receipt.trip.createdAt)} | Completed: ${formatDate(receipt.trip.completedAt)}`);
  write(`Completed by: ${receipt.trip.completedBy || "Unavailable"}`);
  write(`Members: ${(receipt.trip.memberNames || []).join(", ") || "Unavailable"}`);

  section("Budget summary");
  write(`Planned: ${formatMoney(receipt.budget.planned)} | Actual: ${formatMoney(receipt.budget.actual)} | Remaining: ${formatMoney(receipt.budget.remaining)}`, { bold: true });

  section("Expense totals by category");
  if (receipt.categoryTotals?.length) {
    receipt.categoryTotals.forEach((item) => write(`${item.category}: ${formatMoney(item.amount)}`));
  } else {
    write("No expenses recorded.");
  }

  section("Itinerary stops");
  if (receipt.stops?.length) {
    receipt.stops.forEach((stop, index) => {
      write(`${index + 1}. ${stop.name} | ${formatDate(stop.scheduledTime)} | Estimate: ${stop.estimatedCost == null ? "Unavailable" : formatMoney(stop.estimatedCost)} | ${stop.visited ? "Visited" : stop.skipped ? "Skipped" : "Not marked visited"}`);
    });
  } else {
    write("No itinerary stops recorded.");
  }

  section("Expenses");
  if (receipt.expenses.length) {
    receipt.expenses.forEach((expense) => {
      write(`${formatDate(expense.date)} | ${expense.category} | Paid by ${expense.paidBy} | ${formatMoney(expense.amount)}`, { bold: true });
      write(expense.description, { size: 8, color: [93, 101, 95] });
    });
  } else {
    write("No expenses recorded.");
  }

  section("Who owes whom");
  if (receipt.settlements?.whoOwesWhom?.length) {
    receipt.settlements.whoOwesWhom.forEach((settlement) => {
      write(`${settlement.from} owes ${settlement.to}: ${formatMoney(settlement.amount)}`, { bold: true });
    });
  } else {
    write("No outstanding settlements.");
  }

  section("Data notes");
  (receipt.dataNotes || []).forEach((note) => write(`- ${note}`, { size: 8 }));
  write("All amounts are shown in INR. Settlement amounts are copied from Tripper's existing ledger calculation; this receipt does not calculate balances.", {
    size: 8,
    color: [93, 101, 95],
  });

  const pageCount = doc.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(130, 130, 130);
    doc.text(`Tripper | Page ${page} of ${pageCount}`, pageWidth - margin, pageHeight - 8, { align: "right" });
  }

  return doc.output("blob");
};
