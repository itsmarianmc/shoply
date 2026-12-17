import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ requireAdmin: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { createRecurringProductAction } from "@/app/admin/recurring/actions";

beforeEach(() => {
  vi.resetAllMocks();
  db.exec("DELETE FROM recurring_week_runs; DELETE FROM recurring_run_state; DELETE FROM recurring_dish_ingredients; DELETE FROM recurring_product_schedules; DELETE FROM recurring_dishes; DELETE FROM recurring_products;");
});

describe("recurring administration authorization", () => {
  it("requires server-verified admin access and ignores forged form role fields", async () => {
    vi.mocked(requireAdmin).mockRejectedValue(new Error("NUR_ADMIN_ERLAUBT"));
    const formData = new FormData();
    formData.set("name", "Milk");
    formData.set("quantity", "1");
    formData.set("unit", "bottle");
    formData.set("categoryId", "1");
    formData.set("role", "ADMIN");
    formData.set("isAdmin", "true");

    await expect(createRecurringProductAction({}, formData)).rejects.toThrow("NUR_ADMIN_ERLAUBT");
    expect(db.prepare("SELECT COUNT(*) AS count FROM recurring_products").get()).toEqual({ count: 0 });
  });
});
