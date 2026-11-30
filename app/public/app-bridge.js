/*
 * Connects the dashboard design (src/index.html, copied into public/) to the
 * real app. Injected by scripts/copy-demo.mjs; the original in /src is not
 * changed.
 *  - Sidebar sections that have a real, database-backed page open it
 *    (Clients -> /admin/customers) and get a green "live" dot.
 *  - "/?s=<section>" opens that section (used by the real pages' sidebar).
 *  - Adds the signed-in email and a Sign out button to the sidebar.
 */
(function () {
  var LIVE = { clients: "/admin/customers" };

  function ready(fn) {
    if (document.readyState !== "loading") fn();
    else document.addEventListener("DOMContentLoaded", fn);
  }

  ready(function () {
    // Live sections
    Object.keys(LIVE).forEach(function (key) {
      var btn = document.querySelector('.sidebar .nav button[data-k="' + key + '"]');
      if (!btn) return;
      btn.onclick = function (e) {
        e.preventDefault();
        window.location.href = LIVE[key];
      };
      var dot = document.createElement("span");
      dot.title = "Live data";
      dot.style.cssText =
        "width:7px;height:7px;border-radius:50%;background:#3ddc84;margin-left:auto;box-shadow:0 0 0 3px #3ddc8433";
      btn.appendChild(dot);
    });

    // Open a section from ?s=
    var s = new URLSearchParams(window.location.search).get("s");
    if (s && typeof window.go === "function" && !LIVE[s]) {
      try { window.go(s); } catch { /* unknown section: stay on dashboard */ }
    }

    // Sign out
    var sidebar = document.querySelector(".sidebar");
    var tagline = sidebar && sidebar.querySelector(".tagline");
    if (sidebar) {
      var box = document.createElement("div");
      box.style.cssText =
        "border-top:1px solid #60798b;padding:12px 6px 0;font-size:11px;color:#c9d6e5;display:grid;gap:6px";
      box.innerHTML =
        '<form action="/auth/signout" method="post" style="margin:0">' +
        '<button type="submit" style="background:transparent;border:1px solid #60798b;color:#e9f1fb;border-radius:9px;padding:6px 10px;font-size:12px;width:100%;cursor:pointer">Sign out</button>' +
        "</form>";
      if (tagline) sidebar.insertBefore(box, tagline);
      else sidebar.appendChild(box);
    }

    // "DASHBOARD PREVIEW" badge no longer applies once signed in
    var rec = document.querySelector(".hdr .rec");
    if (rec) rec.style.display = "none";
  });
})();
