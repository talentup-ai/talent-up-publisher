import { redirect } from "next/navigation";
import { isAuthenticated } from "@/lib/auth";
import { Navbar } from "@/components/Navbar";
import { CalendarView } from "@/components/CalendarView";

export default async function CalendarPage() {
  if (!(await isAuthenticated())) {
    redirect("/login");
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <CalendarView />
      </main>
    </div>
  );
}
