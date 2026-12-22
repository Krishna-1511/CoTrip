import { Navigate, Outlet, Route, Routes, Link } from "react-router-dom";
import { Compass, Map, ShieldCheck } from "lucide-react";
import { useAuth } from "./context/useAuth.js";
import Login from "./pages/Login.jsx";
import Register from "./pages/Register.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import TripRoom from "./pages/TripRoom.jsx";

const ProtectedRoute = () => {
  const { isAuthenticated, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-600 text-white shadow-lg shadow-teal-600/20">
            <Compass className="h-6 w-6 animate-pulse" />
          </div>
          <p className="text-sm font-medium text-slate-600">Loading Tripper...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return <Outlet />;
};

const AuthRedirect = ({ children }) => {
  const { isAuthenticated } = useAuth();
  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }
  return children;
};

const App = () => {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <Routes>
        <Route
          path="/login"
          element={
            <AuthRedirect>
              <Login />
            </AuthRedirect>
          }
        />
        <Route
          path="/register"
          element={
            <AuthRedirect>
              <Register />
            </AuthRedirect>
          }
        />

        <Route element={<ProtectedRoute />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/trip/:id" element={<TripRoom />} />
        </Route>

        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
      <footer className="border-t border-slate-200 bg-white/90 px-4 py-7">
        <div className="mx-auto flex max-w-7xl flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1e2d27] text-[#f1d99b]"><Compass className="h-5 w-5" /></span>
            <div><p className="font-bold text-slate-900">Tripper</p><p className="text-xs text-slate-500">Good trips are better shared.</p></div>
          </div>
          <nav aria-label="Footer navigation" className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-600">
            <Link className="inline-flex items-center gap-1.5 hover:text-teal-700" to="/dashboard"><Map className="h-4 w-4" /> Dashboard</Link>
            <a className="hover:text-teal-700" href="/#how-it-works">How it works</a>
            <a className="inline-flex items-center gap-1.5 hover:text-teal-700" href="/#privacy"><ShieldCheck className="h-4 w-4" /> Privacy &amp; data</a>
          </nav>
          <p className="text-xs text-slate-500">© 2026 Tripper. All rights reserved.</p>
        </div>
      </footer>
    </div>
  );
};

export default App;
