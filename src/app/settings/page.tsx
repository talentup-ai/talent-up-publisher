import { Suspense } from "react";
import { redirect } from "next/navigation";
import { isAuthenticated } from "@/lib/auth";
import { Navbar } from "@/components/Navbar";
import { SettingsView } from "@/components/SettingsView";

export default async function SettingsPage() {
  if (!(await isAuthenticated())) {
    redirect("/login");
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />
      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
        <Suspense fallback={<div className="p-8 text-sm text-slate-500">Memuat...</div>}>
          <SettingsView />
        </Suspense>
      </main>
    </div>
  );
}
