import { TopBar } from "@/components/TopBar";
import { getCurrentUser } from "@/lib/auth";
import { isDemoMode } from "@/lib/config";

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  return (
    <>
      <TopBar demo={isDemoMode()} user={user} />
      <main className="flex flex-1 flex-col">{children}</main>
      <footer className="mx-auto w-full max-w-[1200px] px-6 py-10 text-[14px] text-graphite">
        Built on Sully Text to JSON and Sully M1. Every answer points to a page you can open. Plain code decides what is due from sample rules based on public USPSTF and CDC pages, which do not endorse this app. M1 only writes the lines, and plain code checks them. This app orders nothing and sends nothing: a person decides each gap. Not medical advice.
      </footer>
    </>
  );
}
