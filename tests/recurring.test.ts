import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createCategory, deleteCategory, getDefaultCategoryId } from "@/lib/categories";
import {
  createRecurringIngredient,
  createRecurringProduct,
  deleteRecurringDish,
  deleteRecurringIngredient,
  runDueRecurringWeek,
  runRecurringWeek,
  setRecurringDishActive,
  setRecurringProductActive,
  updateRecurringDish,
  updateRecurringIngredient,
  updateRecurringProduct,
  nextRecurringRunAt,
} from "@/lib/recurring";

let defaultCategoryId: number;
let meatCategoryId: number;
let produceCategoryId: number;

function itemRows(name: string) {
  return db.prepare("SELECT * FROM items WHERE lower(name) = lower(?) ORDER BY id").all(name) as Array<{
    id: number;
    name: string;
    quantity: number | null;
    unit: string | null;
    category_id: number;
    status: string;
    archived: number;
  }>;
}

beforeEach(() => {
  db.exec(`
    DELETE FROM recurring_week_runs;
    DELETE FROM recurring_run_state;
    DELETE FROM recurring_dish_ingredients;
    DELETE FROM recurring_product_schedules;
    DELETE FROM recurring_dishes;
    DELETE FROM recurring_products;
    DELETE FROM items;
    DELETE FROM categories WHERE is_default = 0;
  `);
  defaultCategoryId = getDefaultCategoryId();
  createCategory("Meat");
  createCategory("Produce");
  meatCategoryId = (db.prepare("SELECT id FROM categories WHERE name = 'Meat'").get() as { id: number }).id;
  produceCategoryId = Number((db.prepare("SELECT id FROM categories WHERE name = 'Produce'").get() as { id: number }).id);
});

describe("recurring weekly shopping list", () => {
  it("multiplies dish ingredients and combines repeated products with one-off recurring products and open items", () => {
    const dinner = Number(db.prepare("INSERT INTO recurring_dishes (name, meals_per_week) VALUES ('Chicken and rice', 4)").run().lastInsertRowid);
    createRecurringIngredient(dinner, "Chicken", 150, "g", meatCategoryId);
    createRecurringIngredient(dinner, "Rice", 75, "g", produceCategoryId);
    const soup = Number(db.prepare("INSERT INTO recurring_dishes (name, meals_per_week) VALUES ('Chicken soup', 2)").run().lastInsertRowid);
    createRecurringIngredient(soup, " chicken ", 50, "g", produceCategoryId);
    createRecurringProduct("CHICKEN", 100, "g", defaultCategoryId);
    db.prepare(
      `INSERT INTO items (name, quantity, unit, category_id, status)
       VALUES ('Chicken', 200, 'g', ?, 'ACTIVE')`
    ).run(defaultCategoryId);

    expect(runRecurringWeek("2026-03-02")).toBe(2);
    expect(itemRows("chicken")).toHaveLength(1);
    expect(itemRows("chicken")[0]).toMatchObject({ quantity: 1000, unit: "g", category_id: defaultCategoryId });
    expect(itemRows("rice")).toHaveLength(1);
    expect(itemRows("rice")[0]).toMatchObject({ quantity: 300, unit: "g", category_id: produceCategoryId });
    expect(runRecurringWeek("2026-03-02")).toBeNull();
    expect(itemRows("chicken")[0]!.quantity).toBe(1000);
  });

  it("keeps different units separate while merging matching units into an open item", () => {
    const pastaDish = Number(db.prepare("INSERT INTO recurring_dishes (name, meals_per_week) VALUES ('Pasta', 2)").run().lastInsertRowid);
    const bakeDish = Number(db.prepare("INSERT INTO recurring_dishes (name, meals_per_week) VALUES ('Baking', 1)").run().lastInsertRowid);
    createRecurringIngredient(pastaDish, "Flour", 1, "kg", produceCategoryId);
    createRecurringIngredient(bakeDish, "flour", 500, "g", produceCategoryId);
    db.prepare(
      `INSERT INTO items (name, quantity, unit, category_id, status)
       VALUES ('Flour', 2, 'kg', ?, 'ACTIVE')`
    ).run(defaultCategoryId);

    expect(runRecurringWeek("2026-03-09")).toBe(2);
    expect(itemRows("flour").map(({ quantity, unit }) => ({ quantity, unit }))).toEqual([
      { quantity: 4, unit: "kg" },
      { quantity: 500, unit: "g" },
    ]);
  });

  it("adds the scheduled amount to an open matching item whose quantity was unspecified", () => {
    createRecurringProduct("Bread", 2, "piece", defaultCategoryId);
    db.prepare(
      `INSERT INTO items (name, quantity, unit, category_id, status)
       VALUES ('Bread', NULL, 'piece', ?, 'ACTIVE')`
    ).run(defaultCategoryId);

    expect(runRecurringWeek("2026-03-11")).toBe(1);
    expect(itemRows("bread")).toHaveLength(1);
    expect(itemRows("bread")[0]).toMatchObject({ quantity: 2, unit: "piece" });
  });

  it("skips paused templates and respects edits only on the next run", () => {
    const dish = Number(db.prepare("INSERT INTO recurring_dishes (name, meals_per_week) VALUES ('Soup', 2)").run().lastInsertRowid);
    createRecurringIngredient(dish, "Carrots", 2, "piece", produceCategoryId);
    createRecurringProduct("Bread", 1, "piece", defaultCategoryId);
    const breadId = (db.prepare(
      "SELECT s.product_id FROM recurring_product_schedules s JOIN recurring_products p ON p.id = s.product_id WHERE p.name = 'Bread'"
    ).get() as { product_id: number }).product_id;

    setRecurringProductActive(breadId, false);
    setRecurringDishActive(dish, false);
    expect(runRecurringWeek("2026-03-16")).toBe(0);
    expect(itemRows("bread")).toHaveLength(0);
    expect(itemRows("carrots")).toHaveLength(0);

    setRecurringProductActive(breadId, true);
    setRecurringDishActive(dish, true);
    expect(runRecurringWeek("2026-03-23")).toBe(2);
    updateRecurringProduct(breadId, "Bread", 3, "piece", defaultCategoryId);
    updateRecurringDish(dish, "Soup", 4);
    updateRecurringIngredient(dish, (db.prepare(
      "SELECT id FROM recurring_dish_ingredients WHERE dish_id = ?"
    ).get(dish) as { id: number }).id, "Carrots", 1, "piece", produceCategoryId);
    expect(itemRows("bread")[0]!.quantity).toBe(1);
    expect(itemRows("carrots")[0]!.quantity).toBe(4);
    expect(runRecurringWeek("2026-03-30")).toBe(2);
    expect(itemRows("bread")[0]!.quantity).toBe(4);
    expect(itemRows("carrots")[0]!.quantity).toBe(8);
  });

  it("uses the shared product category for ingredients across dishes", () => {
    const dishA = Number(db.prepare("INSERT INTO recurring_dishes (name, meals_per_week) VALUES ('Dish A', 1)").run().lastInsertRowid);
    const dishB = Number(db.prepare("INSERT INTO recurring_dishes (name, meals_per_week) VALUES ('Dish B', 1)").run().lastInsertRowid);
    createRecurringIngredient(dishA, "Tomatoes", 2, "piece", produceCategoryId);
    createRecurringIngredient(dishB, "tomatoes", 3, "piece", meatCategoryId);

    expect(runRecurringWeek("2026-04-06")).toBe(1);
    expect(itemRows("tomatoes")[0]).toMatchObject({ quantity: 5, category_id: meatCategoryId });
  });

  it("moves recurring product defaults to the default category when a store is deleted", () => {
    createRecurringProduct("Olive oil", 1, "bottle", meatCategoryId);
    deleteCategory(meatCategoryId);
    expect(db.prepare("SELECT category_id FROM recurring_products WHERE name = 'Olive oil'").get())
      .toEqual({ category_id: defaultCategoryId });
  });

  it("claims a due week once and schedules the following Sunday in the configured timezone", () => {
    createRecurringProduct("Milk", 1, "bottle", defaultCategoryId);
    db.prepare("UPDATE recurring_run_state SET next_run_at = ? WHERE id = 1")
      .run("2026-03-01T18:00:00.000Z");
    const now = new Date("2026-03-01T18:05:00.000Z");

    expect(runDueRecurringWeek(now, "Europe/Berlin")).toBe(1);
    expect(runDueRecurringWeek(now, "Europe/Berlin")).toBeNull();
    expect(db.prepare("SELECT week_start FROM recurring_week_runs").all()).toEqual([{ week_start: "2026-03-02" }]);
    expect(db.prepare("SELECT next_run_at FROM recurring_run_state WHERE id = 1").get())
      .toEqual({ next_run_at: "2026-03-08T17:00:00.000Z" });
  });

  it("calculates Sunday run times across daylight-saving changes", () => {
    expect(nextRecurringRunAt(new Date("2026-03-22T11:00:00.000Z"), "Europe/Berlin"))
      .toBe("2026-03-22T17:00:00.000Z");
    expect(nextRecurringRunAt(new Date("2026-10-25T18:30:00.000Z"), "Europe/Berlin"))
      .toBe("2026-11-01T17:00:00.000Z");
  });

  it("removes dishes and ingredients without leaving orphaned recurring products", () => {
    const dish = Number(db.prepare("INSERT INTO recurring_dishes (name, meals_per_week) VALUES ('Dish', 1)").run().lastInsertRowid);
    createRecurringIngredient(dish, "Beans", 1, "can", defaultCategoryId);
    const ingredientId = (db.prepare("SELECT id FROM recurring_dish_ingredients WHERE dish_id = ?")
      .get(dish) as { id: number }).id;
    deleteRecurringIngredient(dish, ingredientId);
    expect(db.prepare("SELECT COUNT(*) AS count FROM recurring_products").get()).toEqual({ count: 0 });
    createRecurringIngredient(dish, "Beans", 1, "can", defaultCategoryId);
    deleteRecurringDish(dish);
    expect(db.prepare("SELECT COUNT(*) AS count FROM recurring_products").get()).toEqual({ count: 0 });
  });
});
