import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ScaleProvider } from './context/ScaleContext';
import { Layout } from './components/Layout/Layout';
import { LoginPage } from './pages/Login';
import { DashboardPage } from './pages/Dashboard';
import { LiveWeighingPage } from './pages/Weighing';
import { ProductsPage } from './pages/Products';
import { CategoriesPage } from './pages/Categories';
import { CalibrationPage } from './pages/Calibration';
import { InventoryPage } from './pages/Inventory';
import { TransactionsPage } from './pages/Transactions';
import { WarehousesPage } from './pages/Warehouses';
import { ScaleDevicesPage } from './pages/ScaleDevices';
import { ReportsPage } from './pages/Reports';
import { UsersPage } from './pages/Users';
import { AuditLogsPage } from './pages/AuditLogs';
import { KittingPage } from './pages/Kitting';
import { PurchaseOrdersPage } from './pages/PurchaseOrders';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-400 font-mono text-xs">
        Loading Workstation Session...
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
};

export const App: React.FC = () => {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />

            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <ScaleProvider>
                    <Layout />
                  </ScaleProvider>
                </ProtectedRoute>
              }
            >
              <Route index element={<DashboardPage />} />
              <Route path="weighing" element={<LiveWeighingPage />} />
              <Route path="products" element={<ProductsPage />} />
              <Route path="categories" element={<CategoriesPage />} />
              <Route path="calibration" element={<CalibrationPage />} />
              <Route path="inventory" element={<InventoryPage />} />
              <Route path="transactions" element={<TransactionsPage />} />
              <Route path="warehouses" element={<WarehousesPage />} />
              <Route path="scales" element={<ScaleDevicesPage />} />
              <Route path="reports" element={<ReportsPage />} />
              <Route path="users" element={<UsersPage />} />
              <Route path="audit-logs" element={<AuditLogsPage />} />
              <Route path="kits" element={<KittingPage />} />
              <Route path="purchase-orders" element={<PurchaseOrdersPage />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
};

export default App;
