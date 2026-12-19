# /// script
# requires-python = ">=3.12"
# ///
"""Load data into the API.

Reads a JSON file {"sales": [...], "receivables": [...], "adjustments": [...]} and sends it in batches of up to 500,
in that order (a REFUND requires the sale to be stored first). Resending the same file is safe: the API returns the
items as `duplicates`.

Authentication: OAuth2 client credentials (CLIENT_ID / CLIENT_SECRET). The token is renewed once on a 401.

Usage: CLIENT_ID=tenant-a CLIENT_SECRET=dev-secret-a uv run load.py examples/sample.json
       (default API_URL: http://localhost:3040)
"""

import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request

API_URL = os.environ.get("API_URL", "http://localhost:3040")
ORDER = ["sales", "receivables", "adjustments"]
BATCH = 500  # contract limit


def request(req: urllib.request.Request) -> dict:
    with urllib.request.urlopen(req, timeout=60) as response:
        return json.load(response)


def get_token(client_id: str, client_secret: str) -> str:
    body = urllib.parse.urlencode(
        {"grant_type": "client_credentials", "client_id": client_id, "client_secret": client_secret}
    ).encode()
    try:
        return request(urllib.request.Request(f"{API_URL}/oauth/token", data=body, method="POST"))["access_token"]
    except urllib.error.HTTPError as error:
        sys.exit(f"token: HTTP {error.code}\n{error.read().decode()}")


class Client:
    def __init__(self, client_id: str, client_secret: str):
        self.credentials = (client_id, client_secret)
        self.token = get_token(*self.credentials)

    def send(self, resource: str, items: list[dict], retry: bool = True) -> dict:
        req = urllib.request.Request(
            f"{API_URL}/v1/{resource}",
            data=json.dumps(items).encode(),
            method="POST",
            headers={"Content-Type": "application/json", "Authorization": f"Bearer {self.token}"},
        )
        try:
            return request(req)
        except urllib.error.HTTPError as error:
            if error.code == 401 and retry:  # token expired during a long load
                self.token = get_token(*self.credentials)
                return self.send(resource, items, retry=False)
            sys.exit(f"{resource}: HTTP {error.code}\n{error.read().decode()}")


def main(path: str) -> None:
    client_id = os.environ.get("CLIENT_ID") or sys.exit("set CLIENT_ID")
    client_secret = os.environ.get("CLIENT_SECRET") or sys.exit("set CLIENT_SECRET")
    with open(path, encoding="utf-8") as file:
        data = json.load(file)
    if unknown := set(data) - set(ORDER):
        sys.exit(f"unknown keys in the file: {sorted(unknown)}")
    client = Client(client_id, client_secret)
    for resource in ORDER:
        items = data.get(resource, [])
        for start in range(0, len(items), BATCH):
            r = client.send(resource, items[start : start + BATCH])
            print(
                f"{resource}: {len(r['inserted'])} inserted, {len(r['duplicates'])} duplicates, "
                f"{len(r['conflicts'])} conflicts"
            )
            if r["conflicts"]:
                print(f"  conflicts (same id, different content; the 1st version was kept): {r['conflicts'][:10]}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
