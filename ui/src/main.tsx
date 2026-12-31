import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { ApiError, api } from "./api";
import { Loading } from "./components/bits";
import { Layout } from "./components/Layout";
import { ToastProvider } from "./components/Toast";
import { Costs } from "./pages/Costs";
import { CustomerPage } from "./pages/CustomerPage";
import { Customers } from "./pages/Customers";
import { Enquiries } from "./pages/Enquiries";
import { EnquiryPage } from "./pages/EnquiryPage";
import { Numbers } from "./pages/Numbers";
import { Overview } from "./pages/Overview";
import { Settings } from "./pages/Settings";
import { SignIn } from "./pages/SignIn";
import "./styles.css";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchInterval: 30_000,           // new enquiries appear without refreshing
      refetchOnWindowFocus: true,
      retry: (count, err) => !(err instanceof ApiError && [401, 403, 404].includes(err.status)) && count < 2,
    },
  },
});

function Protected() {
  const me = useQuery({ queryKey: ["me"], queryFn: api.me, refetchInterval: 60_000 });
  if (me.isLoading) return <main><Loading /></main>;
  if (me.error || !me.data) return <Navigate to="/signin" replace />;
  if (me.data.twoStepNeeded) return (         // nothing else opens until two-step login is set up
    <Routes>
      <Route element={<Layout me={me.data.name} setupOnly />}>
        <Route path="*" element={<Settings me={me.data} />} />
      </Route>
    </Routes>
  );
  return (
    <Routes>
      <Route element={<Layout me={me.data.name} />}>
        <Route index element={<Overview />} />
        <Route path="enquiries" element={<Enquiries />} />
        <Route path="enquiries/:id" element={<EnquiryPage />} />
        <Route path="clinics" element={<Customers />} />
        <Route path="clinics/:id" element={<CustomerPage />} />
        <Route path="customers" element={<Navigate to="/clinics" replace />} />
        <Route path="numbers" element={<Numbers />} />
        <Route path="costs" element={<Costs />} />
        <Route path="settings" element={<Settings me={me.data} />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/signin" element={<SignIn />} />
            <Route path="/*" element={<Protected />} />
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </QueryClientProvider>
  </StrictMode>,
);
