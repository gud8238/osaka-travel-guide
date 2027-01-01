/**
 * 오사카 여행 깔끔 미니멀 컨트롤러 (App)
 * - 1. 맛집 / 2. 숙소 / 3. 즐길거리 → 지역 → [음식 이모지] 이름(요리) : 추천메뉴
 * - 클릭 상세 모달: 추천메뉴 + Google Maps Places 대표메뉴 사진·평점·리뷰 + 한국어 Google 지도
 * - DB: Google Sheets(GAS API Key) 실시간 연동 + 오프라인/초기 번들 폴백
 */
window.App = (function () {
  const THEME_KEY = "osaka_trip_theme_v1";
  const GAS_URL_KEY = "osaka_trip_gas_url_v1";
  const GAS_API_KEY = "osaka_trip_gas_key_v1";

  let DB = null;
  let runtimeConfig = {
    googleMapsApiKey: "",
    gasConnected: false,
    sheetUrl: "https://docs.google.com/spreadsheets/d/1s_TxFMoFjjE2L6gyumFWs58Z3u_CtYG6e2t9ISaSKUc/edit",
    env: "static"
  };
  let dbSourceState = "로컬 기본 DB";
  let lastSyncedAt = "";
  let activeDetailId = null;

  let state = {
    category: "food",
    area: "전체",
    type: "",
    video: "",
    search: "",
    starOnly: false
  };

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function toast(msg) {
    const box = document.getElementById("toastBox");
    if (!box) return;
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(() => el.remove(), 2400);
  }

  // 음식/숙소/즐길거리 유형별 이모지 (시트에 직접 추가해 emoji가 비어있어도 자동 추론)
  function getEmoji(p) {
    if (p && p.emoji) return p.emoji;
    const cat = (p && p.category) || "food";
    const t = `${(p && p.type) || ""} ${(p && p.name) || ""}`.toLowerCase();
    if (cat === "stay") return "🏨";
    if (cat === "activity") {
      if (/usj|유니버설|테마파크|관람차|액티비티|게임/.test(t)) return "🎡";
      if (/쇼핑|백화점|시장|드럭|돈키호테|다이소|파르코|상점가|기념품|주방|패션|피규어/.test(t)) return "🛍️";
      if (/전망대|타워|야경|일루미네이션/.test(t)) return "🌃";
      if (/유람선|크루즈/.test(t)) return "🚢";
      if (/신사|사찰|오사카성|박물관|미술관|주택/.test(t)) return "🏯";
      if (/수족관|가이유칸|공원|사슴/.test(t)) return "🌿";
      return "📍";
    }
    if (/타코야끼|타코야키|아카시야키/.test(t)) return "🐙";
    if (/오코노미야끼|야키소바|철판요리|몬자/.test(t)) return "🥘";
    if (/라멘|츠케멘|돈코츠|파이탄|지로계/.test(t)) return "🍜";
    if (/우동|소바/.test(t)) return "🍲";
    if (/스시|초밥|오마카세|카이센동|수산/.test(t)) return "🍣";
    if (/복어|뎃치리/.test(t)) return "🐡";
    if (/생선구이/.test(t)) return "🐟";
    if (/스키야키|샤브샤브/.test(t)) return "🫕";
    if (/야키니쿠|스테이크|우설|고베규|규카츠|정육점/.test(t)) return "🥩";
    if (/돈카츠|돈테키|비후카츠/.test(t)) return "🍖";
    if (/텐동|텐푸라|튀김/.test(t)) return "🍤";
    if (/장어덮밥|가정식|정식|도시락/.test(t)) return "🍱";
    if (/카레|오므라이스/.test(t)) return "🍛";
    if (/쿠시카츠|야키토리|꼬치|오뎅|도테야키/.test(t)) return "🍢";
    if (/교자|만두|딤섬|쇼롱포/.test(t)) return "🥟";
    if (/오니기리|주먹밥/.test(t)) return "🍙";
    if (/버거|패스트푸드|핫도그/.test(t)) return "🍔";
    if (/이자카야|로바타|선술집|술집|맥주|하이볼/.test(t)) return "🍺";
    if (/도넛/.test(t)) return "🍩";
    if (/베이커리|빵|소금빵|크루아상/.test(t)) return "🥐";
    if (/당고|화과자|모찌|다이후쿠|떡|야츠하시/.test(t)) return "🍡";
    if (/치즈케이크|케이크|파르페|파티스리|디저트|아이스크림|푸딩/.test(t)) return "🍰";
    if (/카페|킷사텐|로스터리|티룸|브런치|라운지|스타벅스|커피/.test(t)) return "☕";
    if (/편의점|마트|로손|세븐일레븐|패밀리마트/.test(t)) return "🏪";
    if (/음료|말차|공차/.test(t)) return "🧋";
    if (/양식|함바그|파스타/.test(t)) return "🍽️";
    return "🍴";
  }

  function toggleTheme() {
    const isDark = document.body.classList.toggle("dark");
    localStorage.setItem(THEME_KEY, isDark ? "dark" : "light");
    const ico = document.getElementById("themeIcon");
    const txt = document.getElementById("themeText");
    if (ico) ico.textContent = isDark ? "☀️" : "🌙";
    if (txt) txt.textContent = isDark ? "라이트" : "다크";
  }

  function toggleDock() {
    const shell = document.getElementById("appShell");
    const hidden = shell.classList.toggle("dock-hidden");
    const btn = document.getElementById("dockToggleBtn");
    if (btn) btn.textContent = hidden ? "플랜 열기" : "플랜 접기";
  }

  function navigate(page, cat) {
    document.querySelectorAll(".page-view").forEach((s) => s.classList.toggle("active", s.id === `page-${page}`));
    document.querySelectorAll(".rail-item").forEach((b) => b.classList.remove("active"));

    if (page === "explore") {
      if (cat) setCategory(cat, false);
      const t = document.querySelector(`.rail-item[data-nav="explore-${state.category}"]`);
      if (t) t.classList.add("active");
    } else {
      const t = document.querySelector(`.rail-item[data-nav="${page}"]`);
      if (t) t.classList.add("active");
    }

    document.querySelectorAll(".mtab").forEach((b) => b.classList.toggle("active", b.dataset.mnav === page));

    const shell = document.getElementById("appShell");
    if (page === "planner" || page === "map") shell.classList.add("dock-hidden");
    else shell.classList.remove("dock-hidden");

    if (page === "explore") renderExplore();
    if (page === "map") MapEngine.renderMainMap();
    if (page === "planner") Planner.renderAll();

    document.getElementById("mainStage").scrollTop = 0;
    window.scrollTo(0, 0);
  }

  function getCorePlaces() {
    return DB.places.filter((p) => p.tier !== "ref");
  }

  function shortType(raw) {
    return String(raw || "").split("/")[0].replace(/\s*—.*$/, "").trim();
  }

  function shortMenus(menus) {
    const cleaned = (menus || [])
      .map((m) =>
        String(m)
          .replace(/^(특징|핵심|주요 볼거리|주요 스팟|대표 메뉴|추천)\s*:\s*/g, "")
          .replace(/\s*\([^)]*\)/g, "")
          .replace(/`/g, "")
          .trim()
      )
      .filter(Boolean)
      .slice(0, 3)
      .join(", ");
    return cleaned.length > 58 ? cleaned.slice(0, 58) + "…" : cleaned;
  }

  function updateCounts() {
    const core = getCorePlaces();
    document.getElementById("cntFood").textContent = core.filter((p) => p.category === "food").length;
    document.getElementById("cntStay").textContent = core.filter((p) => p.category === "stay").length;
    document.getElementById("cntAct").textContent = core.filter((p) => p.category === "activity").length;
    document.getElementById("videosTotalBadge").textContent = DB.videos.length;
  }

  function populateTypeFilter() {
    const base = getCorePlaces().filter((p) => p.category === state.category);
    const counts = {};
    base.forEach((p) => {
      const t = shortType(p.type);
      if (t) counts[t] = (counts[t] || 0) + 1;
    });
    const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    const label = state.category === "food" ? "요리 전체" : "유형 전체";
    document.getElementById("typeFilter").innerHTML =
      `<option value="">${label}</option>` +
      sorted.map(([t, c]) => `<option value="${esc(t)}" ${state.type === t ? "selected" : ""}>${esc(t)} (${c})</option>`).join("");
  }

  function renderAreaChips() {
    const base = getCorePlaces().filter((p) => p.category === state.category);
    const cnts = {};
    base.forEach((p) => { cnts[p.area] = (cnts[p.area] || 0) + 1; });
    const areas = ["전체", ...DB.meta.areaOrder.filter((a) => cnts[a] > 0)];
    if (state.area !== "전체" && !cnts[state.area]) state.area = "전체";
    document.getElementById("areaChips").innerHTML = areas.map((a) => `
      <button class="area-chip ${state.area === a ? "active" : ""}" onclick="App.setArea('${esc(a)}')">
        ${esc(a)} ${a === "전체" ? "" : cnts[a]}
      </button>
    `).join("");
  }

  function setCategory(cat, doRender = true) {
    state.category = cat;
    state.area = "전체";
    state.type = "";
    state.video = "";
    document.querySelectorAll(".cat-tab").forEach((b) => b.classList.toggle("active", b.dataset.cat === cat));
    document.querySelectorAll(".rail-item").forEach((b) => b.classList.remove("active"));
    const rail = document.querySelector(`.rail-item[data-nav="explore-${cat}"]`);
    if (rail) rail.classList.add("active");
    populateTypeFilter();
    renderAreaChips();
    if (doRender) renderExplore();
  }

  function setArea(area) {
    state.area = area;
    renderAreaChips();
    renderExplore();
  }

  function toggleStarOnly(checked) {
    state.starOnly = checked;
    renderExplore();
  }

  function clearSearch() {
    state.search = "";
    state.video = "";
    document.getElementById("searchInput").value = "";
    document.getElementById("clearSearchBtn").style.display = "none";
    renderExplore();
  }

  function filterByVideo(code) {
    state.video = code;
    state.area = "전체";
    state.type = "";
    state.starOnly = false;
    document.getElementById("starOnlyCheck").checked = false;
    navigate("explore", "food");
    toast(`[${code}] 영상 등장 장소만 표시합니다.`);
  }

  function renderExplore() {
    const q = state.search.trim().toLowerCase();
    const list = getCorePlaces().filter((p) => {
      if (p.category !== state.category) return false;
      if (state.area !== "전체" && p.area !== state.area) return false;
      if (state.type && !p.type.includes(state.type)) return false;
      if (state.video && !p.videos.includes(state.video)) return false;
      if (state.starOnly && !(p.isStarred || p.tier === "must")) return false;
      if (q) {
        const hay = `${p.name} ${p.originalName} ${p.area} ${p.type} ${p.menus.join(" ")} ${p.details.join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const curDay = Planner.getActiveDayNumber();
    const plannedSet = Planner.getAllPlannedIds();
    const wrap = document.getElementById("exploreList");

    if (!list.length) {
      wrap.innerHTML = `<div class="guide-box" style="text-align:center;padding:36px;">
        <p class="muted-text" style="margin-bottom:10px;">조건에 맞는 항목이 없습니다.</p>
        <button class="ghost-btn" onclick="App.clearSearch(); App.setArea('전체');">필터 초기화</button>
      </div>`;
      return;
    }

    const grouped = new Map();
    DB.meta.areaOrder.forEach((a) => grouped.set(a, []));
    list.forEach((p) => {
      if (!grouped.has(p.area)) grouped.set(p.area, []);
      grouped.get(p.area).push(p);
    });

    let html = "";
    if (state.video) {
      html += `<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 12px;background:var(--blue-soft);border-radius:8px;font-size:13px;">
        <span><b>[${state.video}]</b> 영상 등장 항목만 보는 중</span>
        <button class="ghost-btn sm" onclick="App.clearSearch()">전체 보기</button>
      </div>`;
    }

    grouped.forEach((items, area) => {
      if (!items.length) return;
      items.sort((a, b) => ((b.isStarred || b.tier === "must") ? 1 : 0) - ((a.isStarred || a.tier === "must") ? 1 : 0));
      html += `
        <section class="area-section">
          <div class="area-section-head">
            <h3>${esc(area)}</h3>
            <span>${items.length}</span>
          </div>
          ${items.map((p) => {
            const isAdded = plannedSet.has(p.id);
            const isCash = p.tags.includes("현금전용");
            const sType = shortType(p.type);
            const sMenu = shortMenus(p.menus);
            const showMenu = p.category === "food" || (sMenu && sMenu !== sType);
            const emoji = getEmoji(p);
            return `
              <div class="place-row">
                <div class="row-main" onclick="App.openDetailModal('${p.id}')">
                  <span class="row-emoji" title="${esc(sType)}">${emoji}</span>${p.isStarred ? `<span class="row-star">★</span>` : ""}<span class="row-name">${esc(p.name)}</span><span class="row-type">(${esc(sType)})</span>${showMenu ? `<span class="row-colon">:</span><span class="row-menus">${esc(sMenu)}</span>` : ""}${isCash ? `<span class="row-cash">현금</span>` : ""}
                </div>
                <div class="row-actions">
                  <button class="act-btn" onclick="MapEngine.focusPlace('${p.id}')">지도</button>
                  <button class="act-btn ${isAdded ? "added" : "add"}" data-addbtn="${p.id}" onclick="Planner.addPlace('${p.id}')">
                    ${isAdded ? `✓ D${curDay}` : `+ D${curDay}`}
                  </button>
                </div>
              </div>
            `;
          }).join("")}
        </section>
      `;
    });

    wrap.innerHTML = html;
  }

  function refreshExploreButtons() {
    const curDay = Planner.getActiveDayNumber();
    const plannedSet = Planner.getAllPlannedIds();
    document.querySelectorAll("[data-addbtn]").forEach((btn) => {
      const pid = btn.getAttribute("data-addbtn");
      const isP = plannedSet.has(pid);
      btn.className = `act-btn ${isP ? "added" : "add"}`;
      btn.textContent = isP ? `✓ D${curDay}` : `+ D${curDay}`;
    });
  }

  function openPhotoLightbox(url, caption) {
    const img = document.getElementById("lightboxImg");
    const cap = document.getElementById("lightboxCaption");
    if (img) img.src = url;
    if (cap) cap.textContent = caption || "Google Maps 사진";
    document.getElementById("photoLightbox").classList.add("open");
  }

  function closePhotoLightbox() {
    document.getElementById("photoLightbox").classList.remove("open");
  }

  function renderPlaceMediaSection(p, media) {
    const box = document.getElementById("detailPlaceMedia");
    if (!box || activeDetailId !== p.id) return;

    if (!media || (!media.photos.length && !media.reviews.length && !media.rating)) {
      box.innerHTML = `<div class="media-loading">
        Google Maps에서 추가 사진을 찾지 못했습니다.
        <a href="${p.googleMapsUrl}" target="_blank" rel="noopener" style="color:var(--blue);font-weight:700;margin-left:4px;">Google 지도에서 메뉴·리뷰 사진 보기 ↗</a>
      </div>`;
      return;
    }

    let html = `<div class="place-media-box">`;
    html += `<div class="place-rating-row">
      <div class="place-rating-badge">
        ${media.rating ? `<b>★ ${Number(media.rating).toFixed(1)}</b> <span>Google 리뷰 ${Number(media.reviewCount || 0).toLocaleString()}개</span>` : `<span>Google Maps 사진</span>`}
      </div>
      <a href="${media.googleMapsURI || p.googleMapsUrl}" target="_blank" rel="noopener" style="font-size:12px;color:var(--blue);font-weight:700;text-decoration:none;">Google 리뷰·사진 더보기 ↗</a>
    </div>`;

    if (media.photos.length) {
      html += `<div class="place-photo-strip">
        ${media.photos.map((ph, i) => `
          <img class="place-photo-thumb" src="${ph.url}" alt="${esc(p.name)} 대표 사진 ${i + 1}" loading="lazy"
               onclick="App.openPhotoLightbox('${esc(ph.largeUrl || ph.url)}', '${esc(p.name)} · Google Maps 사진 ${i + 1}')">
        `).join("")}
      </div>`;
    }

    if (media.reviews.length) {
      html += `<div class="place-reviews-list">
        ${media.reviews.slice(0, 2).map((rv) => {
          const shortTxt = rv.text.length > 140 ? rv.text.slice(0, 140) + "…" : rv.text;
          return `
            <div class="place-review-card">
              <div class="place-review-meta">
                <strong>${esc(rv.author)} · ★${rv.rating}</strong>
                <span>${esc(rv.time)}</span>
              </div>
              <div>${esc(shortTxt)}</div>
            </div>
          `;
        }).join("")}
      </div>`;
    }
    html += `</div>`;
    box.innerHTML = html;
  }

  function openDetailModal(placeId) {
    const p = DB.places.find((x) => x.id === placeId);
    if (!p) return;
    activeDetailId = p.id;
    const emoji = getEmoji(p);
    const cityHint = p.area === "교토" ? "Kyoto" : p.area === "나라" ? "Nara" : p.area === "고베" ? "Kobe" : "Osaka";
    const embedSrc = p.coordExact
      ? `https://maps.google.com/maps?q=${p.lat},${p.lng}&hl=ko&z=16&output=embed`
      : `https://maps.google.com/maps?q=${encodeURIComponent(`${p.originalName || p.name} ${cityHint}`)}&hl=ko&z=15&output=embed`;

    document.getElementById("detailHeadTitle").innerHTML = `
      <div style="font-size:12px;color:var(--blue);font-weight:700;margin-bottom:3px;">${p.categoryLabel} · ${esc(p.area)}</div>
      <h3 style="font-size:18px;font-weight:800;">${emoji} ${p.isStarred ? "★ " : ""}${esc(p.name)}(${esc(p.type)})</h3>
      ${p.originalName ? `<div style="font-size:12px;color:var(--muted);margin-top:2px;">${esc(p.originalName)}</div>` : ""}
    `;

    document.getElementById("detailBody").innerHTML = `
      <div class="detail-menu-box">
        <span>추천 메뉴 · 포인트</span>
        ${esc(p.menus.join(", "))}
      </div>
      <div id="detailPlaceMedia">
        <div class="media-loading">📸 Google Maps에서 대표메뉴·매장 사진과 리뷰를 불러오는 중...</div>
      </div>
      <div class="detail-meta-line">
        <span>가격 ${esc(p.priceText)}</span>
        ${p.payment ? `<span>결제 ${esc(p.payment)}</span>` : ""}
        ${p.reservation ? `<span>${esc(p.reservation)}</span>` : ""}
        ${p.videos.length ? `<span>출처 ${p.videos.join(", ")}</span>` : ""}
      </div>
      <div class="detail-add-row">
        <select id="detailDaySelect" class="clean-select">${Planner.getDayOptionsHtml()}</select>
        <button class="btn primary sm" onclick="Planner.addPlace('${p.id}', Number(document.getElementById('detailDaySelect').value))">+ 일정 담기</button>
        <button class="ghost-btn sm" onclick="MapEngine.focusPlace('${p.id}'); App.closeDetailModal();">전체지도 보기</button>
        <a class="btn sm gmap-btn" href="${p.googleMapsUrl}" target="_blank" rel="noopener">Google 지도 ↗</a>
      </div>
      ${p.details.length ? `<ul class="detail-list">${p.details.map((d) => `<li>${esc(d)}</li>`).join("")}</ul>` : ""}
      <iframe class="detail-gmap-frame" referrerpolicy="no-referrer-when-downgrade" src="${embedSrc}"></iframe>
    `;
    document.getElementById("detailModal").classList.add("open");

    // 비동기로 Google Maps Places 대표메뉴 사진 · 평점 · 리뷰 로드
    MapEngine.fetchPlaceMedia(p).then((media) => renderPlaceMediaSection(p, media));
  }

  function closeDetailModal() {
    activeDetailId = null;
    document.getElementById("detailModal").classList.remove("open");
  }

  function renderGuides() {
    const g = DB.guides;
    if (!g || !g.latest2026Alerts) return;
    document.getElementById("guidesContainer").innerHTML = `
      <div class="guide-box">
        <h3>2026~2027 최신 변경사항 (면세 · 글리코상 · 숙박세)</h3>
        ${g.latest2026Alerts.map((a) => `
          <div style="margin-bottom:12px;">
            <strong style="display:block;font-size:14px;margin-bottom:4px;">${esc(a.title)}</strong>
            <ul class="guide-ul">${a.points.map((pt) => `<li>${esc(pt)}</li>`).join("")}</ul>
          </div>
        `).join("")}
      </div>
      <div class="guide-box">
        <h3>간사이 공항 ↔ 시내 이동 비교</h3>
        <div class="table-wrap"><table class="simple-table">
          <thead><tr><th>수단</th><th>소요</th><th>요금</th><th>팁</th></tr></thead>
          <tbody>${g.airportTransport.map((r) => `<tr><td><b>${esc(r.mode)}</b></td><td>${esc(r.time)}</td><td>${esc(r.price)}</td><td>${esc(r.tip)}</td></tr>`).join("")}</tbody>
        </table></div>
      </div>
      <div class="guide-box">
        <h3>오사카 주유패스 무료 · 할인 명소표</h3>
        <div class="table-wrap"><table class="simple-table">
          <thead><tr><th>지역</th><th>시설</th><th>정상가</th><th>혜택</th><th>조건</th></tr></thead>
          <tbody>${g.amazingPassTable.map((r) => `<tr><td>${esc(r.area)}</td><td><b>${esc(r.name)}</b></td><td>${esc(r.normal)}</td><td><b>${esc(r.benefit)}</b></td><td>${esc(r.note)}</td></tr>`).join("")}</tbody>
        </table></div>
      </div>
      <div class="guide-box">
        <h3>USJ 추천 어트랙션 & 공략</h3>
        <ul class="guide-ul">${[...g.usjGuide.topRides, ...g.usjGuide.tips].map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
      </div>
      <div class="guide-box">
        <h3>쇼핑 할인 · ATM · 결제 · 안전 주의</h3>
        <ul class="guide-ul">${g.shoppingAndMoney.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
      </div>
      <div class="guide-box">
        <h3>3박 4일 1인 예상 경비표</h3>
        <div class="table-wrap"><table class="simple-table">
          <thead><tr><th>항목</th><th>아껴서 (61만 원)</th><th>넉넉하게 (87만 원)</th><th>비고</th></tr></thead>
          <tbody>${g.budgetTable.map((r) => `<tr><td><b>${esc(r.item)}</b></td><td>${esc(r.saving)}</td><td>${esc(r.comfort)}</td><td>${esc(r.note)}</td></tr>`).join("")}</tbody>
        </table></div>
      </div>
    `;
  }

  function renderVideos() {
    const core = getCorePlaces();
    document.getElementById("videosGrid").innerHTML = DB.videos.map((v) => {
      const cnt = core.filter((p) => p.videos.includes(v.code)).length;
      return `
        <div class="video-row">
          <div class="video-row-info">
            <strong>[${v.code}] ${esc(v.title)}</strong>
            <small>${esc(v.channel)} · ${esc(v.uploadDate)} · ${esc(v.duration)} · 수록 ${cnt}곳</small>
          </div>
          <div style="display:flex;gap:6px;">
            <button class="ghost-btn sm" onclick="App.filterByVideo('${v.code}')">이 영상 장소 보기</button>
            <a class="ghost-btn sm" href="${v.url}" target="_blank" rel="noopener">YouTube ↗</a>
          </div>
        </div>
      `;
    }).join("");
  }

  // Google Sheets (GAS API)에서 실시간 DB 동기화
  async function syncFromGoogleSheet(manual = false) {
    const customUrl = (localStorage.getItem(GAS_URL_KEY) || "").trim();
    const customKey = (localStorage.getItem(GAS_API_KEY) || "").trim();
    let endpoint = "";

    if (customUrl && customKey) {
      const sep = customUrl.includes("?") ? "&" : "?";
      endpoint = `${customUrl}${sep}action=getAll&key=${encodeURIComponent(customKey)}`;
    } else if (runtimeConfig.gasConnected) {
      endpoint = `/api/db${manual ? "?refresh=1" : ""}`;
    } else {
      if (manual) toast("GAS 연동이 아직 설정되지 않았습니다.");
      updateSettingsStatusText();
      return false;
    }

    try {
      const res = await fetch(endpoint, { cache: "no-store" });
      const payload = await res.json();
      if (payload && payload.ok && payload.data && Array.isArray(payload.data.places) && payload.data.places.length > 0) {
        DB = payload.data;
        window.OSAKA_APP_DATA = DB;
        dbSourceState = `Google Sheets (GAS) 실시간 연동 완료 · ${DB.places.length}건`;
        lastSyncedAt = new Date().toLocaleTimeString("ko-KR");
        updateCounts();
        populateTypeFilter();
        renderAreaChips();
        renderExplore();
        renderGuides();
        renderVideos();
        Planner.renderAll();
        if (document.getElementById("page-map").classList.contains("active")) MapEngine.renderMainMap();
        updateSettingsStatusText();
        if (manual) toast(`Google Sheets DB 동기화 완료! (${DB.places.length}곳)`);
        return true;
      }
      if (manual) toast(`동기화 실패: ${(payload && payload.error) || "응답 확인 필요"}`);
    } catch (e) {
      console.warn("GAS DB 동기화 실패 (로컬 폴백 유지):", e);
      if (manual) toast("Google Sheets 연결 실패 — 기본 데이터를 유지합니다.");
    }
    updateSettingsStatusText();
    return false;
  }

  function updateSettingsStatusText() {
    const gEl = document.getElementById("gmapsKeyStatus");
    if (gEl) {
      if (MapEngine.useGoogle()) {
        gEl.textContent = MapEngine.isUsingServerKey()
          ? "✅ 서버에 안전하게 연동된 Google Maps API (한국어 지도 + Places 사진·리뷰) 활성 중"
          : "✅ 사용자 지정 Google Maps API 키 활성 중";
      } else if (MapEngine.getApiKey()) {
        gEl.textContent = "⏳ Google Maps API 로딩 중...";
      } else {
        gEl.textContent = "기본 폴백 지도 사용 중 (API 키 미설정)";
      }
    }
    const sEl = document.getElementById("gasSyncStatus");
    if (sEl) {
      sEl.textContent = `${dbSourceState}${lastSyncedAt ? ` (최근 동기화 ${lastSyncedAt})` : ""}`;
    }
    const link = document.getElementById("openSheetLink");
    if (link && runtimeConfig.sheetUrl) link.href = runtimeConfig.sheetUrl;
  }

  function openSettingsModal() {
    document.getElementById("gmapsApiKeyInput").value = MapEngine.getUserOverrideKey();
    const gUrl = document.getElementById("gasUrlInput");
    const gKey = document.getElementById("gasKeyInput");
    if (gUrl) gUrl.value = localStorage.getItem(GAS_URL_KEY) || "";
    if (gKey) gKey.value = localStorage.getItem(GAS_API_KEY) || "";
    updateSettingsStatusText();
    document.getElementById("settingsModal").classList.add("open");
  }

  function closeSettingsModal() {
    document.getElementById("settingsModal").classList.remove("open");
  }

  function saveGmapsKey() {
    const v = document.getElementById("gmapsApiKeyInput").value.trim();
    MapEngine.applyNewKey(v);
    toast(v ? "사용자 Google Maps API 키를 적용했습니다." : "서버 기본 Google Maps 설정으로 복원했습니다.");
    closeSettingsModal();
  }

  function clearGmapsKey() {
    document.getElementById("gmapsApiKeyInput").value = "";
    MapEngine.applyNewKey("");
    toast("서버 기본 Google Maps 설정으로 복원했습니다.");
    closeSettingsModal();
  }

  function saveGasSettings() {
    const u = document.getElementById("gasUrlInput").value.trim();
    const k = document.getElementById("gasKeyInput").value.trim();
    if (u && k) {
      localStorage.setItem(GAS_URL_KEY, u);
      localStorage.setItem(GAS_API_KEY, k);
      syncFromGoogleSheet(true);
    } else {
      toast("GAS 웹앱 URL과 API Key를 모두 입력해 주세요.");
    }
  }

  function clearGasSettings() {
    localStorage.removeItem(GAS_URL_KEY);
    localStorage.removeItem(GAS_API_KEY);
    document.getElementById("gasUrlInput").value = "";
    document.getElementById("gasKeyInput").value = "";
    toast("브라우저 직접 GAS 설정을 초기화했습니다.");
    syncFromGoogleSheet(true);
  }

  function bindEvents() {
    const sIn = document.getElementById("searchInput");
    sIn.addEventListener("input", () => {
      state.search = sIn.value;
      document.getElementById("clearSearchBtn").style.display = sIn.value ? "block" : "none";
      renderExplore();
    });
    document.getElementById("typeFilter").addEventListener("change", (e) => {
      state.type = e.target.value;
      renderExplore();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closePhotoLightbox();
        closeDetailModal();
        closeSettingsModal();
        Planner.closePresetModal();
      }
    });
  }

  async function loadRuntimeConfigAndSync() {
    try {
      const res = await fetch("/api/config", { cache: "no-store" });
      if (res.ok) {
        const cfg = await res.json();
        runtimeConfig = Object.assign(runtimeConfig, cfg);
      }
    } catch {
      // file:// 단독 실행 시 조용히 패스
    }
    await MapEngine.init(runtimeConfig.googleMapsApiKey);
    await syncFromGoogleSheet(false);
  }

  function init() {
    DB = window.OSAKA_APP_DATA;
    if (!DB) return;
    if (localStorage.getItem(THEME_KEY) === "dark") toggleTheme();
    Planner.load();
    updateCounts();
    populateTypeFilter();
    renderAreaChips();
    renderExplore();
    renderGuides();
    renderVideos();
    Planner.renderAll();
    bindEvents();
    loadRuntimeConfigAndSync();
  }

  document.addEventListener("DOMContentLoaded", init);

  return {
    esc, toast, getEmoji, navigate, toggleTheme, toggleDock,
    setCategory, setArea, toggleStarOnly, clearSearch, filterByVideo,
    openDetailModal, closeDetailModal, openPhotoLightbox, closePhotoLightbox,
    openSettingsModal, closeSettingsModal, saveGmapsKey, clearGmapsKey,
    saveGasSettings, clearGasSettings, syncFromGoogleSheet, refreshExploreButtons
  };
})();
