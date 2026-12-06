import {
  Component,
  computed,
  inject,
  OnInit,
  signal,
  ChangeDetectionStrategy,
} from '@angular/core';

import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, forkJoin, map, of } from 'rxjs';
import { WeeklyMenuRepository } from '../repositories/weekly-menu.repository';
import { ShoppingList, ShoppingListItem } from '../models/meal-planning.models';
import { Product } from '../../../core/models/shopping.models';
import { ProductRepository } from '../../products/product.repository';
import { CartService } from '../../shopping/cart.service';
import { normalizeQuantityForUnit } from '../../shopping/utils/presentation-unit.utils';
import { I18nService } from '../../../core/i18n/i18n.service';
import { ToastService } from '../../../shared/services/toast.service';
import { LoadingStateComponent } from '../../../shared/components/loading-state.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state.component';
import { ErrorStateComponent } from '../../../shared/components/error-state.component';

interface CommerceGroup {
  commerceName: string;
  items: ShoppingListItem[];
}

@Component({
  selector: 'app-shopping-list',
  standalone: true,
  imports: [RouterLink, LoadingStateComponent, EmptyStateComponent, ErrorStateComponent],
  templateUrl: './shopping-list.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './shopping-list.component.scss',
})
export class ShoppingListComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  repo = inject(WeeklyMenuRepository);
  private readonly productRepo = inject(ProductRepository);
  private readonly cart = inject(CartService);
  i18n = inject(I18nService);
  toast = inject(ToastService);
  shoppingList = signal<ShoppingList | null>(null);
  loading = signal(false);
  error = signal(false);
  addingAll = signal(false);
  private readonly addingProductIds = signal<Set<string>>(new Set());
  groupedItems = computed(() => this.groupByCommerce(this.shoppingList()?.items ?? []));

  ngOnInit() {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) {
      this.error.set(true);
      return;
    }
    this.load(id);
  }

  load(id: string) {
    this.loading.set(true);
    this.error.set(false);
    this.repo.shoppingList(id).subscribe({
      next: (list) => {
        this.shoppingList.set(list);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.error.set(true);
      },
    });
  }

  groupByCommerce(items: ShoppingListItem[]): CommerceGroup[] {
    const map = new Map<string, ShoppingListItem[]>();
    for (const item of items) {
      const key = item.commerce?.name ?? (this.i18n.lang() === 'en' ? 'No store' : 'Sin tienda');
      const group = map.get(key) ?? [];
      group.push(item);
      map.set(key, group);
    }
    return Array.from(map.entries()).map(([commerceName, groupItems]) => ({
      commerceName,
      items: groupItems,
    }));
  }

  isAdding(productId: string): boolean {
    return this.addingAll() || this.addingProductIds().has(productId);
  }

  addItemToCart(item: ShoppingListItem) {
    if (this.isAdding(item.productId)) return;
    this.addingProductIds.update((ids) => new Set(ids).add(item.productId));
    this.productRepo.get(item.productId).subscribe({
      next: (product) => {
        const added = this.pushToCart(item, product);
        if (added) this.toast.success(this.i18n.t('addToCart'));
        else this.toast.error(this.i18n.lang() === 'en' ? 'Could not add to cart' : 'No se pudo añadir al carrito');
        this.finishAdding(item.productId);
      },
      error: () => {
        this.toast.error(this.i18n.lang() === 'en' ? 'Could not add to cart' : 'No se pudo añadir al carrito');
        this.finishAdding(item.productId);
      },
    });
  }

  addGroupToCart(items: ShoppingListItem[]) {
    this.addItemsToCart(items);
  }

  addAllToCart() {
    this.addItemsToCart(this.shoppingList()?.items ?? []);
  }

  printList() {
    window.print();
  }

  async copyToClipboard() {
    const list = this.shoppingList();
    if (!list) return;
    const lines: string[] = [list.weeklyMenuName, ''];
    for (const group of this.groupedItems()) {
      lines.push(group.commerceName);
      for (const item of group.items) {
        lines.push(`- ${item.productName}: ${item.totalQuantity} ${item.unit}`);
      }
      lines.push('');
    }
    if (list.withoutProduct.length) {
      lines.push(this.i18n.t('withoutProduct'));
      for (const item of list.withoutProduct) {
        lines.push(`- ${item.ingredientName}: ${item.totalQuantity} ${item.unit}`);
      }
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      this.toast.success(this.i18n.t('copyToClipboard'));
    } catch {
      this.toast.error(this.i18n.lang() === 'en' ? 'Copy failed' : 'Error al copiar');
    }
  }

  recipeUsageText(recipes: { recipeName: string; quantity: string }[]): string {
    return recipes.map((r) => `${r.recipeName} (${r.quantity})`).join(', ');
  }

  private addItemsToCart(items: ShoppingListItem[]) {
    if (!items.length || this.addingAll()) return;
    this.addingAll.set(true);
    forkJoin(
      items.map((item) =>
        this.productRepo.get(item.productId).pipe(
          map((product) => ({ item, product })),
          catchError(() => of(null)),
        ),
      ),
    ).subscribe((results) => {
      let added = 0;
      for (const result of results) {
        if (result && this.pushToCart(result.item, result.product)) added += 1;
      }
      this.addingAll.set(false);
      if (added > 0) {
        this.toast.success(
          this.i18n.lang() === 'en'
            ? `${added} added to cart`
            : `${added} añadidos al carrito`,
        );
        return;
      }
      this.toast.error(this.i18n.lang() === 'en' ? 'Could not add to cart' : 'No se pudo añadir al carrito');
    });
  }

  private pushToCart(item: ShoppingListItem, product: Product): boolean {
    const quantity = Number(String(item.totalQuantity).replace(',', '.'));
    if (!Number.isFinite(quantity) || quantity <= 0) return false;
    const commerceId = product.commerceId?.trim() || item.commerce?.id || '';
    const snapshot = commerceId && product.commerceId !== commerceId ? { ...product, commerceId } : product;
    const normalized = normalizeQuantityForUnit(quantity, snapshot.presentationUnit);
    if (normalized <= 0) return false;
    this.cart.mergeProductQuantity(snapshot, normalized);
    return true;
  }

  private finishAdding(productId: string) {
    this.addingProductIds.update((ids) => {
      const next = new Set(ids);
      next.delete(productId);
      return next;
    });
  }
}
