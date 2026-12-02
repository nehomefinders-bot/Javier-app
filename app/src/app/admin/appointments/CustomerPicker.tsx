"use client";

import { useEffect, useState } from "react";

export interface PickedCustomer {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  projects: { id: string; title: string; property_address: string | null }[];
  addresses: string[];
}

export function CustomerPicker({
  value,
  projectId,
  onChange,
}: {
  value: PickedCustomer | null;
  projectId: string;
  onChange: (customer: PickedCustomer | null, projectId: string, address?: string) => void;
}) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<PickedCustomer[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (value) return;
    const ac = new AbortController();
    const t = setTimeout(() => {
      setLoading(true);
      const qs = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : "";
      fetch(`/api/customers/search${qs}`, { signal: ac.signal, cache: "no-store" })
        .then((r) => r.json())
        .then((rows: Array<{
          id: string;
          full_name: string;
          email: string | null;
          phone: string | null;
          projects?: { id: string; title: string; property_address: string | null }[] | null;
          customer_addresses?: { address: string }[] | null;
        }>) => {
          if (ac.signal.aborted || !Array.isArray(rows)) return;
          setHits(
            rows.map((r) => ({
              id: r.id,
              full_name: r.full_name,
              email: r.email,
              phone: r.phone,
              projects: r.projects ?? [],
              addresses: (r.customer_addresses ?? []).map((a) => a.address),
            })),
          );
        })
        .catch(() => null)
        .finally(() => setLoading(false));
    }, 250);
    return () => {
      ac.abort();
      clearTimeout(t);
    };
  }, [q, value]);

  if (value) {
    return (
      <div className="stack" style={{ gap: 8 }}>
        <label>
          Client
          <div className="row" style={{ marginTop: 4 }}>
            <strong style={{ color: "var(--ink)" }}>{value.full_name}</strong>
            {value.email ? <span className="muted">{value.email}</span> : null}
            <button type="button" className="secondary" onClick={() => onChange(null, "", undefined)}>
              Change
            </button>
          </div>
        </label>
        {value.projects.length > 0 && (
          <label>
            Project (optional)
            <select
              value={projectId}
              onChange={(e) => {
                const id = e.target.value;
                const proj = value.projects.find((p) => p.id === id);
                onChange(value, id, proj?.property_address ?? undefined);
              }}
            >
              <option value="">No linked project</option>
              {value.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                  {p.property_address ? ` · ${p.property_address}` : ""}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
    );
  }

  return (
    <label>
      Client
      <input
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        placeholder="Search by name, email, or phone"
        autoComplete="off"
      />
      {open && (
        <ul className="ap-cust-hits">
          {loading && <li className="muted">Searching…</li>}
          {!loading && hits.length === 0 && <li className="muted">No matching clients.</li>}
          {hits.map((h) => (
            <li key={h.id}>
              <button
                type="button"
                onClick={() => {
                  const addr = h.projects[0]?.property_address || h.addresses[0];
                  onChange(h, h.projects[0]?.id ?? "", addr);
                  setOpen(false);
                  setQ("");
                }}
              >
                <b>{h.full_name}</b>
                <span className="muted">
                  {[h.email, h.phone].filter(Boolean).join(" · ") || "No email on file"}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </label>
  );
}
