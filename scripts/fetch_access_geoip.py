"""Build the offline city database from the current DB-IP Lite release."""
import gzip
from datetime import date, timedelta
from pathlib import Path
import shutil
import sys
from urllib.error import HTTPError
from urllib.request import Request, urlopen

def install(destination):
    today = date.today().replace(day=1)
    destination.parent.mkdir(parents=True, exist_ok=True)
    temporary = destination.with_suffix('.tmp')
    try:
        for month in (today, today - timedelta(days=1)):
            url = f'https://download.db-ip.com/free/dbip-city-lite-{month:%Y-%m}.mmdb.gz'
            try:
                request = Request(url, headers={'User-Agent': 'TheVida/1.0 (IP access map; app.aivida.tech)'})
                response = urlopen(request, timeout=90)
            except HTTPError as exc:
                if exc.code == 404:
                    continue
                raise
            with response, gzip.GzipFile(fileobj=response) as database, temporary.open('wb') as output:
                shutil.copyfileobj(database, output)
            with temporary.open('rb') as saved:
                saved.seek(-131072, 2)
                if b'MaxMind.com' not in saved.read():
                    raise ValueError('Invalid city database')
            temporary.replace(destination)
            print(f'Installed DB-IP City Lite {month:%Y-%m}')
            return
        raise RuntimeError('Current and previous DB-IP City Lite releases unavailable')
    finally:
        temporary.unlink(missing_ok=True)


if __name__ == '__main__':
    install(Path(sys.argv[1]))
