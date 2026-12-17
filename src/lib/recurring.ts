import "server-only";
import { db } from "./db";
import { normalizeItemName } from "./items";
import { getAllCategories } from "./categories";
import { bumpRevision } from "./revision";
import { parseQuantity, parseUnit, validateItemFields } from "./validation";

const TIME_ZONE = process.env.SHOPLY_TIMEZONE || "Europe/Berlin";
const SUNDAY_RUN_MINUTE = 18 * 60;

export interface RecurringProduct {
  id: number;
  name: string;
  category_id: number;
  category_name: string;
  quantity: number;
  unit: string | null;
  active: 0 | 1;
}

export interface RecurringIngredient {
  id: number;
  product_id: number;
  name: string;
  category_id: number;
  category_name: string;
  quantity: number;
  unit: string | null;
}

export interface RecurringDish {
  id: number;
  name: string;
  meals_per_week: number;
  active: 0 | 1;
  ingredients: RecurringIngredient[];
}

export interface RecurringAdminData {
  products: RecurringProduct[];
  dishes: RecurringDish[];
  categories: ReturnType<typeof getAllCategories>;
  nextRunAt: string;
  timeZone: string;
}

function localParts(date: Date, timeZone: string): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
} {
  const values = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const part = (type: string) => Number(values.find((value) => value.type === type)?.value);
  return {
    year: part("year"),
    month: part("month"),
    day: part("day"),
    hour: part("hour"),
    minute: part("minute"),
    second: part("second"),
  };
}

function dateKey(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function parseDateKey(key: string): [number, number, number] {
  const [year, month, day] = key.split("-").map(Number);
  if (year === undefined || month === undefined || day === undefined) {
    throw new Error("Invalid local date.");
  }
  return [year, month, day];
}

function addLocalDays(key: string, days: number): string {
  const [year, month, day] = parseDateKey(key);
  const result = new Date(Date.UTC(year, month - 1, day + days));
  return dateKey(result.getUTCFullYear(), result.getUTCMonth() + 1, result.getUTCDate());
}

function localDateTimeToDate(key: string, hour: number, minute: number, timeZone: string): Date {
  const [year, month, day] = parseDateKey(key);
  const targetAsUtc = Date.UTC(year, month - 1, day, hour, minute);
  let timestamp = targetAsUtc;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const actual = localParts(new Date(timestamp), timeZone);
    const actualAsUtc = Date.UTC(actual.year, actual.month - 1, actual.day, actual.hour, actual.minute, actual.second);
    timestamp += targetAsUtc - actualAsUtc;
  }
  return new Date(timestamp);
}

export function nextRecurringRunAt(now = new Date(), timeZone = TIME_ZONE): string {
  const local = localParts(now, timeZone);
  const today = dateKey(local.year, local.month, local.day);
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
  const minutes = local.hour * 60 + local.minute;
  const daysUntilSunday = weekday === 0 && minutes < SUNDAY_RUN_MINUTE ? 0 : weekday === 0 ? 7 : 7 - weekday;
  return localDateTimeToDate(addLocalDays(today, daysUntilSunday), 18, 0, timeZone).toISOString();
}

function weekStartForRun(now: Date, timeZone: string): string {
  const local = localParts(now, timeZone);
  const today = dateKey(local.year, local.month, local.day);
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
  const dateToUse = weekday === 0 && local.hour * 60 + local.minute >= SUNDAY_RUN_MINUTE
    ? addLocalDays(today, 1)
    : today;
  const dateWeekday = new Date(`${dateToUse}T00:00:00Z`).getUTCDay();
  const daysSinceMonday = (dateWeekday + 6) % 7;
  return addLocalDays(dateToUse, -daysSinceMonday);
}

function ensureRunState(now: Date, timeZone: string): void {
  db.prepare(
    "INSERT OR IGNORE INTO recurring_run_state (id, next_run_at) VALUES (1, ?)"
  ).run(nextRecurringRunAt(now, timeZone));
}

function validatedName(value: unknown): string {
  return validateItemFields(value).name;
}

function validatedQuantity(value: unknown): number {
  const quantity = parseQuantity(value);
  if (quantity === null) throw new Error("Quantity is required.");
  return quantity;
}

function validatedCategoryId(value: unknown): number {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error("Select a valid store/category.");
  if (!db.prepare("SELECT id FROM categories WHERE id = ?").get(id)) {
    throw new Error("The selected store/category no longer exists.");
  }
  return id;
}

function validatedFrequency(value: unknown): number {
  const frequency = Number(value);
  if (!Number.isInteger(frequency) || frequency < 1 || frequency > 21) {
    throw new Error("Weekly frequency must be between 1 and 21.");
  }
  return frequency;
}

function getOrCreateProduct(nameValue: unknown, categoryValue: unknown): number {
  const name = validatedName(nameValue);
  const normalizedName = normalizeItemName(name);
  const categoryId = validatedCategoryId(categoryValue);
  const existing = db.prepare("SELECT id FROM recurring_products WHERE normalized_name = ?")
    .get(normalizedName) as { id: number } | undefined;
  if (existing) {
    db.prepare("UPDATE recurring_products SET name = ?, category_id = ? WHERE id = ?")
      .run(name, categoryId, existing.id);
    return existing.id;
  }
  const result = db.prepare(
    "INSERT INTO recurring_products (name, normalized_name, category_id) VALUES (?, ?, ?)"
  ).run(name, normalizedName, categoryId);
  return Number(result.lastInsertRowid);
}

function updateProduct(
  productId: number,
  nameValue: unknown,
  categoryValue: unknown
): void {
  const name = validatedName(nameValue);
  const normalizedName = normalizeItemName(name);
  const categoryId = validatedCategoryId(categoryValue);
  const duplicate = db.prepare(
    "SELECT id FROM recurring_products WHERE normalized_name = ? AND id != ?"
  ).get(normalizedName, productId);
  if (duplicate) throw new Error("Another recurring product already uses this name.");
  const result = db.prepare(
    "UPDATE recurring_products SET name = ?, normalized_name = ?, category_id = ? WHERE id = ?"
  ).run(name, normalizedName, categoryId, productId);
  if (result.changes === 0) throw new Error("Recurring product not found.");
}

function cleanupProduct(productId: number): void {
  db.prepare(
    `DELETE FROM recurring_products
     WHERE id = ?
       AND NOT EXISTS (SELECT 1 FROM recurring_product_schedules WHERE product_id = ?)
       AND NOT EXISTS (SELECT 1 FROM recurring_dish_ingredients WHERE product_id = ?)`
  ).run(productId, productId, productId);
}

export function getRecurringAdminData(): RecurringAdminData {
  const products = db.prepare(
    `SELECT p.id, p.name, p.category_id, c.name AS category_name,
            s.quantity, s.unit, s.active
     FROM recurring_products p
     JOIN recurring_product_schedules s ON s.product_id = p.id
     JOIN categories c ON c.id = p.category_id
     ORDER BY p.name COLLATE NOCASE`
  ).all() as RecurringProduct[];
  const dishes = db.prepare(
    "SELECT id, name, meals_per_week, active FROM recurring_dishes ORDER BY name COLLATE NOCASE"
  ).all() as Omit<RecurringDish, "ingredients">[];
  const ingredients = db.prepare(
    `SELECT i.id, i.dish_id, p.id AS product_id, p.name, p.category_id,
            c.name AS category_name, i.quantity, i.unit
     FROM recurring_dish_ingredients i
     JOIN recurring_products p ON p.id = i.product_id
     JOIN categories c ON c.id = p.category_id
     ORDER BY p.name COLLATE NOCASE`
  ).all() as Array<RecurringIngredient & { dish_id: number }>;
  const state = db.prepare("SELECT next_run_at FROM recurring_run_state WHERE id = 1")
    .get() as { next_run_at: string } | undefined;
  return {
    products,
    dishes: dishes.map((dish) => ({
      ...dish,
      ingredients: ingredients.filter((ingredient) => ingredient.dish_id === dish.id),
    })),
    categories: getAllCategories(),
    nextRunAt: state?.next_run_at ?? nextRecurringRunAt(),
    timeZone: TIME_ZONE,
  };
}

export const createRecurringProduct = db.transaction((
  name: unknown,
  quantityValue: unknown,
  unitValue: unknown,
  categoryValue: unknown
): void => {
  const quantity = validatedQuantity(quantityValue);
  const unit = parseUnit(unitValue);
  const productId = getOrCreateProduct(name, categoryValue);
  db.prepare(
    `INSERT INTO recurring_product_schedules (product_id, quantity, unit)
     VALUES (?, ?, ?)
     ON CONFLICT(product_id) DO UPDATE SET quantity = excluded.quantity, unit = excluded.unit, active = 1`
  ).run(productId, quantity, unit);
  ensureRunState(new Date(), TIME_ZONE);
});

export const updateRecurringProduct = db.transaction((
  productId: number,
  name: unknown,
  quantityValue: unknown,
  unitValue: unknown,
  categoryValue: unknown
): void => {
  const quantity = validatedQuantity(quantityValue);
  const unit = parseUnit(unitValue);
  updateProduct(productId, name, categoryValue);
  const result = db.prepare(
    "UPDATE recurring_product_schedules SET quantity = ?, unit = ? WHERE product_id = ?"
  ).run(quantity, unit, productId);
  if (result.changes === 0) throw new Error("Recurring product not found.");
});

export const setRecurringProductActive = db.transaction((productId: number, active: boolean): void => {
  const result = db.prepare(
    "UPDATE recurring_product_schedules SET active = ? WHERE product_id = ?"
  ).run(active ? 1 : 0, productId);
  if (result.changes === 0) throw new Error("Recurring product not found.");
});

export const deleteRecurringProduct = db.transaction((productId: number): void => {
  const result = db.prepare("DELETE FROM recurring_product_schedules WHERE product_id = ?").run(productId);
  if (result.changes === 0) throw new Error("Recurring product not found.");
  cleanupProduct(productId);
});

export const createRecurringDish = db.transaction((
  nameValue: unknown,
  frequencyValue: unknown
): void => {
  const name = validatedName(nameValue);
  const frequency = validatedFrequency(frequencyValue);
  db.prepare("INSERT INTO recurring_dishes (name, meals_per_week) VALUES (?, ?)")
    .run(name, frequency);
  ensureRunState(new Date(), TIME_ZONE);
});

export const updateRecurringDish = db.transaction((
  dishId: number,
  nameValue: unknown,
  frequencyValue: unknown
): void => {
  const name = validatedName(nameValue);
  const frequency = validatedFrequency(frequencyValue);
  const result = db.prepare(
    "UPDATE recurring_dishes SET name = ?, meals_per_week = ? WHERE id = ?"
  ).run(name, frequency, dishId);
  if (result.changes === 0) throw new Error("Recurring dish not found.");
});

export const setRecurringDishActive = db.transaction((dishId: number, active: boolean): void => {
  const result = db.prepare("UPDATE recurring_dishes SET active = ? WHERE id = ?")
    .run(active ? 1 : 0, dishId);
  if (result.changes === 0) throw new Error("Recurring dish not found.");
});

export const deleteRecurringDish = db.transaction((dishId: number): void => {
  const products = db.prepare("SELECT product_id FROM recurring_dish_ingredients WHERE dish_id = ?")
    .all(dishId) as { product_id: number }[];
  const result = db.prepare("DELETE FROM recurring_dishes WHERE id = ?").run(dishId);
  if (result.changes === 0) throw new Error("Recurring dish not found.");
  for (const { product_id: productId } of products) cleanupProduct(productId);
});

export const createRecurringIngredient = db.transaction((
  dishId: number,
  name: unknown,
  quantityValue: unknown,
  unitValue: unknown,
  categoryValue: unknown
): void => {
  const quantity = validatedQuantity(quantityValue);
  const unit = parseUnit(unitValue);
  if (!db.prepare("SELECT id FROM recurring_dishes WHERE id = ?").get(dishId)) {
    throw new Error("Recurring dish not found.");
  }
  const productId = getOrCreateProduct(name, categoryValue);
  db.prepare(
    "INSERT INTO recurring_dish_ingredients (dish_id, product_id, quantity, unit) VALUES (?, ?, ?, ?)"
  ).run(dishId, productId, quantity, unit);
});

export const updateRecurringIngredient = db.transaction((
  dishId: number,
  ingredientId: number,
  name: unknown,
  quantityValue: unknown,
  unitValue: unknown,
  categoryValue: unknown
): void => {
  const quantity = validatedQuantity(quantityValue);
  const unit = parseUnit(unitValue);
  const ingredient = db.prepare(
    "SELECT id FROM recurring_dish_ingredients WHERE id = ? AND dish_id = ?"
  ).get(ingredientId, dishId);
  if (!ingredient) throw new Error("Recurring ingredient not found.");
  const { product_id: oldProductId } = db.prepare(
    "SELECT product_id FROM recurring_dish_ingredients WHERE id = ?"
  ).get(ingredientId) as { product_id: number };
  const productId = getOrCreateProduct(name, categoryValue);
  db.prepare("UPDATE recurring_dish_ingredients SET product_id = ?, quantity = ?, unit = ? WHERE id = ?")
    .run(productId, quantity, unit, ingredientId);
  if (productId !== oldProductId) cleanupProduct(oldProductId);
});

export const deleteRecurringIngredient = db.transaction((dishId: number, ingredientId: number): void => {
  const ingredient = db.prepare(
    "SELECT product_id FROM recurring_dish_ingredients WHERE id = ? AND dish_id = ?"
  ).get(ingredientId, dishId) as { product_id: number } | undefined;
  if (!ingredient) throw new Error("Recurring ingredient not found.");
  db.prepare("DELETE FROM recurring_dish_ingredients WHERE id = ?").run(ingredientId);
  cleanupProduct(ingredient.product_id);
});

interface ProductTotal {
  name: string;
  normalizedName: string;
  categoryId: number;
  unit: string | null;
  quantity: number;
}

function collectProductTotals(): ProductTotal[] {
  const totals = new Map<string, ProductTotal>();
  const add = (name: string, categoryId: number, quantity: number, unit: string | null) => {
    const normalizedName = normalizeItemName(name);
    const key = `${normalizedName}\u0000${unit ?? ""}`;
    const existing = totals.get(key);
    const nextQuantity = (existing?.quantity ?? 0) + quantity;
    if (!Number.isFinite(nextQuantity)) {
      throw new Error(`The recurring quantity for "${name}" is too large.`);
    }
    if (existing) existing.quantity = nextQuantity;
    else totals.set(key, { name, normalizedName, categoryId, unit, quantity });
  };

  const singles = db.prepare(
    `SELECT p.name, p.category_id, s.quantity, s.unit
     FROM recurring_product_schedules s
     JOIN recurring_products p ON p.id = s.product_id
     WHERE s.active = 1`
  ).all() as Array<{ name: string; category_id: number; quantity: number; unit: string | null }>;
  for (const product of singles) add(product.name, product.category_id, product.quantity, product.unit);

  const ingredients = db.prepare(
    `SELECT p.name, p.category_id, i.quantity, i.unit, d.meals_per_week
     FROM recurring_dish_ingredients i
     JOIN recurring_dishes d ON d.id = i.dish_id AND d.active = 1
     JOIN recurring_products p ON p.id = i.product_id`
  ).all() as Array<{
    name: string;
    category_id: number;
    quantity: number;
    unit: string | null;
    meals_per_week: number;
  }>;
  for (const ingredient of ingredients) {
    add(
      ingredient.name,
      ingredient.category_id,
      ingredient.quantity * ingredient.meals_per_week,
      ingredient.unit
    );
  }
  return [...totals.values()];
}

function runWeek(weekStart: string): number | null {
  const claim = db.prepare(
    "INSERT OR IGNORE INTO recurring_week_runs (week_start, item_count) VALUES (?, 0)"
  ).run(weekStart);
  if (claim.changes === 0) return null;

  const totals = collectProductTotals();
  const openItems = db.prepare(
    "SELECT id, name, quantity, unit FROM items WHERE status = 'ACTIVE' AND archived = 0"
  ).all() as Array<{ id: number; name: string; quantity: number | null; unit: string | null }>;
  const update = db.prepare("UPDATE items SET quantity = ? WHERE id = ?");
  const insert = db.prepare(
    `INSERT INTO items (name, quantity, unit, note, category_id, added_by_user_id, status, sort_order)
     VALUES (?, ?, ?, NULL, ?, NULL, 'ACTIVE', 0)`
  );
  let itemCount = 0;
  for (const total of totals) {
    const existing = openItems.find((item) =>
      normalizeItemName(item.name) === total.normalizedName &&
      item.unit === total.unit &&
      (item.quantity === null || Number.isFinite(item.quantity + total.quantity))
    );
    if (existing) {
      const quantity = (existing.quantity ?? 0) + total.quantity;
      existing.quantity = quantity;
      update.run(quantity, existing.id);
    } else {
      const result = insert.run(total.name, total.quantity, total.unit, total.categoryId);
      openItems.push({
        id: Number(result.lastInsertRowid),
        name: total.name,
        quantity: total.quantity,
        unit: total.unit,
      });
    }
    itemCount += 1;
  }
  db.prepare("UPDATE recurring_week_runs SET item_count = ? WHERE week_start = ?")
    .run(itemCount, weekStart);
  if (itemCount > 0) bumpRevision();
  return itemCount;
}

export function runRecurringWeek(weekStart: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(weekStart)) throw new Error("Invalid recurring week start.");
  return db.transaction(() => runWeek(weekStart))();
}

export function runDueRecurringWeek(now = new Date(), timeZone = TIME_ZONE): number | null {
  return db.transaction(() => {
    const state = db.prepare("SELECT next_run_at FROM recurring_run_state WHERE id = 1")
      .get() as { next_run_at: string } | undefined;
    if (!state || now.getTime() < new Date(state.next_run_at).getTime()) return null;
    const itemCount = runWeek(weekStartForRun(now, timeZone));
    db.prepare("UPDATE recurring_run_state SET next_run_at = ? WHERE id = 1")
      .run(nextRecurringRunAt(now, timeZone));
    return itemCount;
  })();
}

export function getNextRecurringRunAt(now = new Date(), timeZone = TIME_ZONE): string {
  const state = db.prepare("SELECT next_run_at FROM recurring_run_state WHERE id = 1")
    .get() as { next_run_at: string } | undefined;
  return state?.next_run_at ?? nextRecurringRunAt(now, timeZone);
}

export function getRecurringTimeZone(): string {
  return TIME_ZONE;
}

