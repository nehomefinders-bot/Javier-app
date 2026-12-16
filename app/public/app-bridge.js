/*
 * Connects the dashboard design (src/index.html, copied into public/) to the
 * real app. Injected by scripts/copy-demo.mjs; the original in /src is not
 * changed.
 *  - Sidebar sections that have a real, database-backed page open it
 *    (Clients, Photos, Mileage, Settings) and get a
 *    teal "live" dot. A Mileage item is added under Appointments, and a
 *    Settings item (business profile) at the bottom of the menu.
 *  - "/?s=<section>" opens that section (used by the real pages' sidebar).
 *  - Adds the signed-in email and a Sign out button to the sidebar.
 */
(function () {
  var LIVE = {
    clients: "/admin/customers",
    photos: "/admin/galleries",
    invoices: "/admin/invoices",
    appointments: "/admin/appointments",
    map: "/admin/map",
    mileage: "/admin/mileage",
    settings: "/admin/settings",
    help: "/admin/help",
  };
  var GEAR_SVG =
    '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>';
  var CAR_SVG =
    '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 17h14M6 17l1.5-5.5A2 2 0 0 1 9.4 10h5.2a2 2 0 0 1 1.9 1.5L18 17"/><path d="M4 17v2h3v-2M17 17v2h3v-2"/><circle cx="8" cy="14.5" r=".8"/><circle cx="16" cy="14.5" r=".8"/><path d="M12 3v4M9.5 5.5 12 3l2.5 2.5"/></svg>';

  function ready(fn) {
    if (document.readyState !== "loading") fn();
    else document.addEventListener("DOMContentLoaded", fn);
  }

  ready(function () {
    // Live Map sits right after Appointments in the sidebar
    var apptForMap = document.querySelector('.sidebar .nav button[data-k="appointments"]');
    if (apptForMap && !document.querySelector('.sidebar .nav button[data-k="map"]')) {
      var mp = document.createElement("button");
      mp.setAttribute("data-k", "map");
      mp.innerHTML =
        '<span class="ico"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4 3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5z"/><path d="M9 4v13.5M15 6.5V20"/><circle cx="12" cy="10" r="1.6"/></svg></span>Live Map';
      apptForMap.parentNode.insertBefore(mp, apptForMap.nextSibling);
    }

    // Mileage tracker (P8) sits under Appointments in the sidebar
    var appt = document.querySelector('.sidebar .nav button[data-k="appointments"]');
    if (appt && !document.querySelector('.sidebar .nav button[data-k="mileage"]')) {
      var mi = document.createElement("button");
      mi.setAttribute("data-k", "mileage");
      mi.innerHTML = '<span class="ico">' + CAR_SVG + "</span>Mileage";
      appt.parentNode.insertBefore(mi, appt.nextSibling);
    }

    // Invoices (A6) sits under Clients
    var clientsBtn = document.querySelector('.sidebar .nav button[data-k="clients"]');
    if (clientsBtn && !document.querySelector('.sidebar .nav button[data-k="invoices"]')) {
      var inv = document.createElement("button");
      inv.setAttribute("data-k", "invoices");
      inv.innerHTML =
        '<span class="ico"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2h12v20l-3-2-3 2-3-2-3 2z"/><path d="M9 7h6M9 11h6M9 15h4"/></svg></span>Invoices';
      clientsBtn.parentNode.insertBefore(inv, clientsBtn.nextSibling);
    }

    // Settings (business profile) at the bottom of the menu
    var nav = document.querySelector(".sidebar .nav");
    if (nav && !nav.querySelector('button[data-k="settings"]')) {
      var st = document.createElement("button");
      st.setAttribute("data-k", "settings");
      st.innerHTML = '<span class="ico">' + GEAR_SVG + "</span>Settings";
      nav.appendChild(st);
    }

    // Help & Tutorial (video + user manual) at the very bottom of the menu
    if (nav && !nav.querySelector('button[data-k="help"]')) {
      var hp = document.createElement("button");
      hp.setAttribute("data-k", "help");
      hp.innerHTML =
        '<span class="ico"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.2a2.6 2.6 0 0 1 5 .9c0 1.7-2.5 2.2-2.5 3.9"/><path d="M12 17h.01"/></svg></span>Help &amp; Tutorial';
      nav.appendChild(hp);
    }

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
        "width:7px;height:7px;border-radius:50%;background:#0a93b6;margin-left:auto;box-shadow:0 0 0 3px #0a93b633";
      btn.appendChild(dot);
    });

    // Keep temporarily hidden sidebar items hidden (HIDDEN_NAV in src/index.html).
    // Click handlers remain so /?s=marketing (and similar) still open the section.
    var hidden = (window.HIDDEN_NAV || ["marketing", "payroll", "insurance", "docs", "sop"]).concat(
      window.HIDDEN_FEATURES || ["finance", "quickbooks", "tax", "client-touches"]
    );
    hidden.forEach(function (k) {
      document.querySelectorAll('.sidebar .nav [data-k="' + k + '"]').forEach(function (el) {
        el.hidden = true;
        el.style.display = "none";
      });
    });

    // Open a section from ?s= by pressing that sidebar button, so items with
    // their own handlers (SOP, Contracts, Demo proof...) work too.
    var s = new URLSearchParams(window.location.search).get("s");
    if (s && !LIVE[s]) {
      var target = document.querySelector('.sidebar .nav button[data-k="' + s.replace(/[^a-z0-9-]/gi, "") + '"]');
      try {
        if (target) target.click();
        else if (typeof window.go === "function") window.go(s);
      } catch { /* unknown section: stay on dashboard */ }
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
