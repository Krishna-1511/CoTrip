import { useEffect, useState } from "react";
import PropTypes from "prop-types";
import { IndianRupee, ReceiptText, X } from "lucide-react";
import toast from "react-hot-toast";
import api from "../api/axios";
import DialogPortal from "./DialogPortal.jsx";

const CATEGORIES = ["FOOD", "TRANSPORT", "STAY", "ACTIVITY", "SHOPPING", "OTHER"];

const AddExpenseModal = ({ open, onClose, tripId, onRecorded, isTripEnded = false }) => {
  const [form, setForm] = useState({
    description: "",
    amount: "",
    category: "FOOD",
  });
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    const closeOnEscape = (event) => { if (event.key === "Escape" && !submitting) onClose(); };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [open, submitting, onClose]);

  if (!open) return null;

  const handleClose = () => {
    if (submitting) return;
    setForm({ description: "", amount: "", category: "FOOD" });
    onClose();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isTripEnded) {
      toast.error("This trip has ended. No further expenses are allowed.");
      return;
    }

    const amount = Number(form.amount);
    const description = form.description.trim();

    if (!description) {
      toast.error("Enter what this expense was for");
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error("Enter a valid positive amount");
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.post("/expenses", {
        tripId,
        amount,
        description,
        category: form.category,
      });
      toast.success("Expense recorded in trip ledger");
      onRecorded?.(res.data);
      setForm({ description: "", amount: "", category: "FOOD" });
      onClose();
    } catch (error) {
      toast.error(error?.response?.data?.message || "Failed to record expense");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DialogPortal>
      <div role="dialog" aria-modal="true" aria-labelledby="add-expense-title" className="z-[9999] w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 text-teal-600">
              <ReceiptText className="h-5 w-5" />
            </div>
            <div>
              <h3 id="add-expense-title" className="text-sm font-bold text-slate-900">Add Expense</h3>
              <p className="text-xs text-slate-500">
                Split equally across all trip members
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          <div>
            <label htmlFor="exp-desc" className="block text-xs font-semibold text-slate-700">
              Description
            </label>
            <input
              id="exp-desc"
              type="text"
              value={form.description}
              onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
              placeholder="e.g. Beach shack dinner, cab to station"
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 transition"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="exp-amount" className="block text-xs font-semibold text-slate-700">
                Amount (₹)
              </label>
              <div className="mt-1.5 flex items-center rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 focus-within:border-teal-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-teal-500/20 transition">
                <IndianRupee className="mr-1.5 h-4 w-4 text-slate-400" />
                <input
                  id="exp-amount"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={form.amount}
                  onChange={(e) => setForm((prev) => ({ ...prev, amount: e.target.value }))}
                  placeholder="0.00"
                  className="w-full bg-transparent text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="exp-cat" className="block text-xs font-semibold text-slate-700">
                Category
              </label>
              <select
                id="exp-cat"
                value={form.category}
                onChange={(e) => setForm((prev) => ({ ...prev, category: e.target.value }))}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 focus:border-teal-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 transition"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat.charAt(0) + cat.slice(1).toLowerCase()}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={handleClose}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || isTripEnded}
              className="rounded-xl bg-teal-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-500/40 disabled:opacity-60 transition"
            >
              {submitting ? "Recording..." : "Save Expense"}
            </button>
          </div>
        </form>
      </div>
    </DialogPortal>
  );
};

AddExpenseModal.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  tripId: PropTypes.string,
  onRecorded: PropTypes.func,
  isTripEnded: PropTypes.bool,
};

export default AddExpenseModal;
