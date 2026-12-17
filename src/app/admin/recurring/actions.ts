"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { assertPositiveSafeId } from "@/lib/validation";
import {
  createRecurringDish,
  createRecurringIngredient,
  createRecurringProduct,
  deleteRecurringDish,
  deleteRecurringIngredient,
  deleteRecurringProduct,
  setRecurringDishActive,
  setRecurringProductActive,
  updateRecurringDish,
  updateRecurringIngredient,
  updateRecurringProduct,
} from "@/lib/recurring";

export interface RecurringActionState {
  error?: string;
  success?: string;
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : "The recurring template could not be saved.";
}

function submittedActiveValue(formData: FormData): boolean {
  const active = formData.get("active");
  if (active !== "0" && active !== "1") throw new Error("Invalid recurring status.");
  return active === "1";
}

async function perform(action: () => void): Promise<RecurringActionState> {
  await requireAdmin();
  try {
    action();
    revalidatePath("/admin/recurring");
    revalidatePath("/admin");
    revalidatePath("/list");
    return { success: "Saved." };
  } catch (error) {
    return { error: message(error) };
  }
}

export async function createRecurringProductAction(
  _previous: RecurringActionState,
  formData: FormData
): Promise<RecurringActionState> {
  return perform(() => createRecurringProduct(
    formData.get("name"),
    formData.get("quantity"),
    formData.get("unit"),
    formData.get("categoryId")
  ));
}

export async function updateRecurringProductAction(
  _previous: RecurringActionState,
  formData: FormData
): Promise<RecurringActionState> {
  return perform(() => updateRecurringProduct(
    assertPositiveSafeId(formData.get("productId"), "Product ID"),
    formData.get("name"),
    formData.get("quantity"),
    formData.get("unit"),
    formData.get("categoryId")
  ));
}

export async function setRecurringProductActiveAction(
  _previous: RecurringActionState,
  formData: FormData
): Promise<RecurringActionState> {
  return perform(() => setRecurringProductActive(
    assertPositiveSafeId(formData.get("productId"), "Product ID"),
    submittedActiveValue(formData)
  ));
}

export async function deleteRecurringProductAction(
  _previous: RecurringActionState,
  formData: FormData
): Promise<RecurringActionState> {
  return perform(() => deleteRecurringProduct(assertPositiveSafeId(formData.get("productId"), "Product ID")));
}

export async function createRecurringDishAction(
  _previous: RecurringActionState,
  formData: FormData
): Promise<RecurringActionState> {
  return perform(() => createRecurringDish(formData.get("name"), formData.get("mealsPerWeek")));
}

export async function updateRecurringDishAction(
  _previous: RecurringActionState,
  formData: FormData
): Promise<RecurringActionState> {
  return perform(() => updateRecurringDish(
    assertPositiveSafeId(formData.get("dishId"), "Dish ID"),
    formData.get("name"),
    formData.get("mealsPerWeek")
  ));
}

export async function setRecurringDishActiveAction(
  _previous: RecurringActionState,
  formData: FormData
): Promise<RecurringActionState> {
  return perform(() => setRecurringDishActive(
    assertPositiveSafeId(formData.get("dishId"), "Dish ID"),
    submittedActiveValue(formData)
  ));
}

export async function deleteRecurringDishAction(
  _previous: RecurringActionState,
  formData: FormData
): Promise<RecurringActionState> {
  return perform(() => deleteRecurringDish(assertPositiveSafeId(formData.get("dishId"), "Dish ID")));
}

export async function createRecurringIngredientAction(
  _previous: RecurringActionState,
  formData: FormData
): Promise<RecurringActionState> {
  return perform(() => createRecurringIngredient(
    assertPositiveSafeId(formData.get("dishId"), "Dish ID"),
    formData.get("name"),
    formData.get("quantity"),
    formData.get("unit"),
    formData.get("categoryId")
  ));
}

export async function updateRecurringIngredientAction(
  _previous: RecurringActionState,
  formData: FormData
): Promise<RecurringActionState> {
  return perform(() => updateRecurringIngredient(
    assertPositiveSafeId(formData.get("dishId"), "Dish ID"),
    assertPositiveSafeId(formData.get("ingredientId"), "Ingredient ID"),
    formData.get("name"),
    formData.get("quantity"),
    formData.get("unit"),
    formData.get("categoryId")
  ));
}

export async function deleteRecurringIngredientAction(
  _previous: RecurringActionState,
  formData: FormData
): Promise<RecurringActionState> {
  return perform(() => deleteRecurringIngredient(
    assertPositiveSafeId(formData.get("dishId"), "Dish ID"),
    assertPositiveSafeId(formData.get("ingredientId"), "Ingredient ID")
  ));
}
