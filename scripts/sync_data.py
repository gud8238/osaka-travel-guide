# -*- coding: utf-8 -*-
"""
오사카 여행 통합 가이드 마크다운(docs/osaka_travel_master_guide.md)을
구조화된 JSON(data/osaka_data.json)과 브라우저 즉시 로드용 번들(data/osaka_data.js)로
변환·검증하는 동기화 스크립트.

향후 새 유튜브 영상을 분석해 docs/osaka_travel_master_guide.md에 추가한 뒤
`python scripts/sync_data.py`를 실행하면 웹앱에 즉시 반영됩니다.
"""
import hashlib
import json
import math
import re
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MD_PATH = ROOT / "docs" / "osaka_travel_master_guide.md"
RESOLVED_GMAPS_PATH = ROOT / "data" / "resolved_gmaps.json"
OUT_JSON = ROOT / "data" / "osaka_data.json"
OUT_JS = ROOT / "data" / "osaka_data.js"

# 주요 오사카·교토·나라·고베 맛집·숙소·명소의 실제 검증 위경도 좌표 사전
KNOWN_COORDS = {
    # 난바 · 센니치마에 · 호젠지 · 닛폰바시
    "아지노야 본점": (34.6673, 135.5015),
    "오코노미야끼 앳 더 21 난바": (34.6656, 135.5059),
    "무겐 라멘": (34.6661, 135.5023),
    "토리파이탄 라멘·츠케멘 킨무기 난바점": (34.6652, 135.5028),
    "준도야": (34.6697, 135.5010),
    "라멘소 레키시오 키자메 닛폰바시": (34.6606, 135.5054),
    "잇푸도 난바점": (34.6620, 135.5027),
    "스시 사카바 사시스 난바점": (34.6669, 135.5032),
    "스시 타케치": (34.6678, 135.5035),
    "후쿠요시 별관": (34.6648, 135.5042),
    "나카무라 상점 난카이 난바점": (34.6634, 135.5016),
    "돈카츠 뉴 베이브 난바점": (34.6644, 135.5021),
    "규카츠 토미타": (34.6615, 135.5024),
    "그릴 캐피탈 토요테이 난바점": (34.6641, 135.5012),
    "비스트로 카라토 다카시마야 오사카점": (34.6642, 135.5015),
    "야키니쿠 덴세츠 바리바리 센니치마에": (34.6656, 135.5033),
    "규탄노레몬 오사카 본점": (34.6658, 135.5045),
    "혼 세키구치": (34.6667, 135.5028),
    "치야키 우나기 호젠지 야마카즈": (34.6681, 135.5027),
    "겐핀 호젠지 총본점": (34.6679, 135.5029),
    "후토마사 센니치마에 본점": (34.6662, 135.5038),
    "난바우동": (34.6652, 135.5019),
    "카스야 호젠지점": (34.6680, 135.5025),
    "신파치 식당 오사카 닛폰바시점": (34.6665, 135.5067),
    "텐동(텐푸라) 마키노 난바 센니치마에점": (34.6655, 135.5035),
    "아이즈야": (34.6667, 135.5021),
    "오니기리 고리짱 난바점": (34.6650, 135.5040),
    "라이트교자": (34.6657, 135.5062),
    "신지다이 오사카 난바점": (34.6651, 135.5027),
    "토리키조쿠 난바점": (34.6664, 135.5020),
    "맥도날드 난바난산도리점": (34.6648, 135.5031),
    "코메다커피점": (34.6675, 135.5011),
    "아마토 마에다 난바워크점": (34.6668, 135.5030),
    "리쿠로 오지상노 미세 난바 본점": (34.6659, 135.5014),
    "벤자이텐": (34.6676, 135.5018),
    # 도톤보리
    "모미지": (34.6681, 135.5059),
    "오코노미야키 미즈노": (34.6685, 135.5029),
    "타코야키 도라쿠 와나카 도톤보리점": (34.6687, 135.5033),
    "타코타코킹구 데마에텐": (34.6703, 135.5042),
    "타코야키 도톤보리 쿠쿠루": (34.6688, 135.5027),
    "타코야키 주하치반 도톤보리점": (34.6689, 135.5036),
    "원조 쿠시카츠 다루마 도톤보리점": (34.6688, 135.5024),
    "규슈라멘 키오": (34.6689, 135.5021),
    "이치란 라멘 도톤보리점 별관": (34.6691, 135.5030),
    "킨류 라멘": (34.6687, 135.5031),
    "도톤보리 이마이 본점": (34.6684, 135.5026),
    "츠루톤탄 소에몬초점": (34.6696, 135.5056),
    "사가규 요시야": (34.6701, 135.5049),
    "하리주 그릴 도톤보리 본점": (34.6683, 135.5010),
    "도톤보리 지헤이": (34.6686, 135.5018),
    "멜론 브레드": (34.6689, 135.5038),
    "호시노커피 도톤보리점": (34.6692, 135.5016),
    # 신사이바시 · 아메리카무라 · 호리에
    "야키니쿠 후지모토 신사이바시점": (34.6725, 135.5032),
    "아메무라 샤인쇼쿠도": (34.6716, 135.4986),
    "키타무라": (34.6719, 135.5028),
    "카도야 쇼쿠도 총본점": (34.6754, 135.4898),
    "카무쿠라 라멘 신사이바시점": (34.6736, 135.5014),
    "오키나": (34.6728, 135.5038),
    "타코야 도톤보리 쿠쿠루 다이마루 신사이바시점": (34.6732, 135.5011),
    "쿠시카츠 이자카야 후타": (34.6711, 135.4995),
    "우사미테이 마츠바야": (34.6776, 135.5023),
    "카스 우동 우노타케": (34.6715, 135.4999),
    "야키니쿠 호르몬 류노스 신사이바시 미츠데라점": (34.6717, 135.5003),
    "홋쿄쿠세이 신사이바시 본점": (34.6710, 135.4985),
    "메이지켄": (34.6731, 135.5015),
    "이쿠라 신사이바시점": (34.6714, 135.4991),
    "카페 & 레스토랑 피리어드": (34.6756, 135.5027),
    "신사이바시 파르코 지하 네온식당가": (34.6737, 135.5008),
    "하브스 (HARBS) 신사이바시 파르코점": (34.6737, 135.5009),
    "리쿠로 오지상 다이마루 신사이바시점": (34.6733, 135.5012),
    "브레드 에스프레소 앤 사카이스지 클럽": (34.6768, 135.5060),
    "메이즈 카페 테라스": (34.6718, 135.4945),
    "후준 카페 아르테미스": (34.6708, 135.5044),
    # 구로몬 · 기즈시장
    "우오토요": (34.6656, 135.5065),
    "니쿠야 코베야": (34.6652, 135.5066),
    "야소지마": (34.6654, 135.5067),
    "구로몬시장 과일·멜론 노점": (34.6650, 135.5064),
    "커피 스몰": (34.6648, 135.5069),
    "구로몬시장 해산물·복어·노점 전반": (34.6653, 135.5065),
    "오사카 기즈 도매시장": (34.6558, 135.4981),
    # 우메다
    "하나다코": (34.7037, 135.4995),
    "사루쇼쿠도 우메다": (34.7023, 135.4947),
    "키타스시 혼텐": (34.7010, 135.5015),
    "스키야키 샤브샤브 츠카다 KITTE 오사카점": (34.7012, 135.4948),
    "이즈모 루쿠아": (34.7031, 135.4959),
    "오코노미야키 유카리 소네자키 본점": (34.7003, 135.5008),
    "야키니쿠 고리짱 우메다 본점": (34.7036, 135.5023),
    "야키니쿠 리키마루 우메다 오하츠텐진점": (34.7006, 135.5005),
    "상등카레 본점": (34.6962, 135.4904),
    "리키마루 로바타야키 이사리비": (34.7051, 135.4983),
    "이시몬 03": (34.6997, 135.4969),
    "스미야키 토 카마메시 겐짱": (34.7026, 135.5030),
    "도야마 쇼쿠도 본점": (34.7038, 135.5035),
    "그르니에": (34.7027, 135.4997),
    "잇신도": (34.7025, 135.4989),
    "블루보틀 커피 우메다차야마치 카페": (34.7064, 135.4994),
    "아마데오": (34.7016, 135.5018),
    "카페 스카이 40": (34.7053, 135.4897),
    "피콕 앨리": (34.7042, 135.4932),
    "스타벅스 츠타야": (34.7060, 135.5001),
    "미뇽": (34.7045, 135.4985),
    "데일리 야마자키 우메다점": (34.7030, 135.5024),
    "우메다 주요 푸드홀·식당가": (34.7040, 135.4945),
    # 나카자키초
    "오니기리 고리짱 나카자키초 본점": (34.7069, 135.5045),
    "살롱 드 아만토": (34.7074, 135.5042),
    "카야 카페": (34.7079, 135.5050),
    "쿠쿠 아망드": (34.7068, 135.5038),
    "시마코 카페": (34.7072, 135.5055),
    "스시 나카미세": (34.7062, 135.5036),
    "라이프 마트": (34.7055, 135.5052),
    # 혼마치 · 나카노시마 · 기타하마
    "사루쇼쿠도 혼마치 본점": (34.6845, 135.5008),
    "오사카 로바타 스미야 와다치": (34.6831, 135.4991),
    "하마다야": (34.6833, 135.5094),
    "센야 오코노미야키": (34.6852, 135.5015),
    "브루클린 로스팅 컴퍼니 기타하마점": (34.6914, 135.5076),
    "아싯도라시누": (34.6897, 135.5152),
    "팡듀스": (34.6858, 135.5012),
    "엠뱅크먼트 커피": (34.6912, 135.5082),
    "기타하마 레트로": (34.6913, 135.5080),
    "기타하마 강변 카페거리": (34.6915, 135.5072),
    # 텐마 · 텐진바시 · 가라호리
    "하시바케 니쿠사라": (34.7051, 135.5122),
    "히로코 타코야키": (34.7053, 135.5120),
    "텐진바시스지 상점가": (34.7060, 135.5112),
    "가라호리 상점가": (34.6746, 135.5174),
    # 오사카성
    "겟토": (34.6824, 135.5162),
    "블랑제리고트": (34.6829, 135.5166),
    "블루버즈 루프탑 테라스": (34.6868, 135.5270),
    # 신세카이 · 텐노지
    "오유키": (34.6512, 135.5065),
    "쿠시야키야타이 츠루하시오토코구시": (34.6531, 135.5051),
    "아마카라테": (34.6518, 135.5058),
    "카스우동 에비스야": (34.6520, 135.5060),
    "원조 쿠시카츠 다루마 (신세카이)": (34.6521, 135.5061),
    "야에카츠": (34.6507, 135.5067),
    "다이코 스시": (34.6505, 135.5068),
    "아지쿠라야 오코노미야끼": (34.6645, 135.5305),
    "니시나리·신이마미야 일대 노포 우동집": (34.6498, 135.5015),
    "텐시바": (34.6509, 135.5115),
    # 신오사카
    "시오겐스이": (34.7259, 135.4979),
    "진루이미나멘루이": (34.7266, 135.4998),
    # 베이 에리어
    "USJ 해피니스 카페": (34.6652, 135.4316),
    "USJ 해리포터 존 버터맥주": (34.6672, 135.4312),
    "USJ 동키콩 컨트리": (34.6669, 135.4335),
    "USJ 헬로키티 코너 카페": (34.6657, 135.4328),
    "USJ 할로윈 핫도그 트럭": (34.6650, 135.4320),
    "유니버설 시티워크": (34.6678, 135.4375),
    "나니와 쿠이신보 요코초": (34.6561, 135.4307),
    # 간사이 공항
    "551 호라이 간사이 공항점": (34.4342, 135.2442),
    "간사이 공항 편의점": (34.4350, 135.2435),
    "간사이 공항 제2터미널 면세": (34.4425, 135.2268),
    # 교토
    "교토 기온 돈카츠 와다후쿠": (35.0028, 135.7755),
    "스테이크 오츠카": (35.0168, 135.6762),
    "아라비카 교토 아라시야마점": (35.0138, 135.6752),
    "혼케 니시오 야츠하시": (34.9963, 135.7819),
    "기요미즈데라 상점가": (34.9960, 135.7825),
    "청수사 거리 미타라시 당고집": (34.9966, 135.7814),
    # 나라
    "카페 모카론": (34.6828, 135.8290),
    "만쇼도": (34.6836, 135.8286),
    "나카타니도": (34.6824, 135.8295),
    "카마이키 우동 본점": (34.6831, 135.8285),
    "오샤베리나 카메": (34.6815, 135.8298),
    "스타벅스 나라 사루사와이케": (34.6819, 135.8305),
    # 고베
    "스테이크랜드 고베관": (34.6938, 135.1920),
    # 숙소
    "브래킷츠 호텔 오사카 혼마치": (34.6828, 135.4988),
    "그램퍼스 inn 오사카": (34.6626, 135.5008),
    "레드 루프 인 & 스위트 오사카 난바 닛폰바시": (34.6637, 135.5054),
    "에스리드 호텔 난바 이스트 아넥스": (34.6642, 135.5082),
    "일쿠오레 난바 호텔": (34.6630, 135.5002),
    "웰리나 호텔 신사이바시 나고미": (34.6695, 135.5064),
    "더 원파이브 오사카 남바 도톤보리": (34.6699, 135.5052),
    "에스리드 호텔 난바 사우스 II": (34.6540, 135.5048),
    "우메다 홀릭 호텔": (34.7024, 135.5040),
    # 즐길거리 주요 랜드마크
    "도톤보리 거리 & 글리코상": (34.6690, 135.5013),
    "톤보리 리버크루즈": (34.6691, 135.5029),
    "돈키호테 도톤보리점": (34.6693, 135.5026),
    "호젠지 & 호젠지 요코초": (34.6680, 135.5026),
    "마츠모토키요시 도톤보리": (34.6686, 135.5037),
    "도톤보리 뮤지엄 나미키자": (34.6688, 135.5048),
    "센니치마에 상점가": (34.6660, 135.5028),
    "소우에몬초": (34.6701, 135.5035),
    "난바시티": (34.6635, 135.5018),
    "난바 파크스": (34.6617, 135.5018),
    "다카시마야 백화점": (34.6643, 135.5013),
    "난바 야사카 신사": (34.6613, 135.4967),
    "센니치마에 도구야스지 상점가": (34.6644, 135.5037),
    "다이소 난바점": (34.6665, 135.5019),
    "라운드원": (34.6663, 135.5026),
    "신사이바시스지 상점가": (34.6730, 135.5013),
    "신사이바시 파르코": (34.6737, 135.5008),
    "스트리트 패션 매장": (34.6725, 135.4988),
    "아메리카무라": (34.6718, 135.4983),
    "다이소 신사이바시스지점": (34.6722, 135.5014),
    "구로몬 시장": (34.6653, 135.5065),
    "덴덴타운": (34.6596, 135.5060),
    "우메다 스카이빌딩 공중정원 전망대": (34.7053, 135.4897),
    "무료 전망대 3곳": (34.7031, 135.4953),
    "헵파이브": (34.7024, 135.5004),
    "우메다 신상 핫플": (34.7042, 135.4940),
    "우메다 대형 백화점": (34.7025, 135.4970),
    "우메다 겨울 크리스마스 일루미네이션": (34.7036, 135.4948),
    "나카자키초 감성·빈티지 골목": (34.7073, 135.5046),
    "오사카 시립 주택 박물관": (34.7107, 135.5117),
    "오사카 텐만구": (34.6960, 135.5125),
    "나카노시마 공원": (34.6932, 135.5048),
    "어린이 책의 숲 나카노시마": (34.6934, 135.5056),
    "국립국제미술관": (34.6915, 135.4926),
    "나카노시마 미술관": (34.6918, 135.4918),
    "아프레 리커": (34.6838, 135.5128),
    "오사카성 공원 & 천수각": (34.6873, 135.5262),
    "오사카 역사 박물관": (34.6822, 135.5205),
    "신세카이 & 잔잔요코초": (34.6515, 135.5063),
    "츠텐카쿠 전망대": (34.6525, 135.5063),
    "아베노 하루카스 300 전망대": (34.6463, 135.5133),
    "텐노지 공원": (34.6509, 135.5105),
    "텐노지 MIO 백화점": (34.6470, 135.5135),
    "시텐노지": (34.6539, 135.5164),
    "남부 외곽 스팟": (34.6119, 135.5186),
    "유니버설 스튜디오 재팬": (34.6654, 135.4323),
    "가이유칸": (34.6545, 135.4290),
    "덴포잔 대관람차": (34.6563, 135.4310),
    "레고랜드 디스커버리 센터": (34.6560, 135.4304),
    "사키시마 코스모 타워": (34.6380, 135.4148),
    "교토": (34.9949, 135.7850),
    "나라": (34.6851, 135.8430),
    "고베": (34.6826, 135.1866),
}

AREA_CENTERS = {
    "난바": (34.6655, 135.5025),
    "도톤보리": (34.6689, 135.5028),
    "신사이바시": (34.6730, 135.5008),
    "구로몬시장 · 기즈시장": (34.6653, 135.5065),
    "우메다": (34.7028, 135.4978),
    "나카자키초": (34.7073, 135.5046),
    "혼마치 · 나카노시마 · 기타하마": (34.6860, 135.5045),
    "텐마 · 텐진바시 · 가라호리": (34.7055, 135.5118),
    "오사카성": (34.6865, 135.5240),
    "신세카이 · 텐노지": (34.6515, 135.5085),
    "신오사카": (34.7265, 135.4995),
    "베이 에리어 (USJ · 덴포잔)": (34.6620, 135.4315),
    "간사이 공항": (34.4347, 135.2440),
    "교토": (35.0037, 135.7785),
    "나라": (34.6838, 135.8330),
    "고베": (34.6915, 135.1920),
    "오사카 전역": (34.6780, 135.5020),
}


def normalize_area(raw_h3: str) -> str:
    h = raw_h3.strip()
    if h.startswith("난바"):
        return "난바"
    if h.startswith("도톤보리"):
        return "도톤보리"
    if h.startswith("신사이바시"):
        return "신사이바시"
    if "구로몬" in h or "닛폰바시" in h:
        return "구로몬시장 · 기즈시장" if "기즈" in h else "난바"
    if h.startswith("우메다"):
        return "우메다"
    if h.startswith("나카자키초"):
        return "나카자키초"
    if "혼마치" in h or "나카노시마" in h or "기타하마" in h:
        return "혼마치 · 나카노시마 · 기타하마"
    if "오사카성" in h:
        return "오사카성"
    if "텐마" in h or "텐진바시" in h or "가라호리" in h:
        return "텐마 · 텐진바시 · 가라호리"
    if "신세카이" in h or "텐노지" in h or "아베노" in h or "남부" in h:
        return "신세카이 · 텐노지"
    if "신오사카" in h:
        return "신오사카"
    if "베이" in h or "USJ" in h:
        return "베이 에리어 (USJ · 덴포잔)"
    if "간사이 공항" in h:
        return "간사이 공항"
    if "교토" in h and "나라" in h:
        return "교토"
    if "교토" in h:
        return "교토"
    if "나라" in h:
        return "나라"
    if "고베" in h:
        return "고베"
    return "오사카 전역"


def get_place_emoji(cat: str, raw_type: str, name: str = "") -> str:
    """음식/숙소/즐길거리 유형별 대표 이모지 반환"""
    if cat == "stay":
        return "🏨"
    if cat == "activity":
        t = f"{raw_type} {name}"
        if any(k in t for k in ["USJ", "유니버설", "테마파크", "관람차", "액티비티", "게임"]):
            return "🎡"
        if any(k in t for k in ["쇼핑", "백화점", "시장", "드럭", "돈키호테", "다이소", "파르코", "상점가", "기념품", "주방", "패션", "피규어"]):
            return "🛍️"
        if any(k in t for k in ["전망대", "타워", "야경", "일루미네이션"]):
            return "🌃"
        if any(k in t for k in ["유람선", "크루즈"]):
            return "🚢"
        if any(k in t for k in ["신사", "사찰", "성 ", "오사카성", "박물관", "미술관", "주택"]):
            return "🏯"
        if any(k in t for k in ["수족관", "가이유칸", "공원", "사슴"]):
            return "🌿"
        return "📍"

    t = f"{raw_type} {name}".lower()
    if any(k in t for k in ["타코야끼", "타코야키", "아카시야키"]):
        return "🐙"
    if any(k in t for k in ["오코노미야끼", "야키소바", "철판요리", "몬자"]):
        return "🥘"
    if any(k in t for k in ["라멘", "츠케멘", "돈코츠", "파이탄", "지로계"]):
        return "🍜"
    if any(k in t for k in ["우동", "소바"]):
        return "🍲"
    if any(k in t for k in ["스시", "초밥", "오마카세", "카이센동", "수산"]):
        return "🍣"
    if any(k in t for k in ["복어", "뎃치리"]):
        return "🐡"
    if any(k in t for k in ["생선구이"]):
        return "🐟"
    if any(k in t for k in ["스키야키", "샤브샤브"]):
        return "🫕"
    if any(k in t for k in ["야키니쿠", "스테이크", "우설", "고베규", "규카츠", "정육점"]):
        return "🥩"
    if any(k in t for k in ["돈카츠", "돈테키", "비후카츠"]):
        return "🍖"
    if any(k in t for k in ["텐동", "텐푸라", "튀김"]):
        return "🍤"
    if any(k in t for k in ["장어덮밥", "가정식", "정식", "도시락"]):
        return "🍱"
    if any(k in t for k in ["카레", "오므라이스"]):
        return "🍛"
    if any(k in t for k in ["쿠시카츠", "야키토리", "꼬치", "오뎅", "도테야키"]):
        return "🍢"
    if any(k in t for k in ["교자", "만두", "딤섬", "쇼롱포"]):
        return "🥟"
    if any(k in t for k in ["오니기리", "주먹밥"]):
        return "🍙"
    if any(k in t for k in ["버거", "패스트푸드", "핫도그"]):
        return "🍔"
    if any(k in t for k in ["이자카야", "로바타", "선술집", "술집", "맥주", "하이볼"]):
        return "🍺"
    if any(k in t for k in ["도넛"]):
        return "🍩"
    if any(k in t for k in ["베이커리", "빵", "소금빵", "크루아상"]):
        return "🥐"
    if any(k in t for k in ["당고", "화과자", "모찌", "다이후쿠", "떡", "야츠하시"]):
        return "🍡"
    if any(k in t for k in ["치즈케이크", "케이크", "파르페", "파티스리", "디저트", "아이스크림", "푸딩"]):
        return "🍰"
    if any(k in t for k in ["카페", "킷사텐", "로스터리", "티룸", "브런치", "라운지", "스타벅스", "커피"]):
        return "☕"
    if any(k in t for k in ["편의점", "마트", "로손", "세븐일레븐", "패밀리마트"]):
        return "🏪"
    if any(k in t for k in ["음료", "말차", "공차"]):
        return "🧋"
    if any(k in t for k in ["양식", "함바그", "파스타"]):
        return "🍽️"
    return "🍴"


def make_id(cat: str, area: str, name: str, idx: int) -> str:
    slug = hashlib.md5(f"{cat}|{area}|{name}".encode("utf-8")).hexdigest()[:8]
    return f"{cat}_{slug}_{idx}"


def estimate_yen(text: str, cat: str) -> int:
    # 가격 텍스트에서 대표적인 엔화 숫자를 추정
    if cat == "stay":
        m_won_exact = re.search(r"1박\s*([0-9,]+)\s*원", text)
        if m_won_exact:
            return int(int(m_won_exact.group(1).replace(",", "")) / 8.28)
        m_won_man = re.search(r"1박\s*(?:약\s*)?([0-9,.]+)\s*만", text)
        if m_won_man:
            return int(float(m_won_man.group(1).replace(",", "")) * 10000 / 8.28)
        return 9000
    m_half = re.search(r"반값\s*([0-9,]+)\s*엔", text)
    if m_half:
        return int(m_half.group(1).replace(",", ""))
    if "주유패스" in text and "무료" in text and cat == "activity":
        return 0
    m_yen = re.search(r"[¥￥]\s*([0-9,]+)", text)
    if m_yen:
        return int(m_yen.group(1).replace(",", ""))
    m_en = re.search(r"([0-9,]+)\s*엔", text)
    if m_en:
        val = int(m_en.group(1).replace(",", ""))
        if val >= 100:
            return val
    if cat == "food":
        return 1500
    return 0


def find_coords(name: str, area: str, gmaps_urls: list, resolved: dict, idx: int):
    # 1) 구글맵 단축 링크에서 추출된 정확한 위경도 우선
    for u in gmaps_urls:
        info = resolved.get(u)
        if info and info.get("lat") and info.get("lng"):
            return (round(info["lat"], 6), round(info["lng"], 6), True)
    # 2) 검증 좌표 사전 부분 일치 검색
    clean_name = name.replace("★", "").strip()
    for k, (lat, lng) in KNOWN_COORDS.items():
        if k in clean_name or clean_name in k:
            return (lat, lng, True)
    # 3) 지역 중심 좌표 + 미세 나선 분산 (핀 겹침 방지)
    base_lat, base_lng = AREA_CENTERS.get(area, (34.6780, 135.5020))
    angle = (idx * 137.5) * math.pi / 180.0
    radius = 0.0012 + (idx % 6) * 0.00045
    return (round(base_lat + math.sin(angle) * radius, 6), round(base_lng + math.cos(angle) * radius, 6), False)


def parse_videos(md_text: str):
    videos = []
    sec = re.search(r"## 0\. 분석 대상 유튜브 영상 12편 목록.*?\n(.*?)\n---", md_text, re.S)
    if not sec:
        return videos
    for line in sec.group(1).splitlines():
        if line.startswith("| **[V"):
            parts = [c.strip() for c in line.strip("|").split("|")]
            if len(parts) >= 6:
                code = re.sub(r"[\*\[\]]", "", parts[0])
                videos.append({
                    "code": code,
                    "channel": parts[1],
                    "title": parts[2].replace("\\|", "|"),
                    "uploadDate": parts[3],
                    "duration": parts[4],
                    "url": parts[5],
                    "reportFile": f"docs/reports/video_{code[1:]}_*.md"
                })
    # 실제 reports 파일명 매칭
    rep_dir = ROOT / "docs" / "reports"
    if rep_dir.exists():
        files = list(rep_dir.glob("video_*.md"))
        for v in videos:
            num = v["code"][1:]
            matched = [f.name for f in files if f.name.startswith(f"video_{num}_")]
            if matched:
                v["reportFile"] = f"docs/reports/{matched[0]}"
    return videos


def parse_section_places(section_text: str, category: str, resolved: dict):
    places = []
    current_h3 = "오사카 전역"
    current_h4 = ""
    lines = section_text.splitlines()
    i = 0
    cat_label_map = {"food": "맛집", "stay": "숙소", "activity": "즐길거리"}

    while i < len(lines):
        line = lines[i]
        if line.startswith("### "):
            current_h3 = line[4:].strip()
            current_h4 = ""
            # 가이드성 하위 섹션은 places에서 제외 (별도 guides에 수록)
            if "권역별 숙소 선정 가이드" in current_h3 or "핵심 관광·교통 패스 비교" in current_h3:
                # 다음 ### 또는 끝까지 스킵
                i += 1
                while i < len(lines) and not lines[i].startswith("### "):
                    i += 1
                continue
            i += 1
            continue
        if line.startswith("#### "):
            current_h4 = line[5:].strip()
            i += 1
            continue

        if line.startswith("- **"):
            # 하나의 장소 엔트리 블록 수집
            block_lines = [line]
            i += 1
            while i < len(lines):
                nxt = lines[i]
                if nxt.startswith("- **") or nxt.startswith("### ") or nxt.startswith("#### ") or nxt.startswith("## ") or nxt.strip() == "---":
                    break
                if nxt.strip():
                    block_lines.append(nxt)
                i += 1

            head = block_lines[0]
            # 참고 묶음 행은 분리 처리 또는 참고 타입으로 수록
            if head.startswith("- **[화면 포착]") or head.startswith("- **[참고"):
                m_ref = re.match(r"^- \*\*(.+?)\*\*\s*:?\s*(.*)$", head)
                if m_ref:
                    ref_name = m_ref.group(1).strip()
                    ref_body = re.sub(r"`\[V[^\]]+\]`", "", re.sub(r"\*\*", "", m_ref.group(2))).strip(" :")
                    sub_bullets = [re.sub(r"\*\*", "", b.strip().lstrip("-• ").strip()) for b in block_lines[1:]]
                    full_text = ref_body + " " + " ".join(sub_bullets)
                    area = normalize_area(current_h3)
                    vids = sorted(set(re.findall(r"V\d{2}", full_text)))
                    lat, lng, exact = find_coords(ref_name, area, [], resolved, len(places))
                    places.append({
                        "id": make_id(category, area, ref_name, len(places)),
                        "category": category,
                        "categoryLabel": cat_label_map[category],
                        "area": area,
                        "subArea": current_h3,
                        "name": ref_name,
                        "originalName": "",
                        "type": "참고·화면포착",
                        "emoji": "📌",
                        "menus": [ref_body[:90]] if ref_body else ["화면 등장 참고 매장"],
                        "tier": "ref",
                        "tierLabel": "참고·화면포착",
                        "isStarred": False,
                        "priceText": "영상 참고",
                        "estimatedYen": 0,
                        "hours": "",
                        "payment": "",
                        "reservation": "",
                        "tags": ["참고"],
                        "videos": vids,
                        "details": [ref_body] + sub_bullets if ref_body else sub_bullets,
                        "lat": lat,
                        "lng": lng,
                        "coordExact": exact,
                        "googleMapsUrl": f"https://www.google.com/maps/search/?api=1&query={re.sub(r'[^가-힣A-Za-z0-9 ]', '', area + ' 오사카').strip().replace(' ', '+')}"
                    })
                continue

            # 일반 항목 파싱: 첫 **이름** 경계를 절대 넘지 않도록 [^*]+ 사용
            m_std = re.match(r"^- \*\*([^*]+)\*\*\(([^)]+)\)\s*:\s*(.*)$", head)
            m_no_colon = re.match(r"^- \*\*([^*]+)\*\*\(([^)]+)\)\s*(.*)$", head)
            m_plain = re.match(r"^- \*\*([^*]+)\*\*\s*(?:`\[[^\]]+\]`\s*)?:\s*(.*)$", head)
            m_bare = re.match(r"^- \*\*([^*]+)\*\*\s*(.*)$", head)

            if m_std:
                raw_name, raw_type, rec_part = m_std.group(1), m_std.group(2), m_std.group(3)
            elif m_no_colon:
                raw_name, raw_type, rec_part = m_no_colon.group(1), m_no_colon.group(2), m_no_colon.group(3)
            elif m_plain:
                raw_name, raw_type, rec_part = m_plain.group(1), (current_h4 or cat_label_map[category]), m_plain.group(2)
            elif m_bare:
                raw_name, raw_type, rec_part = m_bare.group(1), (current_h4 or cat_label_map[category]), m_bare.group(2)
            else:
                continue

            is_starred = "★" in raw_name
            name = raw_name.replace("★", "").strip()
            sub_lines = [b.strip().lstrip("-• ").strip() for b in block_lines[1:]]
            full_text = head + "\n" + "\n".join(sub_lines)

            # 특수 구역 보정 (교토/나라/고베가 즐길거리 하위에 함께 있을 때)
            area = normalize_area(current_h3)
            if name in ("교토", "나라", "고베"):
                area = name

            # 원명 추출
            orig_name = ""
            m_orig = re.search(r"원명:\s*`([^`]+)`", full_text)
            if m_orig:
                orig_name = m_orig.group(1).strip()

            # 구글맵 링크 추출
            gmaps_urls = re.findall(r"https://maps\.app\.goo\.gl/[A-Za-z0-9]+", full_text)
            if gmaps_urls:
                gmaps_url = gmaps_urls[0]
            else:
                query_target = orig_name if orig_name else name
                city_hint = "Kyoto" if area == "교토" else "Nara" if area == "나라" else "Kobe" if area == "고베" else "Osaka"
                gmaps_url = f"https://www.google.com/maps/search/?api=1&query={re.sub(r'\s+', '+', (query_target + ' ' + city_hint).strip())}"

            # 출처 영상 코드 추출
            vids = sorted(set(re.findall(r"V\d{2}", full_text)))

            # 추천메뉴 정리 (기울임 주석·마크다운 볼드·출처코드·단독 구두점 제거)
            note_in_rec = ""
            m_italic = re.search(r"\*\(([^)]+)\)\*", rec_part)
            if m_italic:
                note_in_rec = m_italic.group(1).strip()
                rec_clean = re.sub(r"\*\([^)]+\)\*", "", rec_part).strip()
            else:
                rec_clean = rec_part.strip()
            rec_clean = re.sub(r"`\[V[^\]]+\]`", "", rec_clean)
            rec_clean = re.sub(r"\s*/\s*원명:\s*`[^`]+`", "", rec_clean)
            rec_clean = rec_clean.replace("`", "")
            rec_clean = re.sub(r"\*\*", "", rec_clean).strip(" —·:.")
            if rec_clean:
                menus = [x.strip(" .:") for x in re.split(r",\s*(?![^()]*\))", rec_clean) if x.strip(" .:")]
            elif sub_lines:
                menus = [
                    re.sub(r"\s*/\s*원명:\s*`[^`]+`", "", re.sub(r"`\[V[^\]]+\]`", "", re.sub(r"\*\*", "", sl)))
                    .replace("`", "").strip(" .:")
                    for sl in sub_lines[:2]
                ]
            else:
                menus = [raw_type.strip()]
            menus = [m for m in menus if m] or [raw_type.strip()]

            # 가격 / 영업시간 / 결제 / 예약 텍스트 추출
            price_text = ""
            hours_text = ""
            payment_text = ""
            reservation_text = ""
            for sl in sub_lines:
                clean_sl = re.sub(r"\*\*", "", sl)
                if clean_sl.startswith(("가격", "정가")):
                    price_text = clean_sl.split(":", 1)[-1].strip()[:85]
                if "영업" in clean_sl and not hours_text:
                    m_hr = re.search(r"(\d{1,2}:\d{2}\s*~\s*\d{1,2}:\d{2}[^·,\n]*|매일[^·,\n]*24시간[^·,\n]*|연중무휴)", clean_sl)
                    if m_hr:
                        hours_text = m_hr.group(1).strip()[:50]
            if not price_text:
                m_p = re.search(r"(1박\s*[0-9,.~만천원]+|정가\s*[0-9,]+엔|[¥￥][0-9,~]+|[0-9,]+엔(?:\s*\([^)]+\))?)", full_text)
                if m_p:
                    price_text = m_p.group(1).strip()

            # 태그 및 평가 등급 자동 추출
            tags = []
            if is_starred or len(vids) >= 3:
                tags.append("강추")
            if "현금 전용" in full_text or "Cash Only" in full_text or "현금만 가능" in full_text or "현금 권장" in full_text:
                tags.append("현금전용")
                payment_text = "현금 전용" if "권장" not in full_text else "현금 권장"
            elif "카드 불가" in full_text:
                tags.append("현금전용")
                payment_text = "카드 불가(현금·QR)"
            elif "카드" in full_text or "PayPay" in full_text:
                payment_text = "카드·현금"

            if any(k in full_text for k in ["예약 필수", "전화 예약", "인스타그램 DM 예약", "인스타 DM 예약", "핫페퍼", "테이블체크", "사전 예약", "선교환 필수", "선예약 필수"]):
                tags.append("예약필수")
                m_res = re.search(r"(전날까지 전화 예약|전화 예약 가능|인스타그램? DM 예약 가능|핫페퍼[^,\n)]*|테이블체크[^,\n)]*|구글맵? 사전? ?예약 가능|온라인 사전 예약|사전 예약 필수|오전[^,\n)]*교환 필수)", full_text)
                reservation_text = m_res.group(1) if m_res else "사전 예약/교환 권장"
            elif "예약 불가" in full_text:
                reservation_text = "예약 불가"

            if any(k in full_text for k in ["주유패스 무료", "주유패스로 무료", "주유패스 전부 무료", "주유패스 모두 무료", "주유패스 상설전 무료", "주유패스 15시", "주유패스는 15:00 이전", "주유패스 줄 안 서고 무료"]):
                tags.append("주유패스무료")
            if "조이패스 무료" in full_text or "조이패스로 무료" in full_text or "조이패스 17시" in full_text or "조이패스는 무료" in full_text:
                tags.append("조이패스무료")
            if any(k in full_text for k in ["혼밥", "혼술", "1인 화로", "1인 칸막이", "1인 인덕션", "혼자"]):
                tags.append("혼밥추천")
            if any(k in full_text for k in ["24시간", "심야", "02:00", "03:00", "05:00", "07:00까지", "익일 07:00"]):
                tags.append("심야영업")
            if any(k in full_text for k in ["웨이팅", "대기", "마감 입구 컷", "오픈런"]):
                tags.append("웨이팅주의")
            if "면세 불가" in full_text:
                tags.append("면세불가")
            elif "면세" in full_text or "텍스프리" in full_text:
                tags.append("면세가능")
            if "무상지원" in full_text or "제작 지원" in full_text:
                tags.append("협찬표기")

            # 등급 결정
            tier = "good"
            tier_label = f"{len(vids)}개 영상 수록" if len(vids) >= 2 else "추천"
            if name.startswith(("[화면", "[참고")) or "[참고]" in raw_type or "화면 포착" in raw_type or "기타 언급" in raw_type:
                tier = "ref"
                tier_label = "참고·화면포착"
                tags = ["참고"]
            elif "비추" in note_in_rec or "솔직 비추" in full_text or "최악 비추" in full_text or "난바점 비추" in note_in_rec:
                if is_starred or "극찬" in full_text or "강추" in full_text or "평가 갈림" in full_text or "호불호" in full_text:
                    tier = "mixed"
                    tier_label = "평가 갈림 · 메뉴 주의"
                    tags.append("평가갈림")
                else:
                    tier = "caution"
                    tier_label = "솔직 비추 · 주의"
                    tags.append("비추주의")
            elif "평가 갈림" in full_text or "호불호" in note_in_rec or "마감 입구 컷 주의" in note_in_rec:
                tier = "mixed"
                tier_label = "호불호 · 주의사항 확인"
                tags.append("평가갈림")
            elif is_starred or len(vids) >= 3:
                tier = "must"
                tier_label = f"★ {len(vids)}개 영상 검증" if len(vids) >= 2 else "★ 유튜버 강력 추천"

            lat, lng, exact = find_coords(name, area, gmaps_urls, resolved, len(places))
            est_yen = estimate_yen(full_text, category)

            # 마크다운 기호 깔끔히 정리한 상세 배열
            details_clean = []
            if note_in_rec:
                details_clean.append(f"핵심 참고: {note_in_rec}")
            for sl in sub_lines:
                # 구글맵 URL·마크다운 볼드·백틱 제거해 깔끔한 순수 텍스트로 정리
                txt = re.sub(r"\s*/\s*구글맵:\s*https?://\S+(?:,\s*https?://\S+)*", "", sl)
                txt = re.sub(r"[`\*]{1,2}", "", txt).strip()
                if txt:
                    details_clean.append(txt)

            places.append({
                "id": make_id(category, area, name, len(places)),
                "category": category,
                "categoryLabel": cat_label_map[category],
                "area": area,
                "subArea": current_h3,
                "name": name,
                "originalName": orig_name,
                "type": raw_type.strip(),
                "emoji": get_place_emoji(category, raw_type.strip(), name),
                "menus": menus,
                "tier": tier,
                "tierLabel": tier_label,
                "isStarred": is_starred,
                "priceText": price_text or ("무료/패스 확인" if category == "activity" else "영상 상세 참고"),
                "estimatedYen": est_yen,
                "hours": hours_text,
                "payment": payment_text,
                "reservation": reservation_text,
                "tags": sorted(set(tags)),
                "videos": vids,
                "details": details_clean,
                "lat": lat,
                "lng": lng,
                "coordExact": exact,
                "googleMapsUrl": gmaps_url
            })
        else:
            i += 1
    return places


def build_guides():
    """4번 섹션(최신 변경사항, 공항 이동, 지하철/환승, 주유패스 17곳, USJ, 쇼핑, 현금전용, 경비표) 구조화"""
    return {
        "latest2026Alerts": [
            {
                "title": "2026.11.1 개편 일본 사후면세(Tax Refund) & 3대 함정",
                "badge": "필독 · 면세",
                "severity": "danger",
                "sources": ["V01", "V08", "V10"],
                "points": [
                    "매장 즉시 면세 종료 → ① 세금 포함 전액 결제 → ② 영수증 QR 환급수단 등록 → ③ 출국 당일 공항 세관 키오스크 승인(3초 컷, 한국인 직원 상주) → ④ 환급.",
                    "간사이공항 세관 키오스크 위치: 제1터미널 4층(B카운터 맞은편 등 양쪽) / 제2터미널 1층.",
                    "함정 ①: 반드시 위탁 수하물 부치기 전에 면세품 전부 소지 상태로 세관 확인 필수.",
                    "함정 ②: 영수증 1장 중 과자 1봉지라도 현지에서 뜯어먹으면 영수증 전체 환급 무효 → 현지 섭취용과 면세품은 무조건 따로 결제!",
                    "함정 ③: 출국 수속 줄 대비 공항 여유 도착 + 매장별 환급 수수료 사전 확인."
                ]
            },
            {
                "title": "도톤보리 6대째 글리코 간판 철거 · 2027년 봄 새 간판 공개",
                "badge": "랜드마크",
                "severity": "warn",
                "sources": ["V01", "V08"],
                "points": [
                    "2026년 11월 30일 밤 소등 후 철거·가림막 공사 진행 중.",
                    "2027년 봄 7대째 새 글리코 간판 공개 예정 (봄 이전 방문 시 가림막 상태 참고)."
                ]
            },
            {
                "title": "HEP FIVE 대관람차 보수공사 운휴 & 연말연시 주요 휴무",
                "badge": "운영 일정",
                "severity": "warn",
                "sources": ["V04", "V08"],
                "points": [
                    "HEP FIVE 대관람차: 2025.10.14~2026.04 하순 보수 운휴 공지 포착 → 방문 전 운행 재개 여부 필수 확인.",
                    "연말연시 휴무: 오사카성 천수각(12/28~1/1), 고자부네(12/28~1/3), 난바파크스(12/31~1/1), 스테이크랜드 고베 런치(1/1~1/3).",
                    "연말연시 정상 운영: 우메다 공중정원, 톤보리 리버크루즈, 쓰텐카쿠 전망대."
                ]
            },
            {
                "title": "오사카·교토 숙박세 구간표 (체크인 시 현장 별도 징수)",
                "badge": "숙박세",
                "severity": "info",
                "sources": ["V08"],
                "points": [
                    "오사카부 (1인 1박): 5,000엔 미만 면제(0엔) / 5,000~15,000엔 미만 200엔 / 15,000~20,000엔 미만 400엔 / 20,000엔 이상 500엔.",
                    "교토시 (2026.03.01 인상): 1만 엔 숙소 기준 400엔(오사카의 2배) → 단기 여행은 오사카 연박 후 교토 당일치기 유리."
                ]
            }
        ],
        "airportTransport": [
            {"mode": "난카이 라피트 특급 (난바)", "time": "34~40분", "price": "창구 1,380~1,670엔 / 온라인 11,600~12,700원", "tip": "전 좌석 지정석, 클룩 QR 바로 탑승(V03). 배차 30분, 차내 구매 +300엔."},
            {"mode": "난카이 공항급행 (난바)", "time": "45~50분", "price": "970엔 (최저가)", "tip": "배차 짧음, 입석 가능. 1터미널 입국 직후 대기 없이 바로 탈 때 최고(V04·V08)."},
            {"mode": "JR 하루카 / 칸쿠 쾌속 (우메다·교토)", "time": "우메다 ~60분", "price": "하루카 ~15,000원 / 쾌속 ~10,000원", "tip": "우메다·신오사카·교토 직행 최적. 간사이 조이패스 포함 옵션 가능."},
            {"mode": "공항 리무진 버스", "time": "50~70분", "price": "난바 OCAT 1,300~1,400엔 / 도톤플라자·우메다 1,800엔", "tip": "제주·피치항공 2터미널 직승! 주의: 도톤플라자→공항 매표기는 현금 전용(1,800엔) & 만석 주의(15~20분 전 대기)."},
            {"mode": "프라이빗 픽업·샌딩 (vs 택시)", "time": "~50분", "price": "택시 30만원+(비추) / 픽업 합리적", "tip": "아이·부모님 동반, 신사이바시·혼마치 골목 숙소 직행 추천 (INNN 코드 ZOEY68ATUR, 제작지원 표기)."}
        ],
        "amazingPassTable": [
            {"area": "우메다", "name": "우메다 스카이빌딩 공중정원", "normal": "2,000엔", "benefit": "15시 이전 무료 / 이후 10% 할인", "note": "14시 전 도착 권장 (조이패스는 17시 이전 무료)"},
            {"area": "우메다", "name": "헵파이브 대관람차", "normal": "1,000엔", "benefit": "무료 탑승", "note": "보수공사 운행 재개 여부 확인"},
            {"area": "우메다", "name": "기누타니 코지 천공미술관", "normal": "유료", "benefit": "무료 입장", "note": "화요일 휴무, 스카이빌딩 웨스트동 27층"},
            {"area": "텐진바시", "name": "오사카 시립 주택 박물관", "normal": "600엔", "benefit": "상설전 무료", "note": "화요일 휴관, 기모노 체험 별도"},
            {"area": "나카노시마", "name": "국립국제미술관", "normal": "430엔", "benefit": "상설전 무료", "note": "월요일 휴관"},
            {"area": "오사카성", "name": "오사카 역사 박물관", "normal": "600엔", "benefit": "상설전 무료", "note": "화요일 휴무, 고층부 오사카성 뷰"},
            {"area": "오사카성", "name": "오사카성 천수각 · 고자부네 · 니시노마루", "normal": "1,200 + 1,800 + 200엔", "benefit": "모두 무료", "note": "고자부네 10시 첫 배 선예약 필수, 천수각 5층 위 계단"},
            {"area": "도톤보리", "name": "톤보리 리버크루즈 / 원더크루즈", "normal": "2,000엔", "benefit": "무료 탑승", "note": "리버크루즈 오전 교환 / 원더크루즈 온라인 사전 예약"},
            {"area": "텐노지", "name": "텐노지 동물원 · 시립미술관 · 게이타쿠엔 · 시텐노지", "normal": "800+500+300+300엔", "benefit": "모두 무료", "note": "시텐노지 매월 21·22일 누구나 무료 개방"},
            {"area": "신세카이", "name": "츠텐카쿠 (전망대 + 슬라이더 + 다이브앤워크)", "normal": "1,500+1,000+3,000엔", "benefit": "5,500엔 전부 무료!", "note": "현장 입장 시간 예약권 선교환 필수, 슬라이더 매진 주의"},
            {"area": "아베노", "name": "하루카스 300 전망대", "normal": "2,000~2,200엔", "benefit": "10% 할인만 (무료 X)", "note": "간사이 조이패스는 무료 입장 가능"},
            {"area": "베이 에리어", "name": "캡틴라인 · 덴포잔 관람차 · 산타마리아 데이", "normal": "1,700+900+1,800엔", "benefit": "모두 무료", "note": "산타마리아는 낮 데이 크루즈(45분) 한정"},
            {"area": "베이 에리어", "name": "레고랜드 디스커버리 센터", "normal": "3,300엔", "benefit": "무료 입장", "note": "만 15세 이하 어린이 동반 + 사전 예약 필수(성인 단독 불가)"}
        ],
        "usjGuide": {
            "topRides": [
                "1. 동키콩 크레이지 트롤리 (현시점 USJ 최고 인기! 익스프레스 조기 매진 주의)",
                "2. 해리포터 앤드 더 포비든 저니 (멀미약 사전 복용 + 싱글라이더 70분→20분 단축)",
                "3. 더 플라잉 다이너소어 (싱글라이더 적극 활용)",
                "4. 쥬라기 공원 더 라이드 (할로윈 야간 '더 라이드 나이트'는 일반 익스프레스 사용 불가 주의!)",
                "5. 죠스 (왼쪽 좌석이 연출 임팩트 최고)",
                "6. 마리오 카트: 쿠파의 도전장 (V11은 2시간 대기할 정도는 아님 솔직평)",
                "7. 요시 어드벤처 + 워터월드 공연"
            ],
            "tips": [
                "입장권(8,400~10,900엔 변동제)과 익스프레스 패스는 별개 — 익스프레스 사도 입장권 별도 구매 필수.",
                "슈퍼 닌텐도 월드: 확약권 포함 익스프레스 구매 또는 오픈런 직후 공식 앱 선착순 무료 e정리권 확보. 오후 4시 입장 시 낮+야경 둘 다 감상 개이득!",
                "가성비 공략: 트와일라잇(오후권 6,900엔, 15시~) + 싱글라이더 / 2027년 1~2월 1+1 특가(2장 97,000원대, 취소불가·확약권 없음).",
                "파크 식당: 1순위 쥬라기 디스커버리, 2순위 해피니스 카페(미니언즈 버거+음료 무제한) / 해리포터 쓰리 브룸스틱스 비추.",
                "해리포터 지팡이(6만원)·파워업 밴드(4만원)는 구매 대신 한국·현지 렌탈 대여 추천."
            ]
        },
        "shoppingAndMoney": [
            "난바CITY 3중 할인 공식: 텍스프리(10%) + 게스트 쿠폰(5천엔 300엔 / 1만엔 1,000엔 / 3만엔 3,000엔) + 카카오페이 할인 중복 가능!",
            "카카오페이(알리페이) 할인: GU 5천엔↑ 600엔 / 마츠모토키요시 5천엔↑ 600엔 / 파르코 1만엔↑ 1,200엔 / 돈키호테 1.5만엔↑ 2,000엔.",
            "돈키호테 공략: 혼잡한 도톤보리점 대신 3분 거리 '도톤보리 미도스지점' 또는 우메다 본점! 카톡 쿠폰(면세 10% + 1만엔 5% / 3만엔 7% 추가).",
            "몽벨 지점 비교: 우메다 루쿠아 6층점(매장 넓음·백팩 최다·면세 불가) vs 난바CITY점(면세 가능·재고 적음).",
            "세븐뱅크 ATM 트래블로그 출금: '신용카드' 누르면 실패 → 반드시 '당좌예금(Checking)' 선택!",
            "카드 결제 DCC 주의: 단말기에서 무조건 엔화(JPY) 선택 (원화 선택 시 3~8% 추가 수수료).",
            "신용카드 컨택리스(터치) 승차: 오사카 메트로 전 역 가능(O) / JR·게이한·교토 지하철 불가(X) → 이코카(ICOCA) 또는 애플페이 파스모 준비.",
            "일본 어깨빵(부츠카리온나/오토코) 주의(V12 실전 피해): 넓은 길에서도 체구 작은 여행객을 노려 부딪히므로 보행 주의.",
            "과식 소화제 '소루마쿠(386엔)' 강추(V06) / 신사이바시 다이소 셀프계산대 동전 와르르 털기(V09) / 난바역 B14 다이소 330엔 보냉백(V01·V10)."
        ],
        "budgetTable": [
            {"item": "왕복 항공권 (인천↔간사이)", "saving": "340,600원 (최저가)", "comfort": "388,200원 (대한항공)", "note": "인천-고베 노선 비교 시 추가 절약·입국 초고속"},
            {"item": "숙소 3박 (난바, 숙박세 포함)", "saving": "87,300원 (3성, 숙박세 0원)", "comfort": "175,790원 (4성, 숙박세 600엔)", "note": "2인 1실 기준 1인 비용"},
            {"item": "공항 왕복 (간사이↔난바)", "saving": "16,060원 (공항급행)", "comfort": "24,000원 (라피트 사전예매)", "note": "리무진버스 왕복 ~2.4~3만원"},
            {"item": "2일차 주유패스 + 기타 지하철", "saving": "33,120원", "comfort": "33,120원", "note": "주유패스 3,500엔 + 기타 500엔"},
            {"item": "3일차 근교 (교토 기준)", "saving": "17,300원", "comfort": "17,300원", "note": "나라 +2천원 / USJ +7~9만원(1+1 시 4.9만)"},
            {"item": "식비 (3.5일 기준)", "saving": "115,920원 (일 4,000엔)", "comfort": "231,840원 (일 8,000엔)", "note": "먹방 위주 시 상향 조정"},
            {"item": "1인 총합 (쇼핑 제외)", "saving": "약 61만 원", "comfort": "약 87만 원", "note": "2026.12 환율 100엔 = 828원 기준"}
        ]
    }


def build_presets(places):
    def find_id(keyword):
        for p in places:
            if keyword in p["name"]:
                return p["id"]
        return None

    def make_day(title, items):
        out = []
        for t, kw, memo in items:
            pid = find_id(kw)
            if pid:
                out.append({"placeId": pid, "time": t, "memo": memo, "done": False})
        return {"title": title, "items": out}

    return [
        {
            "id": "preset_3n4d_classic",
            "name": "오사카 3박 4일 검증 정석 코스 (또떠남·우미관 종합)",
            "desc": "첫 방문자 최적화: 도톤보리·신세카이 → 주유패스 1일 도장깨기 → 교토/USJ → 구로몬·기타하마·쇼핑",
            "days": [
                make_day("Day 1 · 난바·도톤보리·신사이바시 + 신세카이 야경", [
                    ("13:00", "그램퍼스 inn", "체크인 전 짐 보관 (난카이난바 3분)"),
                    ("14:00", "도톤보리 거리", "낮 도톤보리 산책 & 글리코상"),
                    ("15:30", "신사이바시스지 상점가", "신사이바시·아메리카무라·오렌지스트리트 쇼핑"),
                    ("18:30", "츠텐카쿠 전망대", "해질 무렵 신세카이 레트로 야경"),
                    ("19:30", "원조 쿠시카츠 다루마 (신세카이)", "쿠시카츠 + 도테야키 + 생맥주")
                ]),
                make_day("Day 2 · 오사카 주유패스 1일권 완벽 본전 코스", [
                    ("09:00", "오사카성 공원", "천수각(1,200엔) + 고자부네 10시 첫 배 선예약(1,800엔)"),
                    ("12:00", "사루쇼쿠도 우메다", "돈테키 정식 별점 5점 점심"),
                    ("14:00", "우메다 스카이빌딩 공중정원", "필수! 15시 이전 입장 시 주유패스 무료"),
                    ("15:30", "하나다코", "네기마요 6알 간식 (현금 전용, 포장 줄 빠름)"),
                    ("17:00", "톤보리 리버크루즈", "밝을 때 저녁 20시 승선권 미리 교환"),
                    ("18:00", "모미지", "돈페야끼 무조건 2개 + 모미지 오코노미야끼"),
                    ("20:00", "톤보리 리버크루즈", "야간 크루즈 탑승 & 글리코상 초근접 촬영")
                ]),
                make_day("Day 3 · 유니버설 스튜디오 재팬 (또는 교토·나라)", [
                    ("08:30", "유니버설 스튜디오 재팬", "동키콩·해리포터(싱글라이더)·16시 닌텐도 월드"),
                    ("12:30", "USJ 해피니스 카페", "미니언즈 버거 + 음료 무제한"),
                    ("20:30", "규슈라멘 키오", "악마적 치즈 고추 토마토 라멘 2단계 + 치즈밥 200엔")
                ]),
                make_day("Day 4 · 구로몬 조식 · 기타하마 감성카페 · 막판 쇼핑", [
                    ("09:30", "우오토요", "구로몬 시장 할머니 숯불 장어덮밥 (현금 전용)"),
                    ("11:30", "브루클린 로스팅 컴퍼니", "기타하마 강변 테라스 커피 & 휴식"),
                    ("13:30", "돈카츠 뉴 베이브 난바점", "인스타 DM 예약, 상등심·반반 인생 돈카츠"),
                    ("15:00", "난바시티", "3중 할인 쇼핑(면세+게스트쿠폰+카카오페이) 후 공항 4층 세관 승인")
                ])
            ]
        },
        {
            "id": "preset_foodie_max",
            "name": "오사카 찐미식 TOP 도장깨기 3일 (남만득·보리코·리온온 픽)",
            "desc": "웨이팅과 예약을 뚫고 검증된 1등 맛집들만 모은 미식 올인 코스",
            "days": [
                make_day("Day 1 · 혼마치·우메다 핵심 미식", [
                    ("09:00", "하마다야", "오픈런 모닝 슈크림 250엔 + 샤인머스켓 타르트"),
                    ("12:00", "키타스시 혼텐", "5번 오도로 필수! 사시스보다 맛있는 인생 초밥"),
                    ("15:00", "그르니에", "크렘브륄레 밀푀유 (한큐백화점→한큐맨즈 길목)"),
                    ("18:30", "야키니쿠 고리짱 우메다 본점", "핫페퍼 예약 필수, 팬텀 카르피 + 등심 + 김치모듬")
                ]),
                make_day("Day 2 · 타니마치·신사이바시·텐마 1등 코스", [
                    ("11:20", "겟토", "런치 한정 반숙 계란말이 정식 + 마파두부 정식 각 1,000엔(현금)"),
                    ("14:00", "하브스 (HARBS)", "밀크 크레이프 + 오렌지 주스 (아이스커피 비추)"),
                    ("16:30", "히로코 타코야키", "계란 반죽 타코야키 10알 300엔 (17시 마감, 현금)"),
                    ("17:30", "하시바케 니쿠사라", "전날 전화 예약 필수! 샤토브리앙 반값 2,178엔 (전체 1등!)")
                ]),
                make_day("Day 3 · 난바·도톤보리·신세카이 로컬 밤코스", [
                    ("11:30", "돈카츠 뉴 베이브 난바점", "재방문 1순위 돈카츠 + 9가지 소스"),
                    ("15:00", "멜론 브레드", "바닐라 아이스 멜론빵 (현금 전용)"),
                    ("18:00", "모미지", "돈페야끼 2개 + 시치미, 오코노미야끼"),
                    ("20:00", "쿠시야키야타이 츠루하시오토코구시", "노면전차 뷰 숯불 꼬치 + 얼음잔 생맥주")
                ])
            ]
        },
        {
            "id": "preset_nara_kyoto",
            "name": "오사카 근교 당일치기 2일 (교토 + 나라 알짜 동선)",
            "desc": "오사카 연박 상태에서 숙소 이동 없이 교토와 나라를 효율적으로 도는 코스",
            "days": [
                make_day("Day 1 · 교토 감성 & 돈카츠·야경 투어", [
                    ("09:00", "교토", "게이한 기온시조역 → 야사카·니넨/산넨자카 → 기요미즈데라"),
                    ("13:00", "교토 기온 돈카츠 와다후쿠", "안심카츠 2,200엔 + 곤부쇼유 날계란밥"),
                    ("15:00", "아라비카 교토 아라시야마점", "또는 은각사 → 철학의 길 30분 산책"),
                    ("17:30", "교토", "후시미 이나리 신사 해질녘 등불 & 중간 전망대 야경")
                ]),
                make_day("Day 2 · 나라 사슴공원 & 로컬 미식·도자기", [
                    ("10:00", "나라", "긴테쓰나라역(680엔 직통) → 오전 나라 공원 사슴 센베이(오후 2시 품절 전!)"),
                    ("12:00", "카페 모카론", "7품 주간 런치 정식 1,400엔 (정원 뷰)"),
                    ("14:00", "만쇼도", "미타라시 당고 150엔 + 나카타니도 쑥떡 200엔"),
                    ("16:30", "나카무라 상점 난카이 난바점", "난바 복귀 후 20시 전후 50% 반값 초밥 마감 세일!")
                ])
            ]
        }
    ]


def main():
    md_text = MD_PATH.read_text(encoding="utf-8")
    resolved = {}
    if RESOLVED_GMAPS_PATH.exists():
        resolved = json.loads(RESOLVED_GMAPS_PATH.read_text(encoding="utf-8"))

    videos = parse_videos(md_text)

    # 주요 대섹션 분할
    m1 = re.search(r"## 1\. 맛집\n(.*?)\n## 2\. 숙소\n", md_text, re.S)
    m2 = re.search(r"## 2\. 숙소\n(.*?)\n## 3\. 즐길거리\n", md_text, re.S)
    m3 = re.search(r"## 3\. 즐길거리\n(.*?)\n## 4\. 오사카 여행 실전 꿀팁", md_text, re.S)

    food_places = parse_section_places(m1.group(1), "food", resolved) if m1 else []
    stay_places = parse_section_places(m2.group(1), "stay", resolved) if m2 else []
    act_places = parse_section_places(m3.group(1), "activity", resolved) if m3 else []

    all_places = food_places + stay_places + act_places

    # 지역 순서 정렬용 메타
    area_order = list(AREA_CENTERS.keys())
    area_counts = {}
    for p in all_places:
        area_counts[p["area"]] = area_counts.get(p["area"], 0) + 1

    db = {
        "meta": {
            "version": "1.0.0",
            "updatedAt": datetime.now().strftime("%Y-%m-%d %H:%M"),
            "exchangeRate": 8.28,
            "videoCount": len(videos),
            "totalPlaces": len(all_places),
            "counts": {
                "food": len(food_places),
                "stay": len(stay_places),
                "activity": len(act_places)
            },
            "areaOrder": [a for a in area_order if area_counts.get(a, 0) > 0]
        },
        "videos": videos,
        "places": all_places,
        "guides": build_guides(),
        "presets": build_presets(all_places)
    }

    OUT_JSON.write_text(json.dumps(db, ensure_ascii=False, indent=2), encoding="utf-8")
    OUT_JS.write_text(
        "// 자동 생성 파일 — scripts/sync_data.py 실행 시 data/osaka_data.json과 동기화됩니다.\n"
        "window.OSAKA_APP_DATA = " + json.dumps(db, ensure_ascii=False) + ";\n",
        encoding="utf-8"
    )

    exact_cnt = sum(1 for p in all_places if p["coordExact"])
    print(f"[OK] Built osaka_data.json & osaka_data.js")
    print(f"     Videos: {len(videos)} | Total Places: {len(all_places)} (Food: {len(food_places)}, Stay: {len(stay_places)}, Activity: {len(act_places)})")
    print(f"     Exact Coordinates: {exact_cnt}/{len(all_places)}")
    print(f"     Areas: {db['meta']['areaOrder']}")


if __name__ == "__main__":
    main()
