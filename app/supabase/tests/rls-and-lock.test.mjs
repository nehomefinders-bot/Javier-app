// Run against a local Postgres with Supabase stand-ins:
//   node supabase/tests/rls-and-lock.test.mjs supabase/migrations/0001_foundation.sql
// Needs: npm i -D pg, and a Postgres on localhost:54329 (user postgres / pw).
import pg from "pg";
import fs from "node:fs";

const migration = fs.readFileSync(process.argv[2], "utf8");
const c = new pg.Client({ host: "localhost", port: 54329, user: "postgres", password: "pw", database: "postgres" });
await c.connect();
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? "PASS " : "FAIL ") + msg); if (!cond) fails++; };

try {
  // Minimal Supabase stand-ins
  await c.query(`
    create role anon nologin; create role authenticated nologin;
    create schema auth; create schema storage;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
    create table storage.buckets (id text primary key, name text, public boolean);
  `);
  await c.query(migration);
  await c.query(`grant usage on schema public to authenticated; grant select on all tables in schema public to authenticated; grant execute on all functions in schema public to authenticated;`);
  ok(true, "migration applied");

  const ADMIN = "00000000-0000-0000-0000-00000000000a";
  const U1 = "00000000-0000-0000-0000-000000000001";
  const U2 = "00000000-0000-0000-0000-000000000002";

  // Customers first, then logins (link by email both ways)
  const { rows: [c1] } = await c.query(`insert into customers (full_name, email) values ('Ann', 'ann@x.com') returning id`);
  await c.query(`insert into auth.users values ($1,'admin@x.com'), ($2,'ANN@x.com'), ($3,'bob@x.com')`, [ADMIN, U1, U2]);
  await c.query(`update profiles set role='admin' where id=$1`, [ADMIN]);
  const { rows: [c2] } = await c.query(`insert into customers (full_name, email) values ('Bob', 'bob@x.com') returning id`);
  const { rows: links } = await c.query(`select id, customer_id from profiles order by id`);
  ok(links.find(l => l.id === U1).customer_id === c1.id, "login created after customer links (case-insensitive)");
  ok(links.find(l => l.id === U2).customer_id === c2.id, "customer created after login links");

  let bad = false;
  try { await c.query(`insert into customers (full_name, email) values ('X', 'Upper@x.com')`); } catch { bad = true; }
  ok(bad, "uppercase email rejected by check constraint");

  // Project, gallery, photo, invoice for Ann
  const { rows: [p1] } = await c.query(`insert into projects (customer_id, title) values ($1, 'Shoot') returning id`, [c1.id]);
  const { rows: [g1] } = await c.query(`insert into galleries (project_id, customer_id, title) values ($1,$2,'G') returning id`, [p1.id, c1.id]);
  await c.query(`insert into photos (gallery_id, filename, original_path) values ($1,'a.jpg','x/y/originals/a.jpg')`, [g1.id]);

  const unlocked = async () => (await c.query(`select gallery_is_unlocked($1) u`, [g1.id])).rows[0].u;
  ok((await unlocked()) === false, "no invoice yet -> locked");

  const { rows: [inv] } = await c.query(`insert into invoices (project_id, customer_id, amount_cents, status) values ($1,$2,50000,'sent') returning id, number`, [p1.id, c1.id]);
  ok(inv.number === "INV-1001", "invoice numbering starts at INV-1001");
  ok((await unlocked()) === false, "unpaid invoice -> locked");

  await c.query(`insert into payments (invoice_id, amount_cents, status) values ($1, 20000, 'succeeded')`, [inv.id]);
  ok((await unlocked()) === false, "partial payment -> locked");
  await c.query(`insert into payments (invoice_id, amount_cents, status) values ($1, 30000, 'failed')`, [inv.id]);
  ok((await unlocked()) === false, "failed payment does not count");
  await c.query(`insert into payments (invoice_id, amount_cents, status) values ($1, 30000, 'succeeded')`, [inv.id]);
  ok((await unlocked()) === true, "paid in full -> unlocked");

  // RLS as customers
  const as = async (uid, sql, params = []) => {
    await c.query("begin");
    await c.query("set local role authenticated");
    await c.query(`select set_config('request.uid', $1, true)`, [uid]);
    try { return (await c.query(sql, params)).rows; } finally { await c.query("rollback"); }
  };
  ok((await as(U1, "select id from customers")).length === 1, "Ann sees only her customer row");
  ok((await as(U2, "select id from projects")).length === 0, "Bob cannot see Ann's projects");
  ok((await as(U2, "select id from photos")).length === 0, "Bob cannot see Ann's photos");
  ok((await as(U2, "select id from invoices")).length === 0, "Bob cannot see Ann's invoices");
  ok((await as(U1, "select id from photos")).length === 1, "Ann sees her photos");
  ok((await as(ADMIN, "select id from customers")).length === 2, "admin sees all customers");

  await c.query(`insert into invoices (project_id, customer_id, amount_cents, status) values ($1,$2,100,'draft')`, [p1.id, c1.id]);
  ok((await as(U1, "select id from invoices")).length === 1, "customer does not see draft invoices");

  await c.query(`update galleries set access_granted=false where id=$1`, [g1.id]);
  ok((await as(U1, "select id from photos")).length === 0, "revoked gallery hides photos");

  let denied = false;
  try { await as(U1, "insert into customers (full_name,email) values ('h','h@x.com')"); } catch { denied = true; }
  ok(denied, "customer cannot write");
  const { rows: [b] } = await c.query(`select public from storage.buckets where id='photos'`);
  ok(b.public === false, "photos bucket is private");
} catch (e) {
  console.error("ERROR", e.message); fails++;
} finally {
  await c.end();
}
console.log(fails ? `${fails} FAILED` : "ALL PASSED");
process.exit(fails ? 1 : 0);
