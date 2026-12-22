import { useState } from "react";
import PropTypes from "prop-types";
import { Crown, Lock, Shield, UserMinus, Wallet } from "lucide-react";
import toast from "react-hot-toast";
import api from "../api/axios";
import ConfirmModal from "./ConfirmModal.jsx";

const MembersPanel = ({ tripData, currentUserId, onMembersChanged }) => {
  const [showBudgetInput, setShowBudgetInput] = useState(false);
  const [budgetDraft, setBudgetDraft] = useState("");
  const [updatingBudget, setUpdatingBudget] = useState(false);
  const [endModalOpen, setEndModalOpen] = useState(false);
  const [endingTrip, setEndingTrip] = useState(false);
  const [kickTarget, setKickTarget] = useState(null);

  const members = Array.isArray(tripData?.members) ? tripData.members : [];
  const adminsFromArray = Array.isArray(tripData?.admins) ? tripData.admins : [];
  const admins = adminsFromArray.length
    ? adminsFromArray
    : tripData?.admin
    ? [tripData.admin]
    : [];

  const getUserId = (userLike) => {
    if (!userLike) return "";
    if (typeof userLike === "string") return userLike;
    return String(userLike?._id || "");
  };

  const primaryAdminId = getUserId(tripData?.admin);
  const isAdmin = (userId) =>
    getUserId(userId) === primaryAdminId ||
    admins.some((admin) => getUserId(admin) === getUserId(userId));

  const tripId = tripData?._id || tripData?.id;
  const isCurrentUserAdmin = isAdmin(currentUserId);
  const isTripEnded = tripData?.status === "ended";

  const refresh = async () => {
    if (onMembersChanged) await onMembersChanged({ suppressRedirect: true });
  };

  const handlePromote = async (memberId) => {
    try {
      await api.put(`/trips/${tripId}/promote/${memberId}`);
      toast.success("Member promoted to admin");
      await refresh();
    } catch (error) {
      toast.error(error?.response?.data?.message || "Failed to promote member");
    }
  };

  const handleDemote = async (memberId) => {
    try {
      await api.put(`/trips/${tripId}/demote/${memberId}`);
      toast.success("Admin privileges removed");
      await refresh();
    } catch (error) {
      toast.error(error?.response?.data?.message || "Failed to demote admin");
    }
  };

  const confirmKick = async () => {
    if (!kickTarget) return;
    try {
      await api.delete(`/trips/${tripId}/kick/${getUserId(kickTarget)}`);
      toast.success(`${kickTarget.username || "Member"} removed from trip`);
      setKickTarget(null);
      await refresh();
    } catch (error) {
      toast.error(error?.response?.data?.message || "Failed to remove member");
    }
  };

  const handleBudgetSubmit = async (e) => {
    e.preventDefault();
    const newBudget = Number(budgetDraft);
    if (!Number.isFinite(newBudget) || newBudget < 0) {
      toast.error("Enter a valid non-negative budget");
      return;
    }
    setUpdatingBudget(true);
    try {
      await api.put(`/trips/${tripId}/budget`, { newBudget });
      toast.success("Trip budget updated");
      setShowBudgetInput(false);
      setBudgetDraft("");
      await refresh();
    } catch (error) {
      toast.error(error?.response?.data?.message || "Failed to update budget");
    } finally {
      setUpdatingBudget(false);
    }
  };

  const confirmEndTrip = async () => {
    setEndingTrip(true);
    try {
      await api.put(`/trips/${tripId}/end`);
      toast.success("Trip completed and locked");
      setEndModalOpen(false);
      await refresh();
    } catch (error) {
      toast.error(error?.response?.data?.message || "Failed to end trip");
    } finally {
      setEndingTrip(false);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-slate-900">Crew Members</h2>
          <p className="text-xs text-slate-500">
            {members.length} member{members.length === 1 ? "" : "s"} in this trip
          </p>
        </div>
      </div>

      {isCurrentUserAdmin && !isTripEnded && (
        <div className="mt-4 space-y-2.5 rounded-xl border border-[#e6d6ad] bg-[#fffaf0] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold text-[#71551e]">Admin Controls</p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setBudgetDraft(String(tripData?.total_budget ?? 0));
                  setShowBudgetInput((prev) => !prev);
                }}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[#8b6a28] px-3 py-1.5 text-sm font-semibold text-white transition hover:bg-[#72551f]"
              >
                <Wallet className="h-3.5 w-3.5" />
                Update Budget
              </button>
              <button
                type="button"
                onClick={() => setEndModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 transition"
              >
                <Lock className="h-3.5 w-3.5" />
                Complete Trip
              </button>
            </div>
          </div>

          {showBudgetInput && (
            <form onSubmit={handleBudgetSubmit} className="flex items-center gap-2 pt-1">
              <input
                type="number"
                min="0"
                step="1"
                value={budgetDraft}
                onChange={(e) => setBudgetDraft(e.target.value)}
                placeholder="New budget (₹)"
                className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-[#8b6a28] focus:outline-none focus:ring-2 focus:ring-[#8b6a28]/20"
              />
              <button
                type="submit"
                disabled={updatingBudget}
                className="rounded-xl bg-[#8b6a28] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#72551f] disabled:opacity-60"
              >
                {updatingBudget ? "Saving..." : "Save"}
              </button>
              <button
                type="button"
                onClick={() => setShowBudgetInput(false)}
                className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition"
              >
                Cancel
              </button>
            </form>
          )}
        </div>
      )}

      <div className="mt-4 space-y-2">
        {members.length === 0 ? (
          <p className="text-xs text-slate-500">No members found.</p>
        ) : (
          members.map((member) => {
            const memberId = getUserId(member);
            const isSelf = memberId === getUserId(currentUserId);
            const isPrimary = memberId === primaryAdminId;
            const memberIsAdmin = isAdmin(member);
            const initial = (member?.username || "?").trim().charAt(0).toUpperCase();

            return (
              <div
                key={memberId}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/50 px-3 py-2.5"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#f7edcf] text-xs font-bold text-[#71551e]">
                    {member?.profilePic ? (
                      <img
                        src={member.profilePic}
                        alt={member.username}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span>{initial}</span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="truncate text-xs font-semibold text-slate-900">
                        {member?.username || "Unknown user"}
                      </p>
                      {isSelf && (
                        <span className="text-[10px] font-medium text-slate-400">(You)</span>
                      )}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1">
                      {isPrimary ? (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                          <Crown className="h-2.5 w-2.5" /> Creator
                        </span>
                      ) : memberIsAdmin ? (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-[#f7edcf] px-1.5 py-0.5 text-[10px] font-bold text-[#71551e]">
                          <Shield className="h-2.5 w-2.5" /> Admin
                        </span>
                      ) : (
                        <span className="text-[10px] font-medium text-slate-400">Member</span>
                      )}
                    </div>
                  </div>
                </div>

                {isCurrentUserAdmin && !isTripEnded && !isSelf && !isPrimary && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    {!memberIsAdmin ? (
                      <button
                        type="button"
                        onClick={() => handlePromote(memberId)}
                        className="rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100 transition"
                      >
                        Promote
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleDemote(memberId)}
                        className="rounded-lg bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-700 hover:bg-amber-100 transition"
                      >
                        Demote
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setKickTarget(member)}
                      title="Remove member"
                      className="rounded-lg bg-rose-50 p-1.5 text-rose-600 hover:bg-rose-100 transition"
                    >
                      <UserMinus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <ConfirmModal
        open={endModalOpen}
        title="Complete & Lock Trip?"
        message="This is an explicit, permanent action. It locks the trip ledger, itinerary, member roles, and new expenses. Members will then be able to view and download the completed-trip receipt."
        confirmLabel="Complete Trip"
        loading={endingTrip}
        onConfirm={confirmEndTrip}
        onCancel={() => setEndModalOpen(false)}
      />

      <ConfirmModal
        open={Boolean(kickTarget)}
        title="Remove Member"
        message={`Remove ${kickTarget?.username || "this user"} from the trip room?`}
        confirmLabel="Remove"
        onConfirm={confirmKick}
        onCancel={() => setKickTarget(null)}
      />
    </section>
  );
};

MembersPanel.propTypes = {
  tripData: PropTypes.object,
  currentUserId: PropTypes.string,
  onMembersChanged: PropTypes.func,
};

export default MembersPanel;
