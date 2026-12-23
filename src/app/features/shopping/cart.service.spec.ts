import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { of, Subject } from 'rxjs';
import { CartService } from './cart.service';
import { CartStorageService } from './cart-storage.service';
import { CartRepository, DraftCart } from './cart.repository';
import { AuthService } from '../../core/auth/auth.service';
import { CartItem, Product } from '../../core/models/shopping.models';
import { HttpClientTestingModule } from '@angular/common/http/testing';

describe('CartService', () => {
  let service: CartService;
  let storage: CartStorageService;
  let cartRepo: {
    getCurrent: jasmine.Spy;
    syncCurrent: jasmine.Spy;
    refreshPrices: jasmine.Spy;
  };
  const loggedOut$ = new Subject<void>();
  let authenticated = false;

  const kgProduct: Product = {
    id: 101,
    apiId: 'uuid-kg',
    name: 'Rice',
    originalPrice: 10,
    originalCurrency: 'USD',
    commerceId: 'c1',
    presentationUnit: 'kg',
    extractionSource: '',
    extractionDate: '2026-01-01T00:00:00.000Z',
    isActive: true,
  };

  const unitProduct: Product = {
    id: 202,
    apiId: 'uuid-unit',
    name: 'Bread',
    originalPrice: 3,
    originalCurrency: 'USD',
    commerceId: 'c1',
    presentationUnit: 'unit',
    extractionSource: '',
    extractionDate: '2026-01-01T00:00:00.000Z',
    isActive: true,
  };

  beforeEach(() => {
    localStorage.clear();
    authenticated = false;
    cartRepo = {
      getCurrent: jasmine.createSpy('getCurrent').and.returnValue(
        of({ id: '', status: 'draft', filterCommerceId: null, items: [], updatedAt: '' }),
      ),
      syncCurrent: jasmine.createSpy('syncCurrent').and.returnValue(
        of({ id: '', status: 'draft', filterCommerceId: null, items: [], updatedAt: '' }),
      ),
      refreshPrices: jasmine.createSpy('refreshPrices').and.returnValue(
        of({
          cart: { id: '', status: 'draft', filterCommerceId: null, items: [], updatedAt: '' },
          updatedCount: 0,
          skippedCount: 0,
        }),
      ),
    };
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        {
          provide: AuthService,
          useValue: {
            isAuthenticated: () => authenticated,
            loggedOut$: loggedOut$.asObservable(),
          },
        },
        {
          provide: CartRepository,
          useValue: cartRepo,
        },
      ],
    });
    storage = TestBed.inject(CartStorageService);
    service = TestBed.inject(CartService);
    service.hydrate([]);
  });

  it('addProduct increments existing line by 1', () => {
    service.addProduct(unitProduct);
    service.addProduct(unitProduct);
    expect(service.items()[0].quantity).toBe(2);
  });

  it('setQuantity removes line when quantity <= 0', () => {
    service.addProduct(unitProduct);
    service.setQuantity(unitProduct.id, 0);
    expect(service.items().length).toBe(0);
  });

  it('rounds unit quantities on setQuantity', () => {
    service.addProduct(unitProduct);
    service.setQuantity(unitProduct.id, 2.7);
    expect(service.items()[0].quantity).toBe(3);
  });

  it('mergeProductQuantity sums quantities', () => {
    service.addProduct(kgProduct);
    service.mergeProductQuantity(kgProduct, 0.5);
    expect(service.items()[0].quantity).toBe(1.5);
  });

  it('syncProductSnapshot updates product and rounds unit quantity', () => {
    service.mergeProductQuantity(kgProduct, 2.3);
    const updated: Product = { ...kgProduct, originalPrice: 12, presentationUnit: 'unit' };
    service.syncProductSnapshot(updated);
    const item = service.items()[0];
    expect(item.product.originalPrice).toBe(12);
    expect(item.product.presentationUnit).toBe('unit');
    expect(item.quantity).toBe(2);
  });

  it('computes grandTotal and commerceSubtotal', () => {
    service.addProduct(unitProduct);
    service.mergeProductQuantity(kgProduct, 1.5);
    expect(service.grandTotal()).toBe(18);
    expect(service.commerceSubtotal('c1')).toBe(18);
  });

  it('persists cart after mutations', () => {
    service.addProduct(unitProduct);
    const saved = storage.load();
    expect(saved.length).toBe(1);
    expect(saved[0].quantity).toBe(1);
  });

  it('mergeProductQuantity ignores non-positive quantity', () => {
    service.addProduct(unitProduct);
    service.mergeProductQuantity(unitProduct, 0);
    expect(service.items()[0].quantity).toBe(1);
  });

  it('repairs missing commerceId and prefers products-page commerce filter', () => {
    const missingCommerce: Product = { ...unitProduct, commerceId: '' };
    const otherCommerce: Product = { ...kgProduct, id: 303, apiId: 'uuid-other', commerceId: 'c2' };

    localStorage.setItem(
      'products_list_filters_v1',
      JSON.stringify({ commerceId: 'c2', categoryId: null, search: '' }),
    );

    service.addProduct(missingCommerce);
    service.addProduct(otherCommerce);

    expect(service.commerceIds()).toEqual(['c2']);
    expect(service.items().find((i) => i.product.id === unitProduct.id)?.product.commerceId).toBe('');

    service.repairMissingCommerceIds('c2');

    expect(service.commerceIds()).toEqual(['c2']);
    expect(service.items().find((i) => i.product.id === unitProduct.id)?.product.commerceId).toBe('c2');
    expect(service.resolveEffectiveFilterCommerceId()).toBe('c2');
  });

  it('clears in-memory cart on logout so the next user does not inherit it', () => {
    service.addProduct(unitProduct);
    expect(service.items().length).toBe(1);
    loggedOut$.next();
    expect(service.items().length).toBe(0);
  });

  it('does not push previous-user memory when server cart is empty', () => {
    authenticated = true;
    service.addProduct(unitProduct);
    localStorage.removeItem('shopping_cart_items_v4');
    service.resetLocalState();
    service.syncFromServer().subscribe();
    expect(cartRepo.syncCurrent).not.toHaveBeenCalled();
    expect(service.items().length).toBe(0);
  });

  it('migrates guest storage cart to empty server cart', () => {
    authenticated = true;
    const guestItem = { product: unitProduct, quantity: 1, priceUpdatedAt: null };
    storage.save([guestItem]);
    cartRepo.syncCurrent.and.returnValue(
      of({ id: 'draft-1', status: 'draft', filterCommerceId: null, items: [guestItem], updatedAt: '' }),
    );
    service.resetLocalState();
    service.syncFromServer().subscribe();
    expect(cartRepo.syncCurrent).toHaveBeenCalled();
    expect(service.items().length).toBe(1);
  });

  function draftCart(items: CartItem[]): DraftCart {
    return { id: 'draft-1', status: 'draft', filterCommerceId: null, items, updatedAt: '' };
  }

  it('keeps a deleted line gone when refresh returns the previous server cart', fakeAsync(() => {
    authenticated = true;
    const unitItem: CartItem = { product: unitProduct, quantity: 1, priceUpdatedAt: null };
    const kgItem: CartItem = { product: kgProduct, quantity: 1.5, priceUpdatedAt: null };
    const refresh$ = new Subject<{
      cart: DraftCart;
      updatedCount: number;
      skippedCount: number;
    }>();
    cartRepo.refreshPrices.and.returnValue(refresh$.asObservable());
    cartRepo.syncCurrent.and.returnValue(of(draftCart([kgItem])));
    service.hydrate([unitItem, kgItem]);
    service.refreshPricesIfNeeded().subscribe();
    service.removeProduct(unitProduct.id);
    refresh$.next({
      cart: draftCart([unitItem, kgItem]),
      updatedCount: 1,
      skippedCount: 0,
    });
    refresh$.complete();
    expect(service.items().map((item) => item.product.id)).toEqual([kgProduct.id]);
    expect(storage.load().map((item) => item.product.id)).toEqual([kgProduct.id]);
    tick(400);
  }));

  it('does not wipe a non-empty local cart when refresh returns no items', () => {
    authenticated = true;
    service.hydrate([{ product: unitProduct, quantity: 2, priceUpdatedAt: null }]);
    service.refreshPricesIfNeeded().subscribe();
    expect(service.items().length).toBe(1);
    expect(service.items()[0].quantity).toBe(2);
  });

  it('updates price snapshot and priceUpdatedAt for remaining local lines', () => {
    authenticated = true;
    const refreshedAt = '2026-12-23T12:00:00.000Z';
    const localItem: CartItem = { product: unitProduct, quantity: 3, priceUpdatedAt: null };
    const refreshedProduct: Product = { ...unitProduct, originalPrice: 4.5, name: 'Bread loaf' };
    cartRepo.refreshPrices.and.returnValue(
      of({
        cart: draftCart([
          { product: refreshedProduct, quantity: 1, priceUpdatedAt: refreshedAt },
          { product: kgProduct, quantity: 9, priceUpdatedAt: refreshedAt },
        ]),
        updatedCount: 1,
        skippedCount: 0,
      }),
    );
    service.hydrate([localItem]);
    service.refreshPricesIfNeeded().subscribe();
    expect(service.items().length).toBe(1);
    expect(service.items()[0].product.originalPrice).toBe(4.5);
    expect(service.items()[0].product.name).toBe('Bread loaf');
    expect(service.items()[0].quantity).toBe(3);
    expect(service.items()[0].priceUpdatedAt).toBe(refreshedAt);
  });

  it('does not restore a deleted line from a stale in-flight PUT and syncs the current cart', fakeAsync(() => {
    authenticated = true;
    const putSubjects: Subject<DraftCart>[] = [];
    cartRepo.syncCurrent.and.callFake(() => {
      const subject = new Subject<DraftCart>();
      putSubjects.push(subject);
      return subject.asObservable();
    });
    const unitItem: CartItem = { product: unitProduct, quantity: 1, priceUpdatedAt: null };
    const kgItem: CartItem = { product: kgProduct, quantity: 1, priceUpdatedAt: null };
    service.hydrate([unitItem, kgItem]);
    service.setQuantity(kgProduct.id, 2);
    tick(400);
    expect(cartRepo.syncCurrent).toHaveBeenCalledTimes(1);
    service.removeProduct(unitProduct.id);
    putSubjects[0].next(draftCart([unitItem, { ...kgItem, quantity: 2 }]));
    putSubjects[0].complete();
    expect(service.items().map((item) => item.product.id)).toEqual([kgProduct.id]);
    tick(400);
    expect(cartRepo.syncCurrent).toHaveBeenCalledTimes(2);
    const followUp = cartRepo.syncCurrent.calls.mostRecent().args[0] as {
      items: { productId: string; quantity: number }[];
    };
    expect(followUp.items.map((item) => item.productId)).toEqual([kgProduct.apiId]);
    putSubjects[1].next(draftCart([{ product: kgProduct, quantity: 2, priceUpdatedAt: null }]));
    putSubjects[1].complete();
  }));

  it('keeps a local quantity change made while PUT is in flight', fakeAsync(() => {
    authenticated = true;
    const putSubjects: Subject<DraftCart>[] = [];
    cartRepo.syncCurrent.and.callFake(() => {
      const subject = new Subject<DraftCart>();
      putSubjects.push(subject);
      return subject.asObservable();
    });
    service.addProduct(unitProduct);
    tick(400);
    expect(cartRepo.syncCurrent).toHaveBeenCalledTimes(1);
    service.setQuantity(unitProduct.id, 4);
    putSubjects[0].next(draftCart([{ product: unitProduct, quantity: 1, priceUpdatedAt: null }]));
    putSubjects[0].complete();
    expect(service.items()[0].quantity).toBe(4);
    tick(400);
    expect(cartRepo.syncCurrent).toHaveBeenCalledTimes(2);
    const followUp = cartRepo.syncCurrent.calls.mostRecent().args[0] as {
      items: { productId: string; quantity: number }[];
    };
    expect(followUp.items).toEqual([{ productId: unitProduct.apiId, quantity: 4 }]);
    putSubjects[1].next(draftCart([{ product: unitProduct, quantity: 4, priceUpdatedAt: null }]));
    putSubjects[1].complete();
  }));

  it('replaceFromDraft still replaces the whole cart', () => {
    service.hydrate([{ product: unitProduct, quantity: 2, priceUpdatedAt: null }]);
    service.replaceFromDraft({
      items: [{ product: kgProduct, quantity: 1.5, priceUpdatedAt: null }],
      filterCommerceId: 'c1',
    });
    expect(service.items().length).toBe(1);
    expect(service.items()[0].product.id).toBe(kgProduct.id);
    expect(service.items()[0].quantity).toBe(1.5);
  });
});
