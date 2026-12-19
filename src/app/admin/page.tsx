import { redirect } from "next/navigation";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { getAllCategories } from "@/lib/categories";
import { listUsers } from "@/lib/users";
import { getCheckedItemBehavior, getShoppingScanLanguage } from "@/lib/settings";
import Header from "@/components/Header";
import AdminCategoryManager from "@/components/AdminCategoryManager";
import AdminAccountManager from "@/components/AdminAccountManager";
import AdminSettingsPanel from "@/components/AdminSettingsPanel";
import OnlineOnly from "@/components/OnlineOnly";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "ADMIN") redirect("/list");

  const categories = getAllCategories();
  const users = listUsers();
  const behavior = getCheckedItemBehavior();
  const scanLanguage = getShoppingScanLanguage();

  return (
    <OnlineOnly userId={user.id} admin><div className="spl-shell">
      <Header user={user} />

      <main className="spl-main">
        <AdminSettingsPanel behavior={behavior} scanLanguage={scanLanguage} />
        <Link href="/admin/recurring" className="spl-card spl-admin-images-link">
          <span><i className="fa-solid fa-repeat" aria-hidden="true" /> Recurring products &amp; dishes</span>
          <span aria-hidden="true">&#x3E;</span>
        </Link>
        <AdminCategoryManager categories={categories} />
        <Link href="/admin/images" className="spl-card spl-admin-images-link">
          <span><i className="fa-solid fa-images" aria-hidden="true" /> Images</span>
          <span aria-hidden="true">&#x3E;</span>
        </Link>
        <AdminAccountManager users={users} requestingUserId={user.id} />
      </main>

      <footer className="spl-footer">
        <Link href="/list" className="spl-link-muted">
          <i className="fa-solid fa-basket-shopping" aria-hidden="true" />
          Back to list
        </Link>
      </footer>
    </div></OnlineOnly>
  );
}
