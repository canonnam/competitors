"""Register approved local files through the existing authenticated site API.

The manifest and documents must remain outside Git. A short-lived site session is
issued by the existing Railway administrator connection and kept only in memory.
"""
import argparse
import base64
import hashlib
import json
from pathlib import Path
import shlex
import shutil
import subprocess
import sys
import urllib.error
import urllib.request

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import business_plan_library as library
from publish_claim_check import PROJECT, SERVICE, ENVIRONMENT

SITE = 'https://app.aivida.tech'


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise RuntimeError('등록 요청 주소가 변경되었습니다. 원본은 전송하지 않습니다.')


def session():
    executable = shutil.which('railway')
    if not executable:
        raise RuntimeError('기존 Railway 로그인 환경이 필요합니다.')
    if Path(executable).suffix.lower() in ('.cmd', '.bat', '.ps1'):
        executable = str(Path(executable).parent / 'node_modules' / '@railway' / 'cli' / 'bin' / 'railway.exe')
    code = "import facility_access as a; assert a.setting(); a.TTL=180; print(a.COOKIE+'='+a.issue_cookie())"
    result = subprocess.run([executable, 'ssh', '--project', PROJECT, '--service', SERVICE, '--environment', ENVIRONMENT,
                             '--', 'python', '-c', shlex.quote(code)], capture_output=True, text=True, encoding='utf-8', timeout=60)
    for line in result.stdout.splitlines():
        if result.returncode == 0 and line.startswith('vida_knowledge_access='):
            return line.strip()
    raise RuntimeError('기존 서비스 인증 연결을 확인해주세요.')


def request(cookie, path, payload=None):
    headers = {'Cookie':cookie, 'Origin':SITE, 'Content-Type':'application/json'}
    body = json.dumps(payload, ensure_ascii=False).encode() if payload is not None else None
    req = urllib.request.Request(SITE+path, data=body, headers=headers)
    try:
        with urllib.request.build_opener(NoRedirect()).open(req, timeout=90) as response:
            return response.read()
    except urllib.error.HTTPError as error:
        raise RuntimeError(f'자료 요청 실패 (HTTP {error.code}); 원본은 보존되어 있습니다.') from None


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('manifest', type=Path)
    parser.add_argument('--publish', action='store_true')
    args=parser.parse_args()
    entries=json.loads(args.manifest.read_text(encoding='utf-8'))
    prepared=[]
    for entry in entries:
        path=Path(entry['path']);raw=path.read_bytes()
        body={k:entry[k] for k in ('branch','year','kind','title','note')}
        body.update(filename=path.name,contentBase64=base64.b64encode(raw).decode(),expectedRevision=0)
        library.file_data(body)
        prepared.append((body,hashlib.sha256(raw).hexdigest()))
    if not args.publish:
        print(json.dumps({'validated':len(prepared),'published':False}));return
    cookie=session()
    before=json.loads(request(cookie,library.PREFIX))['documents']
    results=[]
    for body,digest in prepared:
        records=[d for d in before if all(d[k]==body[k] for k in ('branch','year','kind'))]
        if records and not any(d['sha256']==digest for d in records):
            raise RuntimeError('해당 지점·연도·구분에 다른 원본이 있습니다. 자료함에서 확인 후 수정본으로 등록해주세요.')
        body['expectedRevision']=max((d['revision'] for d in records), default=0)
        stored=json.loads(request(cookie,library.PREFIX,body))['document']
        received=request(cookie,stored['downloadUrl'])
        if stored['sha256']!=digest or hashlib.sha256(received).hexdigest()!=digest:
            raise RuntimeError('등록 후 원본 해시 확인에 실패했습니다.')
        results.append({'id':stored['id'],'branch':stored['branch'],'year':stored['year'],'kind':stored['kind'],
                        'sha256':digest,'size':len(received),'revision':stored['revision']})
    print(json.dumps({'published':True,'verified':results},ensure_ascii=False))


if __name__=='__main__':main()
