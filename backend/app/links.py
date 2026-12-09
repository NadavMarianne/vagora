"""Links for invite codes (decision 0032), like https://vagora-api-prod.vercel.app/join/K7Q4M2XP.

On a phone with the app, Android opens the app straight on the code: the app says it handles
these links, and /.well-known/assetlinks.json proves this backend agrees. Anywhere else, the link
opens a small page with a button that opens the app, and a download link for those without it.
The page shows only the code, never its message or gift: anyone can open a link.
"""

import html
import json
from pathlib import Path
from urllib.parse import quote

from fastapi import APIRouter, Request
from fastapi.responses import FileResponse, HTMLResponse

from app.codes import clean, show
from app.config import settings

router = APIRouter(tags=["links"])

PACKAGE = "com.vagora.app"
# SHA-256 of the certificate the app is signed with (by EAS). Public: it identifies the app.
APP_CERTIFICATE = ":".join(
    "02AFC4C5BA21FB6A6171E54D564107999AB24E6DCCFB6FC515B3E83833ECA06B"[i : i + 2]
    for i in range(0, 64, 2)
)


@router.get("/.well-known/assetlinks.json")
def asset_links() -> list[dict]:
    """Tells Android that the vagora app may open this backend's links."""
    return [
        {
            "relation": ["delegate_permission/common.handle_all_urls"],
            "target": {
                "namespace": "android_app",
                "package_name": PACKAGE,
                "sha256_cert_fingerprints": [APP_CERTIFICATE],
            },
        }
    ]


PAGE = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>A vagora code for you</title>
<link rel="icon" href="{base}/favicon.png">
<meta property="og:site_name" content="vagora">
<meta property="og:title" content="A vagora code for you">
<meta property="og:description" content="Tap to open it in the vagora app.">
<meta property="og:image" content="{base}/icon.png">
<meta property="og:image:width" content="1024">
<meta property="og:image:height" content="1024">
<style>
  body {{ margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
         background: #030619; color: #fff; font-family: system-ui, sans-serif; }}
  main {{ max-width: 420px; padding: 32px 24px; text-align: center; }}
  img {{ width: 96px; height: 96px; border-radius: 22px; }}
  h1 {{ font-size: 26px; margin: 16px 0 8px; }}
  p {{ color: #ffffffcc; line-height: 1.5; }}
  .code {{ font-size: 34px; font-weight: 700; letter-spacing: 4px; color: #f5c84c;
           margin: 20px 0; }}
  a.button {{ display: block; margin: 12px 0; padding: 14px; border-radius: 12px;
              font-weight: 700; text-decoration: none; }}
  .open {{ background: #f5c84c; color: #030619; }}
  .get {{ border: 2px solid #f5c84c; color: #f5c84c; }}
</style>
</head>
<body>
<main>
  <img src="{base}/icon.png" alt="">
  <h1>You've got a vagora code</h1>
  <div class="code">{code}</div>
  <a class="button open" href="{open_url}">Open it in the app</a>
  {download}
  <p>Already have the app? Tap "Open it in the app". Otherwise, get the app, sign up, and come back
  to this link, or enter the code under "Have a code?".</p>
</main>
<script>
  // Opened on an Android phone: try the app right away. If that doesn't work (no app, or the
  // browser won't open apps without a tap), it lands back on this page (?page=1), never on the
  // download: only a tap on "Get the app" downloads.
  if (/Android/i.test(navigator.userAgent) && !location.search.includes("page=1")) {{
    location.href = {auto_url_js};
  }}
</script>
</body>
</html>
"""

STATIC = Path(__file__).parent / "static"


def base_url(request: Request) -> str:
    """This backend's own address, as the person reached it."""
    host = request.headers.get("x-forwarded-host") or request.headers.get("host", "")
    scheme = request.headers.get("x-forwarded-proto") or request.url.scheme
    return f"{scheme}://{host}"


@router.get("/icon.png", include_in_schema=False)
def icon() -> FileResponse:
    return FileResponse(STATIC / "icon.png", headers={"cache-control": "public, max-age=86400"})


@router.get("/favicon.png", include_in_schema=False)
def favicon() -> FileResponse:
    return FileResponse(STATIC / "favicon.png", headers={"cache-control": "public, max-age=86400"})


@router.get("/join/{typed}", response_class=HTMLResponse)
def join_page(typed: str, request: Request) -> HTMLResponse:
    """The page a code's link opens when the app doesn't open it by itself."""
    code = clean(typed)[:8]
    base = base_url(request)
    # Opens the app on the code. The automatic try falls back to this page, because a browser can
    # refuse to open an app without a tap and would then download for someone who has the app.
    # The button is a tap, so without the app it goes to the download (if there is one).
    page_again = f"{base}/join/{code}?page=1"

    def app_url(fallback: str) -> str:
        return (
            f"intent://join/{code}#Intent;scheme=vagora;package={PACKAGE};"
            f"S.browser_fallback_url={quote(fallback, safe='')};end"
        )

    open_url = app_url(settings.apk_url or page_again)
    download = (
        f'<a class="button get" href="{html.escape(settings.apk_url)}">Get the app</a>'
        if settings.apk_url
        else "<p>Don't have the app yet? Ask the person who sent you this link.</p>"
    )
    page = PAGE.format(
        base=html.escape(base),
        code=html.escape(show(code)) if len(code) == 8 else html.escape(code),
        open_url=html.escape(open_url),
        auto_url_js=json.dumps(app_url(page_again)),
        download=download,
    )
    return HTMLResponse(page)
