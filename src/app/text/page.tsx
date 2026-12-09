import { redirect } from "next/navigation";
import { isAuthenticated } from "@/lib/auth";
import { Navbar } from "@/components/Navbar";
import { TextPostUploader } from "@/components/TextPostUploader";

export default async function TextPostPage() {
  if (!(await isAuthenticated())) {
    redirect("/login");
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <TextPostUploader />
      </main>
    </div>
  );
}
