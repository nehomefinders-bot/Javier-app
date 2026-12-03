/*
 * A4 Business dashboard: replaces the illustrative numbers on the dashboard
 * home with live data from /api/dashboard/summary. Injected by
 * scripts/copy-demo.mjs. If the request fails, the original design stays.
 */
(function () {
  var LINKS = {
    appointments: "/admin/appointments",
    invoices: "/admin/invoices",
    galleries: "/admin/galleries",
    mileage: "/admin/mileage",
    customers: "/admin/customers",
    intake: "/admin/settings/intake",
  };

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function money(cents, compact) {
    var n = (cents || 0) / 100;
    return n.toLocaleString("en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: compact || n % 1 === 0 ? 0 : 2,
    });
  }
  function num(n) {
    return (n || 0).toLocaleString("en-US", { maximumFractionDigits: 1 });
  }
  function plural(n, one, many) {
    return n + " " + (n === 1 ? one : many || one + "s");
  }
  function change(cur, prev) {
    if (!prev && !cur) return "";
    if (!prev) return '<em class="jl-up">new this month</em>';
    var pct = Math.round(((cur - prev) / prev) * 100);
    if (pct === 0) return "<em>same as last month</em>";
    return '<em class="' + (pct > 0 ? "jl-up" : "jl-down") + '">' + (pct > 0 ? "▲ " : "▼ ") + Math.abs(pct) + "% vs last month</em>";
  }

  var ICON = {
    cal: '<path d="M4 6h16v14H4z"/><path d="M8 3v5M16 3v5M4 10h16"/>',
    cash: '<path d="M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
    due: '<path d="M6 2h12v20l-3-2-3 2-3-2-3 2z"/><path d="M9 7h6M9 11h6M9 15h4"/>',
    car: '<path d="M5 17h14M6 17l1.5-5.5A2 2 0 0 1 9.4 10h5.2a2 2 0 0 1 1.9 1.5L18 17"/><path d="M4 17v2h3v-2M17 17v2h3v-2"/>',
  };
  function icon(k) {
    return (
      '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
      ICON[k] +
      "</svg>"
    );
  }

  var CSS =
    ".jl-live{display:inline-flex;align-items:center;gap:6px;font-size:11.5px;color:#0a6f8a;font-weight:700}" +
    ".jl-live:before{content:'';width:7px;height:7px;border-radius:50%;background:#0a93b6;box-shadow:0 0 0 3px #0a93b633}" +
    ".stat em,.snapgrid em{display:block;font-style:normal;font-size:11px;color:#3e536b;margin-top:1px}" +
    ".snapgrid a.click{display:block}.stats a.stat:hover{filter:brightness(1.03)}" +
    ".jl-up{color:#1a7f37!important}.jl-down{color:#b42318!important}" +
    ".jl-grid{display:grid;grid-template-columns:1.25fr 1fr;gap:12px;margin-top:12px}" +
    ".jl-card{background:#fff;border:1px solid #c3cfdf;border-radius:12px;padding:11px 13px;color:#111;text-align:left}" +
    ".jl-card h4{font:15px Georgia,serif;margin:0 0 8px;display:flex;justify-content:space-between;align-items:baseline;gap:8px}" +
    ".jl-card h4 a{font:600 11.5px Inter,Arial,sans-serif;color:#2f6fd6;text-decoration:none}" +
    ".jl-list{list-style:none;margin:0;padding:0;display:grid;gap:6px}" +
    ".jl-list li{display:flex;justify-content:space-between;gap:10px;font-size:12.5px;border-bottom:1px dashed #e3e8ef;padding-bottom:5px}" +
    ".jl-list li:last-child{border-bottom:0;padding-bottom:0}" +
    ".jl-list b{font-weight:600}.jl-list span{color:#3e536b;text-align:right;white-space:nowrap}" +
    ".jl-empty{font-size:12.5px;color:#3e536b}" +
    ".jl-pipe{display:flex;gap:4px;align-items:stretch}" +
    ".jl-pipe a{flex:1;text-decoration:none;color:#0f2d4b;background:#eef2f8;border-radius:9px;padding:7px 4px;text-align:center;font-size:11px}" +
    ".jl-pipe a b{display:block;font-size:18px;font-family:Georgia,serif}" +
    ".jl-pipe a.on{background:#dbe4fb}" +
    ".jl-bars{display:flex;gap:8px;align-items:flex-end;height:92px;margin-top:4px}" +
    ".jl-bars div{flex:1;display:flex;flex-direction:column;align-items:center;gap:3px;font-size:10.5px;color:#3e536b;height:100%;justify-content:flex-end}" +
    ".jl-bars i{display:block;width:100%;max-width:34px;background:linear-gradient(180deg,#c9a24a,#9c7a2e);border-radius:5px 5px 2px 2px;min-height:2px}" +
    ".jl-bars div.cur i{background:linear-gradient(180deg,#2b3f66,#0d1b36)}" +
    ".jl-legend{font-size:11px;color:#3e536b;margin-top:6px}" +
    ".jl-badge{display:inline-block;padding:1px 7px;border-radius:999px;font-size:10.5px;font-weight:700;margin-left:4px;vertical-align:1px}" +
    ".jl-badge.red{background:#fdecea;color:#b42318}.jl-badge.amber{background:#fbeed3;color:#8a5300}.jl-badge.blue{background:#dbe4fb;color:#173d8a}" +
    "@media(max-width:900px){.jl-grid{grid-template-columns:1fr}.jl-pipe{flex-wrap:wrap}.jl-pipe a{flex:1 0 30%}}";

  function render(d) {
    var view = document.getElementById("v-dashboard");
    if (!view) return;

    var st = document.createElement("style");
    st.textContent = CSS;
    document.head.appendChild(st);

    var mo = d.month.label;
    var r = d.receivables;

    // 1) Top stats: real numbers
    var stats = view.querySelector(".stats");
    if (stats) {
      var cards = [
        {
          href: LINKS.appointments,
          icon: "cal",
          big: d.month.bookings,
          small: "Shoots booked in " + mo,
          sub: change(d.month.bookings, d.last_month.bookings),
        },
        {
          href: LINKS.invoices,
          icon: "cash",
          big: money(d.month.revenue_cents, true),
          small: "Collected in " + mo,
          sub: change(d.month.revenue_cents, d.last_month.revenue_cents),
        },
        {
          href: LINKS.invoices,
          icon: "due",
          big: money(r.owed_cents, true),
          small: "Owed to you",
          sub:
            r.overdue_count > 0
              ? '<em class="jl-down">' + plural(r.overdue_count, "invoice") + " overdue · " + money(r.overdue_cents, true) + "</em>"
              : "<em>" + plural(r.open_count, "open invoice") + "</em>",
        },
        {
          href: LINKS.mileage,
          icon: "car",
          big: num(d.month.miles),
          small: "Miles driven in " + mo,
          sub: change(d.month.miles, d.last_month.miles),
        },
      ];
      stats.innerHTML = cards
        .map(function (c) {
          return (
            '<a class="stat click" style="text-decoration:none;color:inherit" href="' + c.href + '">' +
            '<span class="bubble">' + icon(c.icon) + "</span>" +
            "<div><strong>" + c.big + "</strong><small>" + esc(c.small) + "</small>" + (c.sub || "") + "</div></a>"
          );
        })
        .join("");
    }

    // 2) Today at a Glance: live
    var snap = view.querySelector(".snap");
    if (snap) {
      var up = d.upcoming;
      var next = up.items[0];
      var del = d.delivery;
      var head = snap.querySelector(".snaphead span");
      if (head) head.outerHTML = '<span class="jl-live">Live · ' + esc(d.month.long_label) + "</span>";

      var grid = snap.querySelector(".snapgrid");
      if (grid) {
        grid.innerHTML =
          '<a class="click" style="text-decoration:none;color:inherit" href="' + LINKS.appointments + '">' +
          "<small>Today’s shoots</small><b>" + (up.today_count ? plural(up.today_count, "shoot") : "No shoots today") + "</b>" +
          "<span>" + (next ? "Next: " + esc(next.when) + " · " + esc(next.customer || next.title) : "Nothing booked in the next 7 days") + "</span></a>" +
          '<a class="click" style="text-decoration:none;color:inherit" href="' + LINKS.galleries + '">' +
          "<small>Deliveries</small><b>" +
          (del.awaiting_upload + del.uploaded + del.locked + del.ready
            ? plural(del.awaiting_upload + del.uploaded + del.locked + del.ready, "gallery", "galleries") + " in progress"
            : "All delivered") +
          "</b>" +
          "<span>" +
          (del.awaiting_upload ? '<span class="jl-badge blue">' + del.awaiting_upload + " to upload</span>" : "") +
          (del.uploaded ? '<span class="jl-badge blue">' + del.uploaded + " to invoice</span>" : "") +
          (del.locked ? '<span class="jl-badge amber">' + del.locked + " waiting on payment</span>" : "") +
          (del.ready ? '<span class="jl-badge blue">' + del.ready + " not downloaded</span>" : "") +
          (!del.awaiting_upload && !del.uploaded && !del.locked && !del.ready
            ? del.downloaded ? plural(del.downloaded, "gallery", "galleries") + " downloaded this month" : "Nothing waiting"
            : "") +
          "</span></a>" +
          '<a class="click" style="text-decoration:none;color:inherit" href="' + LINKS.invoices + '">' +
          "<small>Unpaid invoices</small><b>" + (r.open_count ? money(r.owed_cents) : "All paid") + "</b>" +
          "<span>" +
          (r.overdue_count ? '<span class="jl-badge red">' + r.overdue_count + " overdue</span> " : "") +
          (r.open_count ? plural(r.open_count, "invoice") + " open" : "Nothing outstanding") +
          "</span></a>";
      }

      // 3) Detail cards under the glance row
      var shootsHtml = up.items.length
        ? '<ul class="jl-list">' +
          up.items
            .map(function (a) {
              return (
                "<li><div><b>" + esc(a.customer || a.title) + "</b><br>" + esc(a.service || a.title) +
                (a.status === "requested" ? ' <span class="jl-badge amber">request</span>' : "") +
                "</div><span>" + esc(a.when) + "</span></li>"
              );
            })
            .join("") +
          "</ul>"
        : '<p class="jl-empty">No shoots in the next 7 days.</p>';

      var invHtml = r.top.length
        ? '<ul class="jl-list">' +
          r.top
            .map(function (i) {
              var tag = i.days_overdue > 0
                ? '<span class="jl-badge red">' + i.days_overdue + "d overdue</span>"
                : i.due_date
                  ? "due " + esc(i.due_date.slice(5).replace("-", "/"))
                  : "";
              return (
                '<li><div><b><a href="/admin/invoices/' + esc(i.id) + '" style="color:inherit">' + esc(i.number) + "</a></b> · " +
                esc(i.customer) + "</div><span>" + money(i.balance_cents) + " " + tag + "</span></li>"
              );
            })
            .join("") +
          "</ul>"
        : '<p class="jl-empty">No unpaid invoices. 🎉</p>';

      var maxRev = Math.max.apply(null, d.months.map(function (m) { return m.revenue_cents; }).concat([1]));
      var barsHtml =
        '<div class="jl-bars">' +
        d.months
          .map(function (m, i) {
            var h = Math.round((m.revenue_cents / maxRev) * 70);
            return (
              '<div class="' + (i === d.months.length - 1 ? "cur" : "") + '" title="' + esc(m.label) + ": " + money(m.revenue_cents) +
              " collected · " + plural(m.bookings, "shoot") + " · " + num(m.miles) + ' mi">' +
              "<span>" + (m.revenue_cents ? money(m.revenue_cents, true) : "") + "</span>" +
              '<i style="height:' + h + 'px"></i>' + esc(m.label) + "</div>"
            );
          })
          .join("") +
        "</div>" +
        '<p class="jl-legend">' +
        d.months
          .slice(-3)
          .map(function (m) { return esc(m.label) + ": " + plural(m.bookings, "shoot") + ", " + num(m.miles) + " mi"; })
          .join(" · ") +
        "</p>";

      var pipeHtml =
        '<div class="jl-pipe">' +
        d.pipeline
          .map(function (p) {
            return '<a class="' + (p.count ? "on" : "") + '" href="' + LINKS.customers + '"><b>' + p.count + "</b>" + esc(p.label) + "</a>";
          })
          .join("") +
        "</div>";

      var extra = document.createElement("div");
      extra.className = "jl-grid";
      extra.innerHTML =
        '<div class="jl-card"><h4>Upcoming shoots <a href="' + LINKS.appointments + '">Calendar ›</a></h4>' + shootsHtml + "</div>" +
        '<div class="jl-card"><h4>Unpaid invoices <a href="' + LINKS.invoices + '">All invoices ›</a></h4>' + invHtml + "</div>" +
        '<div class="jl-card"><h4>Revenue, last 6 months <a href="' + LINKS.mileage + '">Mileage ›</a></h4>' + barsHtml + "</div>" +
        '<div class="jl-card"><h4>Project pipeline' +
        (d.intake_new ? ' <a href="' + LINKS.intake + '">' + plural(d.intake_new, "new inquiry", "new inquiries") + " this week ›</a>" : "") +
        "</h4>" + pipeHtml + "</div>";
      snap.appendChild(extra);
    }

    // 4) The sample-appointments panel is replaced by the live list above
    var demo = view.querySelector(".jr-demo-panel");
    if (demo) demo.style.display = "none";
  }

  function start() {
    if (!document.getElementById("v-dashboard")) return;
    fetch("/api/dashboard/summary", { credentials: "same-origin", cache: "no-store" })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (d) { if (d && d.month) render(d); })
      .catch(function () { /* keep the original design */ });
  }

  if (document.readyState !== "loading") start();
  else document.addEventListener("DOMContentLoaded", start);
})();
