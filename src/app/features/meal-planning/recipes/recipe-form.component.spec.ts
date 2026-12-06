import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { RecipeFormComponent } from './recipe-form.component';
import { RecipeRepository } from '../repositories/recipe.repository';
import { IngredientRepository } from '../repositories/ingredient.repository';
import { ProductRepository } from '../../products/product.repository';
import { Recipe } from '../models/meal-planning.models';

describe('RecipeFormComponent', () => {
  let component: RecipeFormComponent;
  let fixture: ComponentFixture<RecipeFormComponent>;
  let recipeRepo: {
    get: jasmine.Spy;
    create: jasmine.Spy;
    update: jasmine.Spy;
  };
  const savedRecipe: Recipe = {
    id: 'recipe-1',
    name: 'Sopa',
    description: '',
    link: null,
    image: null,
    video: null,
    isFavorite: false,
    isActive: true,
    ingredients: [
      {
        id: 'row-1',
        ingredient: { id: 'ing-1', name: 'Sal' },
        product: null,
        quantity: '1.000',
        unit: 'unit',
        notes: '',
        sortOrder: 0,
      },
    ],
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RecipeFormComponent],
      providers: [
        FormBuilder,
        provideRouter([]),
        {
          provide: IngredientRepository,
          useValue: { list: () => of([]) },
        },
        {
          provide: ProductRepository,
          useValue: {
            list: () => of({ count: 0, next: null, previous: null, results: [] }),
            get: () =>
              of({
                apiId: 'prod-1',
                name: 'Repollo por kg - pollera',
                presentationUnit: 'kg',
              }),
          },
        },
        {
          provide: RecipeRepository,
          useValue: (recipeRepo = {
            get: jasmine.createSpy('get').and.returnValue(of(savedRecipe)),
            create: jasmine.createSpy('create').and.returnValue(of(savedRecipe)),
            update: jasmine.createSpy('update').and.returnValue(of(savedRecipe)),
          }),
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(RecipeFormComponent);
    component = fixture.componentInstance;
    component.addIngredientRow();
  });

  it('should require recipe name', () => {
    component.form.patchValue({ name: '' });
    expect(component.form.valid).toBeFalse();
  });

  it('should reject zero or negative quantity', () => {
    const row = component.ingredientsArray.at(0);
    row.patchValue({ ingredient: 'ing-1', quantity: '0' });
    expect(row.get('quantity')?.valid).toBeFalse();
    row.patchValue({ quantity: '-1' });
    expect(row.get('quantity')?.valid).toBeFalse();
  });

  it('should accept decimal quantity for kg unit', () => {
    const row = component.ingredientsArray.at(0);
    row.patchValue({ ingredient: 'ing-1', unit: 'kg', quantity: '2.5' });
    expect(row.get('quantity')?.valid).toBeTrue();
  });

  it('should mark form valid with name and valid ingredient row', () => {
    component.form.patchValue({ name: 'Test Recipe' });
    component.ingredientsArray.at(0).patchValue({ ingredient: 'ing-1', quantity: '1' });
    expect(component.form.valid).toBeTrue();
  });

  it('should accept valid recipe link', () => {
    component.form.patchValue({ name: 'Test Recipe', link: 'https://example.com/recipe' });
    component.ingredientsArray.at(0).patchValue({ ingredient: 'ing-1', quantity: '1' });
    expect(component.form.get('link')?.valid).toBeTrue();
    expect(component.form.valid).toBeTrue();
  });

  it('should accept empty recipe link', () => {
    component.form.patchValue({ name: 'Test Recipe', link: '' });
    component.ingredientsArray.at(0).patchValue({ ingredient: 'ing-1', quantity: '1' });
    expect(component.form.get('link')?.valid).toBeTrue();
    expect(component.form.valid).toBeTrue();
  });

  it('should show a newly created ingredient as the selected option', () => {
    fixture.detectChanges();
    component.openCreateIngredient(0);
    component.onIngredientFormSaved({
      id: 'ing-new',
      name: 'Repollo',
      description: '',
      defaultProduct: { id: 'prod-1', name: 'Repollo por kg - pollera', commerceId: null },
      isActive: true,
    });
    fixture.detectChanges();
    const trigger = fixture.nativeElement.querySelector('[data-search-select-trigger]') as HTMLElement;
    expect(component.ingredients().some((item) => item.id === 'ing-new' && item.name === 'Repollo')).toBeTrue();
    expect(component.ingredientsArray.at(0).get('ingredient')?.value).toBe('ing-new');
    expect(trigger.textContent).toContain('Repollo');
  });

  it('should save filled ingredient rows and ignore a blank extra row', () => {
    component.form.patchValue({ name: 'Sopa' });
    component.ingredientsArray.at(0).patchValue({ ingredient: 'ing-1', quantity: '1', unit: 'unit' });
    component.addIngredientRow();
    const router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
    component.save();
    const payload = recipeRepo.create.calls.mostRecent().args[0] as { ingredients: { ingredient: string }[] };
    expect(payload.ingredients.map((row) => row.ingredient)).toEqual(['ing-1']);
    expect(router.navigate).toHaveBeenCalledWith(
      ['/meal-planning/recipes', 'recipe-1', 'edit'],
      { replaceUrl: true },
    );
  });

  it('should stay on the recipe after updating', () => {
    fixture.detectChanges();
    component.editingId.set('recipe-1');
    component.form.patchValue({ name: 'Sopa' });
    component.ingredientsArray.at(0).patchValue({ ingredient: 'ing-1', quantity: '1', unit: 'unit' });
    const router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
    component.save();
    expect(recipeRepo.update).toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
    expect(recipeRepo.get).toHaveBeenCalledWith('recipe-1');
  });

  it('should reject invalid recipe link', () => {
    component.form.patchValue({ name: 'Test Recipe', link: 'not-a-url' });
    component.ingredientsArray.at(0).patchValue({ ingredient: 'ing-1', quantity: '1' });
    expect(component.form.get('link')?.valid).toBeFalse();
    expect(component.form.valid).toBeFalse();
  });
});
