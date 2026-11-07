import { test } from "node:test";
import assert from "node:assert/strict";
import { migrated } from "./pg";

const id = (n: number) => `20000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const iso = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();

type Chef = { id: string; status: string; open_bids: number; registered_at: string | null; current: null | Record<string, unknown> };

test("chef roster: booked / available / offline / approval status, server key only", async () => {
  const db = await migrated();
  try {
    const [admin, awarded, booked, running, free, offline, pending, rejected, staleAward, done] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(id);
    const all = [admin, awarded, booked, running, free, offline, pending, rejected, staleAward, done];
    await db.query(`insert into auth.users(id,email) select u, 'u' || i || '@t.dev' from unnest($1::uuid[]) with ordinality t(u,i)`, [all]);
    await db.query(`update profiles set role='admin' where id=$1`, [admin]);
    await db.query(`update profiles set approval_status='approved', region='Bengaluru', location='Koramangala' where id = any($1)`, [all]);
    await db.query(`update profiles set approval_status='pending' where id=$1`, [pending]);
    await db.query(`update profiles set approval_status='rejected' where id=$1`, [rejected]);
    await db.query(`update profiles set online=false where id=$1`, [offline]);

    const order = async (status: string, start: number, end: number) =>
      (await db.query<{ id: string }>(
        `insert into orders(customer,service,address,region,location,guests,scheduled_start,scheduled_end,bid_deadline,overtime_rate,status)
         values('Kavya','Dinner','12 Lane','Bengaluru','Koramangala',6,$2,$3,$2,300,$1) returning id`, [status, iso(start), iso(end)],
      )).rows[0].id;
    const bid = (o: string, chef: string, amount: number, status: string) =>
      db.query(`insert into bids(order_id,chef_id,amount,status) values($1,$2,$3,$4)`, [o, chef, amount, status]);
    const booking = (chef: string, status: string, start: number, end: number) =>
      db.query(`insert into bookings(chef_id,customer,service,address,guests,scheduled_start,scheduled_end,status,base_amount,overtime_rate,region,location)
        values($1,'Ravi','Lunch','4 Road',4,$3,$4,$2,1800,200,'Bengaluru','Indiranagar')`, [chef, status, iso(start), iso(end)]);

    // Won a bid; the deposit is pending.
    const later = await order("awarded", 72, 75);
    await bid(later, awarded, 2500, "won");
    const sooner = await order("awarded", 24, 27); // the earliest engagement is "current"
    await bid(sooner, awarded, 2200, "won");
    // Upcoming booking, and a service running past its scheduled end.
    await booking(booked, "upcoming", 5, 8);
    await booking(running, "in_progress", -4, -1);
    // Finished or stale work does not hold a chef.
    const stale = await order("awarded", -10, -7);
    await bid(stale, staleAward, 2000, "won");
    await booking(done, "completed", -30, -27);
    await booking(done, "upcoming", -30, -27);
    // Open bids are counted but do not book a chef.
    const open = await order("open", 48, 51);
    await bid(open, free, 3000, "active");
    await bid(open, done, 3100, "withdrawn");
    await bid(open, pending, 2900, "active");

    // Only the server key may read the roster.
    await db.exec("set role authenticated");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [admin]);
    await assert.rejects(db.query("select chef_roster()"), /permission denied/);
    await db.exec("reset role");
    await db.exec("set role service_role");
    const roster = (await db.query<{ r: { generated_at: string; chefs: Chef[] } }>("select chef_roster() r")).rows[0].r;
    await db.exec("reset role");

    const by = Object.fromEntries(roster.chefs.map((c) => [c.id, c]));
    assert.equal(by[admin], undefined, "only chefs are listed");
    assert.equal(roster.chefs.length, all.length - 1);
    assert.deepEqual(
      Object.fromEntries(Object.entries(by).map(([k, c]) => [k, c.status])),
      { [awarded]: "booked", [booked]: "booked", [running]: "booked", [free]: "available", [offline]: "offline",
        [pending]: "pending", [rejected]: "rejected", [staleAward]: "available", [done]: "available" },
    );
    assert.deepEqual(
      { ...by[awarded].current, scheduled_start: undefined, scheduled_end: undefined },
      { kind: "awarded_bid", code: by[awarded].current?.code, service: "Dinner", customer: "Kavya", region: "Bengaluru",
        location: "Koramangala", amount: 2200, scheduled_start: undefined, scheduled_end: undefined },
    );
    const soonerCode = (await db.query<{ code: string }>("select code from orders where id=$1", [sooner])).rows[0].code;
    assert.equal(by[awarded].current?.code, soonerCode, "current is the engagement that starts first");
    assert.match(soonerCode, /^OR-\d+$/);
    assert.equal(by[booked].current?.kind, "booking");
    assert.match(String(by[booked].current?.code), /^CF-\d+$/);
    assert.equal(by[booked].current?.amount, 1800);
    assert.equal(by[running].current?.kind, "booking");
    assert.equal(by[free].current, null);
    assert.equal(by[free].open_bids, 1);
    assert.equal(by[done].open_bids, 0, "withdrawn bids are not open");
    assert.equal(by[pending].open_bids, 1);
    assert.equal(by[pending].current, null);
    assert.ok(by[free].registered_at);
  } finally {
    await db.close();
  }
});
