"""IP access counts, offline city lookups and the administrator's deny list."""
from contextlib import closing
from datetime import date, timedelta
from functools import lru_cache
import ipaddress
import os
from pathlib import Path
import sqlite3
import time
from urllib.parse import urlsplit

import maxminddb

import facility_access
import facility_observation as http
import wiki_chat

ROOT = Path(__file__).resolve().parent
API = '/api/access-ips'
DAYS = 30


def store_path():
    base = Path('/data') if os.getenv('RAILWAY_ENVIRONMENT_ID') else ROOT / '.local'
    return Path(os.getenv('ACCESS_IP_DB_PATH') or base / 'access-ips.db')


def korea_day(timestamp):
    return (int(timestamp) + 9 * 3600) // 86400


@lru_cache(maxsize=8)
def prepare(path, day):
    path.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(path, timeout=5)) as db, db:
        db.execute('PRAGMA journal_mode=WAL')
        db.execute('''CREATE TABLE IF NOT EXISTS visits (
            day INTEGER NOT NULL, ip TEXT NOT NULL, first_seen INTEGER NOT NULL,
            last_seen INTEGER NOT NULL, hits INTEGER NOT NULL, PRIMARY KEY(day, ip))''')
        db.execute('CREATE TABLE IF NOT EXISTS blocks (ip TEXT PRIMARY KEY, blocked_at INTEGER NOT NULL)')
        db.execute('DELETE FROM visits WHERE day < ?', (day - DAYS + 1,))


def connect(now):
    path = store_path()
    prepare(path, korea_day(now))
    return sqlite3.connect(path, timeout=5)


def allow_request(handler):
    ip = facility_access.client_ip(handler, allow_proxy_fallback=False)
    handler.access_ip = ip
    if ip is None:
        # Railway internal traffic without an edge identity must never ban the proxy itself.
        return True
    path = urlsplit(handler.path).path
    count = (handler.command in {'GET', 'POST', 'DELETE'} and
             not path.startswith(('/assets/', API + '/')) and path not in {API, '/favicon.ico', '/robots.txt'})
    now = int(time.time())
    try:
        with closing(connect(now)) as db, db:
            denied = db.execute('SELECT 1 FROM blocks WHERE ip=?', (ip,)).fetchone()
            if count:
                db.execute('''INSERT INTO visits(day,ip,first_seen,last_seen,hits) VALUES(?,?,?,?,1)
                    ON CONFLICT(day,ip) DO UPDATE SET first_seen=min(first_seen,excluded.first_seen),
                    last_seen=max(last_seen,excluded.last_seen), hits=hits+1''', (korea_day(now), ip, now, now))
    except (OSError, sqlite3.Error):
        http.send(handler, 503, {'error': '접속 상태를 확인할 수 없습니다. 잠시 후 다시 시도해주세요.'}, handler.command == 'HEAD')
        return False
    if denied:
        http.send(handler, 403, {'error': '이 IP의 지식 창고 접속이 차단되었습니다.'}, handler.command == 'HEAD')
        return False
    return True


@lru_cache(maxsize=2)
def city_reader(path):
    return maxminddb.open_database(str(path), mode=maxminddb.MODE_MMAP)


def city_location(reader, ip):
    if reader is None or not ipaddress.ip_address(ip).is_global:
        return {}
    record = reader.get(ip) or {}
    def label(area):
        names = area.get('names', {})
        return names.get('ko') or names.get('en') or ''
    country = record.get('country', {})
    city = label(record.get('city', {}))
    regions = record.get('subdivisions') or []
    labels = [label(country), label(regions[0]) if regions else '', city]
    result = {'place': ' · '.join(dict.fromkeys(part for part in labels if part))}
    lat = record.get('location', {}).get('latitude')
    lng = record.get('location', {}).get('longitude')
    if isinstance(lat, (int, float)) and isinstance(lng, (int, float)) and abs(lat) <= 90 and abs(lng) <= 180:
        result.update(lat=round(lat, 2), lng=round(lng, 2))
    return result


def report(handler):
    now = int(time.time())
    first_day = korea_day(now) - DAYS + 1
    with closing(connect(now)) as db:
        db.row_factory = sqlite3.Row
        rows = db.execute('''WITH activity AS (
            SELECT ip,min(first_seen) AS firstSeen,max(last_seen) AS lastSeen,sum(hits) AS hits
            FROM visits WHERE day >= ? GROUP BY ip)
            SELECT a.*,b.blocked_at AS blockedAt FROM activity a LEFT JOIN blocks b USING(ip)
            UNION ALL SELECT b.ip,NULL,NULL,0,b.blocked_at FROM blocks b
            WHERE NOT EXISTS (SELECT 1 FROM activity a WHERE a.ip=b.ip)
            ORDER BY lastSeen DESC, ip''', (first_day,)).fetchall()
    default = ROOT / ('.local' if not os.getenv('RAILWAY_ENVIRONMENT_ID') else 'geoip') / 'dbip-city-lite.mmdb'
    try:
        reader = city_reader(os.getenv('ACCESS_IP_GEO_DB') or default)
    except (OSError, ValueError, maxminddb.errors.InvalidDatabaseError):
        reader = None
    # A missing city database does not affect access control or hide IPs from the table.
    items = [dict(row) | city_location(reader, row['ip']) for row in rows]
    return {'items': items, 'currentIp': handler.access_ip, 'geoAvailable': reader is not None,
            'fromDate': (date(1970, 1, 1) + timedelta(days=first_day)).isoformat(), 'asOf': now}


def set_block(handler):
    data = http.body(handler)
    try:
        if not isinstance(data.get('ip'), str) or '%' in data['ip'] or type(data.get('blocked')) is not bool:
            raise ValueError()
        address = ipaddress.ip_address(data['ip'])
        ip = str(address.ipv4_mapped or address) if address.version == 6 else str(address)
    except ValueError:
        raise http.ApiError(400, 'IP 또는 차단 상태를 확인해주세요.') from None
    now = int(time.time())
    with closing(connect(now)) as db, db:
        db.execute('BEGIN IMMEDIATE')
        if data['blocked']:
            if not handler.access_ip or ip == handler.access_ip:
                raise http.ApiError(409, '현재 관리자가 접속한 IP는 차단할 수 없습니다.')
            if not db.execute('SELECT 1 FROM visits WHERE ip=? AND day>=? UNION ALL SELECT 1 FROM blocks WHERE ip=? LIMIT 1',
                              (ip, korea_day(now) - DAYS + 1, ip)).fetchone():
                raise http.ApiError(404, '접속 정보를 찾을 수 없습니다. 새로고침해주세요.')
            db.execute('INSERT OR IGNORE INTO blocks VALUES(?,?)', (ip, now))
        else:
            db.execute('DELETE FROM blocks WHERE ip=?', (ip,))
    return {'ip': ip, 'blocked': data['blocked']}


def handle(handler, method):
    path = urlsplit(handler.path).path
    if path not in {API, API + '/block'}:
        return False
    try:
        wiki_chat.require_admin(handler)
        if path == API and method in {'GET', 'HEAD'}:
            payload = report(handler) if method == 'GET' else {}
        elif path == API + '/block' and method == 'POST':
            http.same_origin(handler)
            payload = set_block(handler)
        else:
            raise http.ApiError(405, '지원하지 않는 요청입니다.')
        http.send(handler, 200, payload, method == 'HEAD')
    except wiki_chat.ChatError as error:
        http.send(handler, error.status, {'error': str(error)}, method == 'HEAD')
    except http.ApiError as error:
        http.send(handler, error.status, {'error': error.message}, method == 'HEAD')
    except (OSError, sqlite3.Error, maxminddb.errors.InvalidDatabaseError):
        http.send(handler, 503, {'error': '접속 기록을 읽거나 저장할 수 없습니다.'}, method == 'HEAD')
    return True
