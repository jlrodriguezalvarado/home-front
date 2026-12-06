import { Injectable, inject } from '@angular/core';
import { EMPTY, Observable, expand, map, reduce } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { PaginatedResponse } from '../../../core/api/models';
import { normalizeApiPage } from '../../../core/api/api-page';
import { ApiService } from '../../../core/api/api.service';
import { API_ENDPOINTS } from '../../../core/api/endpoints';
import { Ingredient, IngredientFormValue } from '../models/meal-planning.models';
import { mapIngredientFromApi, mapIngredientToApi } from '../mappers/meal-planning.mapper';

@Injectable({ providedIn: 'root' })
export class IngredientRepository {
  private readonly api = inject(ApiService);

  list(params?: Record<string, string | number | boolean>): Observable<Ingredient[]> {
    const query: Record<string, string | number | boolean> = { perPage: 200, ...params };
    const firstPath = API_ENDPOINTS.mealPlanning.ingredients.list;
    if (query['page'] != null) {
      return this.fetchIngredientPage(firstPath, query).pipe(map((page) => page.items));
    }
    const seen = new Set<string>();
    return this.fetchIngredientPage(firstPath, query).pipe(
      expand((page) => {
        const next = this.ingredientNextPath(page.next);
        if (!next || seen.has(next)) return EMPTY;
        seen.add(next);
        return this.fetchIngredientPage(next);
      }),
      map((page) => page.items),
      reduce((all, items) => all.concat(items), [] as Ingredient[]),
    );
  }

  get(id: string): Observable<Ingredient> {
    return this.api
      .get<unknown>(API_ENDPOINTS.mealPlanning.ingredients.detail(id))
      .pipe(map(mapIngredientFromApi));
  }

  create(payload: IngredientFormValue): Observable<Ingredient> {
    return this.api
      .post<unknown>(API_ENDPOINTS.mealPlanning.ingredients.list, mapIngredientToApi(payload))
      .pipe(map(mapIngredientFromApi));
  }

  update(id: string, payload: IngredientFormValue): Observable<Ingredient> {
    return this.api
      .patch<unknown>(API_ENDPOINTS.mealPlanning.ingredients.detail(id), mapIngredientToApi(payload))
      .pipe(map(mapIngredientFromApi));
  }

  delete(id: string): Observable<void> {
    return this.api.delete<void>(API_ENDPOINTS.mealPlanning.ingredients.detail(id));
  }

  private fetchIngredientPage(path: string, params?: Record<string, string | number | boolean>) {
    return this.api
      .get<unknown[] | PaginatedResponse<unknown>>(path, params ? { params } : undefined)
      .pipe(
        map((response) => {
          const page = normalizeApiPage(response);
          return { items: page.results.map(mapIngredientFromApi), next: page.next };
        }),
      );
  }

  private ingredientNextPath(next: string | null): string | null {
    if (!next) return null;
    if (!next.startsWith('http')) return next.startsWith('/') ? next : `/${next}`;
    const url = new URL(next);
    const basePath = new URL(environment.apiUrl).pathname.replace(/\/$/, '');
    const fullPath = `${url.pathname}${url.search}`;
    if (basePath && fullPath.startsWith(basePath)) {
      const relative = fullPath.slice(basePath.length);
      return relative.startsWith('/') ? relative : `/${relative}`;
    }
    return fullPath;
  }
}
