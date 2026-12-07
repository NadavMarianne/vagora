"""Links for invite codes (decision 0032), like https://vagora-api-prod.vercel.app/join/K7Q4M2XP.

On a phone with the app, Android opens the app straight on the code: the app says it handles
these links, and /.well-known/assetlinks.json proves this backend agrees. Anywhere else, the link
opens a small page with a button that opens the app, and a download link for those without it.
The page shows only the code, never its message or gift: anyone can open a link.
"""

import html
from urllib.parse import quote

from fastapi import APIRouter
from fastapi.responses import HTMLResponse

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
<style>
  body {{ margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
         background: #030619; color: #fff; font-family: system-ui, sans-serif; }}
  main {{ max-width: 420px; padding: 32px 24px; text-align: center; }}
  h1 {{ font-size: 26px; margin: 0 0 8px; }}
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
  <h1>You've got a vagora code</h1>
  <div class="code">{code}</div>
  <a class="button open" href="{open_url}">Open it in the app</a>
  {download}
  <p>Already have the app? Tap "Open it in the app". Otherwise, get the app, sign up, and come back
  to this link, or enter the code under "Have a code?".</p>
</main>
</body>
</html>
"""


@router.get("/join/{typed}", response_class=HTMLResponse)
def join_page(typed: str) -> str:
    """The page a code's link opens when the app doesn't open it by itself."""
    code = clean(typed)[:8]
    # Opens the app on the code. If the app isn't installed, the browser goes to the download.
    fallback = (
        f";S.browser_fallback_url={quote(settings.apk_url, safe='')}" if settings.apk_url else ""
    )
    open_url = f"intent://join/{code}#Intent;scheme=vagora;package={PACKAGE}{fallback};end"
    download = (
        f'<a class="button get" href="{html.escape(settings.apk_url)}">Get the app</a>'
        if settings.apk_url
        else "<p>Don't have the app yet? Ask the person who sent you this link.</p>"
    )
    return PAGE.format(
        code=html.escape(show(code)) if len(code) == 8 else html.escape(code),
        open_url=html.escape(open_url),
        download=download,
    )
