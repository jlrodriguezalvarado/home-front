import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { of } from 'rxjs';
import { ShoppingListComponent } from './shopping-list.component';
import { WeeklyMenuRepository } from '../repositories/weekly-menu.repository';
import { ProductRepository } from '../../products/product.repository';
import { CartService } from '../../shopping/cart.service';
import { Product } from '../../../core/models/shopping.models';
import { ShoppingListItem } from '../models/meal-planning.models';

describe('ShoppingListComponent', () => {
  let component: ShoppingListComponent;
  let cart: { mergeProductQuantity: jasmine.Spy };
  const product: Product = {
    id: 11,
    apiId: 'prod-1',
    name: 'Aji dulce por kg - pollera',
    originalPrice: 4,
    originalCurrency: 'USD',
    commerceId: 'store-1',
    presentationUnit: 'kg',
    extractionSource: '',
    extractionDate: '2026-01-01T00:00:00.000Z',
    isActive: true,
  };
  const item: ShoppingListItem = {
    productId: 'prod-1',
    productName: product.name,
    commerce: { id: 'store-1', name: 'La Pollera' },
    unit: 'kg',
    totalQuantity: '0.300',
    recipes: [],
  };

  beforeEach(async () => {
    cart = { mergeProductQuantity: jasmine.createSpy('mergeProductQuantity') };
    await TestBed.configureTestingModule({
      imports: [ShoppingListComponent],
      providers: [
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => null } } } },
        { provide: WeeklyMenuRepository, useValue: { shoppingList: () => of(null) } },
        { provide: ProductRepository, useValue: { get: () => of(product) } },
        { provide: CartService, useValue: cart },
      ],
    }).compileComponents();
    component = TestBed.createComponent(ShoppingListComponent).componentInstance;
  });

  it('should add a shopping list product to the cart with its quantity', () => {
    component.addItemToCart(item);
    expect(cart.mergeProductQuantity).toHaveBeenCalledWith(product, 0.3);
  });

  it('should add every product when adding the whole list', () => {
    component.shoppingList.set({
      weeklyMenuId: 'menu-1',
      weeklyMenuName: 'Semana I',
      items: [item],
      withoutProduct: [],
    });
    component.addAllToCart();
    expect(cart.mergeProductQuantity).toHaveBeenCalledWith(product, 0.3);
  });
});
