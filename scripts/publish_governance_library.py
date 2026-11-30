"""Register local originals and review notes without putting documents in Git."""
import argparse
import base64
import hashlib
import json
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import governance_library as library
from publish_business_plan_library import session,request

def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('manifest',type=Path);parser.add_argument('--reviews',type=Path);parser.add_argument('--publish',action='store_true');args=parser.parse_args()
    entries=json.loads(args.manifest.read_text(encoding='utf8'));results=[]
    for entry in entries:
        path=Path(entry['path']);raw=path.read_bytes();digest=hashlib.sha256(raw).hexdigest()
        body={k:v for k,v in entry.items() if k!='path'};body.update(filename=path.name,contentBase64=base64.b64encode(raw).decode(),expectedRevision=0)
        library.files.file_data(body,library.MAX_FILE)
        if not args.publish:continue
        cookie=session();before=json.loads(request(cookie,library.PREFIX))['documents']
        records=[d for d in before if all(d[k]==body[k] for k in ('branch','kind','recordKey'))]
        if records and not any(d['sha256']==digest for d in records):raise RuntimeError('같은 자료의 다른 원본이 있습니다. 등록 대상·버전을 먼저 확인해주세요.')
        body['expectedRevision']=max((d['revision'] for d in records),default=0)
        stored=json.loads(request(cookie,library.PREFIX,body))['document'];received=request(cookie,stored['downloadUrl'])
        if hashlib.sha256(received).hexdigest()!=digest or stored['sha256']!=digest:raise RuntimeError('원본 해시 대조 실패')
        results.append({k:stored[k] for k in ('id','branch','kind','recordKey','size','sha256','revision')});print(json.dumps({'verified':len(results),'branch':stored['branch'],'kind':stored['kind'],'size':len(received)},ensure_ascii=False),flush=True)
    if args.reviews and args.publish:
        cookie=session()
        for review in json.loads(args.reviews.read_text(encoding='utf8')):
            old=json.loads(request(cookie,library.PREFIX))['reviews'];version=next((r['revision'] for r in old if r['branch']==review['branch']),0)
            result=json.loads(request(cookie,library.PREFIX+'/reviews',dict(review,expectedRevision=version)))
            print(json.dumps({'review':result['review']['branch'],'revision':result['review']['revision']}),flush=True)
    output={'published':args.publish,'validated':len(entries),'verified':results}
    args.manifest.with_name('governance_upload_result.json').write_text(json.dumps(output,ensure_ascii=False,indent=2),encoding='utf8')
    print(json.dumps({'published':args.publish,'validated':len(entries),'verified':len(results)}))
if __name__=='__main__':main()
