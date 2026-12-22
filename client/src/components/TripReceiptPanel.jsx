import { useState } from "react";
import PropTypes from "prop-types";
import { Download, FileText, Printer, RefreshCw } from "lucide-react";
import api from "../api/axios";

const formatCurrency = (value) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(value || 0));

const formatDateTime = (value) => {
  if (!value) return "Unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Unavailable"
    : date.toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
      });
};

const TripReceiptPanel = ({ tripId }) => {
  const [receipt, setReceipt] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [error, setError] = useState("");

  const loadReceipt = async () => {
    setExpanded(true);
    if (receipt) return;
    setLoading(true);
    setError("");
    try {
      const response = await api.get(`/trips/${tripId}/receipt`);
      setReceipt(response.data);
    } catch (requestError) {
      setError(
        requestError?.response?.data?.message ||
          "Could not load the completed-trip receipt. Please retry."
      );
    } finally {
      setLoading(false);
    }
  };

  const downloadPdf = async () => {
    if (!receipt) return;
    setPdfLoading(true);
    setError("");
    try {
      const { createTripReceiptPdf } = await import("../utils/tripReceiptPdf.js");
      const pdf = createTripReceiptPdf(receipt);
      const objectUrl = URL.createObjectURL(pdf);
      const link = document.createElement("a");
      const safeName = receipt.trip.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      link.href = objectUrl;
      link.download = `tripper-${safeName || "trip"}-receipt.pdf`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch {
      setError("PDF download failed. Please retry or use Print / Save as PDF.");
    } finally {
      setPdfLoading(false);
    }
  };

  return (
    <section className="rounded-2xl border border-[#e6d6ad] bg-[#fffdf8] p-5 shadow-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#f7edcf] text-[#81621f]">
            <FileText className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-base font-bold text-slate-900">Completed trip receipt</h2>
            <p className="mt-1 text-xs text-slate-600">
              Trip costs, itinerary, expenses, and the existing settlement summary.
            </p>
          </div>
        </div>
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls="trip-receipt-content"
          onClick={expanded ? () => setExpanded(false) : loadReceipt}
          className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-[#8b6a28] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#72551f] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8b6a28]"
        >
          <FileText className="h-4 w-4" />
          {expanded ? "Hide receipt" : "View receipt"}
        </button>
      </div>

      {expanded && (
        <div id="trip-receipt-content" className="mt-5" aria-live="polite">
          {loading && (
            <div className="space-y-3" role="status" aria-label="Loading trip receipt">
              <div className="h-16 animate-pulse rounded-xl bg-[#f2eee3]" />
              <div className="h-28 animate-pulse rounded-xl bg-[#f2eee3]" />
              <div className="h-40 animate-pulse rounded-xl bg-[#f2eee3]" />
              <span className="sr-only">Loading receipt details</span>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800" role="alert">
              <p>{error}</p>
              <button
                type="button"
                onClick={() => {
                  setReceipt(null);
                  loadReceipt();
                }}
                className="mt-2 inline-flex items-center gap-1.5 font-semibold underline"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry
              </button>
            </div>
          )}

          {receipt && (
            <>
              <div className="no-print mb-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[#d8c38c] bg-white px-3 py-2 text-sm font-semibold text-[#6e531d] hover:bg-[#fbf6e8] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8b6a28]"
                >
                  <Printer className="h-4 w-4" />
                  Print / Save as PDF
                </button>
                <button
                  type="button"
                  onClick={downloadPdf}
                  disabled={pdfLoading}
                  className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[#d8c38c] bg-white px-3 py-2 text-sm font-semibold text-[#6e531d] hover:bg-[#fbf6e8] disabled:cursor-wait disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8b6a28]"
                >
                  <Download className="h-4 w-4" />
                  {pdfLoading ? "Preparing PDF..." : "Download PDF"}
                </button>
              </div>

              <article id="trip-receipt-print" className="space-y-5 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
                <header className="border-b border-[#e9dfc4] pb-4">
                  <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#8b6a28]">Tripper · final receipt</p>
                  <h3 className="mt-1 text-xl font-extrabold text-slate-950">{receipt.trip.name}</h3>
                  {receipt.trip.description && <p className="mt-1 text-sm text-slate-600">{receipt.trip.description}</p>}
                  <dl className="mt-3 grid grid-cols-1 gap-2 text-xs text-slate-600 sm:grid-cols-2">
                    <div><dt className="inline font-semibold text-slate-800">Completed: </dt><dd className="inline">{formatDateTime(receipt.trip.completedAt)}</dd></div>
                    <div><dt className="inline font-semibold text-slate-800">Completed by: </dt><dd className="inline">{receipt.trip.completedBy || "Unavailable"}</dd></div>
                    <div><dt className="inline font-semibold text-slate-800">Created: </dt><dd className="inline">{formatDateTime(receipt.trip.createdAt)}</dd></div>
                    <div><dt className="inline font-semibold text-slate-800">Generated: </dt><dd className="inline">{formatDateTime(receipt.generatedAt)}</dd></div>
                    <div className="sm:col-span-2"><dt className="inline font-semibold text-slate-800">Members: </dt><dd className="inline">{receipt.trip.memberNames?.join(", ") || "Unavailable"}</dd></div>
                  </dl>
                </header>

                <section aria-labelledby="receipt-budget-heading">
                  <h4 id="receipt-budget-heading" className="text-sm font-bold text-slate-900">Budget summary</h4>
                  <dl className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {[
                      ["Planned budget", receipt.budget.planned],
                      ["Actual spend", receipt.budget.actual],
                      ["Remaining", receipt.budget.remaining],
                    ].map(([label, amount]) => (
                      <div key={label} className="rounded-xl border border-[#eee5d2] bg-[#fcfaf5] p-3">
                        <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</dt>
                        <dd className="mt-1 text-base font-bold text-slate-900">{formatCurrency(amount)}</dd>
                      </div>
                    ))}
                  </dl>
                </section>

                <section aria-labelledby="receipt-category-heading">
                  <h4 id="receipt-category-heading" className="text-sm font-bold text-slate-900">Actual spend by category</h4>
                  {receipt.categoryTotals?.length ? (
                    <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200">
                      {receipt.categoryTotals.map((item) => (
                        <li key={item.category} className="flex justify-between gap-3 px-3 py-2 text-sm">
                          <span>{item.category}</span><strong>{formatCurrency(item.amount)}</strong>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="mt-2 rounded-xl bg-slate-50 p-3 text-sm text-slate-600">No expenses recorded.</p>}
                </section>

                <section aria-labelledby="receipt-stops-heading">
                  <h4 id="receipt-stops-heading" className="text-sm font-bold text-slate-900">Stops and schedule</h4>
                  {receipt.stops?.length ? (
                    <ol className="mt-2 space-y-2">
                      {receipt.stops.map((stop, index) => (
                        <li key={`${stop.name}-${index}`} className="flex flex-col gap-1 rounded-xl border border-slate-200 p-3 sm:flex-row sm:items-center sm:justify-between">
                          <div>
                            <p className="text-sm font-semibold text-slate-900">{index + 1}. {stop.name}</p>
                            <p className="text-xs text-slate-500">{formatDateTime(stop.scheduledTime)}</p>
                          </div>
                          <div className="text-left text-xs text-slate-600 sm:text-right">
                            <p>Estimate: {stop.estimatedCost == null ? "Unavailable" : formatCurrency(stop.estimatedCost)}</p>
                            <p>{stop.visited ? "Visited" : stop.skipped ? "Skipped" : "Not marked visited"}</p>
                          </div>
                        </li>
                      ))}
                    </ol>
                  ) : <p className="mt-2 rounded-xl bg-slate-50 p-3 text-sm text-slate-600">No itinerary stops recorded.</p>}
                </section>

                <section aria-labelledby="receipt-expenses-heading">
                  <h4 id="receipt-expenses-heading" className="text-sm font-bold text-slate-900">Expenses ({receipt.expenses.length})</h4>
                  {receipt.expenses.length ? (
                    <div className="receipt-scroll mt-2 max-h-80 overflow-auto rounded-xl border border-slate-200">
                      <table className="w-full min-w-[620px] border-collapse text-left text-xs">
                        <thead className="sticky top-0 bg-[#f8f4e9] text-slate-700">
                          <tr>
                            <th scope="col" className="p-2.5">Date</th>
                            <th scope="col" className="p-2.5">Description</th>
                            <th scope="col" className="p-2.5">Category</th>
                            <th scope="col" className="p-2.5">Paid by</th>
                            <th scope="col" className="p-2.5 text-right">Amount</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {receipt.expenses.map((expense, index) => (
                            <tr key={`${expense.date}-${index}`} className="align-top">
                              <td className="whitespace-nowrap p-2.5">{formatDateTime(expense.date)}</td>
                              <td className="max-w-56 p-2.5 break-words">{expense.description}</td>
                              <td className="p-2.5">{expense.category}</td>
                              <td className="p-2.5">{expense.paidBy}</td>
                              <td className="whitespace-nowrap p-2.5 text-right font-semibold">{formatCurrency(expense.amount)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : <p className="mt-2 rounded-xl bg-slate-50 p-3 text-sm text-slate-600">No expenses recorded.</p>}
                </section>

                <section aria-labelledby="receipt-settlement-heading">
                  <h4 id="receipt-settlement-heading" className="text-sm font-bold text-slate-900">Who owes whom</h4>
                  {receipt.settlements.whoOwesWhom.length ? (
                    <ul className="mt-2 space-y-2">
                      {receipt.settlements.whoOwesWhom.map((settlement, index) => (
                        <li key={`${settlement.from}-${settlement.to}-${index}`} className="flex flex-col gap-1 rounded-xl border border-[#e8d8ae] bg-[#fffaf0] px-3 py-2.5 text-sm sm:flex-row sm:items-center sm:justify-between">
                          <span><strong>{settlement.from}</strong> owes <strong>{settlement.to}</strong></span>
                          <strong className="text-[#745820]">{formatCurrency(settlement.amount)}</strong>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="mt-2 rounded-xl border border-emerald-100 bg-emerald-50 p-3 text-sm text-emerald-800">No outstanding settlements.</p>}
                </section>

                <footer className="border-t border-slate-200 pt-4">
                  <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700">Sources and notes</h4>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-slate-600">
                    {receipt.dataNotes.map((note) => <li key={note}>{note}</li>)}
                  </ul>
                </footer>
              </article>
            </>
          )}
        </div>
      )}
    </section>
  );
};

TripReceiptPanel.propTypes = {
  tripId: PropTypes.string.isRequired,
};

export default TripReceiptPanel;
