import { useCallback, useEffect, useState } from "react";
import PropTypes from "prop-types";
import { BusFront, CarFront, ExternalLink, Ticket, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import api from "../api/axios";
import ConfirmModal from "./ConfirmModal.jsx";
import { bookingLinks } from "../utils/bookingLinks.js";

const INITIAL_FORM = {
  transport_type: "train",
  provider: "IRCTC",
  reference: "",
  departure_time: "",
  pickup_point: "",
  cancellation_deadline: "",
};

const ICONS = {
  train: Ticket,
  bus: BusFront,
  cab: CarFront,
};

const localToIso = (value) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

const TransportBookingPanel = ({ tripId, currentUserId, isTripEnded = false }) => {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [bookingToDelete, setBookingToDelete] = useState(null);
  const [form, setForm] = useState(INITIAL_FORM);

  const loadBookings = useCallback(async () => {
    try {
      setError("");
      const response = await api.get(`/trips/${tripId}/bookings`);
      setBookings(Array.isArray(response.data) ? response.data : []);
    } catch (requestError) {
      setError(requestError?.response?.data?.message || "Booking details could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [tripId]);

  useEffect(() => {
    loadBookings();
  }, [loadBookings]);

  const handleTransportTypeChange = (transportType) => {
    const defaultProvider = bookingLinks.find((link) => link.type === transportType)?.provider || "";
    setForm((previous) => ({
      ...previous,
      transport_type: transportType,
      provider: defaultProvider,
    }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const provider = form.provider.trim();
    if (!provider) {
      toast.error("Enter the booking provider");
      return;
    }
    setSaving(true);
    try {
      await api.post(`/trips/${tripId}/bookings`, {
        ...form,
        provider,
        reference: form.reference.trim() || null,
        departure_time: localToIso(form.departure_time),
        pickup_point: form.pickup_point.trim() || null,
        cancellation_deadline: localToIso(form.cancellation_deadline),
      });
      setForm({ ...INITIAL_FORM, provider: bookingLinks[0].provider });
      toast.success("Booking details saved");
      await loadBookings();
    } catch (requestError) {
      toast.error(requestError?.response?.data?.message || "Booking details could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  const removeBooking = async () => {
    if (!bookingToDelete) return;
    setDeleting(true);
    try {
      await api.delete(`/trips/${tripId}/bookings/${bookingToDelete._id}`);
      toast.success("Booking details removed");
      setBookingToDelete(null);
      await loadBookings();
    } catch (requestError) {
      toast.error(requestError?.response?.data?.message || "Booking details could not be removed.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start gap-2">
        <Ticket className="mt-0.5 h-4 w-4 text-teal-700" />
        <div>
          <h2 className="text-base font-bold text-slate-900">Transport &amp; bookings</h2>
          <p className="mt-1 text-xs text-slate-500">
            Compare and book on the provider&apos;s website. Tripper never books or collects payment.
          </p>
        </div>
      </div>

      <div className="mt-4 grid gap-2 sm:grid-cols-3">
        {bookingLinks.map((link) => {
          const Icon = ICONS[link.type];
          return (
            <div key={link.type} className="rounded-xl border border-slate-200 p-3">
              <p className="text-xs font-semibold capitalize text-slate-800">{link.type}</p>
              {link.url ? (
                <a
                  href={link.url}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-teal-700 underline"
                >
                  <Icon className="h-3.5 w-3.5" />
                  {link.provider}
                  <ExternalLink className="h-3 w-3" />
                </a>
              ) : (
                <p className="mt-2 text-[11px] text-rose-700" role="alert">{link.error}</p>
              )}
            </div>
          );
        })}
      </div>

      {!isTripEnded && (
        <form onSubmit={handleSubmit} className="mt-4 space-y-3 rounded-xl bg-slate-50 p-3">
          <p className="text-xs font-semibold text-slate-700">Save a booking or travel plan</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="text-[11px] font-medium text-slate-600">
              Transport
              <select
                value={form.transport_type}
                onChange={(event) => handleTransportTypeChange(event.target.value)}
                className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
              >
                <option value="train">Train</option>
                <option value="bus">Bus</option>
                <option value="cab">Cab</option>
              </select>
            </label>
            <label className="text-[11px] font-medium text-slate-600">
              Provider
              <input
                value={form.provider}
                onChange={(event) => setForm((previous) => ({ ...previous, provider: event.target.value }))}
                required
                maxLength={100}
                className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
              />
            </label>
            <label className="text-[11px] font-medium text-slate-600">
              Reference (optional)
              <input
                value={form.reference}
                onChange={(event) => setForm((previous) => ({ ...previous, reference: event.target.value }))}
                maxLength={120}
                className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
              />
            </label>
            <label className="text-[11px] font-medium text-slate-600">
              Departure time
              <input
                type="datetime-local"
                value={form.departure_time}
                onChange={(event) => setForm((previous) => ({ ...previous, departure_time: event.target.value }))}
                className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
              />
            </label>
            <label className="text-[11px] font-medium text-slate-600">
              Pickup point
              <input
                value={form.pickup_point}
                onChange={(event) => setForm((previous) => ({ ...previous, pickup_point: event.target.value }))}
                maxLength={300}
                className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
              />
            </label>
            <label className="text-[11px] font-medium text-slate-600">
              Cancellation deadline
              <input
                type="datetime-local"
                value={form.cancellation_deadline}
                onChange={(event) => setForm((previous) => ({ ...previous, cancellation_deadline: event.target.value }))}
                className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
              />
            </label>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-teal-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-60"
          >
            {saving ? "Saving..." : "Save booking details"}
          </button>
        </form>
      )}

      <div className="mt-4 border-t border-slate-100 pt-3">
        <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600">Saved details</h3>
        {error && <p className="mt-2 text-xs text-rose-700" role="alert">{error}</p>}
        {loading ? (
          <div className="mt-3 h-14 animate-pulse rounded-lg bg-slate-100" />
        ) : bookings.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">No booking details have been shared.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {bookings.map((booking) => (
              <li key={booking._id} className="flex items-start justify-between gap-2 rounded-lg border border-slate-100 p-2.5">
                <div className="min-w-0 text-xs">
                  <p className="font-semibold capitalize text-slate-800">
                    {booking.transport_type} · {booking.provider}
                  </p>
                  {booking.reference && <p className="mt-1 break-all text-slate-600">Reference: {booking.reference}</p>}
                  {booking.departure_time && <p className="mt-1 text-slate-600">Departs: {new Date(booking.departure_time).toLocaleString()}</p>}
                  {booking.pickup_point && <p className="mt-1 text-slate-600">Pickup: {booking.pickup_point}</p>}
                  {booking.cancellation_deadline && <p className="mt-1 text-slate-600">Cancel by: {new Date(booking.cancellation_deadline).toLocaleString()}</p>}
                  <p className="mt-1 text-[10px] text-slate-400">
                    Saved by {booking.createdBy === currentUserId ? "you" : booking.createdByName || "trip member"}
                  </p>
                </div>
                {booking.createdBy === currentUserId && !isTripEnded && (
                  <button
                    type="button"
                    onClick={() => setBookingToDelete(booking)}
                    aria-label={`Delete ${booking.provider} booking details`}
                    className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      <ConfirmModal
        open={Boolean(bookingToDelete)}
        title="Remove booking details?"
        message="This only removes the saved trip details. It does not cancel or change the booking with the external provider."
        confirmLabel="Remove details"
        loading={deleting}
        onConfirm={removeBooking}
        onCancel={() => !deleting && setBookingToDelete(null)}
      />
    </section>
  );
};

TransportBookingPanel.propTypes = {
  tripId: PropTypes.string.isRequired,
  currentUserId: PropTypes.string.isRequired,
  isTripEnded: PropTypes.bool,
};

export default TransportBookingPanel;
