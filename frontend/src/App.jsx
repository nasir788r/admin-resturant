import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import Layout from './components/Layout';
import { AuthProvider } from './auth/AuthContext';
import AppToaster from './components/Toast/AppToaster';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const Orders = lazy(() => import('./pages/Orders'));
const Reservations = lazy(() => import('./pages/Reservations'));
const Tables = lazy(() => import('./pages/Tables'));
const Menu = lazy(() => import('./pages/Menu'));
const Customers = lazy(() => import('./pages/Customers'));
const Payments = lazy(() => import('./pages/Payments'));
const Reports = lazy(() => import('./pages/Reports/Reports'));
const Settings = lazy(() => import('./pages/Settings'));
const ResourcePage = lazy(() => import('./pages/ResourcePage'));
const BusinessManagementPage = lazy(() => import('./pages/BusinessManagementPage'));
const StaffManagementPage = lazy(() => import('./pages/StaffManagementPage'));
const Notifications = lazy(() => import('./pages/Notifications'));
const PaymentSettings = lazy(() => import('./pages/PaymentSettings'));
const CateringEvents = lazy(() => import('./pages/CateringEvents'));
const DeliveryManagement = lazy(() => import('./pages/DeliveryManagement'));
const Complaints = lazy(() => import('./pages/Complaints'));
const WebsiteManagement = lazy(() => import('./pages/WebsiteManagement'));
const AdminLogin = lazy(() => import('./pages/AdminLogin'));

const ScrollToTop = () => {
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0 });
  }, [pathname]);

  return null;
};

const AppRoutes = () => {
  return (
    <Routes>
      <Route path="/login" element={<AdminLogin />} />
      <Route path="/" element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="orders" element={<Orders />} />
        <Route path="reservations" element={<Reservations />} />
        <Route path="tables" element={<Tables />} />
        <Route path="menu" element={<Menu />} />
        <Route path="customers" element={<Customers />} />
        <Route path="payments" element={<Payments />} />
        <Route path="payment-settings" element={<PaymentSettings />} />
        <Route path="reports" element={<Reports />} />
        <Route path="settings" element={<Settings />} />
        <Route path="categories" element={<ResourcePage resource="categories" title="Categories" />} />
        <Route path="deliveries" element={<DeliveryManagement />} />
        <Route path="offers" element={<BusinessManagementPage resource="offers" />} />
        <Route path="complaints" element={<Complaints />} />
        <Route path="catering" element={<CateringEvents />} />
        <Route path="staff" element={<StaffManagementPage />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="website" element={<WebsiteManagement />} />
        <Route path="activity" element={<ResourcePage resource="activity" title="Activity Logs" />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
};

const App = () => (
  <AuthProvider>
    <AppToaster />
    <BrowserRouter>
      <ScrollToTop />
      <Suspense fallback={<div className="loading-state">Loading admin workspace...</div>}>
        <AppRoutes />
      </Suspense>
    </BrowserRouter>
  </AuthProvider>
);

export default App;
