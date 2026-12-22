import { createElement, lazy, Suspense, useCallback, useEffect, useState } from "react";
import { io } from "socket.io-client";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Check,
  Copy,
  IndianRupee,
  KeyRound,
  Lock,
  MapPinned,
  PlusCircle,
  QrCode,
  Users,
  Wifi,
  WifiOff,
  Images,
  MessageSquare,
  BusFront,
  Sparkles,
  BookOpen,
  ScrollText,
  Search,
} from "lucide-react";
import toast from "react-hot-toast";
import api, { API_ORIGIN, TOKEN_KEY, USER_KEY } from "../api/axios";
import { useAuth } from "../context/useAuth.js";
import ActivityFeed from "../components/ActivityFeed.jsx";
import ItineraryPanel from "../components/ItineraryPanel.jsx";
import PlacesDiscoveryPanel from "../components/PlacesDiscoveryPanel.jsx";
import TransportBookingPanel from "../components/TransportBookingPanel.jsx";
import TripMediaPanel from "../components/TripMediaPanel.jsx";
import TripPlanningAssistant from "../components/TripPlanningAssistant.jsx";
import TripReceiptPanel from "../components/TripReceiptPanel.jsx";
import UpiScannerModal from "../components/UpiScannerModal.jsx";
import AddExpenseModal from "../components/AddExpenseModal.jsx";
import LedgerPanel from "../components/LedgerPanel.jsx";
import MembersPanel from "../components/MembersPanel.jsx";
import DialogPortal from "../components/DialogPortal.jsx";

const TripMapPanel = lazy(() => import("../components/TripMapPanel.jsx"));

const TripRoom = () => {
  const { id } = useParams();
  const tripId = id;
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const currentUserId = String(user?._id || "");

  const [trip, setTrip] = useState(location.state?.trip || null);
  const [loading, setLoading] = useState(!location.state?.trip);
  const [upiModalOpen, setUpiModalOpen] = useState(false);
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [socket, setSocket] = useState(null);
  const [socketConnected, setSocketConnected] = useState(false);
  const [ledgerRefresh, setLedgerRefresh] = useState(0);
  const [copiedCode, setCopiedCode] = useState(false);
  const [albumsOpen, setAlbumsOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);

  useEffect(() => {
    if (!albumsOpen && !chatOpen) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === "Escape") { setAlbumsOpen(false); setChatOpen(false); }
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [albumsOpen, chatOpen]);

  const fetchTripData = useCallback(
    async ({ suppressRedirect = false } = {}) => {
      if (!id) return;
      try {
        const res = await api.get(`/trips/${id}`);
        setTrip(res.data?.trip || res.data);
      } catch (error) {
        if (!suppressRedirect) {
          toast.error(
            error.response?.data?.message ||
              "Failed to load trip. Returning to dashboard."
          );
          navigate("/dashboard", { replace: true });
        }
      } finally {
        if (!suppressRedirect) setLoading(false);
      }
    },
    [id, navigate]
  );

  useEffect(() => {
    if (!id) return;
    fetchTripData({ suppressRedirect: Boolean(trip) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const handleRecorded = () => {
    setLedgerRefresh((prev) => prev + 1);
  };

  const handleCopyCode = async () => {
    if (!trip?.join_code) return;
    try {
      await navigator.clipboard.writeText(trip.join_code);
      setCopiedCode(true);
      toast.success(`Copied join code ${trip.join_code}`);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      toast.error("Could not copy join code");
    }
  };

  useEffect(() => {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) return undefined;

    const socketClient = io(API_ORIGIN, {
      auth: { token },
    });
    setSocket(socketClient);

    socketClient.on("connect", () => {
      setSocketConnected(true);
      if (id) socketClient.emit("join_trip_room", id);
    });

    socketClient.on("disconnect", () => {
      setSocketConnected(false);
    });

    socketClient.on("budget_updated", (data) => {
      if (data?.message) toast.success(data.message);
    });

    socketClient.on("connect_error", (err) => {
      setSocketConnected(false);
      console.error("Socket connection failed:", err.message);
      toast.error("Real-time connection failed. Please refresh or log in again.", {
        id: "socket-error",
      });
    });

    return () => {
      setSocketConnected(false);
      setSocket(null);
      socketClient.disconnect();
    };
  }, [id]);

  useEffect(() => {
    if (!socket || !tripId) return undefined;

    const refreshTripData = () => {
      fetchTripData({ suppressRedirect: true });
    };

    const handleUserKicked = (payload) => {
      const kickedId = String(payload?.userId || "");
      let activeUserId = currentUserId;

      try {
        // Fixed legacy bug: AuthContext persists under USER_KEY ("tripper_user"), not "user".
        const localUser = JSON.parse(localStorage.getItem(USER_KEY) || "null");
        if (localUser?._id) activeUserId = String(localUser._id);
      } catch {
        // Keep currentUserId fallback
      }

      if (kickedId && kickedId === activeUserId) {
        toast.error("You have been removed from the trip by an Admin.");
        socket.emit("leave_room", tripId);
        navigate("/dashboard", { replace: true });
      }
    };

    socket.on("budget_updated", refreshTripData);
    socket.on("trip_members_updated", refreshTripData);
    socket.on("trip_ended", refreshTripData);
    socket.on("user_kicked", handleUserKicked);

    return () => {
      socket.off("budget_updated", refreshTripData);
      socket.off("trip_members_updated", refreshTripData);
      socket.off("trip_ended", refreshTripData);
      socket.off("user_kicked", handleUserKicked);
    };
  }, [socket, tripId, currentUserId, navigate, fetchTripData]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-3">
          <div className="h-9 w-9 animate-spin rounded-full border-2 border-[#8b6a28] border-t-transparent" />
          <p className="text-xs font-medium text-slate-500">Loading trip room...</p>
        </div>
      </div>
    );
  }

  if (!trip) return null;

  const isTripEnded = trip.status === "ended";

  return (
    <div className="min-h-screen bg-[#f7f5ef]">
      {/* Sticky Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-4">
          <button
            type="button"
            onClick={() => navigate("/dashboard")}
            aria-label="Return to dashboard"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
          >
            <ArrowLeft className="h-4 w-4" />
            Dashboard
          </button>

          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                socketConnected
                  ? "bg-[#f7edcf] text-[#75581e]"
                  : "bg-slate-100 text-slate-500"
              }`}
              title={socketConnected ? "Live updates connected" : "Connecting..."}
            >
              {socketConnected ? (
                <Wifi className="h-3 w-3" />
              ) : (
                <WifiOff className="h-3 w-3" />
              )}
              <span className="hidden sm:inline">{socketConnected ? "Live" : "Offline"}</span>
            </span>

            {trip.join_code && (
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#e5d7b4] bg-[#fffdf8] px-3 py-1 text-xs font-semibold tracking-wider text-slate-800 hover:border-[#c5a75f] hover:bg-[#fbf6e8] hover:text-[#71551e] transition"
              >
                <KeyRound className="h-3.5 w-3.5 text-[#8b6a28]" />
                {trip.join_code}
                {copiedCode ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5 text-slate-400" />
                )}
              </button>
            )}
          </div>
        </div>
        <nav aria-label="Trip sections" className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-3 pb-2 sm:px-4">
          {[["trip-map", MapPinned, "Map"], ["trip-places", Search, "Explore"], ["trip-transport", BusFront, "Transport"], ["trip-itinerary", BookOpen, "Itinerary"], ["trip-ledger", ScrollText, "Ledger"], ["", Images, "Albums"], ["", MessageSquare, "Chat"]].map(([target, FeatureIcon, label]) => (
            <button key={label} type="button" onClick={() => target ? document.getElementById(target)?.scrollIntoView({ behavior: "smooth", block: "start" }) : label === "Albums" ? setAlbumsOpen(true) : setChatOpen(true)} className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-slate-600 transition hover:bg-[#fbf6e8] hover:text-[#76591f] focus-visible:outline" aria-label={label === "Albums" ? "Open trip albums" : label === "Chat" ? "Open crew chat" : `Go to ${label}`}>
              {createElement(FeatureIcon, { className: "h-4 w-4" })} <span>{label}</span>
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-7xl space-y-5 px-4 py-5">
        {isTripEnded && (
          <div className="flex items-center justify-center gap-2 rounded-2xl border border-[#e5d7b4] bg-[#fffaf0] px-4 py-3 text-xs font-semibold text-[#71551e] sm:text-sm">
            <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
            This trip is complete. The ledger and itinerary are locked; balances remain visible below.
          </div>
        )}

        {/* Trip Hero Bar */}
        <section className="travel-hero relative overflow-hidden rounded-3xl p-5 text-white shadow-lg shadow-[#24352d]/10 sm:p-7">
          <div className="pointer-events-none absolute -right-10 -top-20 h-56 w-56 rounded-full bg-[#d7b56d]/15 blur-3xl" />
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="flex items-start gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[#f1d99b]/30 bg-[#f1d99b]/15">
                <MapPinned className="h-6 w-6 text-[#f1d99b]" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
                    {trip.title}
                  </h1>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                      isTripEnded
                        ? "bg-rose-500/20 text-rose-100 border border-rose-400/30"
                        : "bg-emerald-400/20 text-emerald-100 border border-emerald-300/30"
                    }`}
                  >
                    {isTripEnded ? "Completed" : "Active"}
                  </span>
                </div>
                {trip.description && (
                  <p className="mt-1 max-w-2xl text-xs text-[#e7e8df] sm:text-sm">
                    {trip.description}
                  </p>
                )}
                <div className="mt-3 flex flex-wrap items-center gap-2.5 text-xs">
                  <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1 font-semibold">
                    <IndianRupee className="h-3.5 w-3.5 text-[#f1d99b]" />
                    Budget: ₹{Number(trip.total_budget ?? 0).toLocaleString("en-IN")}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1 font-semibold">
                    <Users className="h-3.5 w-3.5 text-[#f1d99b]" />
                    {trip.members?.length ?? 1} members
                  </span>
                </div>
              </div>
            </div>

            {!isTripEnded && (
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setExpenseModalOpen(true)}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur-sm transition hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f1d99b]"
                >
                  <PlusCircle className="h-4 w-4" />
                  Add Expense
                </button>
                <button
                  type="button"
                  onClick={() => setUpiModalOpen(true)}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#f1d99b] px-4 py-2.5 text-sm font-bold text-[#27352c] shadow-sm transition hover:bg-[#e8ca7e] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  <QrCode className="h-4 w-4" />
                  Scan &amp; Pay
                </button>
              </div>
            )}
          </div>
        </section>

        {isTripEnded && <TripReceiptPanel tripId={tripId} />}

        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
          <section id="trip-map" className="scroll-mt-28 min-w-0 lg:col-span-8">
            <Suspense
              fallback={
                <div
                  className="h-[400px] animate-pulse rounded-2xl border border-slate-200 bg-white"
                  role="status"
                  aria-label="Loading trip map"
                />
              }
            >
              <TripMapPanel tripId={id} socket={socket} />
            </Suspense>
          </section>
          <section id="trip-places" className="scroll-mt-28 min-w-0 lg:col-span-4">
            <PlacesDiscoveryPanel
              tripId={id}
              tripData={trip}
              currentUserId={currentUserId}
              socket={socket}
              isTripEnded={isTripEnded}
            />
          </section>
        </div>

        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
          <section id="trip-transport" className="scroll-mt-28 min-w-0 lg:col-span-5">
            <TransportBookingPanel
              tripId={id}
              currentUserId={currentUserId}
              isTripEnded={isTripEnded}
            />
          </section>
          <section className="flex min-h-36 flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center lg:col-span-7">
            <div><p className="text-xs font-semibold uppercase tracking-wider text-teal-700">Crew memories</p><h2 className="mt-1 text-lg font-bold text-slate-900">Your trip, in moments</h2><p className="mt-1 text-sm text-slate-500">Browse photos, clips, and documents by album.</p></div>
            <button type="button" onClick={() => setAlbumsOpen(true)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#1e2d27] px-4 text-sm font-semibold text-white hover:bg-[#2d493f]" aria-label="Open trip albums"><Images className="h-4 w-4" /> Open Albums</button>
          </section>
          <section className="min-w-0 lg:col-span-12">
            <TripPlanningAssistant tripId={id} />
          </section>
        </div>

        {/* Main 3-Column Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <section id="trip-itinerary" className="scroll-mt-28 min-w-0 lg:col-span-4">
            <ItineraryPanel
              tripId={id}
              socket={socket}
              isTripEnded={isTripEnded}
              tripData={trip}
              currentUserId={currentUserId}
            />
          </section>

          <div className="lg:col-span-5 space-y-5 min-w-0">
            <div id="trip-ledger" className="scroll-mt-28"><LedgerPanel
              tripId={id}
              socket={socket}
              refreshTrigger={ledgerRefresh}
            /></div>
            <MembersPanel
              tripData={trip}
              currentUserId={currentUserId}
              onMembersChanged={fetchTripData}
            />
          </div>

        </div>
      </main>

      <AddExpenseModal
        open={expenseModalOpen}
        onClose={() => setExpenseModalOpen(false)}
        tripId={trip._id}
        onRecorded={handleRecorded}
        isTripEnded={isTripEnded}
      />

      <UpiScannerModal
        open={upiModalOpen}
        onClose={() => setUpiModalOpen(false)}
        tripId={trip._id}
        onRecorded={handleRecorded}
        isTripEnded={isTripEnded}
      />

      {albumsOpen && <DialogPortal className="!items-stretch !justify-end !p-0">
        <section role="dialog" aria-modal="true" aria-label="Trip albums" className="z-[9999] h-full w-full max-w-3xl overflow-y-auto bg-[#f7f5ef] shadow-2xl">
          <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:px-6"><div><p className="text-xs font-semibold uppercase tracking-wider text-teal-700">Shared memories</p><h2 className="text-lg font-bold text-slate-900">Trip albums</h2></div><button type="button" onClick={() => setAlbumsOpen(false)} aria-label="Close albums" className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-slate-100"><span aria-hidden="true">×</span></button></div>
          <div className="p-3 sm:p-6"><TripMediaPanel tripId={id} isTripEnded={isTripEnded} /></div>
        </section>
      </DialogPortal>}
      {chatOpen && <DialogPortal className="!items-stretch !justify-end !p-0 chat-drawer">
        <section role="dialog" aria-modal="true" aria-label="Crew chat" className="z-[9999] flex h-full w-full max-w-md animate-[slide-in_180ms_ease-out] flex-col bg-white shadow-2xl">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3"><div><p className="text-xs font-semibold uppercase tracking-wider text-teal-700">Trip room</p><h2 className="text-lg font-bold text-slate-900">Crew chat</h2></div><button type="button" onClick={() => setChatOpen(false)} aria-label="Close crew chat" className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-slate-100"><span aria-hidden="true">×</span></button></div>
          <div className="min-h-0 flex-1 p-3"><ActivityFeed tripId={id} socket={socket} socketConnected={socketConnected} currentUserId={currentUserId} /></div>
        </section>
      </DialogPortal>}
    </div>
  );
};

export default TripRoom;
