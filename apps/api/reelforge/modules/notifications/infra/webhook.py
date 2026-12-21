import time
from contextlib import nullcontext

import httpx

from reelforge.modules.notifications.domain import JobEvent, sign
from reelforge.modules.notifications.ports import Channel
from reelforge.modules.providers import Backoff, Call, Retries, request

SIGNATURE_HEADER = "X-Reelforge-Signature"
TIMEOUT = httpx.Timeout(5.0)
BACKOFF = Backoff(initial=1.0, factor=2.0, maximum=4.0, attempts=3)


def webhook(
    url: str,
    secret: str | None = None,
    *,
    client: httpx.Client | None = None,
    retries: Retries | None = None,
) -> Channel:
    chosen = retries or Retries(time.sleep, BACKOFF)

    def send(event: JobEvent) -> None:
        body = event.body()
        headers = {"Content-Type": "application/json", "User-Agent": "reelforge"}
        if secret:
            headers[SIGNATURE_HEADER] = sign(body, secret)
        with nullcontext(client) if client else httpx.Client(timeout=TIMEOUT) as http:
            request(http, Call("POST", url, headers=headers, content=body), chosen)

    return send
