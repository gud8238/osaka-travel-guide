/**
 * 오사카 여행 통합 DB — Google Apps Script (GAS) Web App API
 * - Google Sheets(Places / Videos / Guides / Presets)를 JSON REST API로 제공
 * - API Key 검증(?key=...)으로 인가된 웹앱/Worker 요청만 허용
 * - 배포 방법: 스프레드시트 → 확장 프로그램 → Apps Script → 배포 → 새 배포 → 웹 앱(실행 주체: 나, 액세스: 모든 사용자)
 */

// Script Properties에 안전하게 저장된 GAS_API_KEY 조회
function getExpectedApiKey_() {
  var propKey = PropertiesService.getScriptProperties().getProperty("GAS_API_KEY");
  return propKey || "";
}

// 최초 1회 실행: GAS_API_KEY를 자동 생성(이미 있으면 유지)하여 Script Properties에 저장하고 로그 출력
function initGasApiKey() {
  var props = PropertiesService.getScriptProperties();
  var key = props.getProperty("GAS_API_KEY");
  if (!key) {
    key = "osk_" + Utilities.getUuid().replace(/-/g, "");
    props.setProperty("GAS_API_KEY", key);
  }
  Logger.log("GAS_API_KEY=" + key);
  return key;
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function sheetToObjects_(ss, sheetName) {
  var sh = ss.getSheetByName(sheetName);
  if (!sh) return [];
  var values = sh.getDataRange().getValues();
  if (values.length < 2) return [];
  var headers = values[0].map(function (h) { return String(h).trim(); });
  var rows = [];
  for (var i = 1; i < values.length; i++) {
    var row = values[i];
    if (!row[0] && !row[6]) continue;
    var obj = {};
    for (var c = 0; c < headers.length; c++) {
      obj[headers[c]] = row[c];
    }
    rows.push(obj);
  }
  return rows;
}

function splitList_(val, sep) {
  var s = String(val == null ? "" : val).trim();
  if (!s) return [];
  return s.split(sep).map(function (x) { return x.trim(); }).filter(Boolean);
}

function toBool_(val) {
  if (val === true) return true;
  return String(val).trim().toUpperCase() === "TRUE";
}

function buildAppData_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var rawPlaces = sheetToObjects_(ss, "Places");
  var rawVideos = sheetToObjects_(ss, "Videos");
  var rawGuides = sheetToObjects_(ss, "Guides");
  var rawPresets = sheetToObjects_(ss, "Presets");

  var places = rawPlaces.map(function (r) {
    return {
      id: String(r.id || ""),
      category: String(r.category || "food"),
      categoryLabel: String(r.categoryLabel || "맛집"),
      area: String(r.area || "난바"),
      subArea: String(r.subArea || ""),
      emoji: String(r.emoji || ""),
      name: String(r.name || ""),
      originalName: String(r.originalName || ""),
      type: String(r.type || ""),
      menus: splitList_(r.menus, "|"),
      tier: String(r.tier || "good"),
      tierLabel: String(r.tierLabel || ""),
      isStarred: toBool_(r.isStarred),
      priceText: String(r.priceText || ""),
      estimatedYen: Number(r.estimatedYen) || 0,
      hours: String(r.hours || ""),
      payment: String(r.payment || ""),
      reservation: String(r.reservation || ""),
      tags: splitList_(r.tags, ","),
      videos: splitList_(r.videos, ","),
      details: splitList_(r.details, "\n"),
      lat: Number(r.lat) || 34.6689,
      lng: Number(r.lng) || 135.5028,
      coordExact: toBool_(r.coordExact),
      googleMapsUrl: String(r.googleMapsUrl || "")
    };
  });

  var videos = rawVideos.map(function (r) {
    return {
      code: String(r.code || ""),
      channel: String(r.channel || ""),
      title: String(r.title || ""),
      uploadDate: String(r.uploadDate || ""),
      duration: String(r.duration || ""),
      url: String(r.url || ""),
      reportFile: String(r.reportFile || "")
    };
  });

  var guides = {};
  rawGuides.forEach(function (r) {
    var k = String(r.key || "").trim();
    if (!k) return;
    try {
      guides[k] = JSON.parse(String(r.jsonPayload || "[]"));
    } catch (e) {
      guides[k] = [];
    }
  });

  var presets = rawPresets.map(function (r) {
    var days = [];
    try { days = JSON.parse(String(r.daysJson || "[]")); } catch (e) {}
    return {
      id: String(r.id || ""),
      name: String(r.name || ""),
      desc: String(r.desc || ""),
      days: days
    };
  });

  var areaOrder = [
    "난바", "도톤보리", "신사이바시", "구로몬시장 · 기즈시장", "우메다",
    "나카자키초", "혼마치 · 나카노시마 · 기타하마", "텐마 · 텐진바시 · 가라호리",
    "오사카성", "신세카이 · 텐노지", "신오사카", "베이 에리어 (USJ · 덴포잔)",
    "간사이 공항", "교토", "나라", "고베", "오사카 전역"
  ];

  return {
    meta: {
      title: "오사카 여행 통합 DB (Google Sheets 연동)",
      source: "google-sheets-gas",
      spreadsheetId: ss.getId(),
      updatedAt: new Date().toISOString(),
      videoCount: videos.length,
      placeCount: places.length,
      areaOrder: areaOrder
    },
    videos: videos,
    places: places,
    guides: guides,
    presets: presets
  };
}

function doGet(e) {
  try {
    var params = (e && e.parameter) || {};
    var key = String(params.key || "").trim();
    if (!key || key !== getExpectedApiKey_()) {
      return jsonOut_({ ok: false, error: "UNAUTHORIZED: Invalid GAS API Key" });
    }
    var action = String(params.action || "getAll");
    if (action === "health") {
      var ss = SpreadsheetApp.getActiveSpreadsheet();
      var sh = ss.getSheetByName("Places");
      return jsonOut_({
        ok: true,
        spreadsheetId: ss.getId(),
        placeRows: sh ? Math.max(0, sh.getLastRow() - 1) : 0,
        updatedAt: new Date().toISOString()
      });
    }
    var data = buildAppData_();
    return jsonOut_({ ok: true, data: data });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function doPost(e) {
  try {
    var body = {};
    if (e && e.postData && e.postData.contents) {
      body = JSON.parse(e.postData.contents);
    }
    var key = String((e && e.parameter && e.parameter.key) || body.key || "").trim();
    if (!key || key !== getExpectedApiKey_()) {
      return jsonOut_({ ok: false, error: "UNAUTHORIZED: Invalid GAS API Key" });
    }
    var action = String(body.action || "");
    if (action === "appendPlace" && body.place) {
      var ss = SpreadsheetApp.getActiveSpreadsheet();
      var sh = ss.getSheetByName("Places");
      var p = body.place;
      sh.appendRow([
        p.id || ("custom_" + Date.now()),
        p.category || "food",
        p.categoryLabel || "맛집",
        p.area || "난바",
        p.subArea || p.area || "난바",
        p.emoji || "🍴",
        p.name || "",
        p.originalName || "",
        p.type || "",
        Array.isArray(p.menus) ? p.menus.join(" | ") : String(p.menus || ""),
        p.tier || "good",
        p.tierLabel || "직접 추가",
        p.isStarred ? "TRUE" : "FALSE",
        p.priceText || "",
        Number(p.estimatedYen) || 0,
        p.hours || "",
        p.payment || "",
        p.reservation || "",
        Array.isArray(p.tags) ? p.tags.join(", ") : String(p.tags || ""),
        Array.isArray(p.videos) ? p.videos.join(", ") : String(p.videos || ""),
        Array.isArray(p.details) ? p.details.join("\n") : String(p.details || ""),
        Number(p.lat) || 34.6689,
        Number(p.lng) || 135.5028,
        p.coordExact ? "TRUE" : "FALSE",
        p.googleMapsUrl || ""
      ]);
      return jsonOut_({ ok: true, appended: true });
    }
    return jsonOut_({ ok: false, error: "Unknown action" });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}
