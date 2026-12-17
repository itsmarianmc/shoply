import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getRecurringAdminData } from "@/lib/recurring";
import Header from "@/components/Header";
import AdminRecurringManager from "@/components/AdminRecurringManager";
import OnlineOnly from "@/components/OnlineOnly";

export const dynamic = "force-dynamic";

export default async function AdminRecurringPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "ADMIN") redirect("/list");
  const data = getRecurringAdminData();
  return (
    <OnlineOnly userId={user.id} admin><div className="spl-shell">
      <Header user={user} />
      <main className="spl-main">
        <AdminRecurringManager {...data} />
      </main>
      <footer className="spl-footer">
        <Link href="/admin" className="spl-link-muted">Back to admin</Link>
      </footer>
    </div></OnlineOnly>
  );
}
