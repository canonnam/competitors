"""Branch document libraries with append-only revisions."""
import hashlib
import json
import os
import re
import sqlite3
import uuid
from contextlib import closing
from datetime import datetime
from pathlib import Path
from urllib.parse import parse_qs, quote, urlsplit

import business_plan_library as files
import facility_access
import facility_observation as api
import wiki_chat

PREFIX = '/api/governance-library'
BORROWING_DOCS = PREFIX + '/borrowing'
# The two branch copies and all their revisions retain their original file URLs.
LEGACY_BORROWING_KEY = 'borrowing-repayment-20261222'
BORROWING_ROWS = "(kind='borrowing' OR (kind='committee' AND record_key=?))"
MAX_FILE = 64 * 1024 * 1024
KINDS = {'rules': '운영규정', 'committee': '운영위원회', 'safety': '안전관리계획서', 'infection': '감염병 지침', 'budget': '예산서·예산안', 'borrowing': '잔액·상환이력'}
ROLES = {'rules': '운영규정', 'minutes': '회의록', 'materials': '회의자료', 'resolution': '심의·의결 자료', 'safety': '안전관리계획서', 'infection': '감염병 지침', 'budget': '예산서·예산안'}
KIND_ROLES = {'rules': ('rules',), 'committee': ('minutes',), 'safety': ('safety',), 'infection': ('infection',), 'budget': ('budget',), 'borrowing': ('borrowing',)}
ANNUAL_KINDS = frozenset(('safety', 'infection', 'budget'))
FIELDS = 'id,branch,kind,record_key,year,document_date,role,revision,title,filename,mime,sha256,size,note,needs_review,created_at'


def db_path():
    default = '/data/governance-library.db' if Path('/data').is_dir() else str(Path(__file__).parent / '.local' / 'governance-library.db')
    return Path(os.getenv('GOVERNANCE_LIBRARY_DB_PATH', default))


def connect():
    path = db_path(); path.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(path, timeout=30); db.row_factory = sqlite3.Row
    db.execute('''CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,branch TEXT NOT NULL,kind TEXT NOT NULL,record_key TEXT NOT NULL,
      year INTEGER NOT NULL,document_date TEXT NOT NULL,role TEXT NOT NULL,revision INTEGER NOT NULL,
      title TEXT NOT NULL,filename TEXT NOT NULL,mime TEXT NOT NULL,sha256 TEXT NOT NULL,
      size INTEGER NOT NULL,note TEXT NOT NULL,needs_review INTEGER NOT NULL,created_at TEXT NOT NULL,content BLOB NOT NULL,
      UNIQUE(branch,kind,record_key,revision),UNIQUE(branch,kind,record_key,sha256))''')
    db.execute('''CREATE TABLE IF NOT EXISTS reviews (
      branch TEXT NOT NULL,revision INTEGER NOT NULL,body TEXT NOT NULL,created_at TEXT NOT NULL,
      PRIMARY KEY(branch,revision))''')
    db.commit(); return db


def metadata(row):
    d = dict(row)
    for old,new in [('record_key','recordKey'),('document_date','documentDate'),('needs_review','needsReview'),('created_at','createdAt')]:
        d[new] = d.pop(old)
    d['needsReview'] = bool(d['needsReview'])
    if d['kind'] == 'committee' and d['recordKey'] == LEGACY_BORROWING_KEY:
        d['kind'] = d['role'] = 'borrowing'
    d['downloadUrl'] = f"{PREFIX}/files/{d['id']}"
    return d


def latest_reviews(db):
    """Derive visible change dates from the saved revisions, including older databases."""
    latest = {}
    check_dates = {}
    previous_sections = {}
    for branch, revision, raw, stamp in db.execute(
            'SELECT branch,revision,body,created_at FROM reviews ORDER BY branch,revision'):
        review = json.loads(raw)
        checks = review['checks']
        sections = {
            'rules': [c.copy() for c in checks if c['scope'] == 'rules'],
            'committee': (review['summary'], review['basis'],
                          [c.copy() for c in checks if c['scope'] in ('committee', 'plan')]),
        }
        section_dates = {}
        for kind, section in sections.items():
            key = (branch, kind)
            if key in previous_sections and previous_sections[key] == section:
                section_dates[kind] = latest[branch]['sectionUpdatedAt'][kind]
            else:
                section_dates[kind] = stamp if section or key in previous_sections else None
            previous_sections[key] = section
        previous = check_dates.get(branch, {})
        current = {}
        for check in checks:
            key = json.dumps(check, sort_keys=True, ensure_ascii=False)
            check['updatedAt'] = current[key] = previous.get(key, stamp)
        check_dates[branch] = current
        latest[branch] = dict(review, revision=revision, createdAt=stamp, sectionUpdatedAt=section_dates)
    return list(latest.values())


def report(*, borrowing=False):
    with closing(connect()) as db:
        scope = BORROWING_ROWS if borrowing else 'NOT ' + BORROWING_ROWS
        docs = [metadata(r) for r in db.execute(
            f'SELECT {FIELDS} FROM documents WHERE {scope} ORDER BY year DESC,document_date DESC,revision DESC',
            (LEGACY_BORROWING_KEY,))]
        reviews = [] if borrowing else latest_reviews(db)
    return {'documents':docs,'reviews':reviews,'maxFileBytes':MAX_FILE}


REFERENCE_KINDS = ('rules', 'committee', 'safety', 'infection', 'budget')


def reference_documents(query):
    """Read only the requested branch and library. Downloads use the existing protected routes."""
    params = parse_qs(query, keep_blank_values=True)
    if len(params.get('branch', [])) != 1 or len(params.get('kind', [])) != 1:
        raise ValueError('지점과 자료 구분을 하나씩 선택해 주세요.')
    branch, kind = params['branch'][0], params['kind'][0]
    if branch not in files.BRANCHES or kind not in (*REFERENCE_KINDS, *files.KINDS):
        raise ValueError('지점과 자료 구분을 확인해 주세요.')
    business = kind in files.KINDS
    path = files.db_path() if business else db_path()
    fields = 'id,branch,kind,year,revision,title,filename,created_at'
    if business:
        # Each plan and evaluation has a separate revision history per year.
        sql = f'SELECT {fields} FROM documents WHERE branch=? AND kind=? ORDER BY year DESC,revision DESC'
        args = (branch, kind)
    else:
        # Some older committee entries are supporting materials, not minutes.
        sql = f'''SELECT {fields},record_key,document_date,needs_review FROM documents
                  WHERE branch=? AND kind=? AND role=? AND NOT {BORROWING_ROWS}
                  ORDER BY year DESC, document_date DESC, created_at DESC'''
        args = (branch, kind, KIND_ROLES[kind][0], LEGACY_BORROWING_KEY)
    latest = {}
    with closing(sqlite3.connect(path.resolve().as_uri() + '?mode=ro', uri=True, timeout=3)) as db:
        db.row_factory = sqlite3.Row
        for row in db.execute(sql, args):
            key = row['year'] if business else row['record_key']
            if key in latest and latest[key]['revision'] >= row['revision']:
                continue
            item = files.metadata(row) if business else metadata(row)
            if not business:
                del item['recordKey']
            latest[key] = item
    documents = sorted(latest.values(), key=lambda d: (
        d['year'], d.get('documentDate', ''), d['createdAt']), reverse=True)
    return {'branch': branch, 'kind': kind, 'documents': documents}


def validate_common(body):
    if not isinstance(body,dict) or not isinstance(body.get('branch'),str) or body.get('branch') not in files.BRANCHES:
        raise ValueError('지점을 선택해주세요.')
    version=body.get('expectedRevision')
    if type(version) is not int or version < 0:
        raise ValueError('새로고침 후 등록해주세요.')
    return body['branch'],version


def save(body, *, borrowing=False):
    branch,version=validate_common(body)
    kind=body.get('kind'); role=body.get('role')
    if not isinstance(kind,str) or kind not in KINDS or not isinstance(role,str) or role not in KIND_ROLES[kind]:
        raise ValueError('자료 구분을 확인해주세요.')
    key=files.clean_text(body.get('recordKey',''),80,'자료 식별자') or uuid.uuid4().hex
    if borrowing != (kind == 'borrowing') or (kind == 'committee' and key == LEGACY_BORROWING_KEY):
        raise ValueError('자료를 등록할 화면을 확인해주세요.')
    if borrowing and key == LEGACY_BORROWING_KEY:
        kind, role = 'committee', 'materials'
    if not re.fullmatch(r'[a-zA-Z0-9_-]{1,80}',key):raise ValueError('자료 식별자를 확인해주세요.')
    year=body.get('year'); date=body.get('documentDate','')
    if type(year) is not int or not 2000<=year<=2100:raise ValueError('연도를 확인해주세요.')
    if kind in ANNUAL_KINDS:key=f'annual-{kind}-{year}'
    if not isinstance(date,str) or (date and not re.fullmatch(r'\d{4}-\d{2}(?:-\d{2})?',date)):
        raise ValueError('문서 일자는 YYYY-MM 또는 YYYY-MM-DD로 입력해주세요.')
    if date:
        try: datetime.strptime(date,'%Y-%m-%d' if len(date)==10 else '%Y-%m')
        except ValueError:raise ValueError('존재하는 날짜를 입력해주세요.') from None
        if kind not in ANNUAL_KINDS and int(date[:4])!=year:raise ValueError('문서 일자와 대상 연도를 맞춰주세요.')
    title=files.clean_text(body.get('title'),150,'제목',True)
    note=files.clean_text(body.get('note',''),3000,'메모')
    review=body.get('needsReview',False)
    if type(review) is not bool:raise ValueError('확인 상태를 확인해주세요.')
    filename,mime,raw=files.file_data(body,MAX_FILE,allow_spreadsheet=kind=='budget'); digest=hashlib.sha256(raw).hexdigest()
    with closing(connect()) as db,db:
        db.execute('BEGIN IMMEDIATE'); scope=(branch,kind,key)
        old=db.execute(f'SELECT {FIELDS} FROM documents WHERE branch=? AND kind=? AND record_key=? AND sha256=?',(*scope,digest)).fetchone()
        if old:return {'document':metadata(old),'duplicate':True}
        current=db.execute('SELECT COALESCE(MAX(revision),0) FROM documents WHERE branch=? AND kind=? AND record_key=?',scope).fetchone()[0]
        if version!=current:raise api.ApiError(409,'다른 화면에서 자료가 등록되었습니다. 새로고침 후 확인해주세요.')
        ident=uuid.uuid4().hex; stamp=datetime.now(files.KST).isoformat(timespec='seconds')
        db.execute('INSERT INTO documents VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',(ident,*scope,year,date,role,current+1,title,filename,mime,digest,len(raw),note,int(review),stamp,raw))
        row=db.execute(f'SELECT {FIELDS} FROM documents WHERE id=?',(ident,)).fetchone()
    return {'document':metadata(row),'duplicate':False}


def save_review(body):
    branch,version=validate_common(body)
    clean={'branch':branch,'summary':files.clean_text(body.get('summary'),1500,'검토 요약',True),
           'basis':files.clean_text(body.get('basis'),600,'자료 기준',True),'checks':[]}
    checks=body.get('checks')
    if not isinstance(checks,list) or len(checks)>30:raise ValueError('확인 항목을 확인해주세요.')
    for c in checks:
        if not isinstance(c,dict) or c.get('scope') not in ('rules','committee','plan') or c.get('status') not in ('matched','review'):
            raise ValueError('확인 항목 구분을 확인해주세요.')
        item={'scope':c['scope'],'status':c['status'],'title':files.clean_text(c.get('title'),150,'항목',True),'detail':files.clean_text(c.get('detail'),2200,'확인 내용',True)}
        if 'year' in c:
            if type(c['year']) is not int or not 2000<=c['year']<=2100:raise ValueError('검토 대상 연도를 확인해주세요.')
            item['year']=c['year']
        if 'action' in c:item['action']=files.clean_text(c['action'],500,'확인할 일',True)
        if 'documentIds' in c:
            refs=c['documentIds']
            if not isinstance(refs,list) or len(refs)>10 or any(not isinstance(x,str) or not re.fullmatch(r'[a-f0-9]{32}',x) for x in refs):
                raise ValueError('검토 근거 자료를 확인해주세요.')
            item['documentIds']=list(dict.fromkeys(refs))
        clean['checks'].append(item)
    encoded=json.dumps(clean,ensure_ascii=False)
    with closing(connect()) as db,db:
        db.execute('BEGIN IMMEDIATE')
        for item in clean['checks']:
            for ident in item.get('documentIds',[]):
                if not db.execute('SELECT 1 FROM documents WHERE id=? AND branch=?',(ident,branch)).fetchone():
                    raise ValueError('해당 지점의 등록 자료만 검토 근거로 연결할 수 있습니다.')
        old=db.execute('SELECT * FROM reviews WHERE branch=? ORDER BY revision DESC LIMIT 1',(branch,)).fetchone()
        if old and old['body']==encoded:return {'review':dict(clean,revision=old['revision'],createdAt=old['created_at']),'duplicate':True}
        if version!=(old['revision'] if old else 0):raise api.ApiError(409,'검토 내용이 변경되었습니다. 새로고침 후 확인해주세요.')
        stamp=datetime.now(files.KST).isoformat(timespec='seconds')
        db.execute('INSERT INTO reviews VALUES (?,?,?,?)',(branch,version+1,encoded,stamp))
    return {'review':dict(clean,revision=version+1,createdAt=stamp),'duplicate':False}


def download(handler,ident,head):
    if not re.fullmatch(r'[a-f0-9]{32}',ident):raise api.ApiError(404,'자료를 찾지 못했습니다.')
    with closing(connect()) as db:
        entry = db.execute(f'SELECT {BORROWING_ROWS} FROM documents WHERE id=?', (LEGACY_BORROWING_KEY, ident)).fetchone()
        if not entry:raise api.ApiError(404,'자료를 찾지 못했습니다.')
        if entry[0] and not facility_access.require_borrowing(handler):
            return
        row=db.execute('SELECT filename,mime,content,sha256 FROM documents WHERE id=?',(ident,)).fetchone()
    raw=row['content']
    if hashlib.sha256(raw).hexdigest()!=row['sha256']:raise api.ApiError(503,'원본 확인에 실패했습니다.')
    handler.send_response(200);handler.send_header('Content-Type',row['mime'])
    inline = entry[0] and row['mime'] == 'application/pdf' and parse_qs(urlsplit(handler.path).query).get('view') == ['inline']
    disposition = 'inline' if inline else 'attachment'
    handler.send_header('Content-Disposition',disposition+'; filename="document'+Path(row['filename']).suffix.lower()+'"; filename*=UTF-8\'\''+quote(row['filename'],safe=''))
    handler.send_header('Content-Length',str(len(raw)));handler.send_header('Cache-Control','no-store, private');handler.end_headers()
    if not head:handler.wfile.write(raw)


def handle(handler,method):
    path=urlsplit(handler.path).path
    if path!=PREFIX and not path.startswith(PREFIX+'/'):return False
    head=method=='HEAD'
    try:
        borrowing = path == BORROWING_DOCS
        if borrowing and not facility_access.require_borrowing(handler):
            return True
        if path == PREFIX+'/reference' and method in ('GET','HEAD'):
            api.send(handler, 200, reference_documents(urlsplit(handler.path).query), head)
        elif path in (PREFIX,BORROWING_DOCS) and method in ('GET','HEAD'):api.send(handler,200,report(borrowing=borrowing),head)
        elif path in (PREFIX,BORROWING_DOCS,PREFIX+'/reviews') and method=='POST':
            api.same_origin(handler)
            if handler.headers.get('Content-Type','').split(';')[0]!='application/json':raise ValueError('등록 형식을 확인해주세요.')
            review=path.endswith('/reviews')
            body=wiki_chat.read_json(handler,100000 if review else MAX_FILE*4//3+40000)
            result=save_review(body) if review else save(body,borrowing=borrowing)
            api.send(handler,200 if result['duplicate'] else 201,result)
        elif path.startswith(PREFIX+'/files/') and method in ('GET','HEAD'):download(handler,path[len(PREFIX+'/files/'):],head)
        else:raise api.ApiError(405,'지원하지 않는 요청입니다.')
    except (api.ApiError,wiki_chat.ChatError) as exc:api.send(handler,exc.status,{'error':exc.message if isinstance(exc,api.ApiError) else str(exc)},head)
    except ValueError as exc:api.send(handler,400,{'error':str(exc)},head)
    except (OSError,sqlite3.Error):api.send(handler,503,{'error':'자료함을 불러오거나 저장하지 못했습니다. 다시 시도해주세요.'},head)
    return True
