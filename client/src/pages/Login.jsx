import { useState } from "react";
import { Link } from "react-router-dom";
import { Compass, LogIn, ShieldCheck, Sparkles, Users } from "lucide-react";
import GoogleAuthButton from "../components/GoogleAuthButton.jsx";
import { useAuth } from "../context/useAuth.js";
import { isValidEmail } from "../utils/authValidation.js";

const Login = () => {
  const { login } = useAuth();
  const [form, setForm] = useState({ email: "", password: "" });
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: undefined }));
    }
  };

  const validate = () => {
    const nextErrors = {};
    if (!form.email.trim()) nextErrors.email = "Email is required";
    else if (!isValidEmail(form.email)) {
      nextErrors.email = "Enter a valid email address";
    }
    if (!form.password) nextErrors.password = "Password is required";
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;
    setSubmitting(true);
    try {
      await login({ ...form, email: form.email.trim().toLowerCase() });
    } catch {
      // Toast handled in AuthContext
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 bg-[#f7f5ef] lg:grid-cols-12">
      {/* Travel Brand Hero Panel */}
      <div className="travel-hero relative hidden flex-col justify-between overflow-hidden p-12 text-white lg:col-span-6 lg:flex">
        <div className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-[#d7b56d]/20 blur-3xl" />
        <div className="absolute -bottom-24 -left-24 h-80 w-80 rounded-full bg-[#d7b56d]/10 blur-3xl" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[#f1d99b]/30 bg-[#f1d99b]/15 backdrop-blur-md">
            <Compass className="h-6 w-6 text-[#f1d99b]" />
          </div>
          <span className="text-xl font-extrabold tracking-tight">Tripper</span>
        </div>

        <div className="relative z-10 max-w-md space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-[#f1d99b] backdrop-blur-sm">
            <Sparkles className="h-3.5 w-3.5" />
            Real-time group travel workspace
          </div>
          <h1 className="text-4xl font-extrabold leading-tight tracking-tight">
            Plan trips together. Split every rupee fairly.
          </h1>
          <p className="text-sm leading-relaxed text-[#e7e8df]">
            Keep itineraries, live chat, UPI expenses, and tamper-evident settlement
            balances in one trustworthy room built for Indian group travel.
          </p>

          <div className="grid grid-cols-2 gap-3 pt-2">
            <div className="rounded-2xl border border-white/10 bg-white/10 p-4 backdrop-blur-sm">
              <ShieldCheck className="mb-2 h-5 w-5 text-[#f1d99b]" />
              <p className="text-sm font-semibold">Verified Ledger</p>
              <p className="mt-0.5 text-xs text-[#e7e8df]/80">
                Hash-chained expenses you can audit anytime.
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/10 p-4 backdrop-blur-sm">
              <Users className="mb-2 h-5 w-5 text-[#f1d99b]" />
              <p className="text-sm font-semibold">Live Trip Rooms</p>
              <p className="mt-0.5 text-xs text-[#e7e8df]/80">
                Instant sync for budgets, stops &amp; crew updates.
              </p>
            </div>
          </div>
        </div>

        <p className="relative z-10 text-xs text-[#f1d99b]/80">
          Built for weekend getaways, road trips, and crew adventures.
        </p>
      </div>

      {/* Sign In Form Panel */}
      <div className="lg:col-span-6 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md space-y-6">
          <div className="lg:hidden flex items-center gap-2.5 justify-center mb-2">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#8b6a28] text-white shadow-md">
              <Compass className="h-5 w-5" />
            </div>
            <span className="text-xl font-extrabold text-slate-900">Tripper</span>
          </div>

          <div className="text-center lg:text-left">
            <h2 className="text-2xl font-bold text-slate-900">Welcome back</h2>
            <p className="mt-1.5 text-sm text-slate-500">
              Sign in to manage your trips, itinerary, and group balances.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 shadow-sm">
            <form className="space-y-4" onSubmit={handleSubmit} noValidate>
              <div>
                <label htmlFor="email" className="block text-xs font-semibold text-slate-700">
                  Email address
                </label>
                <input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  value={form.email}
                  onChange={handleChange}
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby={errors.email ? "login-email-error" : undefined}
                  className="mt-1.5 block w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#8b6a28] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#8b6a28]/20 transition"
                  placeholder="you@example.com"
                />
                {errors.email && (
                  <p id="login-email-error" className="mt-1 text-xs font-medium text-rose-600" role="alert">{errors.email}</p>
                )}
              </div>

              <div>
                <label htmlFor="password" className="block text-xs font-semibold text-slate-700">
                  Password
                </label>
                <input
                  id="password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  value={form.password}
                  onChange={handleChange}
                  aria-invalid={Boolean(errors.password)}
                  aria-describedby={errors.password ? "login-password-error" : undefined}
                  className="mt-1.5 block w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#8b6a28] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#8b6a28]/20 transition"
                  placeholder="••••••••"
                />
                {errors.password && (
                  <p id="login-password-error" className="mt-1 text-xs font-medium text-rose-600" role="alert">{errors.password}</p>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#8b6a28] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#72551f] focus:outline-none focus:ring-2 focus:ring-[#8b6a28]/40 disabled:cursor-not-allowed disabled:opacity-60 transition"
              >
                <LogIn className="h-4 w-4" />
                {submitting ? "Signing in..." : "Sign in"}
              </button>
            </form>

            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-slate-200" />
              <span className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">
                or
              </span>
              <div className="h-px flex-1 bg-slate-200" />
            </div>

            <GoogleAuthButton />

            <p className="mt-5 text-center text-xs text-slate-500">
              New to Tripper?{" "}
              <Link
                to="/register"
                className="font-semibold text-[#76591f] hover:text-[#523e17]"
              >
                Create an account
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Login;
