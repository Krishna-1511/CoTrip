import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  Camera,
  Check,
  Compass,
  Copy,
  IndianRupee,
  KeyRound,
  LogOut,
  MapPin,
  PlusCircle,
  RefreshCw,
  Users,
} from "lucide-react";
import toast from "react-hot-toast";
import { useAuth } from "../context/useAuth.js";
import api from "../api/axios";

const CARD_ACCENTS = [
  "from-[#d3ad5c] to-[#f0d99b]",
  "from-[#354d40] to-[#829176]",
  "from-[#b78539] to-[#e8cc8a]",
  "from-[#3c4b57] to-[#8c9a9a]",
];

const formatINR = (amount) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number(amount || 0));

const Dashboard = () => {
  const { user, logout, updateUser } = useAuth();
  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  const [trips, setTrips] = useState([]);
  const [loadingTrips, setLoadingTrips] = useState(true);
  const [tripsError, setTripsError] = useState("");
  const [creatingTrip, setCreatingTrip] = useState(false);
  const [joiningTrip, setJoiningTrip] = useState(false);
  const [uploadingProfilePic, setUploadingProfilePic] = useState(false);
  const [copiedCode, setCopiedCode] = useState("");

  const [createForm, setCreateForm] = useState({
    title: "",
    description: "",
    total_budget: "",
  });
  const [joinCode, setJoinCode] = useState("");

  const fetchTrips = useCallback(async () => {
    setLoadingTrips(true);
    setTripsError("");
    try {
      const res = await api.get("/trips/my");
      const tripsArray = Array.isArray(res.data?.trips) ? res.data.trips : [];
      setTrips(tripsArray);
    } catch (error) {
      const message =
        error.response?.data?.message ||
        "Failed to load your trips. Please try again.";
      setTripsError(message);
    } finally {
      setLoadingTrips(false);
    }
  }, []);

  useEffect(() => {
    fetchTrips();
  }, [fetchTrips]);

  const handleCopyCode = async (e, code) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      toast.success(`Copied join code ${code}`);
      setTimeout(() => setCopiedCode(""), 1800);
    } catch {
      toast.error("Could not copy join code");
    }
  };

  const handleCreateTrip = async (e) => {
    e.preventDefault();
    if (!createForm.title.trim()) {
      toast.error("Trip title is required");
      return;
    }
    setCreatingTrip(true);
    try {
      const payload = {
        title: createForm.title.trim(),
        description: createForm.description.trim(),
        total_budget: createForm.total_budget ? Number(createForm.total_budget) : 0,
      };
      const res = await api.post("/trips/create", payload);
      const trip = res.data;
      setTrips((prev) => [trip, ...prev]);
      setCreateForm({ title: "", description: "", total_budget: "" });
      toast.success("Trip created!");
    } catch (error) {
      toast.error(
        error.response?.data?.message || "Failed to create trip. Please try again."
      );
    } finally {
      setCreatingTrip(false);
    }
  };

  const handleJoinTrip = async (e) => {
    e.preventDefault();
    const clean = joinCode.trim().toUpperCase();
    if (!clean) {
      toast.error("Enter a 6-character join code");
      return;
    }
    setJoiningTrip(true);
    try {
      const res = await api.post("/users/join", { join_code: clean });
      const joinedTrip = res.data?.trip;
      if (joinedTrip) {
        setTrips((prev) => {
          const exists = prev.some((t) => t._id === joinedTrip._id);
          return exists ? prev : [joinedTrip, ...prev];
        });
      }
      setJoinCode("");
      toast.success("Joined trip successfully!");
    } catch (error) {
      toast.error(
        error.response?.data?.message ||
          "Failed to join trip. Please check the code and try again."
      );
    } finally {
      setJoiningTrip(false);
    }
  };

  const handleProfileImageChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      toast.error("Please choose an image file");
      e.target.value = "";
      return;
    }
    if (file.size > 1024 * 1024) {
      toast.error("Please choose an image smaller than 1 MB");
      e.target.value = "";
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      setUploadingProfilePic(true);
      try {
        const res = await api.patch("/users/profile-picture", {
          profilePic: reader.result,
        });
        if (res.data?.user) updateUser(res.data.user);
        toast.success("Profile picture updated");
      } catch (error) {
        toast.error(
          error.response?.data?.message || "Failed to update profile picture."
        );
      } finally {
        setUploadingProfilePic(false);
        e.target.value = "";
      }
    };
    reader.onerror = () => {
      toast.error("Could not read the image file");
      e.target.value = "";
    };
    reader.readAsDataURL(file);
  };

  const activeTrips = useMemo(
    () => trips.filter((trip) => trip.status !== "ended"),
    [trips]
  );
  const endedTrips = useMemo(
    () => trips.filter((trip) => trip.status === "ended"),
    [trips]
  );
  const totalPlannedBudget = useMemo(
    () => activeTrips.reduce((sum, trip) => sum + Number(trip.total_budget || 0), 0),
    [activeTrips]
  );

  const initials = (user?.username || user?.email || "T").trim().charAt(0).toUpperCase();

  return (
    <div className="min-h-screen bg-[#f7f5ef]">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#8b6a28] text-white shadow-sm shadow-[#8b6a28]/20">
              <Compass className="h-5 w-5" />
            </div>
            <div className="hidden sm:block">
              <p className="text-sm font-extrabold text-slate-900 leading-tight">Tripper</p>
              <p className="text-[11px] font-medium text-slate-500">Group Travel Hub</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2.5">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => !uploadingProfilePic && fileInputRef.current?.click()}
                  disabled={uploadingProfilePic}
                  title="Change profile picture"
                  aria-label="Change profile picture"
                  className="relative inline-flex h-10 w-10 items-center justify-center overflow-hidden rounded-full border-2 border-[#ead9aa] bg-[#8b6a28] text-xs font-bold text-white shadow-sm transition hover:border-[#c5a75f] disabled:opacity-70"
                >
                  {user?.profilePic ? (
                    <img
                      src={user.profilePic}
                      alt={`${user?.username || "User"} profile`}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span>{initials}</span>
                  )}
                </button>
                <span className="pointer-events-none absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full border border-white bg-slate-900 text-white">
                  <Camera className="h-2.5 w-2.5" />
                </span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/jpg,image/webp,image/gif"
                  className="hidden"
                  onChange={handleProfileImageChange}
                />
              </div>
              <div className="hidden md:block text-right">
                <p className="text-xs font-semibold text-slate-900">
                  {user?.username || user?.email}
                </p>
                <p className="text-[11px] text-slate-500">
                  {uploadingProfilePic ? "Uploading..." : user?.email}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        {/* Welcome Hero + Stats */}
        <section id="how-it-works" className="travel-hero relative overflow-hidden rounded-3xl p-5 text-white shadow-lg shadow-[#24352d]/10 sm:p-7">
          <div className="absolute -right-12 -top-12 h-52 w-52 rounded-full bg-[#d7b56d]/20 blur-3xl" />
          <div className="relative z-10 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-[#f1d99b]">
                Travel Dashboard
              </p>
              <h1 className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight">
                Ready for your next trip, {user?.username?.split(" ")[0] || "Explorer"}?
              </h1>
              <p className="mt-1.5 max-w-lg text-sm text-[#e7e8df]">
                Create a crew room, share your 6-character join code, and track every stop
                and rupee in real time.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
              <div className="rounded-2xl border border-white/10 bg-white/10 px-3.5 py-3 backdrop-blur-sm">
                <p className="text-[11px] font-medium text-[#f1d99b]">Active</p>
                <p className="mt-0.5 text-xl font-extrabold">{activeTrips.length}</p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/10 px-3.5 py-3 backdrop-blur-sm">
                <p className="text-[11px] font-medium text-[#f1d99b]">Completed</p>
                <p className="mt-0.5 text-xl font-extrabold">{endedTrips.length}</p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/10 px-3.5 py-3 backdrop-blur-sm">
                <p className="text-[11px] font-medium text-[#f1d99b]">Budget</p>
                <p className="mt-0.5 text-lg sm:text-xl font-extrabold">
                  {formatINR(totalPlannedBudget)}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Main Workspace Grid */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Trips List */}
          <div className="lg:col-span-8 space-y-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-4 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900">Active Trips</h2>
                  <p className="text-xs text-slate-500">
                    Open any trip room to manage itinerary, crew, and expenses
                  </p>
                </div>
                <button
                  type="button"
                  onClick={fetchTrips}
                  disabled={loadingTrips}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50 transition"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingTrips ? "animate-spin" : ""}`} />
                  Refresh
                </button>
              </div>

              {tripsError && (
                <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{tripsError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={fetchTrips}
                    className="font-semibold underline hover:text-rose-900"
                  >
                    Retry
                  </button>
                </div>
              )}

              {loadingTrips ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {[1, 2, 3, 4].map((n) => (
                    <div
                      key={n}
                      className="h-36 animate-pulse rounded-2xl border border-slate-100 bg-slate-100/70"
                    />
                  ))}
                </div>
              ) : activeTrips.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 py-12 px-4 text-center">
                  <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#fbf6e8] text-[#8b6a28]">
                    <MapPin className="h-6 w-6" />
                  </div>
                  <p className="text-sm font-bold text-slate-900">No active trips yet</p>
                  <p className="mt-1 max-w-xs text-xs text-slate-500">
                    Create your first trip on the right or join a friend&apos;s room using
                    their 6-character code.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {activeTrips.map((trip, idx) => (
                    <div
                      key={trip._id}
                      role="button"
                      aria-label={`Open ${trip.title} trip room`}
                      tabIndex={0}
                      onClick={() => navigate(`/trip/${trip._id}`, { state: { trip } })}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          navigate(`/trip/${trip._id}`, { state: { trip } });
                        }
                      }}
                      className="group flex flex-col overflow-hidden rounded-2xl border border-[#e7e0d1] bg-white text-left shadow-sm transition hover:-translate-y-0.5 hover:border-[#c5a75f] hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8b6a28] cursor-pointer"
                    >
                      <div
                        className={`h-1.5 w-full bg-gradient-to-r ${
                          CARD_ACCENTS[idx % CARD_ACCENTS.length]
                        }`}
                      />
                      <div className="flex flex-1 flex-col p-4">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-sm font-bold text-slate-900 transition line-clamp-1 group-hover:text-[#76591f]">
                            {trip.title}
                          </h3>
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#fbf6e8] px-2 py-0.5 text-[11px] font-semibold text-[#76591f]">
                            <Users className="h-3 w-3" />
                            {trip.members?.length ?? 1}
                          </span>
                        </div>

                        <p className="mt-1.5 text-xs text-slate-500 line-clamp-2 min-h-[2rem]">
                          {trip.description || "Shared group itinerary and expense room."}
                        </p>

                        <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                          <div className="inline-flex items-center gap-1 text-xs font-bold text-slate-800">
                            <IndianRupee className="h-3.5 w-3.5 text-[#8b6a28]" />
                            {Number(trip.total_budget ?? 0).toLocaleString("en-IN")}
                          </div>

                          {trip.join_code && (
                            <button
                              type="button"
                              onClick={(e) => handleCopyCode(e, trip.join_code)}
                              onKeyDown={(e) => e.stopPropagation()}
                              aria-label={`Copy join code ${trip.join_code}`}
                              title="Copy join code"
                              className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-semibold tracking-wider text-slate-700 transition hover:bg-[#fbf6e8] hover:text-[#76591f]"
                            >
                              {copiedCode === trip.join_code ? (
                                <Check className="h-3 w-3 text-emerald-600" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                              {trip.join_code}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {endedTrips.length > 0 && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="mb-4 flex items-center justify-between">
                  <h2 className="text-base font-bold text-slate-800">Past Trips</h2>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                    {endedTrips.length} locked
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {endedTrips.map((trip) => (
                    <button
                      key={trip._id}
                      type="button"
                      onClick={() => navigate(`/trip/${trip._id}`, { state: { trip } })}
                      className="flex flex-col items-start rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-left transition hover:border-slate-300 hover:bg-white"
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <h3 className="text-sm font-bold text-slate-700 line-clamp-1">
                          {trip.title}
                        </h3>
                        <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                          Completed
                        </span>
                      </div>
                      {trip.description && (
                        <p className="mt-1 text-xs text-slate-500 line-clamp-1">
                          {trip.description}
                        </p>
                      )}
                      <div className="mt-3 flex w-full items-center justify-between text-xs text-slate-500">
                        <span className="font-semibold text-slate-700">
                          {formatINR(trip.total_budget)}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Users className="h-3 w-3" />
                          {trip.members?.length ?? 1}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right Sidebar: Create & Join */}
          <div className="lg:col-span-4 space-y-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-4 flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#fbf6e8] text-[#8b6a28]">
                  <PlusCircle className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Create a Trip</h2>
                  <p className="text-[11px] text-slate-500">Start a fresh crew workspace</p>
                </div>
              </div>

              <form className="space-y-3" onSubmit={handleCreateTrip}>
                <div>
                  <label htmlFor="title" className="block text-xs font-semibold text-slate-700">
                    Trip title
                  </label>
                  <input
                    id="title"
                    type="text"
                    value={createForm.title}
                    onChange={(e) =>
                      setCreateForm((prev) => ({ ...prev, title: e.target.value }))
                    }
                    placeholder="Goa Weekend Escape"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 transition focus:border-[#8b6a28] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#8b6a28]/20"
                  />
                </div>
                <div>
                  <label
                    htmlFor="description"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Description
                  </label>
                  <textarea
                    id="description"
                    rows={2}
                    value={createForm.description}
                    onChange={(e) =>
                      setCreateForm((prev) => ({ ...prev, description: e.target.value }))
                    }
                    placeholder="3 nights, 4 friends, North Goa beaches"
                    className="mt-1 w-full resize-none rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 transition focus:border-[#8b6a28] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#8b6a28]/20"
                  />
                </div>
                <div>
                  <label
                    htmlFor="total_budget"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Total budget (₹)
                  </label>
                  <input
                    id="total_budget"
                    type="number"
                    min="0"
                    value={createForm.total_budget}
                    onChange={(e) =>
                      setCreateForm((prev) => ({ ...prev, total_budget: e.target.value }))
                    }
                    placeholder="25000"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 transition focus:border-[#8b6a28] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#8b6a28]/20"
                  />
                </div>
                <button
                  type="submit"
                  disabled={creatingTrip}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#8b6a28] px-3.5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#72551f] disabled:opacity-60"
                >
                  <PlusCircle className="h-4 w-4" />
                  {creatingTrip ? "Creating..." : "Create Trip"}
                </button>
              </form>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-4 flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
                  <KeyRound className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Join with Code</h2>
                  <p className="text-[11px] text-slate-500">Enter a friend&apos;s invite code</p>
                </div>
              </div>

              <form className="space-y-3" onSubmit={handleJoinTrip}>
                <label htmlFor="joinCode" className="block text-xs font-semibold text-slate-700">
                  Six-character invite code
                </label>
                <input
                  id="joinCode"
                  type="text"
                  maxLength={6}
                  aria-label="Six-character invite code"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="ABC123"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-center text-sm font-bold uppercase tracking-[0.35em] text-slate-900 placeholder:text-slate-300 transition focus:border-[#8b6a28] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#8b6a28]/20"
                />
                <button
                  type="submit"
                  disabled={joiningTrip}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#8b6a28] bg-white px-3.5 py-2.5 text-sm font-semibold text-[#76591f] transition hover:bg-[#fbf6e8] disabled:opacity-60"
                >
                  <Users className="h-4 w-4" />
                  {joiningTrip ? "Joining..." : "Join Trip"}
                </button>
              </form>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};

export default Dashboard;
