import { test } from "node:test";
import assert from "node:assert/strict";
import { GET } from "../src/app/api/integrations/chefs/route";

test("chef roster endpoint: shared token, server key stays server-side, numbers normalised", async (t) => {
  const names = ["CHEFPY_INTEGRATION_TOKEN", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY"] as const;
  const saved = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  t.after(() => { for (const name of names) { if (saved[name] === undefined) delete process.env[name]; else process.env[name] = saved[name]; } });
  for (const name of names) delete process.env[name];
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    assert.equal(url.pathname, "/rest/v1/rpc/chef_roster");
    assert.equal(new Headers(init?.headers).get("apikey"), "server-secret");
    calls++;
    return Response.json({
      generated_at: "2026-11-07T10:00:00Z",
      chefs: [
        { id: "c1", name: "Asha", status: "booked", open_bids: "2", current: { kind: "booking", code: "CF-1001", amount: "1800.00" } },
        { id: "c2", name: "Bala", status: "available", open_bids: 0, current: null },
      ],
    });
  });
  const call = (token?: string) => GET(new Request("http://localhost/api/integrations/chefs", { headers: token ? { authorization: `Bearer ${token}` } : {} }));

  assert.equal((await call("anything")).status, 503, "unconfigured");
  Object.assign(process.env, { CHEFPY_INTEGRATION_TOKEN: "shared-token", NEXT_PUBLIC_SUPABASE_URL: "https://supabase.invalid", SUPABASE_SECRET_KEY: "server-secret" });
  assert.equal((await call()).status, 401);
  assert.equal((await call("wrong")).status, 401);
  assert.equal((await call("shared-token-longer")).status, 401);
  assert.equal(calls, 0, "rejected callers never reach the database");

  const response = await call("shared-token");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const text = await response.text();
  assert.equal(text.includes("server-secret"), false);
  assert.deepEqual(JSON.parse(text), {
    generated_at: "2026-11-07T10:00:00Z",
    chefs: [
      { id: "c1", name: "Asha", status: "booked", open_bids: 2, current: { kind: "booking", code: "CF-1001", amount: 1800 } },
      { id: "c2", name: "Bala", status: "available", open_bids: 0, current: null },
    ],
  });
});
