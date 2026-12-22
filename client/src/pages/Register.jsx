import { useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, Circle, Compass, UserPlus } from "lucide-react";
import GoogleAuthButton from "../components/GoogleAuthButton.jsx";
import { useAuth } from "../context/useAuth.js";
import {
  getPasswordRequirements,
  isStrongPassword,
  isValidEmail,
} from "../utils/authValidation.js";

const Register = () => {
  const { register } = useAuth();
  const [form, setForm] = useState({
    username: "",
    email: "",
    password: "",
    confirmPassword: "",
  });
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const passwordRequirements = getPasswordRequirements(form.password);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: undefined }));
    }
  };

  const validate = () => {
    const nextErrors = {};
    if (!form.username.trim()) nextErrors.username = "Name is required";
    if (!form.email.trim()) nextErrors.email = "Email is required";
    else if (!isValidEmail(form.email)) {
      nextErrors.email = "Enter a valid email address";
    }
    if (!form.password) nextErrors.password = "Password is required";
    else if (!isStrongPassword(form.password)) {
      nextErrors.password =
        "Meet all password requirements before creating your account";
    }
    if (!form.confirmPassword) {
      nextErrors.confirmPassword = "Confirm your password";
    } else if (form.password !== form.confirmPassword) {
      nextErrors.confirmPassword = "Passwords do not match";
    }
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;
    setSubmitting(true);
    try {
      await register({
        username: form.username.trim(),
        email: form.email.trim().toLowerCase(),
        password: form.password,
      });
    } catch {
      // Toast handled in AuthContext
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 bg-[#f7f5ef] lg:grid-cols-12">
      <div className="travel-hero relative hidden flex-col justify-between overflow-hidden p-12 text-white lg:col-span-6 lg:flex">
        <div className="absolute right-0 top-0 h-72 w-72 rounded-full bg-[#d7b56d]/20 blur-3xl" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[#f1d99b]/30 bg-[#f1d99b]/15 backdrop-blur-md">
            <Compass className="h-6 w-6 text-[#f1d99b]" />
          </div>
          <span className="text-xl font-extrabold tracking-tight">Tripper</span>
        </div>

        <div className="relative z-10 max-w-md space-y-6">
          <h1 className="text-4xl font-extrabold leading-tight tracking-tight">
            One crew room for every mile of the journey.
          </h1>
          <ul className="space-y-3 text-sm text-[#e7e8df]">
            {[
              "Invite friends in seconds with a 6-character join code",
              "Smart budget optimizer keeps itinerary stops affordable",
              "Scan & log UPI payments directly into a verified ledger",
              "Automatic simplified settlements — fewer awkward transfers",
            ].map((point) => (
              <li key={point} className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#f1d99b]" />
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative z-10 text-xs text-[#f1d99b]/80">
          Free for your crew • Instant setup • Works great on mobile
        </p>
      </div>

      <div className="lg:col-span-6 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md space-y-6">
          <div className="lg:hidden flex items-center gap-2.5 justify-center mb-2">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#8b6a28] text-white shadow-md">
              <Compass className="h-5 w-5" />
            </div>
            <span className="text-xl font-extrabold text-slate-900">Tripper</span>
          </div>

          <div className="text-center lg:text-left">
            <h2 className="text-2xl font-bold text-slate-900">Create your account</h2>
            <p className="mt-1.5 text-sm text-slate-500">
              Start planning trips and splitting expenses with zero spreadsheets.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 shadow-sm">
            <form className="space-y-4" onSubmit={handleSubmit} noValidate>
              <div>
                <label htmlFor="username" className="block text-xs font-semibold text-slate-700">
                  Full name or username
                </label>
                <input
                  id="username"
                  name="username"
                  type="text"
                  autoComplete="name"
                  aria-invalid={Boolean(errors.username)}
                  aria-describedby={errors.username ? "username-error" : undefined}
                  value={form.username}
                  onChange={handleChange}
                  className="mt-1.5 block w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#8b6a28] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#8b6a28]/20 transition"
                  placeholder="e.g. Aarav"
                />
                {errors.username && (
                  <p id="username-error" className="mt-1 text-xs font-medium text-rose-600">
                    {errors.username}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="email" className="block text-xs font-semibold text-slate-700">
                  Email address
                </label>
                <input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby={errors.email ? "register-email-error" : undefined}
                  value={form.email}
                  onChange={handleChange}
                  className="mt-1.5 block w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#8b6a28] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#8b6a28]/20 transition"
                  placeholder="you@example.com"
                />
                {errors.email && (
                  <p id="register-email-error" className="mt-1 text-xs font-medium text-rose-600">
                    {errors.email}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="password" className="block text-xs font-semibold text-slate-700">
                    Password
                  </label>
                  <input
                    id="password"
                    name="password"
                    type="password"
                    autoComplete="new-password"
                    aria-invalid={Boolean(errors.password)}
                    aria-describedby={
                      errors.password
                        ? "password-requirements password-error"
                        : "password-requirements"
                    }
                    value={form.password}
                    onChange={handleChange}
                    className="mt-1.5 block w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#8b6a28] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#8b6a28]/20 transition"
                    placeholder="••••••••"
                  />
                  <ul
                    id="password-requirements"
                    className="mt-2 space-y-1 text-[11px] text-slate-500"
                    aria-label="Password requirements"
                    aria-live="polite"
                  >
                    {passwordRequirements.map(({ label, met }) => {
                      const RequirementIcon = met ? CheckCircle2 : Circle;
                      return (
                        <li
                          key={label}
                          className={`flex items-center gap-1.5 ${met ? "text-emerald-700" : ""}`}
                        >
                          <RequirementIcon className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{label}</span>
                        </li>
                      );
                    })}
                  </ul>
                  {errors.password && (
                    <p
                      id="password-error"
                      className="mt-1 text-xs font-medium text-rose-600"
                      role="alert"
                    >
                      {errors.password}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="confirmPassword"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Confirm
                  </label>
                  <input
                    id="confirmPassword"
                    name="confirmPassword"
                    type="password"
                    autoComplete="new-password"
                    aria-invalid={Boolean(errors.confirmPassword)}
                    aria-describedby={
                      errors.confirmPassword ? "confirm-password-error" : undefined
                    }
                    value={form.confirmPassword}
                    onChange={handleChange}
                    className="mt-1.5 block w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#8b6a28] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#8b6a28]/20 transition"
                    placeholder="••••••••"
                  />
                  {errors.confirmPassword && (
                    <p className="mt-1 text-xs font-medium text-rose-600">
                      <span id="confirm-password-error">{errors.confirmPassword}</span>
                    </p>
                  )}
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#8b6a28] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#72551f] focus:outline-none focus:ring-2 focus:ring-[#8b6a28]/40 disabled:cursor-not-allowed disabled:opacity-60 transition"
              >
                <UserPlus className="h-4 w-4" />
                {submitting ? "Creating account..." : "Create account"}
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
              Already have an account?{" "}
              <Link to="/login" className="font-semibold text-[#76591f] hover:text-[#523e17]">
                Sign in
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Register;
