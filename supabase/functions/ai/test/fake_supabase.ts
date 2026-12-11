// Test double for jsr:@supabase/supabase-js used by ai_test.ts. Simulates auth, ai_cache, ai_usage and the quota RPC.
export const db = {
  users: new Map<string, { id: string }>(),
  cache: new Map<string, { body: string; model: string; kind: string }>(),
  usage: [] as { id: number; user_id: string; kind: string; model?: string }[],
  quota: { status: 'ok' } as Record<string, unknown>,
  rpcCalls: [] as { fn: string; args: Record<string, unknown> }[],
  reset() { this.cache.clear(); this.usage = []; this.quota = { status: 'ok' }; this.rpcCalls = []; },
};
let nextId = 1;
export function createClient(_url: string, _key: string, _o?: unknown) {
  return {
    auth: { getUser: async (t: string) => (db.users.has(t) ? { data: { user: db.users.get(t) }, error: null } : { data: { user: null }, error: { message: 'bad' } }) },
    rpc: async (fn: string, args: Record<string, unknown>) => {
      db.rpcCalls.push({ fn, args });
      if (fn === 'consume_ai_quota_v2') {
        if (db.quota.status !== 'ok') return { data: db.quota, error: null };
        const id = nextId++;
        db.usage.push({ id, user_id: String(args.p_user), kind: String(args.p_kind) });
        return { data: { status: 'ok', id }, error: null };
      }
      return { data: null, error: null };
    },
    from: (table: string) => ({
      select: (_c: string) => ({ eq: (_k: string, v: string) => ({ maybeSingle: async () => ({ data: table === 'ai_cache' && db.cache.has(v) ? { body: db.cache.get(v)!.body } : null }) }) }),
      upsert: async (row: { key: string; body: string; model: string; kind: string }) => { db.cache.set(row.key, row); return { error: null }; },
      update: (patch: Record<string, unknown>) => ({ eq: async (_k: string, id: number) => { const u = db.usage.find((x) => x.id === id); if (u) Object.assign(u, patch); return { error: null }; } }),
      delete: () => ({ eq: async (_k: string, id: number) => { db.usage = db.usage.filter((x) => x.id !== id); return { error: null }; } }),
    }),
  };
}
