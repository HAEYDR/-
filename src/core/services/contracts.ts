/**
 * Service contracts prepared for future integration phases.
 * No mock providers or fake responses are bound in Phase 1.
 */

export interface AuthSessionUser {
  uid: string;
  email: string;
  displayName: string | null;
}

export interface AuthServiceContract {
  readonly providerName: 'firebase-auth';
  readonly isConfigured: boolean;
  signInWithEmail(email: string, password: string): Promise<AuthSessionUser>;
  signOut(): Promise<void>;
  getCurrentUser(): AuthSessionUser | null;
}

export interface ApiClientContract {
  readonly baseUrl: string | null;
  readonly isConfigured: boolean;
  request<TResponse>(
    path: string,
    options?: {
      method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
      body?: unknown;
      headers?: Record<string, string>;
    }
  ): Promise<TResponse>;
}

export interface RepositoryContract<TEntity> {
  readonly collectionName: string;
  getById(id: string): Promise<TEntity | null>;
}
