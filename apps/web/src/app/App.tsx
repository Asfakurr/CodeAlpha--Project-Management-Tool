import { QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Link, Route, Routes } from "react-router-dom";
import { queryClient } from "../lib/queryClient";

function FoundationHome() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 text-slate-900">
      <section className="rounded-xl border border-slate-200 bg-white px-8 py-6 shadow-sm">
        <h1 className="text-xl font-semibold tracking-tight">APM Tools — Wave 0 Foundation</h1>
      </section>
    </main>
  );
}

function NotFoundFallback() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 text-slate-900">
      <section className="rounded-xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <h1 className="text-lg font-semibold">Page not found</h1>
        <Link className="mt-3 inline-block text-sm font-medium text-slate-700 underline" to="/">
          Return home
        </Link>
      </section>
    </main>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<FoundationHome />} />
          <Route path="*" element={<NotFoundFallback />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
