from __future__ import annotations

import sqlite3
import threading
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterator
from uuid import uuid4

from .config import Settings, get_settings

_lock = threading.RLock()


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def slugify(text: str) -> str:
    import re
    import unicodedata

    normalized = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode("ascii")
    slug = re.sub(r"[^a-zA-Z0-9]+", "-", normalized).strip("-").lower()
    return slug or f"entry-{uuid4().hex[:8]}"


@contextmanager
def get_conn(settings: Settings | None = None) -> Iterator[sqlite3.Connection]:
    active = settings or get_settings()
    active.data_dir.mkdir(parents=True, exist_ok=True)
    db_path = active.data_dir / "aethedit.sqlite3"
    with _lock:
        connection = sqlite3.connect(db_path, timeout=5, check_same_thread=False)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA journal_mode=WAL")
        connection.execute("PRAGMA foreign_keys=ON")
        connection.execute("PRAGMA busy_timeout=5000")
        try:
            yield connection
            connection.commit()
        except Exception:
            connection.rollback()
            raise
        finally:
            connection.close()


def _create_table(conn: sqlite3.Connection, name: str, columns: str) -> None:
    conn.execute(f"CREATE TABLE IF NOT EXISTS {name} ({columns})")


def seed_db(conn: sqlite3.Connection) -> None:
    now = utc_now_iso()
    if conn.execute("SELECT COUNT(*) FROM projects").fetchone()[0] == 0:
        records = [
            ("风的形状", "wind", "把不可见的风，借一段可触摸的轨迹留下。", "风经过时没有轮廓，只有草木短暂地偏向一侧。这个项目将风拆成速度、阻力与方向，再让一条缓慢回弹的线替它说话。\n\n交互不是装饰，而是一次测量：每一帧记录指针离开后的距离，指数衰减把冲动折回安静。"),
            ("六秒的冬天", "winter", "在六秒里，重新看见冬天的颜色。", "冬天并不只有蓝色。它藏在窗沿的灰、湖面的银，以及日落前最后一小片温热的赭色里。\n\n页面以六秒为一次呼吸，让色彩从冷处缓慢抵达岸边；动画不追求模拟天气，只为给观看留出时间。"),
        ]
        for index, (title, preset, summary, content) in enumerate(records):
            conn.execute(
                """INSERT INTO projects
                (id,slug,title,subtitle,summary,content_md,cover_url,canvas_preset,gallery_urls,tags,year,status,repo_url,demo_url,featured,sort_order,created_at,updated_at)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                (uuid4().hex, slugify(title), title, "", summary, content, "", preset, "[]",
                 '["创作","冬湖"]', 2026, "completed", "", "", 1, index, now, now),
            )
    if conn.execute("SELECT COUNT(*) FROM code_notes").fetchone()[0] == 0:
        conn.execute(
            """INSERT INTO code_notes
            (id,slug,title,subtitle,language,summary,code_snippet,analysis_md,interactive_demo,diagram_url,repo_url,file_path,tags,source_type,featured,sort_order,created_at,updated_at)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (uuid4().hex, slugify("滚动的惯性从哪来"), "滚动的惯性从哪来", "",
             "javascript", "让滚动在停止输入后仍然保有一点重量。",
             "const k = 1 - Math.exp(-dt / 0.132)\npos += (goal - pos) * k;",
             "## 从目标到位置\n\n指针给出目标位置，画面位置并不立即追上它。每一帧只走完剩余距离的一小部分，因此运动有了惯性。\n\n## 为什么使用指数衰减\n\n固定比例会让速度依赖帧率。以经过时间 `dt` 计算的指数项，在不同刷新频率下都保有近似一致的时间常数。`0.132` 秒不是自然常数，而是经过观看与反复调校后留下的触感。\n\n当 `dt` 增大，`k` 也增大，位置会更快靠近目标；当帧间隔缩短，轨迹则更细腻。最终的停下不是额外的动画，而是误差趋近于零。",
             "inertia", "", "", "", '["交互","动画"]', "manual", 1, 1, now, now),
        )
    if conn.execute("SELECT COUNT(*) FROM photos").fetchone()[0] == 0:
        for index, (title, preset, caption) in enumerate([
            ("窗灯", "window", "湖的对岸，只亮着一扇窗。"),
            ("呼吸", "breath", "快门按下之前，呼出的白气刚好散开。"),
        ]):
            conn.execute(
                """INSERT INTO photos
                (id,title,caption,location,taken_at,series,image_url,thumb_url,canvas_preset,width,height,aspect_ratio,camera,lens,focal_length,aperture,shutter_speed,iso,featured,sort_order,created_at,updated_at)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                (uuid4().hex, title, caption, "", "", "冬湖取景", "", "", preset, 1120, 684, 1.637,
                 "", "", "", "", "", "", index == 0, index, now, now),
            )
    if conn.execute("SELECT COUNT(*) FROM reminders").fetchone()[0] == 0:
        for index, (category, body) in enumerate([
            ("提醒", "遇到喜欢的光，先停下来拍一张。"),
            ("原则", "写代码之前，用一句话说清楚想解决的问题。"),
            ("阶段感悟", "做完一个小作品，才知道哪些问题值得回头再学一遍。"),
        ]):
            conn.execute(
                """INSERT INTO reminders
                (id,category,title,body,note_date,pinned,archived,sort_order,created_at,updated_at)
                VALUES (?,?,?,?,?,?,?,?,?,?)""",
                (uuid4().hex, category, category, body, "", index == 0, 0, index, now, now),
            )
    if conn.execute("SELECT COUNT(*) FROM site_settings").fetchone()[0] == 0:
        conn.execute(
            "INSERT INTO site_settings (key,value,updated_at) VALUES (?,?,?)",
            ("profile", '{"about_headline":"关于我","about_paragraphs":["你好，很高兴在这里遇见你。","我做 AI Agent 开发。这里放着我亲手做的项目，也写下一些代码解析，把当时的思路留给下一次读到它的人。","离开屏幕，我会用照片记下眼前的光。还有些事，怕自己过阵子忘了，就写进给自己的提醒里。"],"about_signature":"See you by the lake.","visit_headline":"探访","visit_intro":"在湖的另一边，也可以找到我。","bilibili_qr_url":"","bilibili_label":"哔哩哔哩","bilibili_note":"二维码待添加","x_qr_url":"","x_label":"X","x_note":"二维码待添加"}', now),
        )


def init_db(settings: Settings | None = None) -> None:
    with get_conn(settings) as conn:
        _create_table(conn, "projects", """id TEXT PRIMARY KEY, slug TEXT NOT NULL, title TEXT NOT NULL, subtitle TEXT NOT NULL DEFAULT '', summary TEXT NOT NULL DEFAULT '', content_md TEXT NOT NULL DEFAULT '', cover_url TEXT NOT NULL DEFAULT '', canvas_preset TEXT, gallery_urls TEXT NOT NULL DEFAULT '[]', tags TEXT NOT NULL DEFAULT '[]', year INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'completed', repo_url TEXT NOT NULL DEFAULT '', demo_url TEXT NOT NULL DEFAULT '', featured INTEGER NOT NULL DEFAULT 0, sort_order INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL""")
        _create_table(conn, "code_notes", """id TEXT PRIMARY KEY, slug TEXT NOT NULL, title TEXT NOT NULL, subtitle TEXT NOT NULL DEFAULT '', language TEXT NOT NULL DEFAULT '', summary TEXT NOT NULL DEFAULT '', code_snippet TEXT NOT NULL DEFAULT '', analysis_md TEXT NOT NULL DEFAULT '', interactive_demo TEXT, diagram_url TEXT NOT NULL DEFAULT '', repo_url TEXT NOT NULL DEFAULT '', file_path TEXT NOT NULL DEFAULT '', tags TEXT NOT NULL DEFAULT '[]', source_type TEXT NOT NULL DEFAULT 'manual', featured INTEGER NOT NULL DEFAULT 0, sort_order INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL""")
        _create_table(conn, "photos", """id TEXT PRIMARY KEY, title TEXT NOT NULL, caption TEXT NOT NULL DEFAULT '', location TEXT NOT NULL DEFAULT '', taken_at TEXT NOT NULL DEFAULT '', series TEXT NOT NULL DEFAULT '', image_url TEXT NOT NULL DEFAULT '', thumb_url TEXT NOT NULL DEFAULT '', canvas_preset TEXT, width INTEGER NOT NULL DEFAULT 0, height INTEGER NOT NULL DEFAULT 0, aspect_ratio REAL NOT NULL DEFAULT 0, camera TEXT NOT NULL DEFAULT '', lens TEXT NOT NULL DEFAULT '', focal_length TEXT NOT NULL DEFAULT '', aperture TEXT NOT NULL DEFAULT '', shutter_speed TEXT NOT NULL DEFAULT '', iso TEXT NOT NULL DEFAULT '', featured INTEGER NOT NULL DEFAULT 0, sort_order INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL""")
        _create_table(conn, "reminders", """id TEXT PRIMARY KEY, category TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', note_date TEXT NOT NULL DEFAULT '', pinned INTEGER NOT NULL DEFAULT 0, archived INTEGER NOT NULL DEFAULT 0, sort_order INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL""")
        _create_table(conn, "site_settings", "key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL")
        _create_table(conn, "auth_attempts", "ip TEXT NOT NULL, attempted_at INTEGER NOT NULL")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_projects_sort ON projects(sort_order, created_at)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_code_notes_sort ON code_notes(sort_order, created_at)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_photos_sort ON photos(sort_order, created_at)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_reminders_sort ON reminders(sort_order, created_at)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_auth_attempts_ip_time ON auth_attempts(ip, attempted_at)")
        seed_db(conn)
