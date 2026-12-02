"""Read the reviewed borrowing balances from the private service volume."""
import json
import os
from pathlib import Path
from urllib.parse import urlsplit

import support_applications

ENDPOINT = '/api/borrowing-balances'


def read_snapshot():
    folder = Path('/data') if Path('/data').is_dir() else Path(__file__).parent / '.local'
    path = Path(os.getenv('BORROWING_BALANCES_PATH', folder / 'borrowing-balances.json'))
    return json.loads(path.read_bytes())


def handle(handler, method):
    if urlsplit(handler.path).path != ENDPOINT:
        return False
    try:
        payload = read_snapshot()
        status = 200
    except (OSError, ValueError):
        status = 503
        payload = {'error': '원금 대조 자료를 불러오지 못했습니다.'}
    support_applications.send_json(handler, status, payload, head=method == 'HEAD')
    return True
