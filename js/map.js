/**
 * 한국어 Google Maps + Places API 통합 지도 엔진 (MapEngine)
 * - 기본 모드: Google Maps JavaScript API (language=ko&region=KR, libraries=places)
 *   → 메인 지도 및 여행플랜 동선 지도를 한국어 지명으로 표시
 *   → 상세 팝업 클릭 시 Google Maps Places API로 대표메뉴·매장 사진, 평점, 한국어 리뷰 실시간 조회
 * - 폴백 모드: API 키가 아직 없을 때만 OpenStreetMap(Leaflet) 자동 대기
 */
window.MapEngine = (function () {
  const GMAPS_KEY_STORAGE = "osaka_trip_gmaps_api_key";
  const CAT_COLORS = { food: "#E5171F", stay: "#6D28D9", activity: "#059669" };
  const CAT_CHAR = { food: "식", stay: "숙", activity: "놀" };

  let serverApiKey = "";
  let mainMap = null;
  let mainCluster = null;
  let routeMap = null;
  let routeLayerGroup = null;

  let googleLoaded = false;
  let googleLoadingPromise = null;
  let gMainMap = null;
  let gMainMarkers = [];
  let gRouteMap = null;
  let gRouteOverlays = [];

  let activeMapCat = "all";
  let lastRouteItems = [];
  const placeMediaCache = new Map();

  function getUserOverrideKey() {
    return (localStorage.getItem(GMAPS_KEY_STORAGE) || "").trim();
  }

  function getApiKey() {
    return getUserOverrideKey() || serverApiKey || "";
  }

  function isUsingServerKey() {
    return Boolean(!getUserOverrideKey() && serverApiKey);
  }

  function useGoogle() {
    return Boolean(getApiKey() && googleLoaded && window.google && window.google.maps);
  }

  function loadGoogleMapsSdk(apiKey) {
    if (!apiKey) {
      googleLoaded = false;
      updateEngineBadge();
      return Promise.resolve(false);
    }
    if (window.google && window.google.maps) {
      googleLoaded = true;
      updateEngineBadge();
      return Promise.resolve(true);
    }
    if (googleLoadingPromise) return googleLoadingPromise;

    googleLoadingPromise = new Promise((resolve) => {
      window.__osakaGmapsReady = function () {
        googleLoaded = true;
        updateEngineBadge();
        resolve(true);
      };
      window.gm_authFailure = function () {
        googleLoaded = false;
        updateEngineBadge();
        toggleCanvasVisibility(false);
        if (window.App) window.App.toast("Google Maps API 키 인증 오류 — 설정을 확인해 주세요.");
      };
      const existing = document.getElementById("osaka-gmaps-sdk");
      if (existing) existing.remove();
      const script = document.createElement("script");
      script.id = "osaka-gmaps-sdk";
      script.src =
        `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}` +
        `&libraries=places&language=ko&region=KR&loading=async&callback=__osakaGmapsReady`;
      script.async = true;
      script.defer = true;
      script.onerror = function () {
        googleLoaded = false;
        googleLoadingPromise = null;
        updateEngineBadge();
        resolve(false);
      };
      document.head.appendChild(script);
    });
    return googleLoadingPromise;
  }

  function whenGoogleReady() {
    if (useGoogle()) return Promise.resolve(true);
    if (googleLoadingPromise) return googleLoadingPromise;
    const key = getApiKey();
    if (key) return loadGoogleMapsSdk(key);
    return Promise.resolve(false);
  }

  function updateEngineBadge() {
    const el = document.getElementById("mapEngineBadge");
    if (!el) return;
    el.textContent = useGoogle() ? "Google 지도 (한국어)" : "지도 설정";
  }

  function toggleCanvasVisibility(isGoogle) {
    const lMain = document.getElementById("mainMapCanvas");
    const gMain = document.getElementById("mainGoogleMapCanvas");
    const lRoute = document.getElementById("plannerRouteMap");
    const gRoute = document.getElementById("plannerGoogleRouteMap");
    if (lMain && gMain) {
      lMain.style.display = isGoogle ? "none" : "block";
      gMain.style.display = isGoogle ? "block" : "none";
    }
    if (lRoute && gRoute) {
      lRoute.style.display = isGoogle ? "none" : "block";
      gRoute.style.display = isGoogle ? "block" : "none";
    }
  }

  function init(configKey) {
    if (configKey) serverApiKey = String(configKey).trim();
    const key = getApiKey();
    updateEngineBadge();
    if (key) {
      return loadGoogleMapsSdk(key).then((ok) => {
        toggleCanvasVisibility(ok);
        if (ok) {
          if (document.getElementById("page-map").classList.contains("active")) renderMainMap();
          if (document.getElementById("page-planner").classList.contains("active")) renderDayRoute(lastRouteItems);
        }
        return ok;
      });
    }
    return Promise.resolve(false);
  }

  function ensureLeafletMain() {
    if (mainMap) return;
    mainMap = L.map("mainMapCanvas", { zoomControl: true }).setView([34.678, 135.502], 13);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap contributors"
    }).addTo(mainMap);
    mainCluster = L.markerClusterGroup({
      maxClusterRadius: 42,
      spiderfyOnMaxZoom: true,
      showCoverageOnHover: false
    });
    mainMap.addLayer(mainCluster);
  }

  function ensureGoogleMain() {
    if (gMainMap || !useGoogle()) return;
    gMainMap = new google.maps.Map(document.getElementById("mainGoogleMapCanvas"), {
      center: { lat: 34.678, lng: 135.502 },
      zoom: 13,
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: true,
      gestureHandling: "greedy"
    });
  }

  function getFilteredMapPlaces() {
    const all = window.OSAKA_APP_DATA ? window.OSAKA_APP_DATA.places.filter((p) => p.tier !== "ref") : [];
    const plannedSet = window.Planner ? window.Planner.getAllPlannedIds() : new Set();
    return all.filter((p) => {
      if (activeMapCat === "all") return true;
      if (activeMapCat === "must") return p.tier === "must" || p.isStarred;
      if (activeMapCat === "planned") return plannedSet.has(p.id);
      return p.category === activeMapCat;
    });
  }

  function showBottomCard(p) {
    const card = document.getElementById("mapSelectedCard");
    if (!card || !p) return;
    const curDay = window.Planner ? window.Planner.getActiveDayNumber() : 1;
    const emoji = window.App && App.getEmoji ? App.getEmoji(p) : (p.emoji || "");
    card.style.display = "flex";
    card.innerHTML = `
      <div style="min-width:0;flex:1;">
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          <span class="cat-dot-badge ${p.category}">${p.categoryLabel}</span>
          <strong style="font-size:14.5px;">${emoji ? emoji + " " : ""}${App.esc(p.name)}(${App.esc(p.type)})</strong>
          <span style="font-size:12px;color:var(--muted);">${App.esc(p.area)}</span>
        </div>
        <div style="font-size:12.5px;margin-top:4px;font-weight:700;">: ${App.esc(p.menus.join(", "))}</div>
        <div style="font-size:11.5px;color:var(--muted);margin-top:2px;">${App.esc(p.priceText)} ${p.payment ? "· " + App.esc(p.payment) : ""}</div>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        <button class="btn sm" onclick="App.openDetailModal('${p.id}')">사진·리뷰</button>
        <a class="btn sm gmap-btn" href="${p.googleMapsUrl}" target="_blank" rel="noopener">Google 지도 ↗</a>
        <button class="btn sm primary" onclick="Planner.addPlace('${p.id}')">+ D${curDay}</button>
        <button class="btn sm" onclick="document.getElementById('mapSelectedCard').style.display='none'">✕</button>
      </div>
    `;
  }

  function renderMainMap() {
    const places = getFilteredMapPlaces();
    const isG = useGoogle();
    toggleCanvasVisibility(isG);

    if (isG) {
      ensureGoogleMain();
      gMainMarkers.forEach((m) => m.setMap(null));
      gMainMarkers = [];
      places.forEach((p) => {
        const marker = new google.maps.Marker({
          position: { lat: p.lat, lng: p.lng },
          map: gMainMap,
          title: `${p.emoji ? p.emoji + " " : ""}${p.name} (${p.type})`,
          label: { text: CAT_CHAR[p.category] || "•", color: "#fff", fontSize: "11px", fontWeight: "700" },
          icon: {
            path: google.maps.SymbolPath.CIRCLE,
            scale: p.isStarred ? 13 : 11,
            fillColor: CAT_COLORS[p.category] || "#0B5FFF",
            fillOpacity: 1,
            strokeColor: p.isStarred || p.tier === "must" ? "#FBBF24" : "#FFFFFF",
            strokeWeight: 2.5
          }
        });
        marker.addListener("click", () => showBottomCard(p));
        gMainMarkers.push(marker);
      });
      setTimeout(() => google.maps.event.trigger(gMainMap, "resize"), 80);
      return;
    }

    ensureLeafletMain();
    mainCluster.clearLayers();
    places.forEach((p) => {
      const color = CAT_COLORS[p.category] || "#0B5FFF";
      const border = p.tier === "must" ? "#FBBF24" : "#FFFFFF";
      const icon = L.divIcon({
        className: "osk-pin",
        html: `<div style="width:26px;height:26px;border-radius:50%;background:${color};border:2.5px solid ${border};box-shadow:0 2px 8px rgba(0,0,0,0.28);display:flex;align-items:center;justify-content:center;color:#fff;font-weight:800;font-size:11px;">${CAT_CHAR[p.category] || "•"}</div>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13]
      });
      const m = L.marker([p.lat, p.lng], { icon });
      m.on("click", () => showBottomCard(p));
      m.bindTooltip(`${p.name}(${p.type})`, { direction: "top", offset: [0, -10] });
      mainCluster.addLayer(m);
    });
    setTimeout(() => mainMap && mainMap.invalidateSize(), 80);
  }

  function setCategory(cat, btn) {
    activeMapCat = cat;
    document.querySelectorAll(".mchip").forEach((b) => b.classList.remove("active"));
    if (btn) btn.classList.add("active");
    renderMainMap();
  }

  function jumpArea(val) {
    if (!val) return;
    const [lat, lng, zoom] = val.split(",").map(Number);
    if (useGoogle() && gMainMap) {
      gMainMap.panTo({ lat, lng });
      gMainMap.setZoom(zoom);
    } else if (mainMap) {
      mainMap.flyTo([lat, lng], zoom, { duration: 0.45 });
    }
  }

  function focusPlace(placeId) {
    const p = window.OSAKA_APP_DATA.places.find((x) => x.id === placeId);
    if (!p) return;
    App.navigate("map");
    activeMapCat = "all";
    document.querySelectorAll(".mchip").forEach((b) => b.classList.toggle("active", b.dataset.mcat === "all"));
    renderMainMap();
    setTimeout(() => {
      if (useGoogle() && gMainMap) {
        gMainMap.panTo({ lat: p.lat, lng: p.lng });
        gMainMap.setZoom(16);
      } else if (mainMap) {
        mainMap.flyTo([p.lat, p.lng], 16, { duration: 0.5 });
      }
      showBottomCard(p);
    }, 150);
  }

  function haversineKm(a, b) {
    const R = 6371;
    const dLat = ((b.lat - a.lat) * Math.PI) / 180;
    const dLng = ((b.lng - a.lng) * Math.PI) / 180;
    const s =
      Math.sin(dLat / 2) ** 2 +
      Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
  }

  function buildGoogleDirectionsUrl(resolvedPlaces) {
    if (!resolvedPlaces.length) return "https://www.google.com/maps/place/Osaka?hl=ko";
    if (resolvedPlaces.length === 1) return resolvedPlaces[0].googleMapsUrl;
    const toQ = (p) =>
      encodeURIComponent(
        (p.originalName || p.name) +
          " " +
          (p.area === "교토" ? "Kyoto" : p.area === "나라" ? "Nara" : p.area === "고베" ? "Kobe" : "Osaka")
      );
    const origin = toQ(resolvedPlaces[0]);
    const dest = toQ(resolvedPlaces[resolvedPlaces.length - 1]);
    const mid = resolvedPlaces.slice(1, -1).slice(0, 8).map(toQ).join("|");
    return `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${dest}${mid ? "&waypoints=" + mid : ""}&travelmode=transit&hl=ko`;
  }

  function renderDayRoute(resolvedPlaces) {
    lastRouteItems = resolvedPlaces || [];
    const distEl = document.getElementById("routeDistText");
    const routeBtn = document.getElementById("plannerGmapRouteBtn");
    const dirUrl = buildGoogleDirectionsUrl(lastRouteItems);
    if (routeBtn) routeBtn.href = dirUrl;

    let totalKm = 0;
    for (let i = 1; i < lastRouteItems.length; i++) {
      totalKm += haversineKm(lastRouteItems[i - 1], lastRouteItems[i]);
    }
    if (distEl) {
      distEl.textContent =
        lastRouteItems.length >= 2
          ? `경유 ${lastRouteItems.length}곳 · 총 직선 이동 약 ${totalKm.toFixed(1)}km`
          : lastRouteItems.length === 1
            ? `1곳 선택됨 · 2곳 이상 담으면 동선이 연결됩니다`
            : `장소를 담으면 번호 핀과 이동 경로가 표시됩니다`;
    }

    const isG = useGoogle();
    toggleCanvasVisibility(isG);

    if (isG) {
      if (!gRouteMap) {
        gRouteMap = new google.maps.Map(document.getElementById("plannerGoogleRouteMap"), {
          center: { lat: 34.678, lng: 135.502 },
          zoom: 12,
          mapTypeControl: false,
          streetViewControl: false,
          gestureHandling: "greedy"
        });
      }
      gRouteOverlays.forEach((o) => o.setMap(null));
      gRouteOverlays = [];
      if (!lastRouteItems.length) return;
      const bounds = new google.maps.LatLngBounds();
      const path = [];
      lastRouteItems.forEach((p, idx) => {
        const pos = { lat: p.lat, lng: p.lng };
        path.push(pos);
        bounds.extend(pos);
        const mk = new google.maps.Marker({
          position: pos,
          map: gRouteMap,
          label: { text: String(idx + 1), color: "#fff", fontWeight: "800", fontSize: "12px" },
          icon: {
            path: google.maps.SymbolPath.CIRCLE,
            scale: 13,
            fillColor: "#0B5FFF",
            fillOpacity: 1,
            strokeColor: "#FFFFFF",
            strokeWeight: 2.5
          },
          title: `${idx + 1}. ${p.name}`
        });
        gRouteOverlays.push(mk);
      });
      if (path.length >= 2) {
        const poly = new google.maps.Polyline({
          path,
          strokeColor: "#0B5FFF",
          strokeOpacity: 0.9,
          strokeWeight: 3.5,
          map: gRouteMap
        });
        gRouteOverlays.push(poly);
        gRouteMap.fitBounds(bounds, 40);
      } else {
        gRouteMap.setCenter(path[0]);
        gRouteMap.setZoom(15);
      }
      setTimeout(() => google.maps.event.trigger(gRouteMap, "resize"), 80);
      return;
    }

    if (!routeMap) {
      routeMap = L.map("plannerRouteMap", { zoomControl: true }).setView([34.678, 135.502], 12);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap contributors"
      }).addTo(routeMap);
      routeLayerGroup = L.layerGroup().addTo(routeMap);
    }
    routeLayerGroup.clearLayers();
    const latlngs = [];
    lastRouteItems.forEach((p, idx) => {
      latlngs.push([p.lat, p.lng]);
      const icon = L.divIcon({
        className: "route-num-pin",
        html: `<div style="width:26px;height:26px;border-radius:50%;background:#0B5FFF;border:2.5px solid #fff;color:#fff;font-weight:800;font-size:12px;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,0,0,0.3);">${idx + 1}</div>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13]
      });
      L.marker([p.lat, p.lng], { icon })
        .bindPopup(`<b>${idx + 1}. ${App.esc(p.name)}</b><br>${App.esc(p.area)} · ${App.esc(p.type)}`)
        .addTo(routeLayerGroup);
    });
    if (latlngs.length >= 2) {
      L.polyline(latlngs, { color: "#0B5FFF", weight: 3.5, dashArray: "6 6", opacity: 0.9 }).addTo(routeLayerGroup);
      routeMap.fitBounds(latlngs, { padding: [36, 36] });
    } else if (latlngs.length === 1) {
      routeMap.setView(latlngs[0], 15);
    } else {
      routeMap.setView([34.678, 135.502], 12);
    }
    setTimeout(() => routeMap && routeMap.invalidateSize(), 100);
  }

  /**
   * Google Maps Places API로 대표메뉴·매장 사진, 평점, 한국어 리뷰 조회
   * - Places API (New) `Place.searchByText` 우선 시도 → 실패 시 클래식 `PlacesService` 자동 폴백
   */
  async function fetchPlaceMedia(p) {
    if (!p) return null;
    if (placeMediaCache.has(p.id)) return placeMediaCache.get(p.id);

    const ready = await whenGoogleReady();
    if (!ready || !window.google || !window.google.maps) return null;

    const cityHint = p.area === "교토" ? "Kyoto" : p.area === "나라" ? "Nara" : p.area === "고베" ? "Kobe" : "Osaka";
    const textQuery = `${p.originalName || p.name} ${cityHint}`.trim();

    // 1) Places API (New) 시도
    try {
      let PlaceClass = google.maps.places && google.maps.places.Place;
      if (!PlaceClass && typeof google.maps.importLibrary === "function") {
        const lib = await google.maps.importLibrary("places");
        PlaceClass = lib && lib.Place;
      }
      if (PlaceClass && typeof PlaceClass.searchByText === "function") {
        const req = {
          textQuery,
          fields: ["displayName", "rating", "userRatingCount", "photos", "reviews", "googleMapsURI", "formattedAddress"],
          locationBias: { center: { lat: p.lat, lng: p.lng }, radius: 1200 },
          language: "ko",
          maxResultCount: 1
        };
        const { places } = await PlaceClass.searchByText(req);
        if (places && places.length > 0) {
          const found = places[0];
          const photos = (found.photos || []).slice(0, 6).map((ph) => ({
            url: typeof ph.getURI === "function" ? ph.getURI({ maxWidth: 640, maxHeight: 480 }) : "",
            largeUrl: typeof ph.getURI === "function" ? ph.getURI({ maxWidth: 1200, maxHeight: 900 }) : "",
            author:
              ph.authorAttributions && ph.authorAttributions[0] ? ph.authorAttributions[0].displayName : ""
          })).filter((x) => x.url);

          const reviews = (found.reviews || []).slice(0, 3).map((rv) => ({
            author: rv.authorAttribution ? rv.authorAttribution.displayName : "Google 리뷰어",
            rating: rv.rating || 5,
            time: rv.relativePublishTimeDescription || "",
            text: typeof rv.text === "string" ? rv.text : (rv.text && rv.text.text) || ""
          })).filter((x) => x.text);

          const result = {
            displayName: found.displayName || p.name,
            rating: found.rating || null,
            reviewCount: found.userRatingCount || 0,
            address: found.formattedAddress || "",
            googleMapsURI: found.googleMapsURI || p.googleMapsUrl,
            photos,
            reviews
          };
          placeMediaCache.set(p.id, result);
          return result;
        }
      }
    } catch (e) {
      console.warn("Places API (New) 조회 폴백:", e);
    }

    // 2) 클래식 PlacesService 폴백
    try {
      if (google.maps.places && google.maps.places.PlacesService) {
        const container = document.createElement("div");
        const svc = new google.maps.places.PlacesService(container);
        const foundPlaceId = await new Promise((resolve) => {
          svc.findPlaceFromQuery(
            {
              query: textQuery,
              fields: ["place_id", "name"],
              locationBias: new google.maps.Circle({ center: { lat: p.lat, lng: p.lng }, radius: 1200 })
            },
            (results, status) => {
              if (status === google.maps.places.PlacesServiceStatus.OK && results && results[0]) {
                resolve(results[0].place_id);
              } else {
                resolve(null);
              }
            }
          );
        });
        if (!foundPlaceId) return null;

        const detail = await new Promise((resolve) => {
          svc.getDetails(
            {
              placeId: foundPlaceId,
              fields: ["name", "rating", "user_ratings_total", "photos", "reviews", "url", "formatted_address"],
              language: "ko"
            },
            (res, status) => {
              if (status === google.maps.places.PlacesServiceStatus.OK && res) resolve(res);
              else resolve(null);
            }
          );
        });
        if (detail) {
          const photos = (detail.photos || []).slice(0, 6).map((ph) => ({
            url: ph.getUrl({ maxWidth: 640, maxHeight: 480 }),
            largeUrl: ph.getUrl({ maxWidth: 1200, maxHeight: 900 }),
            author: ""
          }));
          const reviews = (detail.reviews || []).slice(0, 3).map((rv) => ({
            author: rv.author_name || "Google 리뷰어",
            rating: rv.rating || 5,
            time: rv.relative_time_description || "",
            text: rv.text || ""
          })).filter((x) => x.text);

          const result = {
            displayName: detail.name || p.name,
            rating: detail.rating || null,
            reviewCount: detail.user_ratings_total || 0,
            address: detail.formatted_address || "",
            googleMapsURI: detail.url || p.googleMapsUrl,
            photos,
            reviews
          };
          placeMediaCache.set(p.id, result);
          return result;
        }
      }
    } catch (e) {
      console.warn("PlacesService 조회 실패:", e);
    }

    return null;
  }

  function applyNewKey(key) {
    const trimmed = (key || "").trim();
    if (trimmed) {
      localStorage.setItem(GMAPS_KEY_STORAGE, trimmed);
    } else {
      localStorage.removeItem(GMAPS_KEY_STORAGE);
    }
    const active = getApiKey();
    googleLoadingPromise = null;
    if (active) {
      loadGoogleMapsSdk(active).then((ok) => {
        toggleCanvasVisibility(ok);
        renderMainMap();
        renderDayRoute(lastRouteItems);
      });
    } else {
      googleLoaded = false;
      updateEngineBadge();
      toggleCanvasVisibility(false);
      renderMainMap();
      renderDayRoute(lastRouteItems);
    }
  }

  return {
    init,
    whenGoogleReady,
    renderMainMap,
    setCategory,
    jumpArea,
    focusPlace,
    renderDayRoute,
    buildGoogleDirectionsUrl,
    fetchPlaceMedia,
    getApiKey,
    getUserOverrideKey,
    isUsingServerKey,
    useGoogle,
    applyNewKey
  };
})();
