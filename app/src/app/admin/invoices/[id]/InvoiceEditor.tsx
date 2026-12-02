"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveInvoiceAction } from "../actions";

interface Row {
  key: string;
  description: string;
  quantity: string;
  price: string; // dollars, as typed
}

export interface EditorItem {
  description: string;
  quantity: number;
  unit_amount_cents: number;
}

const toCents = (v: string) => {
  const n = Number(String(v).replace(/[$,\s]/g, ""));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : NaN;
};

export function InvoiceEditor({
  invoiceId,
  items,
  description,
  dueDate,
  notes,
  currency,
  editable,
}: {
  invoiceId: string;
  items: EditorItem[];
  description: string | null;
  dueDate: string | null;
  notes: string | null;
  currency: string;
  editable: boolean;
}) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>(
    (items.length ? items : [{ description: "", quantity: 1, unit_amount_cents: 0 }]).map((i) => ({
      key: crypto.randomUUID(),
      description: i.description,
      quantity: String(i.quantity),
      price: i.unit_amount_cents ? (i.unit_amount_cents / 100).toFixed(2) : "",
    })),
  );
  const [desc, setDesc] = useState(description ?? "");
  const [due, setDue] = useState(dueDate ?? "");
  const [note, setNote] = useState(notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();

  const money = (cents: number) =>
    new Intl.NumberFormat("en-US", { style: "currency", currency: currency.toUpperCase() }).format(cents / 100);

  const lineTotal = (r: Row) => {
    const q = Number(r.quantity);
    const c = toCents(r.price);
    return Number.isFinite(q) && q > 0 && Number.isFinite(c) ? Math.round(q * c) : 0;
  };
  const total = rows.reduce((n, r) => n + lineTotal(r), 0);

  const set = (key: string, patch: Partial<Row>) => {
    setSaved(false);
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  };

  function save() {
    setError(null);
    const used = rows.filter((r) => r.description.trim() || r.price.trim());
    for (const r of used) {
      if (!r.description.trim()) return setError("Every line needs a description.");
      if (!(Number(r.quantity) > 0)) return setError(`"${r.description}": quantity must be more than 0.`);
      if (!Number.isFinite(toCents(r.price))) return setError(`"${r.description}": enter a price like 350 or 350.00.`);
    }
    if (!used.length) return setError("Add at least one line item.");

    const payload = {
      description: desc.trim() || null,
      due_date: due || null,
      notes: note.trim() || null,
      items: used.map((r) => ({
        description: r.description.trim(),
        quantity: Number(r.quantity),
        unit_amount_cents: toCents(r.price),
      })),
    };
    start(async () => {
      const res = await saveInvoiceAction(invoiceId, JSON.stringify(payload));
      if (res.error) setError(res.error);
      else {
        setSaved(true);
        router.refresh();
      }
    });
  }

  const ro = !editable;

  return (
    <div className="card inv-editor">
      <div className="inv-meta">
        <label>
          Invoice for
          <input value={desc} onChange={(e) => { setDesc(e.target.value); setSaved(false); }} disabled={ro} placeholder="e.g. Listing photos, 12 Harbor St" maxLength={200} />
        </label>
        <label>
          Due date
          <input type="date" value={due} onChange={(e) => { setDue(e.target.value); setSaved(false); }} disabled={ro} />
        </label>
      </div>

      <div className="table-wrap">
      <table className="inv-items">
        <thead>
          <tr>
            <th>Description</th>
            <th className="num">Qty</th>
            <th className="num">Price</th>
            <th className="num">Amount</th>
            {!ro && <th aria-label="Remove" />}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <td>
                <input value={r.description} onChange={(e) => set(r.key, { description: e.target.value })} disabled={ro} placeholder="e.g. Real estate photo shoot (25 photos)" maxLength={300} />
              </td>
              <td className="num">
                <input className="qty" inputMode="decimal" value={r.quantity} onChange={(e) => set(r.key, { quantity: e.target.value })} disabled={ro} />
              </td>
              <td className="num">
                <input className="price" inputMode="decimal" value={r.price} onChange={(e) => set(r.key, { price: e.target.value })} disabled={ro} placeholder="0.00" />
              </td>
              <td className="num amt">{money(lineTotal(r))}</td>
              {!ro && (
                <td>
                  <button type="button" className="link-danger" onClick={() => setRows((rs) => (rs.length > 1 ? rs.filter((x) => x.key !== r.key) : rs))} title="Remove line" aria-label="Remove line">
                    ✕
                  </button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={3} className="num">
              <strong>Total</strong>
            </td>
            <td className="num">
              <strong>{money(total)}</strong>
            </td>
            {!ro && <td />}
          </tr>
        </tfoot>
      </table>
      </div>

      {!ro && (
        <button type="button" className="secondary" onClick={() => setRows((rs) => [...rs, { key: crypto.randomUUID(), description: "", quantity: "1", price: "" }])}>
          + Add line
        </button>
      )}

      <label className="inv-notes">
        Notes for the client
        <textarea value={note} onChange={(e) => { setNote(e.target.value); setSaved(false); }} disabled={ro} placeholder="Thank you for your business! Photos unlock as soon as this invoice is paid." maxLength={2000} />
      </label>

      {error && <p className="alert alert-error">{error}</p>}
      {!ro && (
        <div className="inv-save">
          {saved && <span className="muted">Saved.</span>}
          <button type="button" onClick={save} disabled={pending}>
            {pending ? "Saving…" : "Save invoice"}
          </button>
        </div>
      )}
    </div>
  );
}
