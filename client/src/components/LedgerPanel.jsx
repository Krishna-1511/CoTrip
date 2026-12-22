import { useCallback, useEffect, useMemo, useState } from "react";
import PropTypes from "prop-types";
import { AlertCircle, ChevronDown, ChevronUp, ReceiptText, ShieldCheck } from "lucide-react";
import api from "../api/axios";
import { useAuth } from "../context/useAuth.js";

const formatCurrency = (value) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(value || 0));

const formatDate = (value) => {
  if (!value) return "-";
  return new Date(value).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

const formatDateTime = (value) => {
  if (!value) return "-";
  return new Date(value).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const LedgerPanel = ({ tripId, socket, refreshTrigger }) => {
  const { user } = useAuth();
  const [ledgerData, setLedgerData] = useState({
    totalBudget: 0,
    totalSpent: 0,
    remainingBudget: 0,
    transactions: [],
    balances: [],
    personToPersonBalances: [],
    members: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [expandedTxnId, setExpandedTxnId] = useState(null);
  const currentUserId = String(user?._id || "");

  const fetchLedger = useCallback(async () => {
    if (!tripId) return;
    setError("");
    try {
      const response = await api.get(`/ledger/${tripId}`);
      setLedgerData(response.data || {});
    } catch (err) {
      setError(err?.response?.data?.message || "Failed to load trip ledger");
    } finally {
      setLoading(false);
    }
  }, [tripId]);

  useEffect(() => {
    fetchLedger();
  }, [fetchLedger, refreshTrigger]);

  useEffect(() => {
    if (!socket) return undefined;
    socket.on("budget_updated", fetchLedger);
    return () => {
      socket.off("budget_updated", fetchLedger);
    };
  }, [socket, fetchLedger]);

  const transactions = useMemo(
    () =>
      [...(ledgerData.transactions || [])].sort(
        (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
      ),
    [ledgerData.transactions]
  );

  const budget = Number(ledgerData.totalBudget || 0);
  const spent = Number(ledgerData.totalSpent || 0);
  const burnPercentRaw = budget > 0 ? (spent / budget) * 100 : 0;
  const burnPercent = Math.min(Math.max(burnPercentRaw, 0), 100);
  const overspent = spent > budget && budget > 0;

  const personalizedBalances = useMemo(() => {
    const rawBalances = Array.isArray(ledgerData.personToPersonBalances)
      ? ledgerData.personToPersonBalances
      : [];
    const members = Array.isArray(ledgerData.members) ? ledgerData.members : [];
    if (!currentUserId || rawBalances.length === 0) {
      return { toPay: [], toReceive: [] };
    }
    const getId = (value) => String(value?._id || value || "");

    const mapEdge = (otherId, amount) => ({
      user:
        members.find((m) => String(m._id) === otherId) || {
          _id: otherId,
          username: "Unknown Member",
        },
      amount: Number(Number(amount || 0).toFixed(2)),
    });

    const toPay = rawBalances
      .filter((edge) => getId(edge.from) === currentUserId)
      .map((edge) => mapEdge(getId(edge.to), edge.amount))
      .filter((item) => item.amount > 0.01)
      .sort((a, b) => b.amount - a.amount);

    const toReceive = rawBalances
      .filter((edge) => getId(edge.to) === currentUserId)
      .map((edge) => mapEdge(getId(edge.from), edge.amount))
      .filter((item) => item.amount > 0.01)
      .sort((a, b) => b.amount - a.amount);

    return { toPay, toReceive };
  }, [ledgerData.personToPersonBalances, ledgerData.members, currentUserId]);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-slate-900">Trip Ledger</h2>
          <p className="text-xs text-slate-500">Live expenses &amp; settlement balances</p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-1 text-[10px] font-bold text-teal-700">
          <ShieldCheck className="h-3.5 w-3.5" />
          Hash-chained
        </span>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-3">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-16 animate-pulse rounded-xl bg-slate-100" />
            ))}
          </div>
          <div className="h-24 animate-pulse rounded-xl bg-slate-100" />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                Total Budget
              </p>
              <p className="mt-1 text-base font-bold text-slate-900">
                {formatCurrency(ledgerData.totalBudget)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                Total Spent
              </p>
              <p className="mt-1 text-base font-bold text-slate-900">
                {formatCurrency(ledgerData.totalSpent)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                Remaining
              </p>
              <p
                className={`mt-1 text-base font-bold ${
                  ledgerData.remainingBudget < 0 ? "text-rose-600" : "text-emerald-700"
                }`}
              >
                {formatCurrency(ledgerData.remainingBudget)}
              </p>
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-slate-600">
              <span>Budget burn</span>
              <span className={overspent ? "font-bold text-rose-600" : ""}>
                {burnPercentRaw.toFixed(1)}%
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  overspent
                    ? "bg-rose-500"
                    : burnPercentRaw > 80
                    ? "bg-amber-500"
                    : "bg-teal-600"
                }`}
                style={{ width: `${burnPercent}%` }}
              />
            </div>
            {overspent && (
              <p className="mt-1.5 text-xs font-medium text-rose-600">
                Spending has exceeded the planned trip budget.
              </p>
            )}
          </div>

          <div className="rounded-xl border border-slate-200/80 p-3.5">
            <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wide text-slate-600">
              Your Settlement Summary
            </h3>

            {personalizedBalances.toPay.length === 0 &&
            personalizedBalances.toReceive.length === 0 ? (
              <div className="rounded-xl border border-emerald-100 bg-emerald-50 px-3 py-2.5 text-xs font-semibold text-emerald-700">
                You are all settled up!
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl border border-rose-100 bg-rose-50/70 p-3">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-rose-700">
                    To Pay
                  </p>
                  <ul className="mt-2 space-y-1.5">
                    {personalizedBalances.toPay.length === 0 ? (
                      <li className="text-xs text-rose-600/80">Nothing to pay.</li>
                    ) : (
                      personalizedBalances.toPay.map((item) => (
                        <li
                          key={`pay-${item.user._id}`}
                          className="rounded-lg bg-white px-2.5 py-1.5 text-xs text-slate-700 flex items-center justify-between gap-2"
                        >
                          <span className="truncate font-medium">{item.user.username}</span>
                          <span className="font-bold text-rose-600 shrink-0">
                            {formatCurrency(item.amount)}
                          </span>
                        </li>
                      ))
                    )}
                  </ul>
                </div>

                <div className="rounded-xl border border-emerald-100 bg-emerald-50/70 p-3">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-700">
                    To Receive
                  </p>
                  <ul className="mt-2 space-y-1.5">
                    {personalizedBalances.toReceive.length === 0 ? (
                      <li className="text-xs text-emerald-700/80">Nothing to receive.</li>
                    ) : (
                      personalizedBalances.toReceive.map((item) => (
                        <li
                          key={`receive-${item.user._id}`}
                          className="rounded-lg bg-white px-2.5 py-1.5 text-xs text-slate-700 flex items-center justify-between gap-2"
                        >
                          <span className="truncate font-medium">{item.user.username}</span>
                          <span className="font-bold text-emerald-700 shrink-0">
                            {formatCurrency(item.amount)}
                          </span>
                        </li>
                      ))
                    )}
                  </ul>
                </div>
              </div>
            )}
          </div>

          <div>
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-600">
              Transactions ({transactions.length})
            </h3>
            {transactions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 py-7 text-center">
                <ReceiptText className="mx-auto mb-2 h-5 w-5 text-slate-400" />
                <p className="text-xs font-semibold text-slate-700">No expenses recorded yet</p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Use Add Expense or Scan &amp; Pay to log your first expense.
                </p>
              </div>
            ) : (
              <div className="tripper-scroll max-h-72 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
                {transactions.map((txn) => {
                  const isExpanded = expandedTxnId === txn._id;
                  return (
                    <div key={txn._id} className="p-3 hover:bg-slate-50/70 transition">
                      <button
                        type="button"
                        onClick={() => setExpandedTxnId(isExpanded ? null : txn._id)}
                        className="flex w-full items-center justify-between gap-3 text-left"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 truncate">
                            {txn.merchantName || txn.description || "Expense"}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {txn.paidBy?.username || "Member"} • {formatDate(txn.date)}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-xs font-bold text-slate-900">
                            {formatCurrency(txn.amount)}
                          </span>
                          {isExpanded ? (
                            <ChevronUp className="h-3.5 w-3.5 text-slate-400" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                          )}
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="mt-2.5 space-y-1 rounded-xl bg-slate-50 p-3 text-[11px] text-slate-600">
                          <p>
                            <span className="font-semibold text-slate-700">Description:</span>{" "}
                            {txn.description || "-"}
                          </p>
                          {txn.category && (
                            <p>
                              <span className="font-semibold text-slate-700">Category:</span>{" "}
                              {txn.category}
                            </p>
                          )}
                          {txn.utrReference && (
                            <p>
                              <span className="font-semibold text-slate-700">UTR:</span>{" "}
                              {txn.utrReference}
                            </p>
                          )}
                          <p>
                            <span className="font-semibold text-slate-700">Recorded:</span>{" "}
                            {formatDateTime(txn.date)}
                          </p>
                          {txn.currHash && (
                            <p className="truncate font-mono text-[10px] text-slate-400">
                              hash: {txn.currHash.slice(0, 20)}...
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
};

LedgerPanel.propTypes = {
  tripId: PropTypes.string.isRequired,
  socket: PropTypes.shape({
    on: PropTypes.func,
    off: PropTypes.func,
  }),
  refreshTrigger: PropTypes.number,
};

export default LedgerPanel;
