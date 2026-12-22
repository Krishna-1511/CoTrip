import { useCallback, useEffect, useState } from "react";
import PropTypes from "prop-types";
import {
  Check,
  Clock3,
  MapPin,
  MessageCircle,
  Search,
  ThumbsUp,
  X,
} from "lucide-react";
import toast from "react-hot-toast";
import api from "../api/axios";
import ConfirmModal from "./ConfirmModal.jsx";

const formatTimestamp = (value) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleString();
};

const PlacesDiscoveryPanel = ({
  tripId,
  tripData,
  currentUserId,
  socket,
  isTripEnded = false,
}) => {
  const [query, setQuery] = useState("");
  const [searchedQuery, setSearchedQuery] = useState("");
  const [places, setPlaces] = useState([]);
  const [hints, setHints] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(true);
  const [suggestionError, setSuggestionError] = useState("");
  const [customOpen, setCustomOpen] = useState(false);
  const [customStop, setCustomStop] = useState({
    location_name: "",
    address: "",
    estimated_cost: "",
  });
  const [commentDrafts, setCommentDrafts] = useState({});
  const [approvalId, setApprovalId] = useState(null);
  const [approvalData, setApprovalData] = useState({
    scheduled_time: "",
    estimated_cost: "",
  });
  const [confirmation, setConfirmation] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const cleanQuery = query.trim();
    if (cleanQuery.length < 2) { setHints([]); return undefined; }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const response = await api.get(`/trips/${tripId}/places`, { params: { q: cleanQuery } });
        if (!cancelled) setHints(Array.isArray(response.data?.places) ? response.data.places.slice(0, 5) : []);
      } catch { if (!cancelled) setHints([]); }
    }, 350);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [query, tripId]);

  const primaryAdminId = String(tripData?.admin?._id || tripData?.admin || "");
  const isCurrentUserAdmin =
    currentUserId === primaryAdminId ||
    (Array.isArray(tripData?.admins) &&
      tripData.admins.some((admin) => String(admin?._id || admin) === currentUserId));

  const fetchSuggestions = useCallback(async () => {
    if (!tripId) return;
    setSuggestionError("");
    try {
      const response = await api.get(`/itinerary/${tripId}/suggestions`);
      setSuggestions(Array.isArray(response.data) ? response.data : []);
    } catch (error) {
      setSuggestionError(
        error?.response?.data?.message || "Stop suggestions could not be loaded."
      );
    } finally {
      setLoadingSuggestions(false);
    }
  }, [tripId]);

  useEffect(() => {
    fetchSuggestions();
  }, [fetchSuggestions]);

  useEffect(() => {
    if (!socket) return undefined;
    socket.on("stop_suggestions_updated", fetchSuggestions);
    return () => socket.off("stop_suggestions_updated", fetchSuggestions);
  }, [socket, fetchSuggestions]);

  const handleSearch = async (event) => {
    event.preventDefault();
    const cleanQuery = query.trim();
    if (cleanQuery.length < 2) {
      setSearchError("Enter at least 2 characters to search.");
      return;
    }

    setSearching(true);
    setSearchError("");
    setSearchedQuery(cleanQuery);
    try {
      const response = await api.get(`/trips/${tripId}/places`, {
        params: { q: cleanQuery },
      });
      setPlaces(Array.isArray(response.data?.places) ? response.data.places : []);
    } catch (error) {
      setPlaces([]);
      setSearchError(
        error?.response?.data?.message ||
          "Place search is temporarily unavailable. Try again later."
      );
    } finally {
      setSearching(false);
    }
  };

  const saveSuggestion = async (payload) => {
    if (isTripEnded) return;
    setSaving(true);
    try {
      await api.post(`/itinerary/${tripId}/suggestions`, payload);
      toast.success("Stop suggestion shared with your crew");
      await fetchSuggestions();
    } catch (error) {
      toast.error(error?.response?.data?.message || "Could not share this stop");
    } finally {
      setSaving(false);
    }
  };

  const suggestPlace = (place) => {
    const locationName = place.name || place.address;
    if (!locationName) return;
    saveSuggestion({
      location_name: locationName,
      coordinates: place.coordinates || null,
      address: place.address || null,
    });
  };

  const submitCustomSuggestion = async (event) => {
    event.preventDefault();
    const cleanName = customStop.location_name.trim();
    if (!cleanName) {
      toast.error("Add a name for your suggested stop");
      return;
    }
    await saveSuggestion({
      location_name: cleanName,
      address: customStop.address.trim() || null,
      estimated_cost:
        customStop.estimated_cost === "" ? null : Number(customStop.estimated_cost),
    });
    setCustomStop({ location_name: "", address: "", estimated_cost: "" });
    setCustomOpen(false);
  };

  const toggleVote = async (suggestionId) => {
    try {
      await api.post(`/itinerary/suggestions/${suggestionId}/vote`);
      await fetchSuggestions();
    } catch (error) {
      toast.error(error?.response?.data?.message || "Could not update your vote");
    }
  };

  const submitComment = async (event, suggestionId) => {
    event.preventDefault();
    const text = (commentDrafts[suggestionId] || "").trim();
    if (!text) return;
    try {
      await api.post(`/itinerary/suggestions/${suggestionId}/comments`, { text });
      setCommentDrafts((previous) => ({ ...previous, [suggestionId]: "" }));
      await fetchSuggestions();
    } catch (error) {
      toast.error(error?.response?.data?.message || "Could not add comment");
    }
  };

  const startApproval = (suggestion) => {
    setApprovalId(suggestion._id);
    setApprovalData({
      scheduled_time: suggestion.scheduled_time
        ? new Date(suggestion.scheduled_time).toISOString().slice(0, 16)
        : "",
      estimated_cost:
        suggestion.estimated_cost === null || suggestion.estimated_cost === undefined
          ? ""
          : String(suggestion.estimated_cost),
    });
  };

  const requestApprovalConfirmation = (event, suggestion) => {
    event.preventDefault();
    if (!approvalData.scheduled_time || approvalData.estimated_cost === "") {
      toast.error("Choose an itinerary time and enter an estimated cost before approval");
      return;
    }
    setConfirmation({
      type: "approve",
      suggestion,
      scheduledTime: new Date(approvalData.scheduled_time).toISOString(),
      estimatedCost: Number(approvalData.estimated_cost),
    });
  };

  const confirmAction = async () => {
    if (!confirmation) return;
    setSaving(true);
    try {
      const { suggestion } = confirmation;
      if (confirmation.type === "approve") {
        await api.post(`/itinerary/suggestions/${suggestion._id}/approve`, {
          scheduled_time: confirmation.scheduledTime,
          estimated_cost: confirmation.estimatedCost,
        });
        toast.success("Suggestion approved and added to the itinerary");
      } else {
        await api.post(`/itinerary/suggestions/${suggestion._id}/reject`);
        toast.success("Suggestion declined");
      }
      setConfirmation(null);
      setApprovalId(null);
      await fetchSuggestions();
    } catch (error) {
      toast.error(error?.response?.data?.message || "Could not process this suggestion");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Search className="h-4 w-4 text-teal-700" />
            <h2 className="text-base font-bold text-slate-900">Explore &amp; suggest stops</h2>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Search places, then let your crew discuss and vote before an admin adds one.
          </p>
        </div>
        {!isTripEnded && (
          <button
            type="button"
            onClick={() => setCustomOpen((open) => !open)}
            className="shrink-0 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {customOpen ? "Close" : "Suggest custom"}
          </button>
        )}
      </div>

      <form onSubmit={handleSearch} className="mt-4 flex gap-2">
        <label className="sr-only" htmlFor={`place-search-${tripId}`}>
          Search places
        </label>
        <input
          id={`place-search-${tripId}`}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="e.g. cafe near Manali"
          maxLength={120}
          className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm focus:border-teal-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20"
        />
        <button
          type="submit"
          disabled={searching}
          className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
        >
          <Search className="h-3.5 w-3.5" />
          {searching ? "Searching..." : "Search"}
        </button>
      </form>

      {hints.length > 0 && query.trim().length >= 2 && (
        <ul className="mt-2 max-h-40 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg" aria-label="Location suggestions">
          {hints.map((place, index) => <li key={`${place.name || place.address}-${index}`}><button type="button" onClick={() => { setQuery(place.name || place.address || ""); setHints([]); }} className="flex min-h-10 w-full items-center gap-2 px-3 py-2 text-left text-xs hover:bg-teal-50"><MapPin className="h-3.5 w-3.5 shrink-0 text-teal-700" /><span className="truncate font-semibold text-slate-800">{place.name || place.address}</span>{place.address && <span className="truncate text-slate-500">{place.address}</span>}</button></li>)}
        </ul>
      )}

      {searchError && (
        <p className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700" role="alert">
          {searchError}
        </p>
      )}

      {customOpen && !isTripEnded && (
        <form
          onSubmit={submitCustomSuggestion}
          className="mt-3 space-y-2 rounded-xl border border-teal-100 bg-teal-50/50 p-3"
        >
          <p className="text-xs font-semibold text-slate-700">
            Custom suggestion · details supplied by you
          </p>
          <label className="sr-only" htmlFor={`custom-name-${tripId}`}>
            Stop name
          </label>
          <input
            id={`custom-name-${tripId}`}
            value={customStop.location_name}
            onChange={(event) =>
              setCustomStop((previous) => ({
                ...previous,
                location_name: event.target.value,
              }))
            }
            maxLength={150}
            placeholder="Stop name"
            required
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
          />
          <label className="sr-only" htmlFor={`custom-address-${tripId}`}>
            Address or location details
          </label>
          <input
            id={`custom-address-${tripId}`}
            value={customStop.address}
            onChange={(event) =>
              setCustomStop((previous) => ({ ...previous, address: event.target.value }))
            }
            maxLength={500}
            placeholder="Address or location details (optional)"
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
          />
          <label className="sr-only" htmlFor={`custom-cost-${tripId}`}>
            Member-provided estimated cost
          </label>
          <input
            id={`custom-cost-${tripId}`}
            type="number"
            min="0"
            step="0.01"
            value={customStop.estimated_cost}
            onChange={(event) =>
              setCustomStop((previous) => ({
                ...previous,
                estimated_cost: event.target.value,
              }))
            }
            placeholder="Cost estimate (optional)"
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
          />
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-teal-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-60"
          >
            {saving ? "Sharing..." : "Share suggestion"}
          </button>
        </form>
      )}

      {places.length > 0 && (
        <div className="tripper-scroll mt-3 max-h-[340px] space-y-2 overflow-y-auto pr-1">
          {places.map((place, index) => {
            const title = place.name || place.address;
            if (!title) return null;
            const [longitude, latitude] = place.coordinates || [];
            return (
              <article
                key={`${place.sourceUrl || title}-${index}`}
                className="max-h-40 overflow-y-auto rounded-xl border border-slate-200 p-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">
                      Address: {place.address || "Not provided by this source"}
                    </p>
                  </div>
                  {!isTripEnded && (
                    <button
                      type="button"
                      onClick={() => suggestPlace(place)}
                      disabled={saving}
                      className="shrink-0 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1.5 text-[11px] font-semibold text-teal-800 hover:bg-teal-100 disabled:opacity-50"
                    >
                      Suggest
                    </button>
                  )}
                </div>
                <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-slate-500">
                  {Array.isArray(place.coordinates) && place.coordinates.length === 2 && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3 w-3" />
                      {Number.isFinite(latitude) && Number.isFinite(longitude)
                        ? `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`
                        : "Location unavailable"}
                    </span>
                  )}
                  {(!Array.isArray(place.coordinates) || place.coordinates.length !== 2) && (
                    <span>Location: Not provided by this source</span>
                  )}
                  <span>Hours: {place.openingHours || "Not provided by this source"}</span>
                  {place.phone ? (
                    <a href={`tel:${place.phone}`}>Phone: {place.phone}</a>
                  ) : (
                    <span>Phone: Not provided by this source</span>
                  )}
                  <span>
                    Estimated cost:{" "}
                    {place.estimatedCost !== undefined && place.estimatedCost !== null
                      ? `₹${place.estimatedCost}`
                      : "Not provided by this source"}
                  </span>
                  <span>
                    Rating:{" "}
                    {place.rating !== undefined && place.rating !== null
                      ? place.rating
                      : "Not provided by this source"}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
                  <span>
                    Source:{" "}
                    {place.sourceUrl ? (
                      <a
                        href={place.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="font-semibold text-teal-700 underline"
                      >
                        {place.source || "OpenStreetMap"}
                      </a>
                    ) : (
                      place.source || "Source unavailable"
                    )}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock3 className="h-3 w-3" />
                    Checked {formatTimestamp(place.checkedAt) || "time unavailable"}
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      )}
      {!searching && searchedQuery && places.length === 0 && !searchError && (
        <p className="mt-3 rounded-xl bg-slate-50 px-3 py-3 text-xs text-slate-500">
          No places were returned for “{searchedQuery}”. Try a more specific name and city.
        </p>
      )}

      <div className="mt-5 border-t border-slate-100 pt-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">Crew suggestions</h3>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
            {suggestions.filter((suggestion) => suggestion.status === "pending").length} awaiting review
          </span>
        </div>
        {suggestionError && (
          <p className="mt-2 text-xs text-rose-700" role="alert">
            {suggestionError}
          </p>
        )}
        {loadingSuggestions ? (
          <div className="mt-3 h-16 animate-pulse rounded-xl bg-slate-100" />
        ) : suggestions.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-slate-200 px-3 py-4 text-center text-xs text-slate-500">
            No suggestions yet. Search for a place or add a custom idea.
          </p>
        ) : (
          <div className="mt-3 space-y-3">
            {suggestions.map((suggestion) => {
              const isPending = suggestion.status === "pending";
              const hasVoted = suggestion.votes?.some(
                (voterId) => String(voterId) === currentUserId
              );
              return (
                <article
                  key={suggestion._id}
                  className="rounded-xl border border-slate-200 p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h4 className="text-sm font-semibold text-slate-900">
                        {suggestion.location_name}
                      </h4>
                      {suggestion.address && (
                        <p className="mt-1 text-xs text-slate-600">{suggestion.address}</p>
                      )}
                      <p className="mt-1 text-[10px] text-slate-500">
                        Suggested by {suggestion.suggestedByName || "Trip member"} · Member-provided
                        details
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-semibold ${
                        isPending
                          ? "bg-amber-50 text-amber-800"
                          : suggestion.status === "approved"
                          ? "bg-emerald-50 text-emerald-800"
                          : suggestion.status === "rejected"
                          ? "bg-rose-50 text-rose-700"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {suggestion.status}
                    </span>
                  </div>

                  {suggestion.estimated_cost !== null &&
                    suggestion.estimated_cost !== undefined && (
                      <p className="mt-2 text-xs text-slate-600">
                        Member estimate: ₹{Number(suggestion.estimated_cost).toLocaleString("en-IN")}
                      </p>
                    )}

                  {isPending && (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {!isTripEnded && (
                        <button
                          type="button"
                          onClick={() => toggleVote(suggestion._id)}
                          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${
                            hasVoted
                              ? "bg-teal-100 text-teal-800"
                              : "border border-slate-200 text-slate-700 hover:bg-slate-50"
                          }`}
                        >
                          <ThumbsUp className="h-3.5 w-3.5" />
                          {suggestion.votes?.length || 0} votes{hasVoted ? " · Voted" : ""}
                        </button>
                      )}
                      {!isTripEnded && isCurrentUserAdmin && (
                        <>
                          <button
                            type="button"
                            onClick={() => startApproval(suggestion)}
                            className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-teal-800"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Add to itinerary
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmation({ type: "reject", suggestion })}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                          >
                            <X className="h-3.5 w-3.5" />
                            Decline
                          </button>
                        </>
                      )}
                    </div>
                  )}

                  {isPending && approvalId === suggestion._id && isCurrentUserAdmin && (
                    <form
                      onSubmit={(event) => requestApprovalConfirmation(event, suggestion)}
                      className="mt-3 space-y-2 rounded-lg bg-slate-50 p-3"
                    >
                      <p className="text-[11px] font-semibold text-slate-700">
                        Choose the itinerary time and budget estimate before adding this stop.
                      </p>
                      <label className="block text-[10px] font-medium text-slate-600">
                        Scheduled time
                        <input
                          type="datetime-local"
                          value={approvalData.scheduled_time}
                          onChange={(event) =>
                            setApprovalData((previous) => ({
                              ...previous,
                              scheduled_time: event.target.value,
                            }))
                          }
                          required
                          className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
                        />
                      </label>
                      <label className="block text-[10px] font-medium text-slate-600">
                        Estimated cost (₹)
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={approvalData.estimated_cost}
                          onChange={(event) =>
                            setApprovalData((previous) => ({
                              ...previous,
                              estimated_cost: event.target.value,
                            }))
                          }
                          required
                          className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
                        />
                      </label>
                      <div className="flex gap-2">
                        <button
                          type="submit"
                          className="rounded-lg bg-teal-700 px-3 py-1.5 text-[11px] font-semibold text-white"
                        >
                          Review &amp; confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setApprovalId(null)}
                          className="rounded-lg border border-slate-200 px-3 py-1.5 text-[11px] font-semibold text-slate-600"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}

                  <div className="mt-3 border-t border-slate-100 pt-2.5">
                    <p className="flex items-center gap-1 text-[11px] font-semibold text-slate-700">
                      <MessageCircle className="h-3.5 w-3.5" />
                      Discussion ({suggestion.comments?.length || 0})
                    </p>
                    {suggestion.comments?.length > 0 && (
                      <ul className="mt-2 space-y-2">
                        {suggestion.comments.map((comment, index) => (
                          <li
                            key={`${comment.userId}-${comment.createdAt}-${index}`}
                            className="rounded-lg bg-slate-50 px-2.5 py-2 text-xs"
                          >
                            <span className="font-semibold text-slate-700">
                              {comment.username || "Trip member"}
                            </span>
                            <span className="ml-1 text-slate-600">{comment.text}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    {isPending && !isTripEnded && (
                      <form
                        onSubmit={(event) => submitComment(event, suggestion._id)}
                        className="mt-2 flex gap-2"
                      >
                        <label className="sr-only" htmlFor={`comment-${suggestion._id}`}>
                          Add a comment
                        </label>
                        <input
                          id={`comment-${suggestion._id}`}
                          value={commentDrafts[suggestion._id] || ""}
                          onChange={(event) =>
                            setCommentDrafts((previous) => ({
                              ...previous,
                              [suggestion._id]: event.target.value,
                            }))
                          }
                          maxLength={1000}
                          placeholder="Discuss this suggestion..."
                          className="min-w-0 flex-1 rounded-lg border border-slate-200 px-2.5 py-2 text-xs"
                        />
                        <button
                          type="submit"
                          disabled={!(commentDrafts[suggestion._id] || "").trim()}
                          className="rounded-lg border border-slate-200 px-2.5 text-[11px] font-semibold text-teal-800 disabled:opacity-40"
                        >
                          Send
                        </button>
                      </form>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
        {!isCurrentUserAdmin && !isTripEnded && (
          <p className="mt-3 text-[10px] text-slate-500">
            Trip admins review suggestions. A suggestion changes the itinerary only after an admin
            confirms its schedule and estimated cost.
          </p>
        )}
      </div>

      <ConfirmModal
        open={Boolean(confirmation)}
        title={confirmation?.type === "approve" ? "Add stop to itinerary?" : "Decline suggestion?"}
        message={
          confirmation?.type === "approve"
            ? `Add “${confirmation.suggestion.location_name}” to the agreed itinerary for ${formatTimestamp(confirmation.scheduledTime)} with an estimated cost of ₹${confirmation.estimatedCost.toLocaleString("en-IN")}?`
            : `Decline “${confirmation?.suggestion.location_name}”? It will remain visible to the crew with a declined status.`
        }
        confirmLabel={confirmation?.type === "approve" ? "Confirm & add" : "Decline"}
        variant={confirmation?.type === "approve" ? "primary" : "danger"}
        loading={saving}
        onConfirm={confirmAction}
        onCancel={() => !saving && setConfirmation(null)}
      />
    </section>
  );
};

PlacesDiscoveryPanel.propTypes = {
  tripId: PropTypes.string.isRequired,
  tripData: PropTypes.shape({
    admin: PropTypes.oneOfType([PropTypes.string, PropTypes.object]),
    admins: PropTypes.arrayOf(PropTypes.oneOfType([PropTypes.string, PropTypes.object])),
  }),
  currentUserId: PropTypes.string.isRequired,
  socket: PropTypes.shape({
    on: PropTypes.func,
    off: PropTypes.func,
  }),
  isTripEnded: PropTypes.bool,
};

export default PlacesDiscoveryPanel;
