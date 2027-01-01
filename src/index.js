/**
 * 오사카 여행 웹앱 Cloudflare Worker 엔트리포인트
 * - /api/config : 한국어 Google Maps API 키(HTTP 리퍼러 제한 적용) 및 Google Sheets(GAS) 연동 상태 제공
 * - /api/db     : Google Apps Script(GAS) API Key를 서버 측 시크릿으로 안전하게 호출해 Google Sheets DB를 JSON으로 반환
 * - 그 외 모든 요청 : 정적 웹앱 자산(ASSETS) 서빙
 */
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // 1. 프론트엔드 런타임 설정 API
    if (url.pathname === "/api/config") {
      return Response.json(
        {
          googleMapsApiKey: env.GOOGLE_MAPS_API_KEY || "",
          gasConnected: Boolean(env.GAS_WEBAPP_URL && env.GAS_API_KEY),
          sheetUrl:
            env.GOOGLE_SHEET_URL ||
            "https://docs.google.com/spreadsheets/d/1s_TxFMoFjjE2L6gyumFWs58Z3u_CtYG6e2t9ISaSKUc/edit",
          env: "cloudflare",
        },
        {
          headers: {
            "Cache-Control": "no-store",
          },
        }
      );
    }

    // 2. Google Sheets DB 연동 API (GAS Web App + API Key 서버 프록시)
    if (url.pathname === "/api/db") {
      if (!env.GAS_WEBAPP_URL || !env.GAS_API_KEY) {
        return Response.json({ ok: false, reason: "GAS_NOT_CONFIGURED" }, { status: 200 });
      }

      const forceRefresh = url.searchParams.get("refresh") === "1";
      const cacheKey = new Request(new URL("/api/db-cache-v1", url.origin).toString());
      const cache = caches.default;

      if (!forceRefresh && request.method === "GET") {
        const cached = await cache.match(cacheKey);
        if (cached) {
          return cached;
        }
      }

      try {
        const sep = env.GAS_WEBAPP_URL.includes("?") ? "&" : "?";
        const gasTarget = `${env.GAS_WEBAPP_URL}${sep}action=getAll&key=${encodeURIComponent(env.GAS_API_KEY)}`;
        const gasRes = await fetch(gasTarget, {
          method: "GET",
          redirect: "follow",
          headers: { Accept: "application/json" },
        });

        const text = await gasRes.text();
        let parsed;
        try {
          parsed = JSON.parse(text);
        } catch {
          return Response.json(
            { ok: false, error: "GAS 응답이 JSON 형식이 아닙니다.", preview: text.slice(0, 180) },
            { status: 502 }
          );
        }

        const out = Response.json(parsed, {
          headers: {
            "Cache-Control": "public, max-age=60",
            "X-DB-Source": "google-sheets-gas",
          },
        });

        if (parsed && parsed.ok && request.method === "GET") {
          ctx.waitUntil(cache.put(cacheKey, out.clone()));
        }
        return out;
      } catch (err) {
        return Response.json(
          { ok: false, error: String(err && err.message ? err.message : err) },
          { status: 502 }
        );
      }
    }

    // 3. 정적 자산 서빙 (HTML, CSS, JS, JSON)
    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }
    return new Response("Not Found", { status: 404 });
  },
};
