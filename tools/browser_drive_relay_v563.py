"""v5.63: personal relay in real Chromium — settings guide, activation, silent renewal.

Fake Apps Script relay, tokeninfo and Drive only; no Google account is used.
"""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import base64
import json
import os
import threading
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'browser-test-results'
OUT.mkdir(exist_ok=True)


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


server = ThreadingHTTPServer(('127.0.0.1', 0), partial(QuietHandler, directory=str(ROOT)))
threading.Thread(target=server.serve_forever, daemon=True).start()
origin = f'http://127.0.0.1:{server.server_port}'
RELAY = 'https://script.google.com/macros/s/AKfycbBROWSERtest_relay-0123456789/exec'
KEY = 'browserTestRelayKey_0123456789'
report = {'cases': [], 'page_errors': [], 'google_login_tested': False}
seen = {'relay': 0, 'auth': []}
gis = """
window.__oauthRequests=[];
window.google={accounts:{oauth2:{
 initTokenClient(config){return {requestAccessToken(options){window.__oauthRequests.push(options)}}},
 hasGrantedAllScopes(){return true},revoke(){}
}}};
"""


def route_request(route):
    req = route.request
    if req.url.startswith(origin):
        route.continue_()
    elif req.url == 'https://accounts.google.com/gsi/client':
        route.fulfill(content_type='application/javascript', body=gis)
    elif req.url.startswith(RELAY):
        seen['relay'] += 1
        ok = f'key={KEY}' in req.url
        body = {'ok': True, 'token': f'RELAY_TOKEN_{seen["relay"]}'} if ok else {'ok': False, 'error': 'key'}
        route.fulfill(content_type='application/json', body=json.dumps(body), headers={'Access-Control-Allow-Origin': '*'})
    elif req.url.startswith('https://oauth2.googleapis.com/tokeninfo'):
        route.fulfill(content_type='application/json', headers={'Access-Control-Allow-Origin': '*'},
                      body=json.dumps({'expires_in': '3000', 'scope': 'https://www.googleapis.com/auth/drive.appdata'}))
    elif req.url.startswith('https://www.googleapis.com/'):
        seen['auth'].append(req.headers.get('authorization', ''))
        route.fulfill(content_type='application/json', body=json.dumps({'files': []} if req.method == 'GET' else {'id': 'f', 'modifiedTime': '2026-11-30T00:00:00Z'}))
    else:
        route.abort()


try:
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, executable_path=os.environ.get('MD_BROWSER_EXECUTABLE') or None,
                                     args=['--no-sandbox', '--disable-dev-shm-usage'])
        context = browser.new_context(viewport={'width': 390, 'height': 844})
        context.route('**/*', route_request)
        page = context.new_page()
        page.on('pageerror', lambda error: report['page_errors'].append(str(error)))
        page.goto(origin, wait_until='load')
        page.wait_for_function("typeof __mdDriveAuthGeneration==='function' && typeof mdDriveRelayActivate==='function'")
        page.get_by_role('button', name='동의합니다', exact=True).click()
        page.wait_for_function("hasAgreedTerms() && !document.getElementById('md-modal-wrap')")
        page.locator('#md-settings-button').click()
        page.locator('#md-drive-relay summary').click()
        script = page.locator('#md-drive-relay-script').input_value()
        manifest = json.loads(page.locator('#md-drive-relay-manifest').input_value())
        assert "const KEY = '" in script and 'ScriptApp.getOAuthToken()' in script
        assert manifest['oauthScopes'] == ['https://www.googleapis.com/auth/drive.appdata']
        assert manifest['webapp'] == {'executeAs': 'USER_DEPLOYING', 'access': 'ANYONE_ANONYMOUS'}
        assert manifest['dependencies']['enabledAdvancedServices'][0]['serviceId'] == 'drive'
        assert 'Drive API(v3)' in page.locator('#md-drive-relay').inner_text()
        assert page.evaluate('Math.max(0,document.documentElement.scrollWidth-innerWidth)') == 0
        page.screenshot(path=str(OUT / 'drive-relay-guide-mobile.png'), full_page=True)
        report['cases'].append('settings guide shows a per-device key in the script and an app-data-only manifest')
        # A wrong key is refused and nothing is saved.
        bad = 'MDRELAY1:' + base64.urlsafe_b64encode(json.dumps({'u': RELAY, 'k': 'wrongKeyWrongKeyWrongKey00'}).encode()).decode().rstrip('=')
        page.fill('#md-drive-relay-input', bad)
        page.get_by_role('button', name='자동 연결 켜기').click()
        page.wait_for_function("!!document.body.innerText.match(/비밀키가 맞지 않습니다/)")
        assert page.evaluate("localStorage.getItem('maritime-drill:drive-relay:v1')") is None
        report['cases'].append('a wrong key is reported and not saved')
        code = 'MDRELAY1:' + base64.urlsafe_b64encode(json.dumps({'u': RELAY, 'k': KEY}).encode()).decode().rstrip('=')
        page.fill('#md-drive-relay-input', code)
        page.get_by_role('button', name='자동 연결 켜기').click()
        page.wait_for_function("!!localStorage.getItem('maritime-drill:drive-relay:v1') && !driveSyncBusy")
        assert page.evaluate('__oauthRequests.length') == 0
        assert page.evaluate("driveSyncLoadSessionToken().access_token").startswith('RELAY_TOKEN_')
        assert any(a.startswith('Bearer RELAY_TOKEN_') for a in seen['auth']), seen['auth']
        page.locator('#md-drive-relay[data-on="1"]').wait_for()
        assert '자동 연결(중계기) 사용 중' in page.locator('#md-drive-relay').inner_text()
        page.screenshot(path=str(OUT / 'drive-relay-on-mobile.png'), full_page=True)
        report['cases'].append('activation saves the relay and Drive calls use the relay token, with no Google window')
        # An expired token comes back silently from the relay on the real polling timer.
        page.clock.install()
        page.evaluate("localStorage.removeItem('maritime-drill:drive-auth:v1')")
        before = seen['relay']
        page.reload(wait_until='load')
        page.wait_for_function("typeof __mdDriveAuthGeneration==='function'")
        for _ in range(60):
            if page.evaluate('driveSyncHasToken()'):
                break
            page.clock.fast_forward(1000)
        assert page.evaluate('driveSyncHasToken()') is True and seen['relay'] > before
        assert page.evaluate('__oauthRequests.length') == 0
        assert page.locator('#md-drive-auth-banner').count() == 0
        report['cases'].append('a missing token is renewed silently by the relay; no banner, no Google window')
        assert not report['page_errors'], report['page_errors']
    report['status'] = 'PASS'
except Exception as error:
    report['status'] = 'FAIL'
    report['error'] = str(error)
    raise
finally:
    (OUT / 'browser-drive-relay-v563.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps(report, ensure_ascii=False, indent=2))
    server.shutdown()
