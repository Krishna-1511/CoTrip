import { useCallback, useEffect, useState } from "react";
import PropTypes from "prop-types";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CalendarClock,
  CheckCircle2,
  IndianRupee,
  MapPin,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import toast from "react-hot-toast";
import api from "../api/axios";
import ConfirmModal from "./ConfirmModal.jsx";
import { moveItem } from "../utils/travelData.js";

const ItineraryPanel = ({ tripId, socket, isTripEnded = false, tripData, currentUserId }) => {
  const [itineraryItems, setItineraryItems] = useState([]);
  const [remainingBudget, setRemainingBudget] = useState(0);
  const [unvisitedCost, setUnvisitedCost] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingItemId, setEditingItemId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [deleteTargetId, setDeleteTargetId] = useState(null);
  const [formData, setFormData] = useState({
    location_name: "",
    estimated_cost: "",
    scheduled_time: "",
    longitude: "",
    latitude: "",
  });

  const primaryAdminId = String(tripData?.admin?._id || tripData?.admin || "");
  const isCurrentUserAdmin =
    String(currentUserId) === primaryAdminId ||
    (Array.isArray(tripData?.admins) &&
      tripData.admins.some((admin) => String(admin?._id || admin) === String(currentUserId)));
  const isTripLocked = tripData?.status === "ended" || isTripEnded;

  const fetchItineraryList = useCallback(async () => {
    if (!tripId) return;
    setError("");
    try {
      const response = await api.get(`/itinerary/${tripId}`);
      setItineraryItems(response.data?.itinerary || []);
      setRemainingBudget(Number(response.data?.remainingBudget || 0));
      setUnvisitedCost(Number(response.data?.unvisitedCost || 0));
    } catch (err) {
      setError(err?.response?.data?.message || "Failed to load itinerary");
    } finally {
      setLoading(false);
    }
  }, [tripId]);

  const handleToggle = async (itemId) => {
    if (isTripLocked) return;
    try {
      await api.patch(`/itinerary/${itemId}/toggle-visited`);
      await fetchItineraryList();
    } catch (err) {
      toast.error(err?.response?.data?.message || "Failed to update stop");
    }
  };

  const resetForm = () => {
    setFormData({
      location_name: "",
      estimated_cost: "",
      scheduled_time: "",
      longitude: "",
      latitude: "",
    });
    setEditingItemId(null);
    setShowAddForm(false);
  };

  const handleEditStart = (item) => {
    setEditingItemId(item._id);
    setShowAddForm(true);
    setFormData({
      location_name: item.location_name || "",
      estimated_cost: String(item.estimated_cost ?? ""),
      scheduled_time: item.scheduled_time
        ? new Date(item.scheduled_time).toISOString().slice(0, 16)
        : "",
      longitude: item.location?.coordinates?.[0] ?? "",
      latitude: item.location?.coordinates?.[1] ?? "",
    });
  };

  const handleMove = async (index, offset) => {
    const reordered = moveItem(itineraryItems, index, offset);
    if (reordered === itineraryItems) return;
    setReordering(true);
    setItineraryItems(reordered);
    try {
      await api.put(`/itinerary/${tripId}/reorder`, {
        ordered_item_ids: reordered.map((item) => item._id),
      });
      await fetchItineraryList();
    } catch (err) {
      toast.error(err?.response?.data?.message || "Failed to reorder stops");
      await fetchItineraryList();
    } finally {
      setReordering(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTargetId) return;
    try {
      await api.delete(`/itinerary/${deleteTargetId}`);
      toast.success("Itinerary stop deleted");
      setDeleteTargetId(null);
      await fetchItineraryList();
    } catch (err) {
      toast.error(err?.response?.data?.message || "Failed to delete stop");
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const scheduledDate = new Date(formData.scheduled_time);
    if (!formData.scheduled_time || Number.isNaN(scheduledDate.getTime())) {
      toast.error("Choose a valid date and time");
      return;
    }
    const payload = {
      location_name: formData.location_name.trim(),
      estimated_cost: Number(formData.estimated_cost || 0),
      scheduled_time: scheduledDate.toISOString(),
    };

    const hasLongitude = formData.longitude !== "";
    const hasLatitude = formData.latitude !== "";
    if (hasLongitude !== hasLatitude) {
      toast.error("Enter both longitude and latitude, or leave both blank");
      return;
    }
    if (hasLongitude && hasLatitude) {
      payload.coordinates = [Number(formData.longitude), Number(formData.latitude)];
    }

    if (!payload.location_name) {
      toast.error("Location is required");
      return;
    }

    setSaving(true);
    try {
      if (editingItemId) {
        await api.put(`/itinerary/${editingItemId}`, payload);
        toast.success("Stop updated");
      } else {
        await api.post(`/itinerary/${tripId}`, payload);
        toast.success("Stop added");
      }
      resetForm();
      await fetchItineraryList();
    } catch (err) {
      toast.error(err?.response?.data?.message || "Failed to save stop");
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    fetchItineraryList();
  }, [fetchItineraryList]);

  useEffect(() => {
    if (!socket) return undefined;
    const refreshData = () => fetchItineraryList();
    socket.on("itinerary_updated", refreshData);
    socket.on("budget_updated", refreshData);
    return () => {
      socket.off("itinerary_updated", refreshData);
      socket.off("budget_updated", refreshData);
    };
  }, [socket, fetchItineraryList]);

  const overBudget = unvisitedCost > remainingBudget;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-slate-900">Itinerary</h2>
          <p className="text-xs text-slate-500">
            {itineraryItems.length} stop{itineraryItems.length === 1 ? "" : "s"} planned
          </p>
        </div>

        {isCurrentUserAdmin && !isTripLocked && (
          <button
            type="button"
            onClick={() => {
              if (showAddForm && !editingItemId) {
                resetForm();
                return;
              }
              setEditingItemId(null);
              setFormData({
                location_name: "",
                estimated_cost: "",
                scheduled_time: "",
                longitude: "",
                latitude: "",
              });
              setShowAddForm(true);
            }}
            className="inline-flex items-center gap-1 rounded-xl bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700 transition"
          >
            {showAddForm && !editingItemId ? (
              <>
                <X className="h-3.5 w-3.5" /> Close
              </>
            ) : (
              <>
                <Plus className="h-3.5 w-3.5" /> Add Stop
              </>
            )}
          </button>
        )}
      </div>

      {/* Budget Strip */}
      <div className="mt-4 grid grid-cols-2 gap-2.5">
        <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            Remaining
          </p>
          <p
            className={`mt-0.5 text-sm font-bold ${
              remainingBudget < 0 ? "text-rose-600" : "text-emerald-700"
            }`}
          >
            ₹{remainingBudget.toLocaleString("en-IN")}
          </p>
        </div>
        <div
          className={`rounded-xl border p-3 ${
            overBudget
              ? "border-rose-200 bg-rose-50"
              : "border-emerald-100 bg-emerald-50/70"
          }`}
        >
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            Upcoming Cost
          </p>
          <p
            className={`mt-0.5 text-sm font-bold ${
              overBudget ? "text-rose-700" : "text-emerald-700"
            }`}
          >
            ₹{unvisitedCost.toLocaleString("en-IN")}
          </p>
        </div>
      </div>

      {isCurrentUserAdmin && !isTripLocked && showAddForm && (
        <form
          onSubmit={handleSubmit}
          className="mt-4 space-y-2.5 rounded-xl border border-teal-100 bg-teal-50/40 p-3.5"
        >
          <input
            type="text"
            value={formData.location_name}
            onChange={(e) => setFormData((prev) => ({ ...prev, location_name: e.target.value }))}
            placeholder="Location name (e.g. Baga Beach)"
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
          />
          <input
            type="number"
            min="0"
            step="0.01"
            value={formData.estimated_cost}
            onChange={(e) => setFormData((prev) => ({ ...prev, estimated_cost: e.target.value }))}
            placeholder="Estimated cost (₹)"
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
          />
          <input
            type="datetime-local"
            value={formData.scheduled_time}
            onChange={(e) => setFormData((prev) => ({ ...prev, scheduled_time: e.target.value }))}
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              min="-180"
              max="180"
              step="any"
              value={formData.longitude}
              onChange={(e) => setFormData((prev) => ({ ...prev, longitude: e.target.value }))}
              aria-label="Longitude"
              placeholder="Longitude (optional)"
              className="min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
            />
            <input
              type="number"
              min="-90"
              max="90"
              step="any"
              value={formData.latitude}
              onChange={(e) => setFormData((prev) => ({ ...prev, latitude: e.target.value }))}
              aria-label="Latitude"
              placeholder="Latitude (optional)"
              className="min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
            />
          </div>
          <p className="text-[10px] text-slate-500">
            Coordinates use longitude, latitude order. Leave both blank if unknown.
          </p>
          <div className="flex items-center gap-2 pt-1">
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-60 transition"
            >
              {saving ? "Saving..." : editingItemId ? "Save Changes" : "Add Stop"}
            </button>
            <button
              type="button"
              onClick={resetForm}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {error && (
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="tripper-scroll mt-4 max-h-[540px] space-y-3 overflow-y-auto pr-1">
        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-20 animate-pulse rounded-xl bg-slate-100" />
            ))}
          </div>
        ) : itineraryItems.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-8 text-center">
            <MapPin className="mx-auto mb-2 h-6 w-6 text-slate-400" />
            <p className="text-xs font-semibold text-slate-700">No stops planned yet</p>
            <p className="mt-1 text-[11px] text-slate-500">
              {isCurrentUserAdmin && !isTripLocked
                ? "Click Add Stop to build your trip timeline."
                : "Trip admins can add stops to this timeline."}
            </p>
          </div>
        ) : (
          itineraryItems.map((item, index) => (
            <div key={item._id || `${item.location_name}-${index}`} className="relative pl-7">
              {index !== itineraryItems.length - 1 && (
                <span className="absolute left-[11px] top-6 h-[calc(100%+8px)] w-px bg-slate-200" />
              )}
              <span
                className={`absolute left-0 top-1.5 flex h-6 w-6 items-center justify-center rounded-full border ${
                  item.isSkipped
                    ? "border-rose-200 bg-rose-50 text-rose-500"
                    : item.visited
                    ? "border-emerald-200 bg-emerald-50 text-emerald-600"
                    : "border-teal-200 bg-teal-50 text-teal-600"
                }`}
              >
                {item.visited ? (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                ) : (
                  <MapPin className="h-3.5 w-3.5" />
                )}
              </span>

              <div
                className={`rounded-xl border p-3 transition ${
                  item.isSkipped
                    ? "border-rose-200 bg-rose-50/50 opacity-70"
                    : item.visited
                    ? "border-slate-200 bg-slate-50 opacity-80"
                    : "border-slate-200/80 bg-white hover:border-teal-200"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <label className="flex items-start gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(item.visited)}
                      onChange={() => handleToggle(item._id)}
                      disabled={isTripLocked || item.isSkipped}
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500 disabled:opacity-50"
                    />
                    <span
                      className={`text-sm font-semibold leading-snug ${
                        item.visited ? "text-slate-500 line-through" : "text-slate-900"
                      }`}
                    >
                      {item.location_name}
                    </span>
                  </label>

                  {isCurrentUserAdmin && !isTripLocked && !item.isSkipped && (
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleMove(index, -1)}
                        disabled={reordering || index === 0}
                        aria-label={`Move ${item.location_name} earlier`}
                        title="Move earlier"
                        className="rounded-lg p-1 text-slate-400 hover:bg-teal-50 hover:text-teal-700 disabled:opacity-30"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMove(index, 1)}
                        disabled={reordering || index === itineraryItems.length - 1}
                        aria-label={`Move ${item.location_name} later`}
                        title="Move later"
                        className="rounded-lg p-1 text-slate-400 hover:bg-teal-50 hover:text-teal-700 disabled:opacity-30"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleEditStart(item)}
                        className="rounded-lg p-1 text-slate-400 hover:bg-amber-50 hover:text-amber-600 transition"
                        title="Edit stop"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTargetId(item._id)}
                        className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition"
                        title="Delete stop"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                  <span className="inline-flex items-center gap-0.5 font-semibold text-slate-700">
                    <IndianRupee className="h-3 w-3 text-teal-600" />
                    {Number(item.estimated_cost ?? 0).toLocaleString("en-IN")}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <CalendarClock className="h-3 w-3 text-slate-400" />
                    {item.scheduled_time
                      ? new Date(item.scheduled_time).toLocaleString("en-IN", {
                          day: "2-digit",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })
                      : "Time not set"}
                  </span>
                  {item.isSkipped && (
                    <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                      Auto-skipped (budget)
                    </span>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      <ConfirmModal
        open={Boolean(deleteTargetId)}
        title="Delete Itinerary Stop"
        message="Remove this stop from the trip timeline? This action cannot be undone."
        confirmLabel="Delete Stop"
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTargetId(null)}
      />
    </section>
  );
};

ItineraryPanel.propTypes = {
  tripId: PropTypes.string.isRequired,
  tripData: PropTypes.shape({
    admin: PropTypes.oneOfType([PropTypes.string, PropTypes.object]),
    admins: PropTypes.arrayOf(PropTypes.oneOfType([PropTypes.string, PropTypes.object])),
    status: PropTypes.string,
  }),
  currentUserId: PropTypes.string,
  isTripEnded: PropTypes.bool,
  socket: PropTypes.shape({
    on: PropTypes.func,
    off: PropTypes.func,
  }),
};

export default ItineraryPanel;
