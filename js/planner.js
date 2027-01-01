/**
 * 일일 여행플랜 엔진 (Planner)
 * - 우측 상시 도킹 패널 + 전용 여행플랜 풀페이지 실시간 양방향 동기화
 * - Day 추가/삭제, 드래그 앤 드롭 + 모바일 터치 순서 이동, 자유 일정 추가, 예상 예산 환산,
 *   현금전용/예약 경고 자동 감지, 검증 프리셋 불러오기, JSON 백업/복원, 텍스트 복사 지원
 */
window.Planner = (function () {
  const STORAGE_KEY = "osaka_trip_board_plan_v1";
  const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

  let state = {
    title: "나의 오사카 3박 4일 여행",
    startDate: "",
    rate100: 828,
    activeDayIdx: 0,
    days: []
  };
  let dragFromIdx = null;

  function findPlace(placeId) {
    if (!placeId || !window.OSAKA_APP_DATA) return null;
    return window.OSAKA_APP_DATA.places.find((p) => p.id === placeId) || null;
  }

  function createDefaultState() {
    const presets = (window.OSAKA_APP_DATA && window.OSAKA_APP_DATA.presets) || [];
    if (presets.length > 0) {
      return {
        title: "나의 오사카 3박 4일 여행",
        startDate: "",
        rate100: 828,
        activeDayIdx: 0,
        days: JSON.parse(JSON.stringify(presets[0].days))
      };
    }
    return {
      title: "나의 오사카 여행",
      startDate: "",
      rate100: 828,
      activeDayIdx: 0,
      days: [
        { title: "Day 1 · 난바 · 도톤보리", items: [] },
        { title: "Day 2 · 우메다 · 주유패스", items: [] },
        { title: "Day 3 · 교토 또는 USJ", items: [] }
      ]
    };
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.days) && parsed.days.length > 0) {
          state = parsed;
          if (state.activeDayIdx >= state.days.length) state.activeDayIdx = 0;
          return;
        }
      }
    } catch (e) {
      console.warn("플랜 로드 실패, 기본값 사용:", e);
    }
    state = createDefaultState();
    save();
  }

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {}
  }

  function getActiveDayNumber() {
    return state.activeDayIdx + 1;
  }

  function getAllPlannedIds() {
    const s = new Set();
    state.days.forEach((d) => d.items.forEach((it) => { if (it.placeId) s.add(it.placeId); }));
    return s;
  }

  function getTotalItemCount() {
    return state.days.reduce((sum, d) => sum + d.items.length, 0);
  }

  function getDateLabel(dayIdx) {
    if (!state.startDate) return "";
    const base = new Date(state.startDate + "T00:00:00");
    if (isNaN(base.getTime())) return "";
    base.setDate(base.getDate() + dayIdx);
    return `${base.getMonth() + 1}/${base.getDate()}(${WEEKDAYS[base.getDay()]})`;
  }

  function resolveItem(it) {
    const p = it.placeId ? findPlace(it.placeId) : null;
    if (p) {
      return {
        isPlace: true,
        place: p,
        name: p.name,
        type: p.type,
        area: p.area,
        yen: typeof it.customYen === "number" ? it.customYen : (p.estimatedYen || 0),
        isCash: p.tags.includes("현금전용"),
        isRes: p.tags.includes("예약필수"),
        isPassFree: p.tags.includes("주유패스무료")
      };
    }
    return {
      isPlace: false,
      place: null,
      name: it.customName || "자유 일정",
      type: "직접 입력",
      area: "메모",
      yen: Number(it.customYen) || 0,
      isCash: false,
      isRes: false,
      isPassFree: false
    };
  }

  function setDay(idx) {
    if (idx < 0 || idx >= state.days.length) return;
    state.activeDayIdx = idx;
    save();
    renderAll();
  }

  function addPlace(placeId, explicitDayIdx) {
    const p = findPlace(placeId);
    if (!p) return;
    const targetIdx = typeof explicitDayIdx === "number" ? explicitDayIdx : state.activeDayIdx;
    const day = state.days[targetIdx] || state.days[0];
    const defaultTimes = ["09:30", "11:30", "13:30", "15:30", "18:00", "20:00", "21:30"];
    const nextTime = defaultTimes[Math.min(day.items.length, defaultTimes.length - 1)];
    day.items.push({
      placeId: p.id,
      time: nextTime,
      memo: p.menus[0] || "",
      customYen: p.estimatedYen || 0,
      done: false
    });
    save();
    renderAll();
    if (window.App) App.toast(`Day ${targetIdx + 1}에 '${p.name}' 추가 완료!`);
  }

  function addCustomItem(e) {
    e.preventDefault();
    const time = document.getElementById("customTime").value || "12:00";
    const name = document.getElementById("customName").value.trim();
    const yen = Number(document.getElementById("customYen").value) || 0;
    if (!name) return;
    state.days[state.activeDayIdx].items.push({
      placeId: null,
      customName: name,
      time,
      memo: "",
      customYen: yen,
      done: false
    });
    document.getElementById("customName").value = "";
    document.getElementById("customYen").value = "";
    save();
    renderAll();
    if (window.App) App.toast(`Day ${state.activeDayIdx + 1}에 자유 일정 추가!`);
  }

  function removeItem(idx) {
    state.days[state.activeDayIdx].items.splice(idx, 1);
    save();
    renderAll();
  }

  function moveItem(idx, delta) {
    const list = state.days[state.activeDayIdx].items;
    const to = idx + delta;
    if (to < 0 || to >= list.length) return;
    const [moved] = list.splice(idx, 1);
    list.splice(to, 0, moved);
    save();
    renderAll();
  }

  function moveToDay(idx, newDayIdx) {
    const target = Number(newDayIdx);
    if (isNaN(target) || target === state.activeDayIdx || !state.days[target]) return;
    const [item] = state.days[state.activeDayIdx].items.splice(idx, 1);
    state.days[target].items.push(item);
    save();
    renderAll();
    if (window.App) App.toast(`Day ${target + 1}로 일정을 이동했습니다.`);
  }

  function toggleDone(idx) {
    const it = state.days[state.activeDayIdx].items[idx];
    if (!it) return;
    it.done = !it.done;
    save();
    renderAll();
  }

  function updateField(idx, field, val) {
    const it = state.days[state.activeDayIdx].items[idx];
    if (!it) return;
    if (field === "customYen") it.customYen = Math.max(0, Number(val) || 0);
    else it[field] = val;
    save();
    renderDock();
    renderBudgetSummary();
  }

  function addDay() {
    const n = state.days.length + 1;
    state.days.push({ title: `Day ${n} · 새 일정`, items: [] });
    state.activeDayIdx = state.days.length - 1;
    save();
    renderAll();
    if (window.App) App.toast(`Day ${n}이 추가되었습니다.`);
  }

  function deleteCurrentDay() {
    if (state.days.length <= 1) {
      if (window.App) App.toast("최소 1개의 Day는 유지해야 합니다.");
      return;
    }
    if (!confirm(`Day ${state.activeDayIdx + 1}과 포함된 일정을 모두 삭제할까요?`)) return;
    state.days.splice(state.activeDayIdx, 1);
    state.activeDayIdx = Math.max(0, state.activeDayIdx - 1);
    save();
    renderAll();
  }

  function updateDayTitle(val) {
    state.days[state.activeDayIdx].title = val.trim() || `Day ${state.activeDayIdx + 1}`;
    save();
    renderAll();
  }

  function updateMeta() {
    state.title = document.getElementById("tripTitleInput").value.trim() || "나의 오사카 여행";
    state.startDate = document.getElementById("tripStartDate").value || "";
    const r = Number(document.getElementById("tripRateInput").value);
    state.rate100 = r >= 500 && r <= 1500 ? r : 828;
    save();
    renderAll();
  }

  function openPresetModal() {
    const presets = window.OSAKA_APP_DATA.presets || [];
    const body = document.getElementById("presetListBody");
    body.innerHTML = presets.map((pr) => `
      <div class="preset-row">
        <div style="flex:1;min-width:200px;">
          <strong style="font-size:14px;display:block;">${App.esc(pr.name)}</strong>
          <p class="muted-text" style="margin-top:3px;">${App.esc(pr.desc)}</p>
        </div>
        <button class="btn primary sm" onclick="Planner.applyPreset('${pr.id}')">불러오기</button>
      </div>
    `).join("") + `
      <div class="preset-row">
        <div>
          <strong style="font-size:14px;">빈 일정표로 새로 시작</strong>
        </div>
        <button class="ghost-btn danger" onclick="Planner.resetEmpty()">비우기</button>
      </div>
    `;
    document.getElementById("presetModal").classList.add("open");
  }

  function closePresetModal() {
    document.getElementById("presetModal").classList.remove("open");
  }

  function applyPreset(presetId) {
    const pr = (window.OSAKA_APP_DATA.presets || []).find((x) => x.id === presetId);
    if (!pr) return;
    if (!confirm(`현재 플랜을 '${pr.name}'으로 교체할까요?`)) return;
    state.title = pr.name;
    state.days = JSON.parse(JSON.stringify(pr.days));
    state.activeDayIdx = 0;
    save();
    closePresetModal();
    renderAll();
    if (window.App) App.toast("추천 코스 프리셋을 불러왔습니다!");
  }

  function resetEmpty() {
    if (!confirm("현재 작성된 모든 일정을 초기화할까요?")) return;
    state.days = [
      { title: "Day 1", items: [] },
      { title: "Day 2", items: [] },
      { title: "Day 3", items: [] }
    ];
    state.activeDayIdx = 0;
    save();
    closePresetModal();
    renderAll();
    if (window.App) App.toast("일정표를 초기화했습니다.");
  }

  function copyAsText() {
    const rate = state.rate100 / 100;
    let out = `# ${state.title}\n`;
    if (state.startDate) out += `출발일: ${state.startDate}\n`;
    out += "\n";
    let grandYen = 0;
    state.days.forEach((d, di) => {
      const dl = getDateLabel(di);
      out += `## ${d.title}${dl ? " (" + dl + ")" : ""}\n`;
      if (!d.items.length) out += "- (일정 없음)\n";
      d.items.forEach((it, ii) => {
        const r = resolveItem(it);
        grandYen += r.yen;
        const mark = it.done ? "[완료] " : "";
        out += `${ii + 1}. ${mark}[${it.time || "--:--"}] ${r.name}(${r.type}) - ${r.area}`;
        if (r.yen > 0) out += ` / ¥${r.yen.toLocaleString()}`;
        if (it.memo) out += ` | ${it.memo}`;
        out += "\n";
      });
      out += "\n";
    });
    out += `예상 총 경비: ¥${grandYen.toLocaleString()} (약 ${Math.round(grandYen * rate).toLocaleString()}원, 환율 100엔=${state.rate100}원)\n`;
    navigator.clipboard.writeText(out).then(() => {
      if (window.App) App.toast("전체 여행 일정표를 클립보드에 복사했습니다!");
    }).catch(() => {
      alert(out);
    });
  }

  function exportJSON() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `osaka_plan_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    if (window.App) App.toast("여행 플랜 JSON 파일을 다운로드했습니다.");
  }

  function importJSON(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (!parsed || !Array.isArray(parsed.days) || !parsed.days.length) throw new Error("형식 오류");
        state = parsed;
        if (state.activeDayIdx >= state.days.length) state.activeDayIdx = 0;
        save();
        renderAll();
        if (window.App) App.toast("저장된 여행 플랜을 성공적으로 불러왔습니다!");
      } catch (err) {
        if (window.App) App.toast("올바른 여행 플랜 JSON 파일이 아닙니다.");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  }

  // 드래그 앤 드롭 핸들러
  function onDragStart(idx) { dragFromIdx = idx; }
  function onDragOver(e) { e.preventDefault(); }
  function onDrop(toIdx) {
    if (dragFromIdx === null || dragFromIdx === toIdx) return;
    const list = state.days[state.activeDayIdx].items;
    const [moved] = list.splice(dragFromIdx, 1);
    list.splice(toIdx, 0, moved);
    dragFromIdx = null;
    save();
    renderAll();
  }

  function renderDock() {
    const curDay = state.days[state.activeDayIdx];
    const rate = state.rate100 / 100;
    const totalCnt = getTotalItemCount();
    const rc = document.getElementById("railPlanCount");
    const mc = document.getElementById("mobPlanCount");
    if (rc) rc.textContent = totalCnt;
    if (mc) mc.textContent = totalCnt;

    // Day 탭
    const tabsEl = document.getElementById("dockDayTabs");
    if (tabsEl) {
      tabsEl.innerHTML = state.days.map((d, i) => `
        <button class="dock-day-tab ${i === state.activeDayIdx ? "active" : ""}" onclick="Planner.setDay(${i})">
          Day ${i + 1} (${d.items.length})
        </button>
      `).join("") + `<button class="dock-day-tab" onclick="Planner.addDay()" title="Day 추가">+</button>`;
    }

    const resolved = curDay.items.map(resolveItem);
    const sumYen = resolved.reduce((s, r) => s + r.yen, 0);

    const listEl = document.getElementById("dockList");
    if (listEl) {
      listEl.innerHTML = curDay.items.length ? curDay.items.map((it, idx) => {
        const r = resolved[idx];
        return `
          <div class="dock-item ${it.done ? "done" : ""}">
            <div class="dock-num">${idx + 1}</div>
            <div class="dock-info">
              <strong onclick="${r.isPlace ? `App.openDetailModal('${r.place.id}')` : ""}">${App.esc(it.time || "")} ${App.esc(r.name)}</strong>
              <span>${App.esc(r.area)} · ${App.esc(r.type)} ${r.yen ? "· ¥" + r.yen.toLocaleString() : ""}</span>
            </div>
            <div class="dock-item-btns">
              <button class="tiny-btn" onclick="Planner.moveItem(${idx}, -1)" title="위로">↑</button>
              <button class="tiny-btn" onclick="Planner.moveItem(${idx}, 1)" title="아래로">↓</button>
              <button class="tiny-btn" onclick="Planner.removeItem(${idx})" title="삭제">✕</button>
            </div>
          </div>
        `;
      }).join("") : `<p class="muted-text" style="text-align:center;padding:24px 8px;">목록에서 <b>+ D${state.activeDayIdx + 1}</b> 버튼으로 장소를 바로 담아보세요.</p>`;
    }

    const dl = document.getElementById("dockDayLabel");
    const bv = document.getElementById("dockBudgetVal");
    const gb = document.getElementById("dockGmapBtn");
    if (dl) dl.textContent = `Day ${state.activeDayIdx + 1} 예상 합계`;
    if (bv) bv.textContent = `¥${sumYen.toLocaleString()} (약 ${Math.round(sumYen * rate).toLocaleString()}원)`;
    if (gb) gb.href = MapEngine.buildGoogleDirectionsUrl(resolved.filter((r) => r.isPlace).map((r) => r.place));
  }

  function renderBudgetSummary() {
    const card = document.getElementById("plannerBudgetCard");
    if (!card) return;
    const rate = state.rate100 / 100;
    let grand = 0;
    const rows = state.days.map((d, i) => {
      const y = d.items.reduce((s, it) => s + resolveItem(it).yen, 0);
      grand += y;
      return `<div class="budget-line"><span>Day ${i + 1} (${d.items.length}곳)</span><strong>¥${y.toLocaleString()} (약 ${Math.round(y * rate).toLocaleString()}원)</strong></div>`;
    }).join("");
    card.innerHTML = `
      <h3>💴 전체 일정 예상 경비 (100엔 = ${state.rate100}원)</h3>
      ${rows}
      <div class="budget-line total">
        <span>전체 합계</span>
        <span>¥${grand.toLocaleString()} (약 ${Math.round(grand * rate).toLocaleString()}원)</span>
      </div>
    `;
  }

  function renderFullPage() {
    const titleIn = document.getElementById("tripTitleInput");
    const dateIn = document.getElementById("tripStartDate");
    const rateIn = document.getElementById("tripRateInput");
    if (titleIn) titleIn.value = state.title;
    if (dateIn) dateIn.value = state.startDate;
    if (rateIn) rateIn.value = state.rate100;

    const dayTabsEl = document.getElementById("plannerDayTabs");
    if (dayTabsEl) {
      dayTabsEl.innerHTML = state.days.map((d, i) => {
        const dl = getDateLabel(i);
        return `
          <button class="pday-tab ${i === state.activeDayIdx ? "active" : ""}" onclick="Planner.setDay(${i})">
            Day ${i + 1}${dl ? `<small>${dl}</small>` : ""} (${d.items.length})
          </button>
        `;
      }).join("");
    }

    const curDay = state.days[state.activeDayIdx];
    const dayTitleIn = document.getElementById("dayTitleInput");
    if (dayTitleIn) dayTitleIn.value = curDay.title;

    const resolved = curDay.items.map(resolveItem);
    const cashCnt = resolved.filter((r) => r.isCash).length;
    const resCnt = resolved.filter((r) => r.isRes).length;
    const freeCnt = resolved.filter((r) => r.isPassFree).length;
    const alertBanner = document.getElementById("plannerSmartAlert");
    if (alertBanner) {
      alertBanner.innerHTML = `
        <span>⚠ 이 날 체크: 현금 전용 매장 <b>${cashCnt}곳</b> · 사전 예약/선교환 필요 <b>${resCnt}곳</b> · 주유패스 무료 <b>${freeCnt}곳</b></span>
        <span>드래그 또는 ↑↓ 버튼으로 순서 변경</span>
      `;
    }

    const tl = document.getElementById("plannerTimeline");
    if (tl) {
      tl.innerHTML = curDay.items.length ? curDay.items.map((it, idx) => {
        const r = resolved[idx];
        const dayOptions = state.days.map((_, di) => `<option value="${di}" ${di === state.activeDayIdx ? "selected" : ""}>Day ${di + 1}</option>`).join("");
        return `
          <div class="tl-card ${it.done ? "done" : ""}" draggable="true"
               ondragstart="Planner.onDragStart(${idx})" ondragover="Planner.onDragOver(event)" ondrop="Planner.onDrop(${idx})">
            <div class="tl-order">${idx + 1}</div>
            <div>
              <div class="tl-top">
                <div>
                  <strong style="font-size:14.5px;cursor:pointer;" onclick="${r.isPlace ? `App.openDetailModal('${r.place.id}')` : ""}">
                    ${App.esc(r.name)} <span style="font-weight:600;color:var(--muted);font-size:12.5px;">(${App.esc(r.type)})</span>
                  </strong>
                  <span style="font-size:12px;color:var(--muted);margin-left:6px;">${App.esc(r.area)}</span>
                  ${r.isCash ? `<span class="mini-badge cash" style="margin-left:4px;">현금전용</span>` : ""}
                  ${r.isRes ? `<span class="mini-badge warn" style="margin-left:4px;">예약/선교환</span>` : ""}
                  ${r.isPassFree ? `<span class="mini-badge free" style="margin-left:4px;">주유패스 무료</span>` : ""}
                </div>
                <div class="tl-controls">
                  <label style="font-size:11.5px;cursor:pointer;display:inline-flex;align-items:center;gap:3px;">
                    <input type="checkbox" ${it.done ? "checked" : ""} onchange="Planner.toggleDone(${idx})"> 완료
                  </label>
                  <select class="clean-select" style="padding:3px 6px;font-size:11px;" onchange="Planner.moveToDay(${idx}, this.value)" title="다른 Day로 이동">${dayOptions}</select>
                  <button class="tiny-btn" onclick="Planner.moveItem(${idx}, -1)" title="위로">↑</button>
                  <button class="tiny-btn" onclick="Planner.moveItem(${idx}, 1)" title="아래로">↓</button>
                  ${r.isPlace ? `<a class="tiny-btn" href="${r.place.googleMapsUrl}" target="_blank" title="구글맵">🗺️</a>` : ""}
                  <button class="tiny-btn" onclick="Planner.removeItem(${idx})" title="삭제">✕</button>
                </div>
              </div>
              <div class="tl-inputs">
                <input type="time" value="${App.esc(it.time || "12:00")}" onchange="Planner.updateField(${idx}, 'time', this.value)">
                <input type="number" value="${r.yen}" min="0" step="100" style="width:96px;" placeholder="예상 엔(¥)" onchange="Planner.updateField(${idx}, 'customYen', this.value)">
                <input type="text" class="tl-memo" value="${App.esc(it.memo || "")}" placeholder="추천메뉴·예약시간·메모 입력..." onchange="Planner.updateField(${idx}, 'memo', this.value)">
              </div>
            </div>
          </div>
        `;
      }).join("") : `
        <div style="text-align:center;padding:34px 16px;border:1.5px dashed var(--line);border-radius:12px;">
          <p class="muted-text" style="margin-bottom:12px;">이 날에 담긴 일정이 없습니다. 목록에서 장소를 담거나 추천 코스를 불러와 보세요.</p>
          <button class="btn primary sm" onclick="App.navigate('explore', 'food')">목록에서 장소 담기</button>
          <button class="btn sm" onclick="Planner.openPresetModal()">추천 코스 불러오기</button>
        </div>
      `;
    }

    const rTitle = document.getElementById("routeCardTitle");
    if (rTitle) rTitle.textContent = `${curDay.title} 동선 지도`;
    renderBudgetSummary();

    if (document.getElementById("page-planner").classList.contains("active")) {
      MapEngine.renderDayRoute(resolved.filter((r) => r.isPlace).map((r) => r.place));
    }
  }

  function renderAll() {
    renderDock();
    renderFullPage();
    if (window.App && document.getElementById("page-explore").classList.contains("active")) {
      App.refreshExploreButtons();
    }
  }

  function getDayOptionsHtml() {
    return state.days.map((d, i) => `<option value="${i}" ${i === state.activeDayIdx ? "selected" : ""}>Day ${i + 1} (${d.items.length}곳)</option>`).join("");
  }

  return {
    load,
    renderAll,
    getActiveDayNumber,
    getAllPlannedIds,
    getDayOptionsHtml,
    setDay,
    addPlace,
    addCustomItem,
    removeItem,
    moveItem,
    moveToDay,
    toggleDone,
    updateField,
    addDay,
    deleteCurrentDay,
    updateDayTitle,
    updateMeta,
    openPresetModal,
    closePresetModal,
    applyPreset,
    resetEmpty,
    copyAsText,
    exportJSON,
    importJSON,
    onDragStart,
    onDragOver,
    onDrop
  };
})();
