import { useCallback, useEffect, useState } from "react";
import PropTypes from "prop-types";
import { Bot, Sparkles } from "lucide-react";
import api from "../api/axios";

const TripPlanningAssistant = ({ tripId }) => {
  const [status, setStatus] = useState(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState("");
  const [destination, setDestination] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [preferences, setPreferences] = useState("");
  const [prompt, setPrompt] = useState("");
  const [days, setDays] = useState(3);
  const [draft, setDraft] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [destinationHints, setDestinationHints] = useState([]);

  useEffect(() => {
    const cleanDestination = destination.trim();
    if (cleanDestination.length < 2) { setDestinationHints([]); return undefined; }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const response = await api.get(`/trips/${tripId}/places`, { params: { q: cleanDestination } });
        if (!cancelled) setDestinationHints(Array.isArray(response.data?.places) ? response.data.places.slice(0, 5) : []);
      } catch { if (!cancelled) setDestinationHints([]); }
    }, 350);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [destination, tripId]);

  const loadStatus = useCallback(async () => {
    try {
      setStatusError("");
      const response = await api.get(`/ai/status/${tripId}`);
      setStatus(response.data);
    } catch (requestError) {
      setStatusError(requestError?.response?.data?.message || "AI planner status is unavailable.");
    } finally {
      setStatusLoading(false);
    }
  }, [tripId]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const createDraft = async (event) => {
    event.preventDefault();
    if (!prompt.trim()) {
      setError("Describe what kind of itinerary or alternatives you want.");
      return;
    }
    setLoading(true);
    setError("");
    setDraft(null);
    try {
      const response = await api.post("/ai/plan-preview", {
        tripId,
        prompt: prompt.trim(),
        destination: destination.trim() || null,
        startDate: startDate || null,
        endDate: endDate || null,
        preferences: preferences
          .split(",")
          .map((preference) => preference.trim())
          .filter(Boolean)
          .slice(0, 15),
        maxSteps: Number(days),
      });
      setDraft(response.data);
    } catch (requestError) {
      setError(requestError?.response?.data?.message || "AI could not draft a plan right now.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start gap-2">
        <Bot className="mt-0.5 h-4 w-4 text-violet-700" />
        <div>
          <h2 className="text-base font-bold text-slate-900">AI trip-planning assistant</h2>
          <p className="mt-1 text-xs text-slate-500">
            Draft day-wise ideas and alternatives using this trip&apos;s budget and itinerary context.
          </p>
        </div>
      </div>

      <div className="mt-3 rounded-xl border border-violet-200 bg-violet-50 px-3 py-2.5 text-xs text-violet-900">
        AI output is unverified inspiration—not live place data. It never books, pays, or changes the agreed itinerary.
        Verify details independently before using a suggestion.
      </div>

      {statusError && <p className="mt-3 text-xs text-rose-700" role="alert">{statusError}</p>}
      {statusLoading && <p className="mt-3 text-xs text-slate-500" role="status">Checking AI setup…</p>}
      {status && !status.configured && (
        <p className="mt-3 text-xs text-amber-800" role="status">
          {status.message} Configure the backend-only key; provider usage may incur charges.
        </p>
      )}

      <form onSubmit={createDraft} className="mt-4 space-y-3">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          <label className="relative text-[11px] font-medium text-slate-600 sm:col-span-1">
            Destination (optional)
            <input
              value={destination}
              onChange={(event) => setDestination(event.target.value)}
              maxLength={120}
              autoComplete="off"
              placeholder="e.g. Goa"
              className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
            />
            {destinationHints.length > 0 && <ul className="absolute left-0 right-0 top-full z-20 mt-1 max-h-36 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg" aria-label="Destination suggestions">{destinationHints.map((place, index) => <li key={`${place.name || place.address}-${index}`}><button type="button" onClick={() => { setDestination(place.name || place.address || ""); setDestinationHints([]); }} className="flex min-h-9 w-full items-center gap-2 px-2.5 text-left text-xs hover:bg-violet-50"><span className="truncate font-semibold">{place.name || place.address}</span><span className="truncate text-slate-500">{place.address}</span></button></li>)}</ul>}
          </label>
          <label className="text-[11px] font-medium text-slate-600">
            Start date (optional)
            <input
              type="date"
              value={startDate}
              onChange={(event) => setStartDate(event.target.value)}
              className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
            />
          </label>
          <label className="text-[11px] font-medium text-slate-600">
            End date (optional)
            <input
              type="date"
              value={endDate}
              onChange={(event) => setEndDate(event.target.value)}
              min={startDate || undefined}
              className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
            />
          </label>
          <label className="text-[11px] font-medium text-slate-600 sm:col-span-1">
            Preferences (comma-separated)
            <input
              value={preferences}
              onChange={(event) => setPreferences(event.target.value)}
              maxLength={500}
              placeholder="nature, local food, low cost"
              className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
            />
          </label>
          <label className="text-[11px] font-medium text-slate-600 sm:col-span-1">
            Days to draft
            <select
              value={days}
              onChange={(event) => setDays(event.target.value)}
              className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
            >
              {[1, 2, 3, 4, 5, 7].map((dayCount) => (
                <option key={dayCount} value={dayCount}>{dayCount} day{dayCount === 1 ? "" : "s"}</option>
              ))}
            </select>
          </label>
        </div>
        <label className="block text-[11px] font-medium text-slate-600">
          What should the assistant plan?
          <textarea
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            maxLength={1000}
            rows={3}
            required
            placeholder="Suggest a relaxed itinerary with affordable food and alternatives for rainy weather."
            className="mt-1 block w-full resize-y rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
          />
        </label>
        {error && <p className="text-xs text-rose-700" role="alert">{error}</p>}
        <button
          type="submit"
          disabled={loading || statusLoading || !status?.configured}
          className="inline-flex items-center gap-1.5 rounded-lg bg-violet-700 px-3 py-2 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Sparkles className="h-3.5 w-3.5" />
          {loading ? "Drafting..." : "Draft ideas"}
        </button>
      </form>

      {draft?.status === "unconfigured" && (
        <p className="mt-4 text-xs text-amber-800" role="status">{draft.message}</p>
      )}
      {draft?.dayPlans?.length > 0 && (
        <div className="mt-5 space-y-3" aria-live="polite">
          <p className="text-xs font-semibold text-violet-800">
            {draft.agent} · Unverified inspiration / local draft · Not saved to the agreed itinerary
          </p>
          <div className="grid gap-3 md:grid-cols-2">
            {draft.dayPlans.map((day) => (
              <article key={`${day.day}-${day.title}`} className="rounded-xl border border-violet-100 p-3">
                <h3 className="text-sm font-bold text-slate-900">Day {day.day}: {day.title}</h3>
                <ul className="mt-2 space-y-2">
                  {day.stops.map((stop, index) => (
                    <li key={`${stop.name}-${index}`} className="text-xs text-slate-700">
                      <p className="font-semibold">{stop.name}</p>
                      <p className="mt-0.5 text-slate-600">{stop.idea}</p>
                      {stop.estimatedCost !== null && stop.estimatedCost !== undefined && (
                        <p className="mt-0.5 text-[10px] text-amber-700">
                          AI estimate only: ₹{Number(stop.estimatedCost).toLocaleString("en-IN")}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
                {day.notes && <p className="mt-2 text-[10px] text-slate-500">{day.notes}</p>}
              </article>
            ))}
          </div>
        </div>
      )}

      {draft?.alternatives?.length > 0 && (
        <div className="mt-4">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600">Alternatives to consider</h3>
          <ul className="mt-2 space-y-2">
            {draft.alternatives.map((alternative, index) => (
              <li key={`${alternative.title}-${index}`} className="rounded-lg bg-slate-50 p-3 text-xs">
                <p className="font-semibold text-slate-800">{alternative.title}</p>
                <p className="mt-1 text-slate-600">{alternative.description}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
};

TripPlanningAssistant.propTypes = {
  tripId: PropTypes.string.isRequired,
};

export default TripPlanningAssistant;
