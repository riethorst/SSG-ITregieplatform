import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import { api, ApiError } from './api';

export interface Me {
  user: { id: string; email: string; name: string; mfa_enabled: boolean; is_platform_admin: boolean; locale: 'nl' | 'en'; theme: string; has_password: boolean; recovery_left: number };
  session: { amr: string[] };
  tenants: { id: string; slug: string; name: string; role: string; plan: string; require_mfa: boolean; access: string }[];
  mfaPending?: boolean;
}

export function useMe() {
  return useQuery<Me | null>({
    queryKey: ['me'],
    queryFn: async () => {
      try { return await api.get<Me>('/api/auth/me'); } catch (e) { if (e instanceof ApiError && e.status === 401) return null; throw e; }
    },
    staleTime: 60_000,
  });
}
export function useRefreshMe() { const qc = useQueryClient(); return () => qc.invalidateQueries({ queryKey: ['me'] }); }

export interface TenantContext {
  tenant: { id: string; slug: string; name: string; plan: string; require_mfa: boolean; ai_enabled: boolean };
  role: 'owner' | 'admin' | 'editor' | 'viewer';
  members: { id: string; name: string; email: string; role: string; mfa_enabled: boolean; last_login_at: string | null }[];
  capabilities: { id: string; name: string; code: string | null; parent_id: string | null }[];
  org_units: { id: string; name: string; parent_id: string | null }[];
  vendors: { id: string; name: string }[];
  contracts: { id: string; name: string; vendor_id: string | null }[];
  custom_fields: { id: string; key: string; label: string; type: string; options: string[] }[];
  counts: { applications: number; my_tasks: number; pending_changes: number; campaigns: number; owned: number; ai_connections: number };
  mcp_url: string;
}
const Ctx = createContext<TenantContext | null>(null);
export const TenantProvider = ({ value, children }: { value: TenantContext; children: ReactNode }) => <Ctx.Provider value={value}>{children}</Ctx.Provider>;

export function useTenant() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useTenant outside tenant');
  const { slug } = useParams();
  const s = slug ?? ctx.tenant.slug;
  const roleRank = { viewer: 1, editor: 2, admin: 3, owner: 4 }[ctx.role];
  // Stable identities: these are used in effect/memo dependency lists all over the app.
  return useMemo(() => ({
    ...ctx,
    slug: s,
    path: (p = '') => `/t/${s}${p}`,
    apiPath: (p = '') => `/api/t/${s}${p}`,
    canEdit: roleRank >= 2,
    isAdmin: roleRank >= 3,
    isOwner: roleRank >= 4,
  }), [ctx, s, roleRank]);
}
export function useTenantQuery<T = any>(path: string | null, opts: { enabled?: boolean } = {}) {
  const { apiPath } = useTenant();
  return useQuery<T>({ queryKey: ['t', apiPath(''), path], queryFn: () => api.get<T>(apiPath(path!)), enabled: path !== null && opts.enabled !== false });
}
export function useInvalidateTenant() {
  const qc = useQueryClient();
  const { apiPath } = useTenant();
  return () => qc.invalidateQueries({ queryKey: ['t', apiPath('')] });
}
