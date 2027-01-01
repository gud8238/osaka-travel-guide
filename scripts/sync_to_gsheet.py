# -*- coding: utf-8 -*-
"""
오사카 여행 통합 DB(data/osaka_data.json)를 Google Sheets 스프레드시트에 동기화하는 스크립트
- gsheets CLI를 사용해 Places / Videos / Guides / Presets 4개 시트에 구조화 기록
- 향후 새 유튜브 영상을 추가한 뒤 sync_data.py → sync_to_gsheet.py 순서로 실행하면 구글 시트 DB가 자동 최신화됨
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_JSON = ROOT / "data" / "osaka_data.json"
DEFAULT_SHEET_ID = "1s_TxFMoFjjE2L6gyumFWs58Z3u_CtYG6e2t9ISaSKUc"


def run_gsheets(args):
    cmd = ["gsheets"] + args
    res = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", shell=True)
    if res.returncode != 0:
        print(f"[ERR] {' '.join(cmd)}\nSTDOUT: {res.stdout}\nSTDERR: {res.stderr}")
        sys.exit(res.returncode)
    return res.stdout.strip()


def ensure_sheets(sheet_id: str):
    out = run_gsheets(["readonly", "list-sheets", sheet_id, "--json"])
    existing = json.loads(out)
    # list-sheets --json 형태 파악 (리스트 또는 dict)
    sheets = existing if isinstance(existing, list) else existing.get("sheets", [])
    title_to_id = {}
    for s in sheets:
        props = s.get("properties", s)
        t = props.get("title") or props.get("Title") or s.get("title")
        sid = props.get("sheetId") if "sheetId" in props else props.get("sheet_id", props.get("id", 0))
        if t:
            title_to_id[t] = sid

    # 첫 기본 탭을 Places로 이름 변경
    if "Places" not in title_to_id:
        first_sid = next(iter(title_to_id.values()), 0)
        run_gsheets(["mutate", "rename-sheet", sheet_id, "--sheet-id", str(first_sid), "--title", "Places"])
        title_to_id["Places"] = first_sid

    for tab in ["Videos", "Guides", "Presets"]:
        if tab not in title_to_id:
            run_gsheets(["mutate", "add-sheet", sheet_id, "--title", tab])

    # 최신 시트 ID 재조회
    out2 = run_gsheets(["readonly", "list-sheets", sheet_id, "--json"])
    existing2 = json.loads(out2)
    sheets2 = existing2 if isinstance(existing2, list) else existing2.get("sheets", [])
    final_map = {}
    for s in sheets2:
        props = s.get("properties", s)
        t = props.get("title") or props.get("Title") or s.get("title")
        sid = props.get("sheetId") if "sheetId" in props else props.get("sheet_id", props.get("id", 0))
        if t is not None:
            final_map[t] = sid
    return final_map


def build_rows(db: dict):
    # 1. Places 탭
    place_headers = [
        "id", "category", "categoryLabel", "area", "subArea",
        "emoji", "name", "originalName", "type", "menus",
        "tier", "tierLabel", "isStarred", "priceText", "estimatedYen",
        "hours", "payment", "reservation", "tags", "videos",
        "details", "lat", "lng", "coordExact", "googleMapsUrl"
    ]
    place_rows = [place_headers]
    for p in db["places"]:
        place_rows.append([
            p.get("id", ""),
            p.get("category", ""),
            p.get("categoryLabel", ""),
            p.get("area", ""),
            p.get("subArea", ""),
            p.get("emoji", ""),
            p.get("name", ""),
            p.get("originalName", ""),
            p.get("type", ""),
            " | ".join(p.get("menus", [])),
            p.get("tier", ""),
            p.get("tierLabel", ""),
            "TRUE" if p.get("isStarred") else "FALSE",
            p.get("priceText", ""),
            p.get("estimatedYen", 0),
            p.get("hours", ""),
            p.get("payment", ""),
            p.get("reservation", ""),
            ", ".join(p.get("tags", [])),
            ", ".join(p.get("videos", [])),
            "\n".join(p.get("details", [])),
            p.get("lat", ""),
            p.get("lng", ""),
            "TRUE" if p.get("coordExact") else "FALSE",
            p.get("googleMapsUrl", "")
        ])

    # 2. Videos 탭
    video_headers = ["code", "channel", "title", "uploadDate", "duration", "url", "reportFile"]
    video_rows = [video_headers]
    for v in db["videos"]:
        video_rows.append([
            v.get("code", ""),
            v.get("channel", ""),
            v.get("title", ""),
            v.get("uploadDate", ""),
            v.get("duration", ""),
            v.get("url", ""),
            v.get("reportFile", "")
        ])

    # 3. Guides 탭 (키별 JSON 저장으로 무손실 동기화)
    guide_headers = ["key", "title", "jsonPayload"]
    guide_titles = {
        "latest2026Alerts": "2026~2027 최신 변경사항",
        "airportTransport": "간사이 공항 이동 비교",
        "amazingPassTable": "오사카 주유패스 무료·할인 명소",
        "usjGuide": "USJ 추천 어트랙션 & 공략",
        "shoppingAndMoney": "쇼핑 할인·ATM·결제·안전 주의",
        "budgetTable": "3박 4일 1인 예상 경비표"
    }
    guide_rows = [guide_headers]
    for k, val in db["guides"].items():
        guide_rows.append([k, guide_titles.get(k, k), json.dumps(val, ensure_ascii=False)])

    # 4. Presets 탭
    preset_headers = ["id", "name", "desc", "daysJson"]
    preset_rows = [preset_headers]
    for pr in db["presets"]:
        preset_rows.append([
            pr.get("id", ""),
            pr.get("name", ""),
            pr.get("desc", ""),
            json.dumps(pr.get("days", []), ensure_ascii=False)
        ])

    return place_rows, video_rows, guide_rows, preset_rows


def main():
    sheet_id = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_SHEET_ID
    db = json.loads(DATA_JSON.read_text(encoding="utf-8"))
    tab_ids = ensure_sheets(sheet_id)
    print(f"[INFO] Sheet tabs ready: {tab_ids}")

    place_rows, video_rows, guide_rows, preset_rows = build_rows(db)

    batch_ops = [
        {"op": "write", "range": "Places!A1", "data": place_rows},
        {"op": "write", "range": "Videos!A1", "data": video_rows},
        {"op": "write", "range": "Guides!A1", "data": guide_rows},
        {"op": "write", "range": "Presets!A1", "data": preset_rows},
    ]

    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as f:
        json.dump(batch_ops, f, ensure_ascii=False)
        tmp_path = f.name

    try:
        out = run_gsheets(["mutate", "batch", sheet_id, "-f", tmp_path])
        print("[OK] Batch wrote all 4 tabs:", out)
    finally:
        Path(tmp_path).unlink(missing_ok=True)

    # 헤더 행 스타일링 및 1행 고정
    col_counts = {"Places": 25, "Videos": 7, "Guides": 3, "Presets": 4}
    for tab, ncols in col_counts.items():
        sid = tab_ids.get(tab)
        if sid is None:
            continue
        run_gsheets([
            "mutate", "format", sheet_id,
            "--sheet-id", str(sid),
            "--start-row", "0", "--end-row", "1",
            "--start-col", "0", "--end-col", str(ncols),
            "--bold", "--bg-color", "#0B5FFF", "--fg-color", "#FFFFFF"
        ])
        run_gsheets([
            "mutate", "freeze", sheet_id,
            "--sheet-id", str(sid),
            "--rows", "1"
        ])

    print(f"[DONE] Google Sheet synced: https://docs.google.com/spreadsheets/d/{sheet_id}/edit")
    print(f"       Places: {len(place_rows)-1}, Videos: {len(video_rows)-1}, Guides: {len(guide_rows)-1}, Presets: {len(preset_rows)-1}")


if __name__ == "__main__":
    main()
