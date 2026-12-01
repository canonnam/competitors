"""Branch/year business plans and evaluations, stored on the private volume."""
import base64
from contextlib import closing
from datetime import datetime, timezone, timedelta
import hashlib
from io import BytesIO
import os
from pathlib import Path
import re
import sqlite3
from urllib.parse import quote, urlsplit
import uuid
import zipfile

import facility_observation as api
import wiki_chat

PREFIX = '/api/business-plan-library'
BRANCHES = {'incheon': '인천점', 'anyang': '안양점'}
KINDS = {'plan': '사업계획서', 'evaluation': '사업평가서'}
MAX_FILE = 15 * 1024 * 1024
KST = timezone(timedelta(hours=9))
MIMES = {'.hwp': 'application/x-hwp', '.hwpx': 'application/hwp+zip',
         '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
         '.pdf': 'application/pdf'}


def db_path():
    default = '/data/business-plan-library.db' if Path('/data').is_dir() else str(Path(__file__).parent / '.local' / 'business-plan-library.db')
    return Path(os.getenv('BUSINESS_PLAN_LIBRARY_DB_PATH', default))


def connect():
    path = db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(path, timeout=30)
    db.row_factory = sqlite3.Row
    db.execute('''CREATE TABLE IF NOT EXISTS documents (
        id TEXT PRIMARY KEY, branch TEXT NOT NULL, year INTEGER NOT NULL,
        kind TEXT NOT NULL, revision INTEGER NOT NULL, title TEXT NOT NULL,
        filename TEXT NOT NULL, mime TEXT NOT NULL, sha256 TEXT NOT NULL,
        size INTEGER NOT NULL, note TEXT NOT NULL, created_at TEXT NOT NULL,
        content BLOB NOT NULL,
        UNIQUE(branch, year, kind, revision), UNIQUE(branch, year, kind, sha256))''')
    db.commit()
    return db


def clean_text(value, maximum, label, required=False):
    if not isinstance(value, str) or len(value.strip()) > maximum or re.search(r'[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]', value):
        raise ValueError(f'{label} 형식을 확인해주세요.')
    value = value.strip()
    if required and not value:
        raise ValueError(f'{label}을 입력해주세요.')
    return value


def file_data(body, maximum=None, *, allow_spreadsheet=False):
    maximum = MAX_FILE if maximum is None else maximum
    limit = max(1, maximum // (1024 * 1024))
    name = clean_text(body.get('filename'), 180, '파일명', True)
    ext = Path(name).suffix.lower()
    mimes = dict(MIMES)
    if allow_spreadsheet:
        mimes['.xlsx'] = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    if '/' in name or '\\' in name or ':' in name or '\n' in name or '\r' in name or ext not in mimes:
        raise ValueError(('XLSX, ' if allow_spreadsheet else '') + 'HWP, HWPX, DOCX, PDF 파일을 선택해주세요.')
    encoded = body.get('contentBase64')
    if not isinstance(encoded, str) or len(encoded) > maximum * 4 // 3 + 4:
        raise ValueError(f'파일은 {limit}MB 이하여야 합니다.')
    try:
        raw = base64.b64decode(encoded, validate=True)
    except ValueError:
        raise ValueError('파일을 읽지 못했습니다. 다시 선택해주세요.') from None
    if not 0 < len(raw) <= maximum:
        raise ValueError(f'비어 있지 않은 {limit}MB 이하 파일을 선택해주세요.')
    valid = False
    if ext == '.pdf':
        valid = raw.startswith(b'%PDF-')
    elif ext == '.hwp':
        valid = raw.startswith(bytes.fromhex('D0CF11E0A1B11AE1')) and b'HWP Document File' in raw
    else:
        try:
            with zipfile.ZipFile(BytesIO(raw)) as archive:
                names = set(archive.namelist())
                if ext == '.xlsx':
                    valid = {'xl/workbook.xml', '[Content_Types].xml'} <= names and any(n.startswith('xl/worksheets/') and n.endswith('.xml') for n in names) and 'xl/vbaProject.bin' not in names
                else:
                    valid = ({'word/document.xml', '[Content_Types].xml'} <= names if ext == '.docx'
                             else {'Contents/content.hpf', 'mimetype'} <= names)
        except (zipfile.BadZipFile, ValueError):
            pass
    if not valid:
        raise ValueError('확장자와 실제 문서 형식이 일치하는지 확인해주세요.')
    return name, mimes[ext], raw


FIELDS = 'id,branch,year,kind,revision,title,filename,mime,sha256,size,note,created_at'


def metadata(row):
    item = dict(row)
    item['createdAt'] = item.pop('created_at')
    item['downloadUrl'] = f"{PREFIX}/files/{item['id']}"
    return item


def report():
    with closing(connect()) as db:
        documents = [metadata(row) for row in db.execute(f'SELECT {FIELDS} FROM documents ORDER BY year DESC, branch, kind, revision DESC')]
    return {'branches': [{'id': key, 'name': name} for key, name in BRANCHES.items()],
            'documents': documents, 'maxFileBytes': MAX_FILE}


def save(body):
    if not isinstance(body, dict):
        raise ValueError('등록할 자료를 확인해주세요.')
    branch, year, kind = body.get('branch'), body.get('year'), body.get('kind')
    if not isinstance(branch, str) or branch not in BRANCHES or not isinstance(kind, str) or kind not in KINDS:
        raise ValueError('지점과 자료 구분을 선택해주세요.')
    if type(year) is not int or not 2000 <= year <= 2100:
        raise ValueError('대상 연도를 2000~2100 사이로 입력해주세요.')
    version = body.get('expectedRevision')
    if type(version) is not int or version < 0:
        raise ValueError('화면을 새로고침한 뒤 등록해주세요.')
    title = clean_text(body.get('title'), 150, '자료 제목', True)
    note = clean_text(body.get('note', ''), 1500, '메모')
    filename, mime, raw = file_data(body)
    digest = hashlib.sha256(raw).hexdigest()
    with closing(connect()) as db, db:
        db.execute('BEGIN IMMEDIATE')
        key = (branch, year, kind)
        duplicate = db.execute(f'SELECT {FIELDS} FROM documents WHERE branch=? AND year=? AND kind=? AND sha256=?', (*key, digest)).fetchone()
        if duplicate:
            return {'document': metadata(duplicate), 'duplicate': True}
        current = db.execute('SELECT COALESCE(MAX(revision),0) FROM documents WHERE branch=? AND year=? AND kind=?', key).fetchone()[0]
        if version != current:
            raise api.ApiError(409, '같은 연도의 자료가 다른 화면에서 등록되었습니다. 새로고침 후 확인해주세요.')
        ident = uuid.uuid4().hex
        stamp = datetime.now(KST).isoformat(timespec='seconds')
        db.execute('INSERT INTO documents VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
                   (ident, branch, year, kind, current + 1, title, filename, mime, digest, len(raw), note, stamp, raw))
        item = metadata(db.execute(f'SELECT {FIELDS} FROM documents WHERE id=?', (ident,)).fetchone())
    return {'document': item, 'duplicate': False}


def download(handler, ident, head):
    if not re.fullmatch(r'[a-f0-9]{32}', ident):
        raise api.ApiError(404, '자료를 찾지 못했습니다.')
    with closing(connect()) as db:
        row = db.execute('SELECT filename,mime,content,sha256 FROM documents WHERE id=?', (ident,)).fetchone()
    if not row:
        raise api.ApiError(404, '자료를 찾지 못했습니다.')
    raw = row['content']
    if hashlib.sha256(raw).hexdigest() != row['sha256']:
        raise api.ApiError(503, '원본 파일 확인에 실패했습니다. 관리자에게 확인해주세요.')
    handler.send_response(200)
    handler.send_header('Content-Type', row['mime'])
    handler.send_header('Content-Disposition', 'attachment; filename="document' + Path(row['filename']).suffix.lower() + '"; filename*=UTF-8\'\'' + quote(row['filename'], safe=''))
    handler.send_header('Content-Length', str(len(raw)))
    handler.send_header('Cache-Control', 'no-store, private')
    handler.end_headers()
    if not head:
        handler.wfile.write(raw)


def handle(handler, method):
    path = urlsplit(handler.path).path
    if path != PREFIX and not path.startswith(PREFIX + '/'):
        return False
    head = method == 'HEAD'
    try:
        if path == PREFIX and method in ('GET', 'HEAD'):
            api.send(handler, 200, report(), head)
        elif path == PREFIX and method == 'POST':
            api.same_origin(handler)
            if handler.headers.get('Content-Type', '').split(';')[0] != 'application/json':
                raise ValueError('자료 등록 형식을 확인해주세요.')
            result = save(wiki_chat.read_json(handler, MAX_FILE * 4 // 3 + 30000))
            api.send(handler, 200 if result['duplicate'] else 201, result)
        elif path.startswith(PREFIX + '/files/') and method in ('GET', 'HEAD'):
            download(handler, path[len(PREFIX + '/files/'):], head)
        else:
            raise api.ApiError(405, '지원하지 않는 요청입니다.')
    except (api.ApiError, wiki_chat.ChatError) as exc:
        api.send(handler, exc.status, {'error': exc.message if isinstance(exc, api.ApiError) else str(exc)}, head)
    except ValueError as exc:
        api.send(handler, 400, {'error': str(exc)}, head)
    except (OSError, sqlite3.Error):
        api.send(handler, 503, {'error': '자료함을 불러오거나 저장하지 못했습니다. 다시 시도해주세요.'}, head)
    return True
