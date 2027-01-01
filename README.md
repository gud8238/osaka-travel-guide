# 오사카 여행 통합 가이드 · 유튜브 12편 전수 분석 웹앱

유튜브 오사카 여행 영상 12편(총 6시간 20분 분량)을 전수 분석해 **`1. 맛집` / `2. 숙소` / `3. 즐길거리` → `지역` → `[음식 이모지] 이름(요리) : 추천메뉴`** 구조로 정리하고, **한국어 Google 지도**, **Google Maps Places 대표메뉴 사진·리뷰**, **Google Sheets + GAS API 실시간 DB**, **일일 여행플랜**을 하나로 연동한 반응형 웹앱입니다.

- **배포 URL (Cloudflare Workers)**: https://osaka-travel-guide.gud8238-momonga.workers.dev
- **Google Sheets DB**: https://docs.google.com/spreadsheets/d/1s_TxFMoFjjE2L6gyumFWs58Z3u_CtYG6e2t9ISaSKUc/edit

## 주요 기능
- **깔끔한 핵심 목록**: `1. 맛집` · `2. 숙소` · `3. 즐길거리` 탭, 음식 종류별 이모지(`🍜` 라멘, `🍣` 스시, `🥘` 오코노미야끼, `🐙` 타코야끼, `🥩` 야키니쿠/규카츠, `🍖` 돈카츠, `🍲` 우동, `☕` 카페 등), 지역·요리·`★ 강추만` 필터
- **상세 팝업 (대표메뉴 사진 · 리뷰 · 한국어 지도)**: 항목 클릭 시 추천메뉴, Google Maps Places API 대표메뉴·매장 사진 갤러리(클릭 확대), 평점·리뷰, 유튜브 분석 요약, 한국어 Google 지도 미리보기 표시
- **한국어 Google 지도**: 메인 지도(카테고리 컬러 핀 + 하단 카드) 및 여행플랜 일별 동선 지도 모두 `language=ko` Google 지도 사용
- **일일 여행플랜**: Day 추가/삭제, 드래그·순서 이동, 예상 엔화/원화 경비 자동 환산, Google 지도 다중 경유지 대중교통 길찾기, JSON 백업/복원, 텍스트 복사·인쇄
- **Google Sheets ↔ GAS API Key 실시간 DB**: Cloudflare Worker(`/api/db`)가 GAS API Key를 서버 시크릿으로 안전하게 호출해 시트 변경사항을 실시간 반영 (GitHub 레포지토리에는 비밀키 미포함)

## 폴더 구조
- `index.html`, `css/style.css`, `js/app.js`, `js/map.js`, `js/planner.js` : 반응형 프론트엔드 웹앱
- `src/index.js`, `cloudflare.config.ts`, `vite.config.ts` : Cloudflare Workers 엔트리(`/api/config`, `/api/db`, 정적 자산 서빙)
- `gas/Code.gs` : Google Sheets 컨테이너 바인딩 Google Apps Script Web App API 소스
- `data/osaka_data.json`, `data/osaka_data.js` : 초기 즉시 로딩용 로컬 정본 번들
- `docs/osaka_travel_master_guide.md`, `docs/reports/` : 통합 마스터 MD 및 유튜브 12편 개별 분석 보고서
- `scripts/sync_data.py` : 마크다운 정본 → JSON/JS 동기화
- `scripts/sync_to_gsheet.py` : JSON 정본 → Google Sheets 4개 탭(`Places`, `Videos`, `Guides`, `Presets`) 동기화
- `scripts/serve.py` : 로컬 개발 서버 (`http://127.0.0.1:8780`)

## 로컬 실행 및 배포
1. 로컬 `.env.local` 파일에 환경변수 설정 (`.gitignore`로 커밋 제외):
   ```env
   GOOGLE_MAPS_API_KEY=...
   GAS_WEBAPP_URL=https://script.google.com/macros/s/.../exec
   GAS_API_KEY=...
   GOOGLE_SHEET_URL=https://docs.google.com/spreadsheets/d/.../edit
   ```
2. 로컬 실행:
   ```powershell
   python scripts/serve.py 8780
   ```
3. Cloudflare Workers 배포:
   ```powershell
   cf deploy --secrets-file .env.local
   ```

## 향후 새 유튜브 영상 추가 방법
1. 새 오사카 유튜브 영상을 분석해 `docs/osaka_travel_master_guide.md`에 반영합니다.
2. `python scripts/sync_data.py` → `python scripts/sync_to_gsheet.py`를 실행하면 Google Sheets DB가 즉시 최신화되며, 웹앱은 재배포 없이도 GAS API를 통해 최신 데이터를 불러옵니다.
