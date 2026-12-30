(function(){
  "use strict";

  const state = {
    csrfToken: "",
    username: "",
    totpEnabled: false,
    view: "overview",
    range: "7d",
    summary: {},
    ipPage: 1,
    ipQuery: "",
    listState: {
      page: 1,
      q: "",
      sub: "all",
      status: "active"
    }
  };

  const LIST_META = {
    iasj: {
      title: "مجلات الوزارة المحلية (IASJ)",
      desc: "جميع المجلات العراقية المعتمدة في بوابة الوزارة. الحذف أو الإضافة ينعكس فوراً على المنظومة.",
      hasSub: false,
      isIasj: true,
      placeholder: "اسم المجلة بالعربية (مثال: مجلة جامعة الكوفة للعلوم)"
    },
    mohesr: {
      title: "المجلات المرفوضة من قبل الوزارة",
      desc: "قائمة المجلات المزيفة والمرفوضة الصادرة عن وزارة التعليم العالي والبحث العلمي.",
      hasSub: false,
      placeholder: "اسم المجلة المرفوضة"
    },
    predatory: {
      title: "المجلات ودور النشر المرفوضة (Predatory)",
      desc: "جميع المجلات ودور النشر المدرجة في قوائم Predatory Journals & Publishers (تغلب التعديلات هنا حتى على Google Sheets).",
      hasSub: true,
      subLabels: { journal: "مجلة مفترسة", publisher: "دار نشر مفترسة" },
      placeholder: "اسم المجلة أو دار النشر المفترسة"
    },
    beall: {
      title: "جميع المجلات ودور النشر في Beall's List",
      desc: "قائمة بيل للمجلات المنفردة المفترسة ودور النشر المفترسة.",
      hasSub: true,
      subLabels: { journal: "مجلة منفردة", publisher: "دار نشر" },
      placeholder: "اسم المجلة أو دار النشر في قائمة بيل"
    },
    exempt: {
      title: "المجلات ودور النشر المستثناة من الفحص",
      desc: "أي مجلة أو دار نشر أو رقم ISSN يُضاف هنا يُستثنى تلقائياً من جميع قوائم الرفض ويظهر معتمداً 100%.",
      hasSub: true,
      subLabels: { journal: "مجلة / عام", publisher: "دار نشر", issn: "رقم ISSN" },
      placeholder: "اسم المجلة أو دار النشر أو رقم ISSN (مثال: MDPI أو 2071-1050)"
    }
  };

  const API_LABELS = {
    scopus_direct: "Scopus API (اتصال مباشر)",
    scopus_relay: "Scopus API (عبر IPv4 Relay)",
    crossref: "Crossref API",
    openalex: "OpenAlex API",
    doaj: "DOAJ API",
    iasj_live: "بوابة المجلات العراقية (IASJ Live)",
    google_sheets: "جداول Google Sheets (Predatory)",
    edge_cache: "Cloudflare Edge Cache (استجابة مخزنة)"
  };

  const COUNTRY_AR = {
    IQ: "العراق", SA: "السعودية", AE: "الإمارات", JO: "الأردن", EG: "مصر", KW: "الكويت",
    QA: "قطر", BH: "البحرين", OM: "عُمان", LB: "لبنان", SY: "سوريا", PS: "فلسطين",
    TR: "تركيا", IR: "إيران", US: "الولايات المتحدة", GB: "بريطانيا", DE: "ألمانيا",
    FR: "فرنسا", NL: "هولندا", CA: "كندا", AU: "أستراليا", MY: "ماليزيا", IN: "الهند",
    CN: "الصين", RU: "روسيا", MA: "المغرب", DZ: "الجزائر", TN: "تونس", YE: "اليمن",
    LY: "ليبيا", SD: "السودان", SE: "السويد", IT: "إيطاليا", ES: "إسبانيا", XX: "غير معروف"
  };

  function esc(v) {
    return String(v ?? "")
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function fmtNum(n) {
    const x = Number(n || 0);
    return Number.isFinite(x) ? x.toLocaleString("en-US") : "0";
  }

  function fmtBytes(bytes) {
    const b = Number(bytes || 0);
    if (b < 1024) return b + " B";
    if (b < 1024 * 1024) return (b / 1024).toFixed(1) + " KB";
    if (b < 1024 * 1024 * 1024) return (b / (1024 * 1024)).toFixed(2) + " MB";
    return (b / (1024 * 1024 * 1024)).toFixed(2) + " GB";
  }

  function fmtDate(iso) {
    if (!iso) return "-";
    try {
      return new Date(iso).toLocaleString("ar-IQ", { hour12: true });
    } catch { return iso; }
  }

  function countryLabel(code) {
    const c = String(code || "XX").toUpperCase();
    return COUNTRY_AR[c] ? COUNTRY_AR[c] + " (" + c + ")" : c;
  }

  let toastTimer = null;
  function showToast(msg, isErr) {
    const el = document.getElementById("toast-root");
    el.textContent = msg;
    el.className = "toast " + (isErr ? "toast-err" : "toast-ok");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add("hidden"), 3600);
  }

  async function api(path, opts = {}) {
    const headers = { "X-Requested-With": "UOK-Admin-CP" };
    if (opts.method && opts.method !== "GET") {
      headers["Content-Type"] = "application/json";
      headers["X-CSRF-Token"] = state.csrfToken;
    }
    const res = await fetch(path, {
      method: opts.method || "GET",
      credentials: "same-origin",
      headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined
    });
    if (res.status === 401) {
      showLoginView();
      throw new Error("انتهت الجلسة");
    }
    const data = await res.json().catch(() => ({ ok: false, error: "استجابة غير صالحة" }));
    if (!res.ok || data.ok === false) {
      throw new Error(data.error || ("خطأ HTTP " + res.status));
    }
    return data;
  }

  function openModal(html) {
    const root = document.getElementById("modal-root");
    root.innerHTML = '<div class="modal-box">' + html + "</div>";
    root.classList.remove("hidden");
  }

  function closeModal() {
    const root = document.getElementById("modal-root");
    root.classList.add("hidden");
    root.innerHTML = "";
  }

  async function loadSummaryCounts() {
    try {
      const res = await api("/api/lists/summary");
      state.summary = res.summary || {};
      for (const k of ["iasj", "mohesr", "predatory", "beall", "exempt"]) {
        const el = document.getElementById("cnt-" + k);
        if (el) el.textContent = fmtNum(state.summary[k]?.active || 0);
      }
    } catch {}
  }

  function setActiveNav(view) {
    state.view = view;
    document.querySelectorAll(".nav-item").forEach(btn => {
      btn.classList.toggle("active", btn.getAttribute("data-view") === view);
    });
    document.getElementById("sidebar").classList.remove("open");
    const rangeSel = document.getElementById("global-range");
    rangeSel.classList.toggle("hidden", view !== "overview" && view !== "apis");
  }

  async function renderCurrentView() {
    const root = document.getElementById("view-root");
    const titleEl = document.getElementById("view-title");
    root.innerHTML = '<div class="card">جاري تحميل البيانات...</div>';
    try {
      if (state.view === "overview") {
        titleEl.textContent = "الزيارات والترافك وعناوين الـ IP";
        await renderOverview(root);
      } else if (state.view === "apis") {
        titleEl.textContent = "استخدام جميع الـ APIs وحجم البيانات";
        await renderApis(root);
      } else if (state.view.startsWith("list:")) {
        const key = state.view.slice(5);
        titleEl.textContent = LIST_META[key].title;
        await renderListView(root, key);
      } else if (state.view === "security") {
        titleEl.textContent = "الأمان والمصادقة الثنائية (2FA) وسجل التدقيق";
        await renderSecurityView(root);
      }
    } catch (err) {
      root.innerHTML = '<div class="alert alert-err">' + esc(err.message || "تعذر تحميل العرض") + "</div>";
    }
  }

  function buildDailySvgChart(daily) {
    if (!daily || daily.length === 0) {
      return '<div style="text-align:center;padding:28px;color:#64748b;font-size:12px;">لا توجد بيانات زيارات مسجلة في هذه الفترة بعد.</div>';
    }
    const maxOps = Math.max(1, ...daily.map(d => Number(d.ops || 0)));
    const w = 640, h = 170, padL = 12, padR = 12, padT = 16, padB = 28;
    const innerW = w - padL - padR;
    const innerH = h - padT - padB;
    const step = innerW / daily.length;
    const barW = Math.max(8, Math.min(34, step * 0.62));
    const bars = daily.map((d, i) => {
      const val = Number(d.ops || 0);
      const bh = Math.max(3, Math.round((val / maxOps) * innerH));
      const x = padL + i * step + (step - barW) / 2;
      const y = padT + innerH - bh;
      const lbl = String(d.day || "").slice(5);
      return '<g>' +
        '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + bh + '" rx="4" fill="#0369a1"><title>' + esc(d.day + ": " + val + " عملية | " + fmtBytes(d.traffic_bytes)) + "</title></rect>" +
        '<text x="' + (x + barW / 2).toFixed(1) + '" y="' + (h - 8) + '" text-anchor="middle" font-size="9" fill="#64748b">' + esc(lbl) + "</text>" +
      "</g>";
    }).join("");
    return '<svg viewBox="0 0 ' + w + " " + h + '" style="width:100%;height:175px;display:block;">' + bars + "</svg>";
  }

  async function renderOverview(root) {
    const [ov, ips] = await Promise.all([
      api("/api/analytics/overview?range=" + encodeURIComponent(state.range)),
      api("/api/analytics/ips?range=" + encodeURIComponent(state.range) + "&page=" + state.ipPage + "&q=" + encodeURIComponent(state.ipQuery))
    ]);

    const t = ov.totals || {};
    const totalTraffic = Number(t.total_req_bytes || 0) + Number(t.total_res_bytes || 0);
    const totalEvents = Number(t.total_events || 0);
    const cachePct = totalEvents > 0 ? Math.round((Number(t.cache_hits || 0) / totalEvents) * 100) : 0;

    const maxCountryOps = Math.max(1, ...(ov.countries || []).map(c => Number(c.ops || 0)));
    const countriesHtml = (ov.countries || []).length === 0
      ? '<div style="color:#64748b;font-size:12px;text-align:center;padding:24px;">لا توجد بيانات دول بعد.</div>'
      : (ov.countries || []).map(c => {
          const pct = Math.max(4, Math.round((Number(c.ops || 0) / maxCountryOps) * 100));
          return '<div class="bar-row">' +
            '<div style="width:125px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + esc(countryLabel(c.country)) + "</div>" +
            '<div class="bar-track"><div class="bar-fill" style="width:' + pct + '%"></div></div>' +
            '<div class="mono" style="width:72px;text-align:left;font-weight:800;">' + fmtNum(c.ops) + "</div>" +
            '<div class="mono" style="width:68px;text-align:left;color:#64748b;font-size:11px;">' + fmtBytes(c.traffic_bytes) + "</div>" +
          "</div>";
        }).join("");

    const ipRows = (ips.items || []).length === 0
      ? '<tr><td colspan="7" style="text-align:center;color:#64748b;padding:24px;">لا توجد زيارات مطابقة في هذه الفترة.</td></tr>'
      : (ips.items || []).map(item => {
          const chips = (item.journalsList || []).length > 0
            ? '<div class="chips">' + item.journalsList.map(j => '<span class="chip" title="' + esc(j) + '">' + esc(j) + "</span>").join("") + "</div>"
            : '<span style="color:#94a3b8;font-size:11px;">زيارة تصفح فقط</span>';
          return "<tr>" +
            '<td class="mono" style="font-weight:800;color:#082f49;">' + esc(item.ip) + "</td>" +
            '<td><div style="font-weight:800;">' + esc(countryLabel(item.country)) + '</div><div style="font-size:11px;color:#64748b;">' + esc(item.city || item.as_org || "-") + "</div></td>" +
            '<td class="mono" style="font-weight:900;">' + fmtNum(item.total_ops) + ' <span style="font-size:10px;color:#64748b;">(' + fmtNum(item.check_ops) + " فحص)</span></td>" +
            '<td class="mono">' + fmtBytes(item.traffic_bytes) + "</td>" +
            "<td>" + chips + "</td>" +
            '<td style="font-size:11px;color:#475569;white-space:nowrap;">' + esc(fmtDate(item.last_seen)) + "</td>" +
            '<td><button type="button" class="btn btn-outline btn-sm" data-ip-detail="' + esc(item.ip) + '">التفاصيل</button></td>' +
          "</tr>";
        }).join("");

    const topQHtml = (ov.topQueries || []).length === 0
      ? '<tr><td colspan="3" style="text-align:center;color:#64748b;padding:18px;">لا توجد استعلامات بعد.</td></tr>'
      : (ov.topQueries || []).map(q =>
          "<tr><td style=\"font-weight:800;\">" + esc(q.title || q.query) +
          '</td><td class="mono" style="font-weight:900;">' + fmtNum(q.cnt) +
          '</td><td><span class="pill pill-navy">' + esc(q.last_status || "-") + "</span></td></tr>"
        ).join("");

    root.innerHTML =
      '<div class="kpi-grid">' +
        '<div class="kpi-card"><div class="kpi-label">إجمالي الزيارات والعمليات</div><div class="kpi-val mono">' + fmtNum(totalEvents) + '</div><div class="kpi-sub">زيارات الصفحة: ' + fmtNum(t.page_visits) + "</div></div>" +
        '<div class="kpi-card"><div class="kpi-label">عناوين الـ IP الفريدة</div><div class="kpi-val mono">' + fmtNum(t.unique_ips) + '</div><div class="kpi-sub">من ' + fmtNum(t.unique_countries) + " دولة</div></div>" +
        '<div class="kpi-card"><div class="kpi-label">عمليات فحص المجلات</div><div class="kpi-val mono">' + fmtNum(t.journal_checks) + '</div><div class="kpi-sub">توفير الكاش: ' + cachePct + "%</div></div>" +
        '<div class="kpi-card"><div class="kpi-label">حجم الترافك المستخدم</div><div class="kpi-val mono">' + fmtBytes(totalTraffic) + '</div><div class="kpi-sub">وارد: ' + fmtBytes(t.total_req_bytes) + " • صادر: " + fmtBytes(t.total_res_bytes) + "</div></div>" +
      "</div>" +

      '<div class="grid-2">' +
        '<div class="card"><div class="card-head"><div><h2>النشاط اليومي والزيارات</h2><p>عدد العمليات اليومية في الموقع</p></div></div>' + buildDailySvgChart(ov.daily) + "</div>" +
        '<div class="card"><div class="card-head"><div><h2>توزيع الدول وحجم الترافك</h2><p>أكثر الدول زيارةً واستخداماً للمنظومة</p></div></div>' + countriesHtml + "</div>" +
      "</div>" +

      '<div class="card">' +
        '<div class="card-head"><div><h2>سجل عناوين الـ IP والمجلات المستعلَم عنها</h2><p>يعرض كل IP ودولته وعدد عملياته والمجلات التي فحصها</p></div></div>' +
        '<div class="toolbar">' +
          '<input type="search" id="ip-search-input" class="input" placeholder="ابحث بعنوان IP أو الدولة أو اسم المجلة..." value="' + esc(state.ipQuery) + '">' +
          '<button type="button" id="btn-ip-search" class="btn btn-primary btn-sm">بحث</button>' +
          (state.ipQuery ? '<button type="button" id="btn-ip-clear" class="btn btn-outline btn-sm">مسح</button>' : "") +
        "</div>" +
        '<div class="table-wrap"><table><thead><tr>' +
          "<th>عنوان الـ IP</th><th>الدولة / المدينة</th><th>عدد العمليات</th><th>الترافك</th><th>المجلات المستعلَم عنها</th><th>آخر نشاط</th><th>تفاصيل</th>" +
        "</tr></thead><tbody>" + ipRows + "</tbody></table></div>" +
        '<div class="pager">' +
          "<span>إجمالي العناوين: <strong class=\"mono\">" + fmtNum(ips.total) + "</strong> (صفحة " + ips.page + " من " + ips.totalPages + ")</span>" +
          '<div style="display:flex;gap:6px;">' +
            '<button type="button" class="btn btn-outline btn-sm" data-ip-page="' + (ips.page - 1) + '"' + (ips.page <= 1 ? " disabled" : "") + ">السابق</button>" +
            '<button type="button" class="btn btn-outline btn-sm" data-ip-page="' + (ips.page + 1) + '"' + (ips.page >= ips.totalPages ? " disabled" : "") + ">التالي</button>" +
          "</div>" +
        "</div>" +
      "</div>" +

      '<div class="card">' +
        '<div class="card-head"><div><h2>أكثر المجلات ودور النشر استعلاماً</h2><p>المجلات الأكثر بحثاً خلال الفترة المحددة</p></div></div>' +
        '<div class="table-wrap"><table><thead><tr><th>المجلة / الاستعلام</th><th>عدد مرات الفحص</th><th>الحالة</th></tr></thead><tbody>' + topQHtml + "</tbody></table></div>" +
      "</div>";
  }

  async function openIpDetailModal(ip) {
    openModal('<div style="text-align:center;padding:30px;">جاري تحميل سجل ' + esc(ip) + "...</div>");
    try {
      const data = await api("/api/analytics/ip-detail?ip=" + encodeURIComponent(ip) + "&range=" + encodeURIComponent(state.range));
      const s = data.summary || {};
      const rows = (data.events || []).length === 0
        ? '<tr><td colspan="6" style="text-align:center;padding:20px;color:#64748b;">لا توجد عمليات.</td></tr>'
        : (data.events || []).map(ev =>
            "<tr>" +
              '<td style="font-size:11px;white-space:nowrap;">' + esc(fmtDate(ev.created_at)) + "</td>" +
              '<td><span class="pill pill-slate">' + esc(ev.action) + "</span></td>" +
              '<td style="font-weight:800;">' + esc(ev.query || "-") + (ev.resolved_title && ev.resolved_title !== ev.query ? '<div style="font-size:10.5px;color:#64748b;">' + esc(ev.resolved_title) + "</div>" : "") + "</td>" +
              '<td><span class="pill pill-navy">' + esc(ev.result_status || "-") + "</span></td>" +
              '<td class="mono">' + fmtBytes(ev.bytes) + "</td>" +
              '<td class="mono">' + fmtNum(ev.duration_ms) + " ms</td>" +
            "</tr>"
          ).join("");

      openModal(
        '<div class="card-head"><div><h2>تفاصيل الزائر: <span class="mono">' + esc(ip) + "</span></h2>" +
        "<p>" + esc(countryLabel(s.country)) + (s.city ? " — " + esc(s.city) : "") + (s.as_org ? " • " + esc(s.as_org) : "") + "</p></div>" +
        '<button type="button" class="btn btn-outline btn-sm" data-close-modal="1">إغلاق</button></div>' +
        '<div class="kpi-grid">' +
          '<div class="kpi-card"><div class="kpi-label">إجمالي العمليات</div><div class="kpi-val mono">' + fmtNum(s.total_ops) + "</div></div>" +
          '<div class="kpi-card"><div class="kpi-label">فحوصات المجلات</div><div class="kpi-val mono">' + fmtNum(s.check_ops) + "</div></div>" +
          '<div class="kpi-card"><div class="kpi-label">الترافك المستهلك</div><div class="kpi-val mono">' + fmtBytes(Number(s.req_bytes || 0) + Number(s.res_bytes || 0)) + "</div></div>" +
        "</div>" +
        '<div class="table-wrap"><table><thead><tr><th>الوقت</th><th>العملية</th><th>المجلة / الاستعلام</th><th>النتيجة</th><th>الترافك</th><th>الزمن</th></tr></thead><tbody>' + rows + "</tbody></table></div>"
      );
    } catch (err) {
      openModal('<div class="alert alert-err">' + esc(err.message) + '</div><button type="button" class="btn btn-outline btn-sm" data-close-modal="1">إغلاق</button>');
    }
  }

  async function renderApis(root) {
    const data = await api("/api/analytics/apis?range=" + encodeURIComponent(state.range));
    const apis = data.apis || [];
    let totalCalls = 0, totalErrs = 0, totalBytes = 0;
    for (const a of apis) {
      totalCalls += Number(a.calls || 0);
      totalErrs += Number(a.err_calls || 0);
      totalBytes += Number(a.req_bytes || 0) + Number(a.res_bytes || 0);
    }
    const okRate = totalCalls > 0 ? Math.round(((totalCalls - totalErrs) / totalCalls) * 100) : 100;

    const rows = apis.length === 0
      ? '<tr><td colspan="7" style="text-align:center;color:#64748b;padding:24px;">لم تُسجل استدعاءات APIs خلال هذه الفترة بعد.</td></tr>'
      : apis.map(a => {
          const calls = Number(a.calls || 0);
          const okPct = calls > 0 ? Math.round((Number(a.ok_calls || 0) / calls) * 100) : 100;
          return "<tr>" +
            '<td style="font-weight:800;">' + esc(API_LABELS[a.api_name] || a.api_name) + ' <div class="mono" style="font-size:10.5px;color:#64748b;">' + esc(a.api_name) + "</div></td>" +
            '<td class="mono" style="font-weight:900;">' + fmtNum(calls) + "</td>" +
            '<td><span class="pill ' + (okPct >= 95 ? "pill-green" : okPct >= 75 ? "pill-amber" : "pill-red") + ' mono">' + okPct + "%</span></td>" +
            '<td class="mono">' + fmtNum(a.err_calls) + "</td>" +
            '<td class="mono">' + fmtNum(a.avg_ms) + " ms</td>" +
            '<td class="mono">' + fmtBytes(a.req_bytes) + "</td>" +
            '<td class="mono">' + fmtBytes(a.res_bytes) + "</td>" +
          "</tr>";
        }).join("");

    const errRows = (data.recentErrors || []).length === 0
      ? '<tr><td colspan="5" style="text-align:center;color:#047857;padding:18px;font-weight:700;">لا توجد أخطاء في الـ APIs خلال الفترة المحددة.</td></tr>'
      : (data.recentErrors || []).map(e =>
          "<tr><td style=\"font-size:11px;\">" + esc(fmtDate(e.created_at)) +
          "</td><td class=\"mono\">" + esc(e.api_name) +
          "</td><td class=\"mono\" style=\"font-size:11px;\">" + esc(e.endpoint) +
          '</td><td><span class="pill pill-red mono">' + esc(e.status_code) +
          '</span></td><td class="mono">' + fmtNum(e.duration_ms) + " ms</td></tr>"
        ).join("");

    root.innerHTML =
      '<div class="kpi-grid">' +
        '<div class="kpi-card"><div class="kpi-label">إجمالي استدعاءات الـ APIs</div><div class="kpi-val mono">' + fmtNum(totalCalls) + "</div></div>" +
        '<div class="kpi-card"><div class="kpi-label">نسبة نجاح الاستدعاءات</div><div class="kpi-val mono">' + okRate + "%</div></div>" +
        '<div class="kpi-card"><div class="kpi-label">الأخطاء المسجلة</div><div class="kpi-val mono">' + fmtNum(totalErrs) + "</div></div>" +
        '<div class="kpi-card"><div class="kpi-label">حجم بيانات الـ APIs</div><div class="kpi-val mono">' + fmtBytes(totalBytes) + "</div></div>" +
      "</div>" +
      '<div class="card">' +
        '<div class="card-head"><div><h2>استهلاك كل API بالتفصيل</h2><p>يشمل Scopus Direct و IPv4 Relay و Crossref و OpenAlex و DOAJ و IASJ و Google Sheets و Edge Cache</p></div></div>' +
        '<div class="table-wrap"><table><thead><tr><th>الـ API</th><th>عدد الاستدعاءات</th><th>نسبة النجاح</th><th>الأخطاء</th><th>متوسط الزمن</th><th>بيانات الطلب</th><th>بيانات الاستجابة</th></tr></thead><tbody>' + rows + "</tbody></table></div>" +
      "</div>" +
      '<div class="card">' +
        '<div class="card-head"><div><h2>أحدث أخطاء الـ APIs</h2><p>للمتابعة السريعة لأي تعثر في المزودين الخارجيين</p></div></div>' +
        '<div class="table-wrap"><table><thead><tr><th>الوقت</th><th>الـ API</th><th>المسار</th><th>HTTP</th><th>الزمن</th></tr></thead><tbody>' + errRows + "</tbody></table></div>" +
      "</div>";
  }

  async function renderListView(root, listKey) {
    const meta = LIST_META[listKey];
    const ls = state.listState;
    const sum = state.summary[listKey] || { active: 0, deleted: 0, journals: 0, publishers: 0 };
    const url = "/api/lists/items?list=" + encodeURIComponent(listKey) +
      "&sub=" + encodeURIComponent(ls.sub) +
      "&status=" + encodeURIComponent(ls.status) +
      "&q=" + encodeURIComponent(ls.q) +
      "&page=" + ls.page + "&limit=50";

    const data = await api(url);
    const rows = (data.items || []).length === 0
      ? '<tr><td colspan="5" style="text-align:center;color:#64748b;padding:24px;">لا توجد نتائج مطابقة.</td></tr>'
      : (data.items || []).map(item => {
          const typeLabel = meta.subLabels && meta.subLabels[item.sub_type] ? meta.subLabels[item.sub_type] : (item.sub_type === "publisher" ? "دار نشر" : "مجلة");
          const actionBtn = item.is_deleted
            ? '<button type="button" class="btn btn-success btn-sm" data-restore-id="' + item.id + '">استعادة</button>'
            : '<button type="button" class="btn btn-danger btn-sm" data-delete-id="' + item.id + '" data-delete-name="' + esc(item.name) + '">حذف</button>';
          return "<tr>" +
            '<td class="mono" style="color:#64748b;font-size:11px;">' + (item.external_id ? "#" + esc(item.external_id) : item.id) + "</td>" +
            '<td style="font-weight:800;">' + esc(item.name) + (item.secondary_name ? '<div style="font-size:11px;color:#64748b;direction:ltr;text-align:right;">' + esc(item.secondary_name) + "</div>" : "") + "</td>" +
            '<td><span class="pill ' + (item.sub_type === "publisher" ? "pill-amber" : "pill-navy") + '">' + esc(typeLabel) + "</span></td>" +
            '<td><span class="pill ' + (item.origin === "admin" ? "pill-green" : "pill-slate") + '">' + (item.origin === "admin" ? "مضاف من اللوحة" : "قاعدة أساسية") + "</span></td>" +
            "<td>" + actionBtn + "</td>" +
          "</tr>";
        }).join("");

    const subOptions = meta.hasSub
      ? '<select id="list-sub-filter" class="select">' +
          '<option value="all"' + (ls.sub === "all" ? " selected" : "") + ">الكل</option>" +
          Object.entries(meta.subLabels).map(([k, v]) => '<option value="' + k + '"' + (ls.sub === k ? " selected" : "") + ">" + esc(v) + "</option>").join("") +
        "</select>"
      : "";

    const addSubSelect = meta.hasSub
      ? '<div class="field"><label for="add-sub">النوع</label><select id="add-sub" class="select">' +
          Object.entries(meta.subLabels).map(([k, v]) => '<option value="' + k + '">' + esc(v) + "</option>").join("") +
        "</select></div>"
      : "";

    const iasjExtras = meta.isIasj
      ? '<div class="field"><label for="add-secondary">الاسم بالإنجليزية (اختياري)</label><input id="add-secondary" type="text" class="input" dir="ltr" placeholder="Journal English Name - University"></div>' +
        '<div class="field"><label for="add-ext-id">رقم IASJ (اختياري)</label><input id="add-ext-id" type="text" class="input mono" placeholder="مثال: 650"></div>'
      : "";

    const bulkSubSelect = meta.hasSub
      ? '<div class="field"><label for="bulk-sub">نوع العناصر المرفوعة</label><select id="bulk-sub" class="select">' +
          Object.entries(meta.subLabels).map(([k, v]) => '<option value="' + k + '">' + esc(v) + "</option>").join("") +
        "</select></div>"
      : "";

    root.innerHTML =
      '<div class="kpi-grid">' +
        '<div class="kpi-card"><div class="kpi-label">إجمالي العناصر الفعّالة</div><div class="kpi-val mono">' + fmtNum(sum.active) + "</div></div>" +
        (meta.hasSub ? '<div class="kpi-card"><div class="kpi-label">المجلات</div><div class="kpi-val mono">' + fmtNum(sum.journals) + "</div></div>" +
        '<div class="kpi-card"><div class="kpi-label">دور النشر</div><div class="kpi-val mono">' + fmtNum(sum.publishers) + "</div></div>" : "") +
        '<div class="kpi-card"><div class="kpi-label">العناصر المحذوفة (قابلة للاستعادة)</div><div class="kpi-val mono">' + fmtNum(sum.deleted) + "</div></div>" +
      "</div>" +

      '<div class="grid-2">' +
        '<div class="card">' +
          '<div class="card-head"><div><h2>إضافة مجلة / عنصر جديد</h2><p>يتم الحفظ والتفعيل الفوري في المنظومة</p></div></div>' +
          '<form id="form-single-add" data-list="' + esc(listKey) + '">' +
            addSubSelect +
            '<div class="field"><label for="add-name">الاسم</label><input id="add-name" type="text" class="input" required placeholder="' + esc(meta.placeholder) + '"></div>' +
            iasjExtras +
            '<button type="submit" class="btn btn-primary">إضافة وتفعيل فوراً</button>' +
          "</form>" +
        "</div>" +

        '<div class="card">' +
          '<div class="card-head"><div><h2>رفع مجلات جديدة (دفعة واحدة)</h2><p>الصق اسماً في كل سطر أو ارفع ملف TXT / CSV (حتى 1,500 سطر في الدفعة)</p></div></div>' +
          '<form id="form-bulk-add" data-list="' + esc(listKey) + '">' +
            bulkSubSelect +
            '<div class="field"><label for="bulk-file">أو اختر ملف نصي (.txt / .csv)</label><input id="bulk-file" type="file" accept=".txt,.csv" class="input"></div>' +
            '<div class="field"><label for="bulk-text">قائمة الأسماء (اسم واحد في كل سطر)</label><textarea id="bulk-text" class="textarea" placeholder="Journal Name 1&#10;Journal Name 2&#10;Publisher Name 3"></textarea></div>' +
            '<button type="submit" class="btn btn-primary">رفع القائمة وتفعيلها</button>' +
          "</form>" +
        "</div>" +
      "</div>" +

      '<div class="card">' +
        '<div class="card-head">' +
          '<div><h2>' + esc(meta.title) + "</h2><p>" + esc(meta.desc) + "</p></div>" +
          '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
            '<a class="btn btn-outline btn-sm" href="/api/lists/export?list=' + esc(listKey) + '&format=csv">تصدير CSV</a>' +
            '<a class="btn btn-outline btn-sm" href="/api/lists/export?list=' + esc(listKey) + '&format=json">تصدير JSON</a>' +
          "</div>" +
        "</div>" +
        '<div class="toolbar">' +
          '<input type="search" id="list-search-input" class="input" placeholder="ابحث داخل هذه القائمة..." value="' + esc(ls.q) + '">' +
          subOptions +
          '<select id="list-status-filter" class="select">' +
            '<option value="active"' + (ls.status === "active" ? " selected" : "") + ">العناصر الفعّالة</option>" +
            '<option value="deleted"' + (ls.status === "deleted" ? " selected" : "") + ">المحذوفات (" + fmtNum(sum.deleted) + ")</option>" +
          "</select>" +
          '<button type="button" id="btn-list-search" class="btn btn-primary btn-sm">بحث</button>' +
        "</div>" +
        '<div class="table-wrap"><table><thead><tr><th style="width:72px;">المعرف</th><th>الاسم</th><th style="width:120px;">النوع</th><th style="width:130px;">المصدر</th><th style="width:100px;">إجراء</th></tr></thead><tbody>' + rows + "</tbody></table></div>" +
        '<div class="pager">' +
          '<span>النتائج: <strong class="mono">' + fmtNum(data.total) + "</strong> (صفحة " + data.page + " من " + data.totalPages + ")</span>" +
          '<div style="display:flex;gap:6px;">' +
            '<button type="button" class="btn btn-outline btn-sm" data-list-page="' + (data.page - 1) + '"' + (data.page <= 1 ? " disabled" : "") + ">السابق</button>" +
            '<button type="button" class="btn btn-outline btn-sm" data-list-page="' + (data.page + 1) + '"' + (data.page >= data.totalPages ? " disabled" : "") + ">التالي</button>" +
          "</div>" +
        "</div>" +
      "</div>";
  }

  async function renderSecurityView(root) {
    const [me, sessRes, auditRes] = await Promise.all([
      api("/api/auth/me"),
      api("/api/security/sessions"),
      api("/api/security/audit?limit=60")
    ]);
    state.totpEnabled = !!me.totpEnabled;

    const sessRows = (sessRes.sessions || []).map(s =>
      "<tr>" +
        '<td class="mono" style="font-weight:800;">' + esc(s.ip) + (s.isCurrent ? ' <span class="pill pill-green">الجلسة الحالية</span>' : "") + "</td>" +
        '<td style="font-size:11px;color:#475569;max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(s.userAgent || "-") + "</td>" +
        '<td style="font-size:11px;">' + esc(fmtDate(s.createdAt)) + "</td>" +
        '<td style="font-size:11px;">' + esc(fmtDate(s.lastSeenAt)) + "</td>" +
      "</tr>"
    ).join("");

    const auditRows = (auditRes.logs || []).map(l =>
      "<tr>" +
        '<td style="font-size:11px;white-space:nowrap;">' + esc(fmtDate(l.created_at)) + "</td>" +
        '<td><span class="pill ' + (l.action.includes("fail") || l.action.includes("delete") ? "pill-red" : "pill-navy") + '">' + esc(l.action) + "</span></td>" +
        '<td class="mono" style="font-size:11.5px;">' + esc(l.ip) + " (" + esc(l.country) + ")</td>" +
        '<td style="font-size:11.5px;">' + esc(l.target || "-") + "</td>" +
        '<td style="font-size:11.5px;color:#475569;">' + esc(l.details || "-") + "</td>" +
      "</tr>"
    ).join("");

    const totpBlock = state.totpEnabled
      ? '<div class="alert alert-ok">المصادقة الثنائية (Google Authenticator) مفعّلة حالياً وتحمي تسجيل الدخول.</div>' +
        '<form id="form-totp-disable">' +
          '<div class="field"><label>كلمة المرور الحالية</label><input id="dis-pass" type="password" class="input mono" required></div>' +
          '<div class="field"><label>رمز Google Authenticator الحالي</label><input id="dis-code" type="text" inputmode="numeric" maxlength="6" class="input mono" required></div>' +
          '<button type="submit" class="btn btn-danger">تعطيل المصادقة الثنائية</button>' +
        "</form>"
      : '<div class="alert alert-info">المصادقة الثنائية (Google Authenticator) غير مفعّلة بعد. يمكنك تفعيلها الآن لطبقة حماية إضافية.</div>' +
        '<button type="button" id="btn-totp-setup" class="btn btn-primary">توليد رمز QR لتطبيق Google Authenticator</button>' +
        '<div id="totp-setup-area" class="hidden" style="margin-top:16px;"></div>';

    root.innerHTML =
      '<div class="grid-2">' +
        '<div class="card">' +
          '<div class="card-head"><div><h2>المصادقة الثنائية (Google Authenticator 2FA)</h2><p>توليد محلي مشفر بالكامل — لا يُرسل المفتاح لأي جهة خارجية</p></div></div>' +
          totpBlock +
        "</div>" +

        '<div class="card">' +
          '<div class="card-head"><div><h2>تغيير كلمة المرور</h2><p>تشفير PBKDF2-SHA256 بـ 100,000 دورة مع إنهاء جميع الجلسات الأخرى</p></div></div>' +
          '<form id="form-change-pass">' +
            '<div class="field"><label>كلمة المرور الحالية</label><input id="cp-curr" type="password" class="input mono" required></div>' +
            '<div class="field"><label>كلمة المرور الجديدة (12 حرفاً على الأقل)</label><input id="cp-new" type="password" minlength="12" class="input mono" required></div>' +
            (state.totpEnabled ? '<div class="field"><label>رمز Google Authenticator</label><input id="cp-totp" type="text" inputmode="numeric" maxlength="6" class="input mono" required></div>' : "") +
            '<button type="submit" class="btn btn-primary">تحديث كلمة المرور</button>' +
          "</form>" +
        "</div>" +
      "</div>" +

      '<div class="card">' +
        '<div class="card-head"><div><h2>الجلسات النشطة</h2><p>الأجهزة المسجّل دخولها حالياً على لوحة التحكم</p></div>' +
        '<button type="button" id="btn-logout-all" class="btn btn-danger btn-sm">إنهاء جميع الجلسات</button></div>' +
        '<div class="table-wrap"><table><thead><tr><th>IP</th><th>المتصفح</th><th>بدء الجلسة</th><th>آخر نشاط</th></tr></thead><tbody>' + sessRows + "</tbody></table></div>" +
      "</div>" +

      '<div class="card">' +
        '<div class="card-head"><div><h2>سجل التدقيق الأمني والعمليات الإدارية</h2><p>يوثّق كل محاولة دخول أو إضافة أو حذف أو تصدير</p></div></div>' +
        '<div class="table-wrap"><table><thead><tr><th>الوقت</th><th>العملية</th><th>IP / الدولة</th><th>الهدف</th><th>التفاصيل</th></tr></thead><tbody>' + auditRows + "</tbody></table></div>" +
      "</div>";
  }

  // Event Delegation
  document.addEventListener("click", async function(ev) {
    const nav = ev.target.closest(".nav-item[data-view]");
    if (nav) {
      const nextView = nav.getAttribute("data-view");
      state.listState = { page: 1, q: "", sub: "all", status: "active" };
      setActiveNav(nextView);
      await renderCurrentView();
      return;
    }

    if (ev.target.closest("#btn-menu")) {
      document.getElementById("sidebar").classList.toggle("open");
      return;
    }
    if (ev.target.closest("#btn-refresh")) {
      await loadSummaryCounts();
      await renderCurrentView();
      showToast("تم تحديث البيانات.");
      return;
    }
    if (ev.target.closest("#btn-logout")) {
      try { await api("/api/auth/logout", { method: "POST" }); } catch {}
      showLoginView();
      return;
    }
    if (ev.target.closest("#btn-logout-all")) {
      if (!confirm("هل تريد إنهاء جميع الجلسات النشطة وإعادة تسجيل الدخول؟")) return;
      try { await api("/api/auth/logout-all", { method: "POST" }); } catch {}
      showLoginView();
      return;
    }
    if (ev.target.closest("[data-close-modal]") || ev.target.id === "modal-root") {
      closeModal();
      return;
    }

    const ipDetail = ev.target.closest("[data-ip-detail]");
    if (ipDetail) {
      await openIpDetailModal(ipDetail.getAttribute("data-ip-detail"));
      return;
    }
    if (ev.target.closest("#btn-ip-search")) {
      state.ipQuery = (document.getElementById("ip-search-input")?.value || "").trim();
      state.ipPage = 1;
      await renderCurrentView();
      return;
    }
    if (ev.target.closest("#btn-ip-clear")) {
      state.ipQuery = "";
      state.ipPage = 1;
      await renderCurrentView();
      return;
    }
    const ipPageBtn = ev.target.closest("[data-ip-page]");
    if (ipPageBtn && !ipPageBtn.disabled) {
      state.ipPage = Math.max(1, parseInt(ipPageBtn.getAttribute("data-ip-page"), 10) || 1);
      await renderCurrentView();
      return;
    }

    if (ev.target.closest("#btn-list-search")) {
      state.listState.q = (document.getElementById("list-search-input")?.value || "").trim();
      state.listState.page = 1;
      await renderCurrentView();
      return;
    }
    const listPageBtn = ev.target.closest("[data-list-page]");
    if (listPageBtn && !listPageBtn.disabled) {
      state.listState.page = Math.max(1, parseInt(listPageBtn.getAttribute("data-list-page"), 10) || 1);
      await renderCurrentView();
      return;
    }

    const delBtn = ev.target.closest("[data-delete-id]");
    if (delBtn) {
      const id = Number(delBtn.getAttribute("data-delete-id"));
      const name = delBtn.getAttribute("data-delete-name") || "";
      if (!confirm("هل تريد حذف: " + name + " ؟ (يمكنك استعادته لاحقاً من تبويب المحذوفات)")) return;
      try {
        const r = await api("/api/lists/delete", { method: "POST", body: { id } });
        showToast(r.message || "تم الحذف.");
        await loadSummaryCounts();
        await renderCurrentView();
      } catch (err) { showToast(err.message, true); }
      return;
    }

    const resBtn = ev.target.closest("[data-restore-id]");
    if (resBtn) {
      const id = Number(resBtn.getAttribute("data-restore-id"));
      try {
        const r = await api("/api/lists/restore", { method: "POST", body: { id } });
        showToast(r.message || "تمت الاستعادة.");
        await loadSummaryCounts();
        await renderCurrentView();
      } catch (err) { showToast(err.message, true); }
      return;
    }

    if (ev.target.closest("#btn-totp-setup")) {
      try {
        const r = await api("/api/security/totp/setup", { method: "POST", body: {} });
        const area = document.getElementById("totp-setup-area");
        area.innerHTML =
          '<div style="margin-bottom:12px;"><div class="qr-wrap">' + r.qrSvg + "</div></div>" +
          '<div style="font-size:12px;margin-bottom:10px;">المفتاح اليدوي (في حال تعذر مسح QR): <strong class="mono">' + esc(r.secret) + "</strong></div>" +
          '<form id="form-totp-enable">' +
            '<div class="field"><label>أدخل الرمز المكون من 6 أرقام من التطبيق للتأكيد</label><input id="en-totp-code" type="text" inputmode="numeric" maxlength="6" class="input mono" required></div>' +
            '<button type="submit" class="btn btn-primary">تأكيد وتفعيل 2FA</button>' +
          "</form>";
        area.classList.remove("hidden");
      } catch (err) { showToast(err.message, true); }
    }
  });

  document.addEventListener("change", async function(ev) {
    if (ev.target.id === "global-range") {
      state.range = ev.target.value;
      state.ipPage = 1;
      await renderCurrentView();
      return;
    }
    if (ev.target.id === "list-sub-filter") {
      state.listState.sub = ev.target.value;
      state.listState.page = 1;
      await renderCurrentView();
      return;
    }
    if (ev.target.id === "list-status-filter") {
      state.listState.status = ev.target.value;
      state.listState.page = 1;
      await renderCurrentView();
      return;
    }
    if (ev.target.id === "bulk-file") {
      const file = ev.target.files && ev.target.files[0];
      if (!file) return;
      const text = await file.text();
      const ta = document.getElementById("bulk-text");
      if (ta) ta.value = text;
      showToast("تمت قراءة الملف في المربع — اضغط «رفع القائمة وتفعيلها» للحفظ.");
    }
  });

  document.addEventListener("submit", async function(ev) {
    const form = ev.target;
    if (form.id === "form-single-add") {
      ev.preventDefault();
      const listKey = form.getAttribute("data-list");
      try {
        const r = await api("/api/lists/add", {
          method: "POST",
          body: {
            listKey,
            subType: document.getElementById("add-sub")?.value || "journal",
            name: document.getElementById("add-name").value.trim(),
            secondaryName: document.getElementById("add-secondary")?.value?.trim() || "",
            externalId: document.getElementById("add-ext-id")?.value?.trim() || ""
          }
        });
        showToast(r.message || "تمت الإضافة.");
        await loadSummaryCounts();
        await renderCurrentView();
      } catch (err) { showToast(err.message, true); }
      return;
    }

    if (form.id === "form-bulk-add") {
      ev.preventDefault();
      const listKey = form.getAttribute("data-list");
      const rawText = document.getElementById("bulk-text")?.value || "";
      if (!rawText.trim()) { showToast("أدخل أسماء المجلات أو اختر ملفاً أولاً.", true); return; }
      try {
        const r = await api("/api/lists/bulk", {
          method: "POST",
          body: {
            listKey,
            subType: document.getElementById("bulk-sub")?.value || "journal",
            rawText
          }
        });
        showToast(r.message || "تم الرفع بنجاح.");
        await loadSummaryCounts();
        await renderCurrentView();
      } catch (err) { showToast(err.message, true); }
      return;
    }

    if (form.id === "form-totp-enable") {
      ev.preventDefault();
      try {
        await api("/api/security/totp/enable", { method: "POST", body: { code: document.getElementById("en-totp-code").value.trim() } });
        showToast("تم تفعيل المصادقة الثنائية (2FA) بنجاح.");
        await renderCurrentView();
      } catch (err) { showToast(err.message, true); }
      return;
    }

    if (form.id === "form-totp-disable") {
      ev.preventDefault();
      try {
        await api("/api/security/totp/disable", {
          method: "POST",
          body: {
            password: document.getElementById("dis-pass").value,
            code: document.getElementById("dis-code").value.trim()
          }
        });
        showToast("تم تعطيل المصادقة الثنائية.");
        await renderCurrentView();
      } catch (err) { showToast(err.message, true); }
      return;
    }

    if (form.id === "form-change-pass") {
      ev.preventDefault();
      try {
        await api("/api/security/password", {
          method: "POST",
          body: {
            currentPassword: document.getElementById("cp-curr").value,
            newPassword: document.getElementById("cp-new").value,
            totpCode: document.getElementById("cp-totp")?.value?.trim() || ""
          }
        });
        showToast("تم تحديث كلمة المرور وإنهاء جميع الجلسات الأخرى.");
        await renderCurrentView();
      } catch (err) { showToast(err.message, true); }
    }
  });

  document.addEventListener("keydown", function(ev) {
    if (ev.key === "Escape") closeModal();
    if (ev.key === "Enter" && ev.target.id === "ip-search-input") {
      ev.preventDefault();
      document.getElementById("btn-ip-search")?.click();
    }
    if (ev.key === "Enter" && ev.target.id === "list-search-input") {
      ev.preventDefault();
      document.getElementById("btn-list-search")?.click();
    }
  });

  const loginShell = document.getElementById("login-shell");
  const appShell = document.getElementById("app-shell");
  const loginForm = document.getElementById("login-form");
  const loginAlert = document.getElementById("login-alert");
  const totpWrap = document.getElementById("totp-wrap");
  const totpInput = document.getElementById("totpCode");
  const loginBtn = document.getElementById("login-btn");

  function showLoginView(errMsg) {
    state.csrfToken = "";
    state.username = "";
    document.body.classList.add("login-body");
    appShell.classList.add("hidden");
    loginShell.classList.remove("hidden");
    if (errMsg) {
      loginAlert.textContent = errMsg;
      loginAlert.classList.remove("hidden");
    } else {
      loginAlert.classList.add("hidden");
    }
  }

  async function enterDashboard(me) {
    state.csrfToken = me.csrfToken;
    state.username = me.username;
    state.totpEnabled = !!me.totpEnabled;
    document.body.classList.remove("login-body");
    loginShell.classList.add("hidden");
    appShell.classList.remove("hidden");
    document.getElementById("admin-user-pill").textContent =
      "المشرف: " + me.username + (me.totpEnabled ? " (2FA مفعّل)" : "");
    await loadSummaryCounts();
    await renderCurrentView();
  }

  if (loginForm) {
    loginForm.addEventListener("submit", async function(ev) {
      ev.preventDefault();
      loginAlert.classList.add("hidden");
      loginBtn.disabled = true;
      loginBtn.textContent = "جاري التحقق...";
      try {
        const res = await fetch("/api/auth/login", {
          method: "POST",
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json",
            "X-Requested-With": "UOK-Admin-CP"
          },
          body: JSON.stringify({
            username: document.getElementById("username").value.trim(),
            password: document.getElementById("password").value,
            totpCode: totpInput.value.trim()
          })
        });
        const data = await res.json().catch(() => ({}));
        if (data.ok) {
          document.getElementById("password").value = "";
          totpInput.value = "";
          totpWrap.classList.add("hidden");
          const me = await api("/api/auth/me");
          await enterDashboard(me);
          return;
        }
        if (data.requireTotp) {
          totpWrap.classList.remove("hidden");
          totpInput.focus();
        }
        loginAlert.textContent = data.error || "تعذر تسجيل الدخول.";
        loginAlert.classList.remove("hidden");
      } catch {
        loginAlert.textContent = "تعذر الاتصال بالخادم الآمن.";
        loginAlert.classList.remove("hidden");
      } finally {
        loginBtn.disabled = false;
        loginBtn.textContent = "دخول آمن";
      }
    });
  }

  (async function init() {
    try {
      const res = await fetch("/api/auth/me", {
        method: "GET",
        credentials: "same-origin",
        headers: { "X-Requested-With": "UOK-Admin-CP" }
      });
      if (!res.ok) { showLoginView(); return; }
      const me = await res.json().catch(() => null);
      if (!me || !me.ok) { showLoginView(); return; }
      await enterDashboard(me);
    } catch {
      showLoginView();
    }
  })();
})();
