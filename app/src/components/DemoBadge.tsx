/** Small tag for sample dashboard rows (is_demo). */
export function DemoBadge({ show }: { show?: boolean | null }) {
  if (!show) return null;
  return (
    <span className="badge demo" title="Sample data for visualization — safe to delete">
      DEMO
    </span>
  );
}
