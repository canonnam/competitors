#!/usr/bin/env python3
"""Railway service for static competitor dashboard and feedback intake."""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from contextlib import closing
import hashlib, hmac, json, os, re, sqlite3, time, urllib.request
import urllib.parse
import naver_ads
import competitor_news
import wiki_chat
import agency_news
import search_visibility
import reputation_watch
import claim_check
import payroll_insurance
import severance
import facility_observation
import facility_collection
import facility_projects
import facility_access
import access_ips
import liability_insurance
import resident_movement
import recipient_history
import bank_transactions
import card_updates
import borrowing_balances
import erp_longterm_verification
import governance_library
import business_plan_library
import aeo_missions
import web_search_results
import support_applications
import support_projects
import website_intake
import website_telegram
import staff_eval
import clarity_report

ROOT = Path(__file__).resolve().parent
OPERATING_REPORT_PATH = ROOT / 'data' / 'operating_report.json'
# Every name here must also be COPY'd into the image. See test_static_pages.py.
PUBLIC_PAGES = frozenset({
    "website-requests.html", "support-prep.html", "payroll.html", "claim-check.html",
    "erp-longterm-verification.html", "business-plan-library.html", "operating-regulations.html", "operating-committee.html", "safety-plan-library.html", "infection-guidelines.html", "budget-library.html",
    "index.html", "access-ips.html", "competitors.html", "competitor-uiux.html", "competitor-news.html",
    "agency-news.html", "ai-hub-data.html", "naver-ads.html", "search-visibility.html",
    "reputation-watch.html", "operating-costs.html", "borrowing-status.html",
    "nearby-facilities.html", "statistics.html", "knowledge.html",
    "facility-acquisition.html", "facility-3d.html", "liability-insurance.html",
    "recipient-history.html", "bank-transactions.html", "clarity-report.html", "admin-reference.html",
    "support-projects.html", "support-share.html", "payroll-insurance.html", "severance.html",
    "staff-eval.html", "staff-eval-session.html", "trend.html", "support-resources.html",
})
DB_PATH = Path(os.getenv("FEEDBACK_DB_PATH", "/data/feedback.db"))
MAX_BODY = 12_000
RATE_LIMIT_SECONDS = 30
LAST_FEEDBACK_BY_IP = {}


def init_db():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(DB_PATH)) as db, db:
        db.execute("""CREATE TABLE IF NOT EXISTS feedback (
            id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL,
            category TEXT NOT NULL, message TEXT NOT NULL, page TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'received'
        )""")


def post_json(url, payload, headers=None):
    if not url:
        return False
    request = urllib.request.Request(url, data=json.dumps(payload, ensure_ascii=False).encode(),
        headers={"Content-Type": "application/json", **(headers or {})}, method="POST")
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            return 200 <= response.status < 300
    except Exception:
        return False


class App(SimpleHTTPRequestHandler):
    def parse_request(self):
        return super().parse_request() and access_ips.allow_request(self)

    def entry_handled(self):
        return facility_access.handle(self, self.command) or access_ips.handle(self, self.command)

    def log_message(self, fmt, *args):
        path = urllib.parse.urlsplit(self.path).path
        if path.startswith('/api/project-share/') or path.startswith('/api/staff-eval/') or path.startswith('/api/facility-observation/') or path.startswith('/api/facility-map-access/') or path.startswith('/api/site-access/'):
            super().log_message('%s', 'Tokenized request (token redacted)')
        else:
            super().log_message(fmt, *args)

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def send_header(self, keyword, value):
        if getattr(self, '_site_access_protected', False):
            if keyword.lower() == 'cache-control':
                value = value if 'no-store' in value.lower() else 'no-store, private'
                self._site_cache_sent = True
            elif keyword.lower() == 'vary':
                if 'cookie' not in {part.strip().lower() for part in value.split(',')}:
                    value += ', Cookie'
                self._site_vary_sent = True
        super().send_header(keyword, value)

    def end_headers(self):
        if getattr(self, '_site_access_protected', False):
            if not self._site_cache_sent:
                self.send_header('Cache-Control', 'no-store, private')
            if not self._site_vary_sent:
                self.send_header('Vary', 'Cookie')
        # Applies to HTML, images, API responses and errors, including HEAD/304.
        self.send_header("X-Robots-Tag", "noindex, nofollow, noarchive, nosnippet, noimageindex")
        self.send_header("X-Content-Type-Options", "nosniff")
        target = urllib.parse.urlsplit(self.path)
        embedded_viewer = (target.path == '/facility-3d.html'
                           and urllib.parse.parse_qs(target.query).get('viewer') == ['dashboard']
                           and self.command in ('GET', 'HEAD') and facility_access.authorized(self))
        self.send_header("X-Frame-Options", "SAMEORIGIN" if embedded_viewer else "DENY")
        self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")
        super().end_headers()

    def do_GET(self):
        if self.entry_handled():
            return
        if governance_library.handle(self, 'GET'):
            return
        if business_plan_library.handle(self, 'GET'):
            return
        if urllib.parse.urlsplit(self.path).path == '/api/card-updates':
            support_applications.send_json(self, 200, {'updatedAt': card_updates.recent(ROOT)})
            return
        if borrowing_balances.handle(self, 'GET'):
            return
        if erp_longterm_verification.handle(self, 'GET'):
            return
        if clarity_report.handle(self, 'GET'):
            return
        if liability_insurance.handle(self, 'GET'):
            return
        if resident_movement.handle(self, 'GET'):
            return
        if recipient_history.handle(self, 'GET'):
            return
        if bank_transactions.handle(self, 'GET'):
            return
        if facility_projects.handle(self, 'GET') or facility_collection.handle(self, 'GET') or facility_observation.handle(self, 'GET'):
            return
        if support_projects.handle(self, "GET"):
            return
        if website_intake.handle(self, "GET"):
            return
        if payroll_insurance.handle(self, "GET"):
            return
        if severance.handle(self, "GET"):
            return
        if staff_eval.handle(self, "GET"):
            return
        if support_applications.handle(self, "GET"):
            return
        if urllib.parse.urlsplit(self.path).path == "/api/claim-check":
            self.send_claim_check()
            return
        if urllib.parse.urlsplit(self.path).path == "/api/reputation-watch":
            self.send_reputation()
            return
        if urllib.parse.urlsplit(self.path).path == "/api/search-visibility":
            self.send_visibility()
            return
        if wiki_chat.handle(self, "GET"):
            return
        if urllib.parse.urlsplit(self.path).path == "/api/agency-news":
            self.send_agency_news()
            return
        if urllib.parse.urlsplit(self.path).path == "/api/competitor-news":
            self.send_news_report()
            return
        if urllib.parse.urlsplit(self.path).path in {"/api/maps-config", "/api/nearby-facilities"}:
            self.send_map_payload()
            return
        if urllib.parse.urlsplit(self.path).path == "/api/operating-report":
            self.send_operating_report()
            return
        if urllib.parse.urlsplit(self.path).path in {"/api/naver-ads", "/api/naver-ad-keywords"}:
            self.send_ad_report()
            return
        super().do_GET()

    def do_HEAD(self):
        if self.entry_handled():
            return
        if governance_library.handle(self, 'HEAD'):
            return
        if business_plan_library.handle(self, 'HEAD'):
            return
        if urllib.parse.urlsplit(self.path).path == '/api/card-updates':
            support_applications.send_json(self, 200, {'updatedAt': card_updates.recent(ROOT)}, head=True)
            return
        if borrowing_balances.handle(self, 'HEAD'):
            return
        if erp_longterm_verification.handle(self, 'HEAD'):
            return
        if clarity_report.handle(self, 'HEAD'):
            return
        if liability_insurance.handle(self, 'HEAD'):
            return
        if resident_movement.handle(self, 'HEAD'):
            return
        if recipient_history.handle(self, 'HEAD'):
            return
        if bank_transactions.handle(self, 'HEAD'):
            return
        if facility_projects.handle(self, 'HEAD') or facility_collection.handle(self, 'HEAD') or facility_observation.handle(self, 'HEAD'):
            return
        if support_projects.handle(self, "HEAD"):
            return
        if website_intake.handle(self, "HEAD"):
            return
        if payroll_insurance.handle(self, "HEAD"):
            return
        if severance.handle(self, "HEAD"):
            return
        if staff_eval.handle(self, "HEAD"):
            return
        if support_applications.handle(self, "HEAD"):
            return
        if urllib.parse.urlsplit(self.path).path == "/api/claim-check":
            self.send_claim_check(head_only=True)
            return
        if urllib.parse.urlsplit(self.path).path == "/api/reputation-watch":
            self.send_reputation(head_only=True)
            return
        if urllib.parse.urlsplit(self.path).path == "/api/search-visibility":
            self.send_visibility(head_only=True)
            return
        if wiki_chat.handle(self, "HEAD"):
            return
        if urllib.parse.urlsplit(self.path).path == "/api/agency-news":
            self.send_agency_news(head_only=True)
            return
        if urllib.parse.urlsplit(self.path).path == "/api/competitor-news":
            self.send_news_report(head_only=True)
            return
        if urllib.parse.urlsplit(self.path).path in {"/api/maps-config", "/api/nearby-facilities"}:
            self.send_map_payload(head_only=True)
            return
        if urllib.parse.urlsplit(self.path).path == "/api/operating-report":
            self.send_operating_report(head_only=True)
            return
        if urllib.parse.urlsplit(self.path).path in {"/api/naver-ads", "/api/naver-ad-keywords"}:
            self.send_ad_report(head_only=True)
            return
        super().do_HEAD()

    def send_claim_check(self, head_only=False):
        try:
            query = urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query, keep_blank_values=True)
            months = query.get("benefitMonth", [])
            invalid_month = len(months) > 1 or (months and (not re.fullmatch(r"[0-9]{4}-(?:0[1-9]|1[0-2])", months[0]) or months[0] > claim_check.period()[0]))
            if months and not invalid_month:
                try:
                    claim_check.following_month(months[0])
                except ValueError:
                    invalid_month = True
            if invalid_month:
                payload, status = {"error": "급여제공월을 확인해주세요."}, 400
            else:
                payload, status = claim_check.report(benefit_month=months[0] if months else None), 200
        except (OSError, ValueError, TypeError, KeyError):
            payload, status = {"error": "청구 점검 결과를 불러오지 못했습니다."}, 503
        raw = json.dumps(payload, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        if not head_only:
            self.wfile.write(raw)

    def send_map_payload(self, head_only=False):
        route = urllib.parse.urlsplit(self.path).path
        status = 200
        if route == "/api/maps-config":
            # This is a browser key. Never expose REST, admin, or other service variables.
            key = os.getenv("KAKAO_JAVASCRIPT_KEY", "").strip()
            if re.fullmatch(r"[0-9a-fA-F]{32}", key):
                payload = {"kakaoJavascriptKey": key}
            else:
                status, payload = 503, {"error": "지도를 불러올 수 없습니다."}
            raw = json.dumps(payload, ensure_ascii=False).encode()
        else:
            try:
                raw = (ROOT / "data" / "nearby_facilities.json").read_bytes()
            except OSError:
                status = 503
                raw = json.dumps({"error": "시설목록을 불러올 수 없습니다."}, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store" if route == "/api/maps-config" else "public, max-age=300")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        if not head_only:
            self.wfile.write(raw)

    def send_operating_report(self, head_only=False):
        query = urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
        borrowing = query.get('view') == ['borrowing']
        if borrowing and not facility_access.require_borrowing(self):
            return
        try:
            raw = OPERATING_REPORT_PATH.read_bytes()
            if query.get('summary') == ['1']:
                raw = json.dumps({'updatedAt': json.loads(raw).get('updatedAt')}).encode()
            elif not borrowing:
                report = json.loads(raw)
                for branch in report['branches']:
                    for month in branch['months']:
                        month.pop('financingTransactions', None)
                        month.pop('financingBreakdown', None)
                raw = json.dumps(report, ensure_ascii=False, separators=(',', ':')).encode()
            status = 200
        except (OSError, ValueError):
            raw = json.dumps({"error": "운영비 자료를 불러오지 못했습니다."}, ensure_ascii=False).encode()
            status = 503
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        if not head_only:
            self.wfile.write(raw)

    def send_ad_report(self, head_only=False):
        try:
            parts = urllib.parse.urlsplit(self.path)
            params = urllib.parse.parse_qs(parts.query)
            branch = params.get("branch", ["incheon"])[0]
            if branch not in {*naver_ads.BRANCHES, "all"}:
                raise ValueError("Unknown advertising branch")
            if parts.path == "/api/naver-ad-keywords":
                payload = naver_ads.keyword_reports(naver_ads.db_path()) if branch == "all" else naver_ads.keyword_report(naver_ads.branch_path(naver_ads.db_path(), branch), branch=branch)
            else:
                summary = params.get("summary") == ["1"]
                if branch == "all":
                    payload = {"branch_reports": [naver_ads.report(naver_ads.branch_path(naver_ads.db_path(), key), summary=summary, branch=key) for key in naver_ads.BRANCHES]}
                else:
                    payload = naver_ads.report(naver_ads.branch_path(naver_ads.db_path(), branch), summary=summary, branch=branch)
            status = 200
        except (sqlite3.Error, OSError, ValueError):
            payload = {"error": "광고 보고서를 불러올 수 없습니다. 잠시 후 다시 시도해주세요."}
            status = 503
        raw = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        if not head_only:
            self.wfile.write(raw)

    def send_news_report(self, head_only=False):
        try:
            query = urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
            payload = competitor_news.report(competitor_news.db_path(), summary=query.get("summary") == ["1"])
            status = 200
        except (sqlite3.Error, OSError, ValueError):
            payload = {"error": "뉴스를 불러오지 못했습니다. 기존 기사를 확인해주세요."}
            status = 503
        raw = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        if not head_only:
            self.wfile.write(raw)

    def send_agency_news(self, head_only=False):
        try:
            query = urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
            payload = agency_news.report(agency_news.db_path(), summary=query.get("summary") == ["1"])
            status = 200
        except (sqlite3.Error, OSError, ValueError):
            payload = {"error": "공공기관 소식을 불러오지 못했습니다. 원문 게시판에서 확인해주세요."}
            status = 503
        raw = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        if not head_only:
            self.wfile.write(raw)

    def send_visibility(self, head_only=False):
        try:
            query = urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
            payload = search_visibility.report(search_visibility.db_path(), summary=query.get('summary') == ['1'])
            status = 200
        except (sqlite3.Error, OSError, ValueError):
            payload, status = {'error': '검색노출 현황을 불러오지 못했습니다. 잠시 후 다시 확인해주세요.'}, 503
        raw = json.dumps(payload, ensure_ascii=False, separators=(',', ':')).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(raw)))
        self.end_headers()
        if not head_only:
            self.wfile.write(raw)

    def send_reputation(self, head_only=False):
        try:
            query = urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
            payload = reputation_watch.report(reputation_watch.db_path(), summary=query.get('summary') == ['1'])
            status = 200
        except (sqlite3.Error, OSError, ValueError):
            payload, status = {'error': '평판 점검 결과를 불러올 수 없습니다.'}, 503
        raw = json.dumps(payload, ensure_ascii=False, separators=(',', ':')).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(raw)))
        self.end_headers()
        if not head_only:
            self.wfile.write(raw)

    def send_head(self):
        # Only public pages/assets are served; never source, local env or report DBs.
        path = Path(self.translate_path(self.path)).resolve()
        if path == ROOT:
            self.path = "/index.html"
            path = ROOT / "index.html"
        allowed_page = path.parent == ROOT and path.name in PUBLIC_PAGES
        allowed_root_asset = path.parent == ROOT and path.name in {"robots.txt", "favicon.ico"}
        allowed_asset = path.is_relative_to(ROOT / "assets") and path.suffix.lower() in {".css", ".js", ".mjs", ".png", ".jpg", ".jpeg", ".webp", ".svg", ".woff2"}
        # Local PDF/OCR binary resources are public only inside their vendor folders.
        pdf_vendor = ROOT / "assets" / "vendor" / "pdfjs"
        allowed_asset = allowed_asset or (path.parent == pdf_vendor / "cmaps" and path.suffix.lower() == ".bcmap")
        allowed_asset = allowed_asset or (path.parent == pdf_vendor / "standard_fonts" and path.suffix.lower() in {".pfb", ".ttf"})
        allowed_asset = allowed_asset or (path.parent in {pdf_vendor / "wasm", ROOT / "assets" / "vendor" / "tesseract" / "core"} and path.suffix.lower() == ".wasm")
        allowed_asset = allowed_asset or (path.parent == ROOT / "assets" / "vendor" / "tesseract" / "tessdata" and path.name in {"kor.traineddata.gz", "eng.traineddata.gz"})
        allowed_asset = allowed_asset or (path.parent == ROOT / "assets" / "facility-3d" and path.name == "example-floorplan.pdf")
        allowed_asset = allowed_asset or (path.is_relative_to(ROOT / "assets" / "documents" / "facility-acquisition") and path.suffix.lower() == ".hwp")
        allowed_asset = allowed_asset or (path.parent == ROOT / "assets" / "contracts" and path.name in {
            "templates.json", "NanumGothic-Regular.ttf", "NanumGothic-Bold.ttf",
        })
        allowed_reference = path == ROOT / "data" / "admin_reference.json"
        allowed_trend_data = path == ROOT / "data" / "trend_ideas.json"
        allowed_support_data = path == ROOT / "data" / "support_resources.json"
        if not (allowed_page or allowed_root_asset or allowed_asset or allowed_reference or allowed_trend_data or allowed_support_data) or not path.is_file():
            self.send_error(404)
            return None
        return super().send_head()

    def do_DELETE(self):
        if self.entry_handled():
            return
        if recipient_history.handle(self, 'DELETE'):
            return
        if bank_transactions.handle(self, 'DELETE'):
            return
        if not (facility_projects.handle(self, 'DELETE') or facility_collection.handle(self, 'DELETE') or facility_observation.handle(self, 'DELETE')):
            self.send_error(405)

    def do_POST(self):
        if self.entry_handled():
            return
        if governance_library.handle(self, 'POST'):
            return
        if business_plan_library.handle(self, 'POST'):
            return
        if recipient_history.handle(self, 'POST'):
            return
        if bank_transactions.handle(self, 'POST'):
            return
        if liability_insurance.handle(self, 'POST'):
            return
        if facility_projects.handle(self, 'POST') or facility_collection.handle(self, 'POST') or facility_observation.handle(self, 'POST'):
            return
        if support_projects.handle(self, "POST"):
            return
        if website_intake.handle(self, "POST"):
            return
        if payroll_insurance.handle(self, "POST"):
            return
        if severance.handle(self, "POST"):
            return
        if staff_eval.handle(self, "POST"):
            return
        if support_applications.handle(self, "POST"):
            return
        if urllib.parse.urlsplit(self.path).path == '/api/search-visibility/web-results':
            self.save_web_result()
            return
        if urllib.parse.urlsplit(self.path).path == '/api/search-visibility/missions':
            self.save_aeo_mission()
            return
        if urllib.parse.urlsplit(self.path).path == '/api/search-visibility/content-quality':
            self.save_aeo_mission(quality=True)
            return
        if urllib.parse.urlsplit(self.path).path == "/api/agency-news/support-preference":
            self.save_support_preference()
            return
        if wiki_chat.handle(self, "POST"):
            return
        if self.path != "/api/feedback":
            self.send_error(404)
            return
        client_ip = self.client_address[0]
        now = time.monotonic()
        if now - LAST_FEEDBACK_BY_IP.get(client_ip, 0) < RATE_LIMIT_SECONDS:
            self.send_error(429, "Please wait before sending another request")
            return
        LAST_FEEDBACK_BY_IP[client_ip] = now
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0 or length > MAX_BODY:
            self.send_error(400, "Invalid request size")
            return
        try:
            body = json.loads(self.rfile.read(length).decode("utf-8"))
            category = str(body.get("category", "general"))[:40]
            message = re.sub(r"\s+", " ", str(body.get("message", "")).strip())
            page = str(body.get("page", "competitors"))[:120]
            if len(message) < 5 or len(message) > 4000:
                raise ValueError("Message must be 5-4000 characters")
        except (ValueError, json.JSONDecodeError, UnicodeDecodeError) as exc:
            self.send_error(400, str(exc))
            return
        created_at = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        with closing(sqlite3.connect(DB_PATH)) as db, db:
            cur = db.execute("INSERT INTO feedback(created_at,category,message,page) VALUES (?,?,?,?)",
                            (created_at, category, message, page))
            feedback_id = cur.lastrowid
        event = {"feedback_id": feedback_id, "created_at": created_at, "category": category,
                 "message": message, "page": page}
        slack_url = os.getenv("SLACK_FEEDBACK_WEBHOOK_URL", "")
        slack_ok = post_json(slack_url, {"text": f"📥 경쟁사 분석 개선요청 #{feedback_id}\n분류: {category}\n의견: {message}"})
        hermes_url = os.getenv("HERMES_FEEDBACK_WEBHOOK_URL", "")
        secret = os.getenv("HERMES_FEEDBACK_WEBHOOK_SECRET", "")
        raw = json.dumps(event, ensure_ascii=False, separators=(",", ":")).encode()
        headers = {}
        if secret:
            headers["X-Hub-Signature-256"] = "sha256=" + hmac.new(secret.encode(), raw, hashlib.sha256).hexdigest()
        hermes_ok = False
        if hermes_url:
            request = urllib.request.Request(hermes_url, data=raw, headers={"Content-Type": "application/json", "User-Agent": "competitors-feedback/1.0", **headers}, method="POST")
            try:
                with urllib.request.urlopen(request, timeout=10) as response:
                    hermes_ok = 200 <= response.status < 300
            except Exception:
                hermes_ok = False
        self.send_response(201)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.end_headers()
        self.wfile.write(json.dumps({"id": feedback_id, "received": True, "slack_notified": slack_ok,
                                     "automation_triggered": hermes_ok}, ensure_ascii=False).encode())

    def save_aeo_mission(self, quality=False):
        try:
            wiki_chat.check_origin(self)
            body = wiki_chat.read_json(self, 24000)
            result = (aeo_missions.submit_quality if quality else aeo_missions.submit)(search_visibility.db_path(), body)
        except wiki_chat.ChatError as exc:
            wiki_chat.send_json(self, exc.status, {'error': str(exc)})
            return
        except aeo_missions.Conflict as exc:
            wiki_chat.send_json(self, 409, {'error': str(exc)})
            return
        except (ValueError, LookupError) as exc:
            wiki_chat.send_json(self, 404 if isinstance(exc, LookupError) else 400, {'error': str(exc)})
            return
        except (sqlite3.Error, OSError):
            wiki_chat.send_json(self, 503, {'error': '미션을 저장하지 못했습니다. 입력 내용을 유지한 채 다시 시도해주세요.'})
            return
        wiki_chat.send_json(self, 200, {'content_quality' if quality else 'mission': result})

    def save_web_result(self):
        try:
            wiki_chat.check_origin(self)
            result = web_search_results.submit(search_visibility.db_path(), wiki_chat.read_json(self, 2000000))
        except wiki_chat.ChatError as exc:
            wiki_chat.send_json(self, exc.status, {'error': str(exc)})
            return
        except (ValueError, LookupError) as exc:
            wiki_chat.send_json(self, 404 if isinstance(exc, LookupError) else 400, {'error': str(exc)})
            return
        except (sqlite3.Error, OSError):
            wiki_chat.send_json(self, 503, {'error': '웹 검색 결과를 저장하지 못했습니다. 다시 시도해주세요.'})
            return
        wiki_chat.send_json(self, 200, result)

    def save_support_preference(self):
        import business_support
        try:
            wiki_chat.check_origin(self)
            body = wiki_chat.read_json(self, 8192)
            if not isinstance(body, dict):
                raise ValueError('요청 형식이 올바르지 않습니다.')
            if 'reason' in body and not isinstance(body['reason'], str):
                raise ValueError('관심없는 이유를 글자로 입력해주세요.')
            feedback = business_support.save_preference(agency_news.db_path(), body.get('article_id'),
                                             body.get('preference'), agency_news.datetime.now(agency_news.KST),
                                             reason=body.get('reason'))
        except wiki_chat.ChatError as exc:
            wiki_chat.send_json(self, exc.status, {'error': str(exc)})
            return
        except (ValueError, LookupError) as exc:
            wiki_chat.send_json(self, 404 if isinstance(exc, LookupError) else 400, {'error': str(exc)})
            return
        except (sqlite3.Error, OSError):
            wiki_chat.send_json(self, 503, {'error': '관심 선택을 저장하지 못했습니다. 잠시 후 다시 시도해주세요.'})
            return
        result = {'article_id': body['article_id'], 'preference': body['preference']}
        if body['preference'] == 'interested':
            try:
                support_applications.ensure_case(body['article_id'])
            except (sqlite3.Error, OSError, ValueError, LookupError):
                # Interest is already saved; the durable worker discovers it on its next pass.
                pass
        if 'reason' in body:
            result['feedback'] = feedback
        wiki_chat.send_json(self, 200, result)


if __name__ == "__main__":
    init_db()
    support_applications.init_db()
    support_projects.init_db()
    website_intake.init_db()
    website_telegram_stop = website_telegram.start_worker()
    clarity_report.init_db()
    clarity_scheduler_stop = clarity_report.start_scheduler()
    staff_eval.init_db()
    facility_projects.init_db()
    wiki_chat.init_db()
    naver_ads.init_db(naver_ads.db_path())
    scheduler_stop = naver_ads.start_scheduler(naver_ads.db_path())
    competitor_news.init_db(competitor_news.db_path())
    news_scheduler_stop = competitor_news.start_scheduler(competitor_news.db_path())
    agency_news.init_db(agency_news.db_path())
    agency_scheduler_stop = agency_news.start_scheduler(agency_news.db_path())
    support_worker_stop = support_applications.start_worker()
    search_visibility.init_db(search_visibility.db_path())
    visibility_scheduler_stop = search_visibility.start_scheduler(search_visibility.db_path())
    reputation_watch.init_db(reputation_watch.db_path())
    reputation_scheduler_stop = reputation_watch.start_scheduler(reputation_watch.db_path())
    facility_scheduler_stop = facility_collection.start_scheduler()
    liability_insurance.init_db()
    liability_scheduler_stop = liability_insurance.start_scheduler()
    resident_scheduler_stop = resident_movement.start_scheduler()
    port = int(os.getenv("PORT", "8080"))
    server = ThreadingHTTPServer(("0.0.0.0", port), App)
    print(f"Local: http://localhost:{port}", flush=True)
    try:
        server.serve_forever()
    finally:
        website_telegram_stop.set()
        clarity_scheduler_stop.set()
        scheduler_stop.set()
        news_scheduler_stop.set()
        agency_scheduler_stop.set()
        support_worker_stop.set()
        visibility_scheduler_stop.set()
        reputation_scheduler_stop.set()
        facility_scheduler_stop.set()
        liability_scheduler_stop.set()
        resident_scheduler_stop.set()
        server.server_close()
