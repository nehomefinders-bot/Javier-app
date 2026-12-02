"use client";

import { useEffect, useRef, useState } from "react";

export interface PickedCustomer {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  projects: { id: string; title: string; property_address: string | null }[];
  addresses: string[];
}

function mapHit(r: {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  projects?: { id: string; title: string; property_address: string | null }[] | null;
  customer_addresses?: { address: string }[] | null;
}): PickedCustomer {
  return {
    id: r.id,
    full_name: r.full_name,
    email: r.email,
    phone: r.phone,
    projects: r.projects ?? [],
    addresses: (r.customer_addresses ?? []).map((a) => a.address),
  };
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
  const loadedFor = useRef<string | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (value) return;
    const ac = new AbortController();
    const t = setTimeout(() => {
      setLoading(true);
      const qs = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : "";
      fetch(`/api/customers/search${qs}`, { signal: ac.signal, cache: "no-store" })
        .then((r) => r.json())
        .then((rows: unknown) => {
          if (ac.signal.aborted || !Array.isArray(rows)) return;
          setHits(rows.map(mapHit));
        })
        .catch(() => null)
        .finally(() => setLoading(false));
    }, 250);
    return () => {
      ac.abort();
      clearTimeout(t);
    };
  }, [q, value]);

  // Always load this client's projects (needed on edit, where the form starts with projects: []).
  useEffect(() => {
    if (!value?.id) {
      loadedFor.current = null;
      return;
    }
    if (loadedFor.current === value.id) return;
    loadedFor.current = value.id;
    const ac = new AbortController();
    fetch(`/api/customers/search?id=${encodeURIComponent(value.id)}`, { signal: ac.signal, cache: "no-store" })
      .then((r) => r.json())
      .then((rows: unknown) => {
        if (ac.signal.aborted || !Array.isArray(rows) || !rows[0]) return;
        const next = mapHit(rows[0]);
        const keepProject = next.projects.some((p) => p.id === projectId) ? projectId : "";
        onChangeRef.current(next, keepProject || projectId);
      })
      .catch(() => null);
    return () => ac.abort();
    // projectId is applied once per customer; don't retrigger on every project change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value?.id]);

  if (value) {
    const hasProjects = value.projects.length > 0;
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
        <label>
          Project (optional)
          <select
            value={hasProjects ? projectId : ""}
            disabled={!hasProjects}
            onChange={(e) => {
              const id = e.target.value;
              const proj = value.projects.find((p) => p.id === id);
              onChange(value, id, proj?.property_address ?? undefined);
            }}
          >
            <option value="">{hasProjects ? "No linked project" : "No projects for this client"}</option>
            {value.projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
                {p.property_address ? ` · ${p.property_address}` : ""}
              </option>
            ))}
          </select>
          {!hasProjects ? <span className="muted">No projects for this client</span> : null}
        </label>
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
