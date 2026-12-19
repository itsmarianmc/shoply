"use client";

import { useActionState } from "react";
import {
  createRecurringDishAction,
  createRecurringIngredientAction,
  createRecurringProductAction,
  deleteRecurringDishAction,
  deleteRecurringIngredientAction,
  deleteRecurringProductAction,
  setRecurringDishActiveAction,
  setRecurringProductActiveAction,
  updateRecurringDishAction,
  updateRecurringIngredientAction,
  updateRecurringProductAction,
  type RecurringActionState,
} from "@/app/admin/recurring/actions";
import type { Category } from "@/lib/types";
import type { RecurringDish, RecurringProduct } from "@/lib/recurring";
import { displayUnit } from "@/lib/presentation";
import { VALID_UNITS } from "@/lib/types";

function Feedback({ state }: { state: RecurringActionState }) {
  if (state.error) return <p className="spl-error" role="alert">{state.error}</p>;
  if (state.success) return <p className="spl-success" role="status">{state.success}</p>;
  return null;
}

function UnitField({ value = "" }: { value?: string | null }) {
  return (
    <select name="unit" className="spl-input" defaultValue={value ?? ""} aria-label="Unit">
      <option value="">No unit</option>
      {VALID_UNITS.map((unit) => <option key={unit} value={unit}>{displayUnit(unit)}</option>)}
    </select>
  );
}

function CategoryField({ categories, value }: { categories: Category[]; value?: number }) {
  return (
    <select name="categoryId" className="spl-input" defaultValue={String(value ?? categories[0]?.id ?? "")} required aria-label="Store/category">
      {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
    </select>
  );
}

function ProductFields({ categories, product }: { categories: Category[]; product?: RecurringProduct }) {
  return (
    <div className="spl-recurring-fields">
      {product && <input type="hidden" name="productId" value={product.id} />}
      <label className="spl-detail-label">
        <span className="spl-detail-label-text">Product</span>
        <input className="spl-input" name="name" defaultValue={product?.name} required maxLength={200} placeholder="e.g. Chicken breast" />
      </label>
      <label className="spl-detail-label">
        <span className="spl-detail-label-text">Quantity per week</span>
        <input className="spl-input" name="quantity" type="number" min="0.001" max="1000000" step="any" defaultValue={product?.quantity} required />
      </label>
      <label className="spl-detail-label">
        <span className="spl-detail-label-text">Unit</span>
        <UnitField value={product?.unit} />
      </label>
      <label className="spl-detail-label">
        <span className="spl-detail-label-text">Store/category</span>
        <CategoryField categories={categories} value={product?.category_id} />
      </label>
    </div>
  );
}

function CreateProductForm({ categories }: { categories: Category[] }) {
  const [state, action, pending] = useActionState<RecurringActionState, FormData>(createRecurringProductAction, {});
  return (
    <form action={action} className="spl-recurring-form">
      <ProductFields categories={categories} />
      <button className="spl-btn spl-btn-primary" disabled={pending}>Add product</button>
      <Feedback state={state} />
    </form>
  );
}

function ProductRow({ product, categories }: { product: RecurringProduct; categories: Category[] }) {
  const [editState, editAction, editPending] = useActionState<RecurringActionState, FormData>(updateRecurringProductAction, {});
  const [activeState, activeAction] = useActionState<RecurringActionState, FormData>(setRecurringProductActiveAction, {});
  const [deleteState, deleteAction] = useActionState<RecurringActionState, FormData>(deleteRecurringProductAction, {});
  return (
    <details className="spl-recurring-entry">
      <summary>
        <span>{product.name}</span>
        <span className="spl-recurring-summary-meta">{product.quantity} {product.unit ? displayUnit(product.unit) : ""} · {product.category_name} · {product.active ? "Active" : "Paused"}</span>
      </summary>
      <form action={editAction} className="spl-recurring-form">
        <ProductFields categories={categories} product={product} />
        <button className="spl-btn spl-btn-primary spl-btn-sm" disabled={editPending}>Save changes</button>
        <Feedback state={editState} />
      </form>
      <div className="spl-recurring-actions">
        <form action={activeAction}>
          <input type="hidden" name="productId" value={product.id} />
          <input type="hidden" name="active" value={product.active ? "0" : "1"} />
          <button className="spl-btn spl-btn-secondary spl-btn-sm">{product.active ? "Pause" : "Reactivate"}</button>
        </form>
        <form action={deleteAction} onSubmit={(event) => {
          if (!window.confirm(`Remove "${product.name}" from recurring products?`)) event.preventDefault();
        }}>
          <input type="hidden" name="productId" value={product.id} />
          <button className="spl-btn spl-btn-danger spl-btn-sm">Delete</button>
        </form>
      </div>
      <Feedback state={activeState} />
      <Feedback state={deleteState} />
    </details>
  );
}

function CreateDishForm() {
  const [state, action, pending] = useActionState<RecurringActionState, FormData>(createRecurringDishAction, {});
  return (
    <form action={action} className="spl-recurring-form">
      <div className="spl-recurring-fields spl-recurring-dish-fields">
        <label className="spl-detail-label">
          <span className="spl-detail-label-text">Dish</span>
          <input className="spl-input" name="name" required maxLength={200} placeholder="e.g. Chicken with rice" />
        </label>
        <label className="spl-detail-label">
          <span className="spl-detail-label-text">Meals per week</span>
          <input className="spl-input" name="mealsPerWeek" type="number" min="1" max="21" step="1" defaultValue="1" required />
        </label>
      </div>
      <button className="spl-btn spl-btn-primary" disabled={pending}>Add dish</button>
      <Feedback state={state} />
    </form>
  );
}

function IngredientFields({
  categories,
  ingredient,
}: {
  categories: Category[];
  ingredient?: RecurringDish["ingredients"][number];
}) {
  return (
    <div className="spl-recurring-fields">
      {ingredient && <input type="hidden" name="ingredientId" value={ingredient.id} />}
      <label className="spl-detail-label">
        <span className="spl-detail-label-text">Ingredient</span>
        <input className="spl-input" name="name" defaultValue={ingredient?.name} required maxLength={200} placeholder="e.g. Chicken breast" />
      </label>
      <label className="spl-detail-label">
        <span className="spl-detail-label-text">Amount per meal</span>
        <input className="spl-input" name="quantity" type="number" min="0.001" max="1000000" step="any" defaultValue={ingredient?.quantity} required />
      </label>
      <label className="spl-detail-label">
        <span className="spl-detail-label-text">Unit</span>
        <UnitField value={ingredient?.unit} />
      </label>
      <label className="spl-detail-label">
        <span className="spl-detail-label-text">Store/category</span>
        <CategoryField categories={categories} value={ingredient?.category_id} />
      </label>
    </div>
  );
}

function IngredientRow({ dishId, ingredient, categories }: {
  dishId: number;
  ingredient: RecurringDish["ingredients"][number];
  categories: Category[];
}) {
  const [editState, editAction, editPending] = useActionState<RecurringActionState, FormData>(updateRecurringIngredientAction, {});
  const [deleteState, deleteAction] = useActionState<RecurringActionState, FormData>(deleteRecurringIngredientAction, {});
  return (
    <details className="spl-recurring-ingredient">
      <summary>
        <span>{ingredient.name}</span>
        <span className="spl-recurring-summary-meta">{ingredient.quantity} {ingredient.unit ? displayUnit(ingredient.unit) : ""} per meal · {ingredient.category_name}</span>
      </summary>
      <form action={editAction} className="spl-recurring-form">
        <input type="hidden" name="dishId" value={dishId} />
        <IngredientFields categories={categories} ingredient={ingredient} />
        <button className="spl-btn spl-btn-primary spl-btn-sm" disabled={editPending}>Save ingredient</button>
        <Feedback state={editState} />
      </form>
      <form action={deleteAction} onSubmit={(event) => {
        if (!window.confirm(`Remove "${ingredient.name}" from this dish?`)) event.preventDefault();
      }}>
        <input type="hidden" name="dishId" value={dishId} />
        <input type="hidden" name="ingredientId" value={ingredient.id} />
        <button className="spl-btn spl-btn-danger spl-btn-sm">Remove ingredient</button>
        <Feedback state={deleteState} />
      </form>
    </details>
  );
}

function DishRow({ dish, categories }: { dish: RecurringDish; categories: Category[] }) {
  const [editState, editAction, editPending] = useActionState<RecurringActionState, FormData>(updateRecurringDishAction, {});
  const [activeState, activeAction] = useActionState<RecurringActionState, FormData>(setRecurringDishActiveAction, {});
  const [deleteState, deleteAction] = useActionState<RecurringActionState, FormData>(deleteRecurringDishAction, {});
  const [ingredientState, ingredientAction, ingredientPending] = useActionState<RecurringActionState, FormData>(createRecurringIngredientAction, {});
  return (
    <details className="spl-recurring-entry">
      <summary>
        <span>{dish.name}</span>
        <span className="spl-recurring-summary-meta">{dish.meals_per_week}× / week · {dish.active ? "Active" : "Paused"} · {dish.ingredients.length} ingredients</span>
      </summary>
      <form action={editAction} className="spl-recurring-form">
        <input type="hidden" name="dishId" value={dish.id} />
        <div className="spl-recurring-fields spl-recurring-dish-fields">
          <label className="spl-detail-label">
            <span className="spl-detail-label-text">Dish</span>
            <input className="spl-input" name="name" defaultValue={dish.name} required maxLength={200} />
          </label>
          <label className="spl-detail-label">
            <span className="spl-detail-label-text">Meals per week</span>
            <input className="spl-input" name="mealsPerWeek" type="number" min="1" max="21" step="1" defaultValue={dish.meals_per_week} required />
          </label>
        </div>
        <button className="spl-btn spl-btn-primary spl-btn-sm" disabled={editPending}>Save dish</button>
        <Feedback state={editState} />
      </form>
      <div className="spl-recurring-actions">
        <form action={activeAction}>
          <input type="hidden" name="dishId" value={dish.id} />
          <input type="hidden" name="active" value={dish.active ? "0" : "1"} />
          <button className="spl-btn spl-btn-secondary spl-btn-sm">{dish.active ? "Pause" : "Reactivate"}</button>
        </form>
        <form action={deleteAction} onSubmit={(event) => {
          if (!window.confirm(`Delete "${dish.name}" and its ingredients?`)) event.preventDefault();
        }}>
          <input type="hidden" name="dishId" value={dish.id} />
          <button className="spl-btn spl-btn-danger spl-btn-sm">Delete dish</button>
        </form>
      </div>
      <Feedback state={activeState} />
      <Feedback state={deleteState} />
      {dish.ingredients.length > 0 ? (
        <div className="spl-recurring-ingredients">
          {dish.ingredients.map((ingredient) => <IngredientRow key={ingredient.id} dishId={dish.id} ingredient={ingredient} categories={categories} />)}
        </div>
      ) : <p className="spl-list-empty">No ingredients yet. Add the ingredients and amounts used for one meal.</p>}
      <form action={ingredientAction} className="spl-recurring-form spl-recurring-add-ingredient">
        <input type="hidden" name="dishId" value={dish.id} />
        <h3>Add ingredient</h3>
        <IngredientFields categories={categories} />
        <button className="spl-btn spl-btn-primary" disabled={ingredientPending}>Add ingredient</button>
        <Feedback state={ingredientState} />
      </form>
    </details>
  );
}

export default function AdminRecurringManager({
  products,
  dishes,
  categories,
  nextRunAt,
  timeZone,
}: {
  products: RecurringProduct[];
  dishes: RecurringDish[];
  categories: Category[];
  nextRunAt: string;
  timeZone: string;
}) {
  const nextRun = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(nextRunAt));
  return (
    <>
      <section className="spl-card">
        <div className="spl-card-header">
          <span className="spl-card-icon"><i className="fa-solid fa-repeat" aria-hidden="true" /></span>
          <h1 className="spl-card-title">Recurring products</h1>
          {products.length > 0 && <span className="spl-card-count">{products.length}</span>}
        </div>
        <p className="spl-card-note">Automatically added to the shopping list every Sunday at 18:00 for the following week. Next run: {nextRun} ({timeZone}).</p>
        <CreateProductForm categories={categories} />
        {products.length ? (
          <div className="spl-recurring-list">{products.map((product) => <ProductRow key={product.id} product={product} categories={categories} />)}</div>
        ) : <div className="spl-list-empty">No recurring products yet.</div>}
      </section>

      <section className="spl-card">
        <div className="spl-card-header">
          <span className="spl-card-icon"><i className="fa-solid fa-utensils" aria-hidden="true" /></span>
          <h2 className="spl-card-title">Recurring dishes</h2>
          {dishes.length > 0 && <span className="spl-card-count">{dishes.length}</span>}
        </div>
        <p className="spl-card-note">Set ingredient quantities for one meal. Shoply multiplies them by the weekly frequency and combines matching products.</p>
        <CreateDishForm />
        {dishes.length ? (
          <div className="spl-recurring-list">{dishes.map((dish) => <DishRow key={dish.id} dish={dish} categories={categories} />)}</div>
        ) : <div className="spl-list-empty">No recurring dishes yet.</div>}
      </section>
    </>
  );
}
