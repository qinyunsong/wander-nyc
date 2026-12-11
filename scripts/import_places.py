"""
把上传的 Excel「地点总表」转换成网站读取的 public/data/places.json。

用法（在项目根目录）：
    python3 scripts/import_places.py 路径/Manhattan_216_Places.xlsx

原则：
- 原表 14 列全部保留（original 字段里一字不改）。
- 新增字段都注明来源（rule = 按原表文字规则推导；template = 模板生成，可人工改写）。
- 不生成经纬度、开放时间、照片或核验结果。定位信息一律留空，状态为 "none"（待处理）。
"""
import hashlib
import json
import re
import sys
from datetime import datetime
from pathlib import Path

import openpyxl

SHEET = "地点总表"
HEADER_ROW = 5
FIRST_ROW, LAST_ROW = 6, 221
EXPECTED = 216

COLS = ["地点ID", "片区（由南到北）", "地点名称", "类别", "具体位置 / 建议入口", "为什么值得去",
        "费用类型", "参访 / 入库条件", "开放、预约与现场提醒", "地图", "资料来源",
        "资料核验状态", "入口及路线", "整理日期"]

HYPERLINK_RE = re.compile(r'^=HYPERLINK\("([^"]+)"\s*,\s*"([^"]*)"\)$')


def link(v):
    if not isinstance(v, str):
        return None
    m = HYPERLINK_RE.match(v.strip())
    return m.group(1) if m else (v if v.startswith("http") else None)


def split_name(name):
    """把「炮台公园 The Battery」拆成中文名与英文原名；拆不出时英文名留空。"""
    pat = r"[A-Za-z0-9][A-Za-z0-9 '’&.,/()\-éèáàüöÉ:]*[A-Za-z0-9.)'’]"
    m = next((x for x in re.finditer(pat, name) if re.search(r"[A-Za-z]", x.group(0))), None)
    if not m:
        return name.strip(), None
    en = m.group(0).strip()
    if m.start() == 0:
        # 英文在前（如“Strand 书店”）：后面的中文只是描述词，不单独作为中文名，显示时用原名
        return None, en
    zh = (name[:m.start()] + name[m.end():]).strip()
    return zh or None, en


# ---------- 兴趣分类（按“类别”关键词；一个地点可属于多个分类） ----------
# 公园花园：公园、花园、草坪、森林/自然步道
PARK = ["公园", "花园", "草坪", "自然步道", "湿地", "动物园"]
# 河岸观景：河边、码头、湖景、观景台（类别关键词 + 名称中的码头/河/港）
WATER = ["滨水", "水景", "湖", "观景", "桥梁", "湿地"]
WATER_NAME = ["码头", "Pier", "河岸", "河景", "港", "Waterfront", "Seaport"]
# 建筑街巷：地标建筑、特色街区、历史小巷
ARCH = ["建筑", "街区", "街巷", "历史住宅", "历史场所", "广场", "地标", "公共空间", "街景"]
# 艺术文化：博物馆、展览、图书馆、音乐与戏剧
CULTURE = ["博物馆", "艺术", "文化", "表演", "音乐", "电影", "影视", "图书馆", "纪念", "展馆"]
# 市集小店：市集、独立书店、特色商店、美食老店
MARKET = ["市集", "特色店", "书店", "美食", "商业"]


def interests(category, name=""):
    out = []
    if any(k in category for k in PARK):
        out.append("park")
    if any(k in category for k in WATER) or any(k in name for k in WATER_NAME):
        out.append("waterfront")
    if any(k in category for k in ARCH):
        out.append("architecture")
    if any(k in category for k in CULTURE):
        out.append("culture")
    if any(k in category for k in MARKET):
        out.append("market")
    return out  # 空列表 = 只在“随缘”里出现


def cost_level(raw):
    if raw == "当前内部关闭":
        return "closed"
    if "免费" in raw:
        return "free"
    if "捐赠" in raw or "自选付费" in raw:
        return "donation"
    return "paid"


def operating(cond, cost, notes):
    if cond == "暂缓入库" or cost == "当前内部关闭":
        return "paused", notes
    if cond in ("条件候选", "季节候选", "按日期候选"):
        return "conditional", notes
    return "active", None


def needs_booking(cond, cost, notes):
    return cond == "预约体验" or "预约" in cost or ("预约" in notes and "无需预约" not in notes)


def has_hours(cond, notes):
    if cond in ("开放时段", "预约体验", "消费体验"):
        return True
    return bool(re.search(r"开放时间|营业|开门|闭馆|时段", notes))


# ---------- 揭晓前提示（模板，避免出现名称、地址、片区） ----------
HINTS = [
    (["湿地"], ["潮水决定了它今天的样子。", "这里的边界一天之内会变两次。"]),
    (["动物园"], ["有些居民不会说话，但很会看人。"]),
    (["高架"], ["今天的路会把你抬离街面一点点。"]),
    (["桥梁"], ["跨越是这次散步的关键词。", "终点和水、钢铁都有关系。"]),
    (["自然步道"], ["城市噪音会在某一刻突然变小。", "准备好走一段不像曼哈顿的路。"]),
    (["湖", "水景"], ["找一找水面上的倒影。", "答案和一片安静的水有关。"]),
    (["滨水"], ["顺着风的方向，你会闻到水的味道。", "终点离河或海港不远。"]),
    (["花园", "草坪"], ["一片被人用心照料的绿色在等你。", "抬头看树，低头看花。"]),
    (["口袋公园"], ["它很小，小到可能一不留神就走过。"]),
    (["公园"], ["终点有树荫，也有长椅。", "城市在这里松了一口气。"]),
    (["观景"], ["这次的奖励在高处或远处。", "准备好看一眼天际线。"]),
    (["宗教"], ["进去之前，请把声音放轻。", "抬头，石头和光会讲故事。"]),
    (["纪念", "安静"], ["这是一个需要安静停留的地方。"]),
    (["博物馆"], ["一扇门后面藏着很多收藏。", "出发前可以想想：你最近对什么好奇？"]),
    (["图书馆", "书店"], ["纸张的味道在终点等你。"]),
    (["表演", "音乐", "剧", "电影", "影视"], ["这里的故事通常在灯光下发生。", "终点和舞台或银幕有关。"]),
    (["公共艺术", "艺术"], ["留意一件不按常理出现的作品。", "这次要找的是一件作品，而不只是一栋楼。"]),
    (["市集", "美食", "特色店"], ["鼻子可能比眼睛先发现终点。", "这里适合放慢脚步逛一逛。"]),
    (["历史住宅", "历史建筑", "历史场所", "历史公园"], ["这里比周围大多数建筑都更老。", "想象一下两百年前这条街的样子。"]),
    (["街区", "街巷"], ["这次的终点不是一栋楼，而是一段街。", "留意脚下的路面和两侧的立面。"]),
    (["广场"], ["终点是一块让人停下来的开阔地。"]),
    (["建筑", "地标", "校园"], ["抬头看，答案写在立面上。", "这栋建筑的细节值得慢慢看。"]),
]


def hint_for(pid, category, cond):
    pool = None
    key = category + ("安静" if cond == "安静参访" else "")
    for kws, variants in HINTS:
        if any(k in key for k in kws):
            pool = variants
            break
    pool = pool or ["一个你可能从没专门来过的地方。"]
    idx = int(hashlib.md5(pid.encode()).hexdigest(), 16) % len(pool)
    return pool[idx]


def main(xlsx):
    wb = openpyxl.load_workbook(xlsx)
    ws = wb[SHEET]
    header = [c.value for c in ws[HEADER_ROW]]
    assert header == COLS, f"表头与预期不符：{header}"

    places, ids = [], set()
    for r in ws.iter_rows(min_row=FIRST_ROW, max_row=LAST_ROW, values_only=True):
        if not r[0]:
            continue
        orig = dict(zip(COLS, r))
        pid = orig["地点ID"].strip()
        assert pid not in ids, f"重复 ID {pid}"
        ids.add(pid)
        region = orig["片区（由南到北）"]
        rcode, rname = region.split(" ", 1)
        zh, en = split_name(orig["地点名称"])
        cost = orig["费用类型"] or ""
        cond = orig["参访 / 入库条件"] or ""
        notes = orig["开放、预约与现场提醒"] or ""
        status, reason = operating(cond, cost, notes)
        compiled = orig["整理日期"]
        places.append({
            # ===== 原表字段（原样保留） =====
            "id": pid,
            "region": {"code": rcode, "name": rname},
            "name": orig["地点名称"],
            "nameZh": zh,
            "nameEn": en,
            "category": orig["类别"],
            "address": orig["具体位置 / 建议入口"],
            "highlight": orig["为什么值得去"],
            "cost": cost,
            "condition": cond,
            "notes": notes,
            "mapSearchUrl": link(orig["地图"]),
            "sourceUrl": link(orig["资料来源"]),
            "verifyStatus": orig["资料核验状态"],
            "entranceStatus": orig["入口及路线"],
            "compiledAt": compiled.isoformat() if isinstance(compiled, datetime) else compiled,
            # ===== 网站补充字段 =====
            "interests": interests(orig["类别"], orig["地点名称"]),
            "costLevel": cost_level(cost),
            "needsBooking": needs_booking(cond, cost, notes),
            "hasHours": has_hours(cond, notes),
            "operatingStatus": status,          # active / conditional / paused
            "operatingReason": reason,
            "hint": hint_for(pid, orig["类别"], cond),
            "nav": {
                "placeId": None,                 # Google Place ID（可永久保存）
                "placeIdStatus": "none",         # none / verified
                "entrance": None,                # 实地 GPS 记录的入口 {lat,lng,accuracy,recordedAt}
            },
            "image": None,                       # 未收集图片；如加入须注明来源与授权
            "derivedFieldSources": {
                "interests": "rule:类别关键词（公园花园/河岸观景/建筑街巷/艺术文化/市集小店），河岸观景另含名称关键词",
                "costLevel": "rule:费用类型",
                "needsBooking": "rule:参访条件=预约体验 或 文字含“预约”",
                "hasHours": "rule:参访条件/提醒文字",
                "operatingStatus": "rule:参访条件（暂缓入库→paused；条件/季节/按日期候选→conditional）",
                "hint": "template:按类别，可人工改写",
            },
        })

    assert len(places) == EXPECTED, f"应有 {EXPECTED} 条，实际 {len(places)}"
    out = Path(__file__).resolve().parent.parent / "public" / "data" / "places.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    meta = {
        "source": Path(xlsx).name,
        "sheet": SHEET,
        "count": len(places),
        "importedAt": datetime.now().isoformat(timespec="seconds"),
        "notes": "原表未提供经纬度或 Place ID；nav 字段待在“地点核对”页确认。原表说明：地图为地址搜索链接，未核定入口GPS。",
    }
    out.write_text(json.dumps({"meta": meta, "places": places}, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"写入 {out}，共 {len(places)} 条")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "Manhattan_216_Places.xlsx")
