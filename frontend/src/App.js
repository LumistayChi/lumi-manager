import "./App.css";
import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { Toaster } from "sonner";
import { AuthProvider, useAuth } from "./context/AuthContext";
import Landing from "./pages/Landing";
import Login from "./pages/Login";
import DashboardLayout from "./pages/DashboardLayout";

// Route-level code splitting keeps the public landing/login bundle small and
// downloads each management screen only when the user actually opens it.
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Properties = lazy(() => import("./pages/Properties"));
const PropertyDetail = lazy(() => import("./pages/PropertyDetail"));
const RoomDetail = lazy(() => import("./pages/RoomDetail"));
const Tenants = lazy(() => import("./pages/Tenants"));
const Contracts = lazy(() => import("./pages/Contracts"));
const MeterReadings = lazy(() => import("./pages/MeterReadings"));
const Invoices = lazy(() => import("./pages/Invoices"));
const Finance = lazy(() => import("./pages/Finance"));
const InvoicePrint = lazy(() => import("./pages/InvoicePrint"));
const Notifications = lazy(() => import("./pages/Notifications"));
const Settings = lazy(() => import("./pages/Settings"));
const KnowledgeBase = lazy(() => import("./pages/KnowledgeBase"));

const PageLoader = () => (
  <div className="min-h-[240px] flex items-center justify-center text-sm text-slate-500">Đang tải trang...</div>
);

const Protected = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) return <div className="min-h-screen flex items-center justify-center text-slate-500">Đang tải...</div>;
  if (!user) return <Navigate to="/login" replace />;
  return children;
};

function App() {
  return (
    <AuthProvider>
      <Toaster position="top-right" richColors closeButton />
      <BrowserRouter>
        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Navigate to="/login" replace />} />
            <Route path="/invoices/:iid/print" element={<Protected><InvoicePrint /></Protected>} />
            <Route path="/app" element={<Protected><DashboardLayout /></Protected>}>
              <Route index element={<Dashboard />} />
              <Route path="properties" element={<Properties />} />
              <Route path="properties/:pid" element={<PropertyDetail />} />
              <Route path="rooms/:rid" element={<RoomDetail />} />
              <Route path="tenants" element={<Tenants />} />
              <Route path="contracts" element={<Contracts />} />
              <Route path="meter-readings" element={<MeterReadings />} />
              <Route path="invoices" element={<Invoices />} />
              <Route path="finance" element={<Finance />} />
              <Route path="notifications" element={<Notifications />} />
              <Route path="settings" element={<Settings />} />
              <Route path="knowledge" element={<KnowledgeBase />} />
            </Route>
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
