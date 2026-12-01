/* eslint-disable @next/next/no-img-element */

/** The navy "Charlie Chat Business in a Box" header from the dashboard. */
export function BrandHeader({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`hdr${compact ? " hdr-compact" : ""}`}>
      <div className="vf tl" />
      <div className="vf tr" />
      <div className="vf bl" />
      <div className="vf br" />
      <img src="/embedded/0934ed7aacadc8b9.png" alt="Javier Rosa Photography" />
      <div className="dv" />
      <div>
        <h1>
          Charlie Chat <span>Business in a Box</span>
        </h1>
        <div className="sub">Built for Javier Rosa Photography</div>
        <small>By Jackie Connolly, Endless Prospects.</small>
      </div>
    </div>
  );
}
