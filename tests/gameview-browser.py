"""Browser/GPU checks using installed Playwright and Chromium; optionally pass a Peace Walker data folder.

    python tests/gameview-browser.py [GAME_FOLDER] [OUTPUT_FOLDER]
The server binds loopback only. No game data is required for renderer checks.
"""
import json
import os
from pathlib import Path
import socket
import subprocess
import struct
import sys
import time
import urllib.request
from playwright.sync_api import sync_playwright

repo = Path(__file__).resolve().parent.parent
data = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else repo / 'assets'
out = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else None
if out:
    out.mkdir(parents=True, exist_ok=True)
with socket.socket() as sock:
    sock.bind(('127.0.0.1', 0))
    port = sock.getsockname()[1]
server = subprocess.Popen([sys.executable, str(repo / 'tests' / 'serve.py'), str(data), '--port', str(port)])
base = f'http://127.0.0.1:{port}'
try:
    for _ in range(100):
        try:
            urllib.request.urlopen(base, timeout=1).close()
            break
        except OSError:
            time.sleep(0.1)
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        page = browser.new_page(viewport={'width': 1600, 'height': 1000})
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(base + '/tests/render.html')
        page.wait_for_function("document.title.startsWith('PASS') || document.title.startsWith('FAIL')")
        result = page.locator('#results').inner_text()
        assert page.title().startswith('PASS'), result
        print(result)
        if len(sys.argv) > 1:
            folder = data.name + '/stage/r_title/Dar'
            page.goto(base + '/?dev=' + base + '/data&folder=' + folder + '&file=pw_pausemenu_option_string.la3')
            page.wait_for_function('window.__la2ready === true', timeout=180000)
            page.wait_for_function('window.__la2?.S.la?.la3 && window.__la2.S.file.path.endsWith("pw_pausemenu_option_string.la3")')
            page.select_option('#scale', '1')
            page.select_option('#action', '-1')
            def status():
                return page.evaluate('''() => { const { S, crop } = window.__la2; return {
                  file: S.file.path, auto: crop.isAuto(), view: crop.outputView(), clip: S.scene.gameClip(),
                  width: document.querySelector('#view').width, height: document.querySelector('#view').height
                }; }''')
            initial = status()
            assert initial['auto'] and initial['width'] == 480 and initial['height'] == 272, initial
            assert initial['clip'] == {'x': 87, 'y': 39, 'w': 119, 'h': 211}, initial
            # The named option action sets the hidden marker height to 16; output framing stays stable.
            action_id = page.evaluate('window.__la2.S.la.named.get(0xBFE1F8)')
            assert action_id is not None
            page.select_option('#action', str(action_id))
            action = status()
            assert action['clip'] == {'x': 87, 'y': 39, 'w': 119, 'h': 16}, action
            assert action['width'] == 480 and action['height'] == 272
            pixels = page.evaluate('''() => {
              window.__la2.render(null, false);
              const px = window.__la2.renderer().pixels(); let outside = 0, inside = 0;
              for (let y = 0; y < px.h; y++) for (let x = 0; x < px.w; x++) {
                if (!px.rgba[(y * px.w + x) * 4 + 3]) continue;
                if (x >= 87 && x < 206 && y >= 39 && y < 55) inside++; else outside++;
              }
              return { outside, inside };
            }''')
            assert pixels['outside'] == 0, pixels
            for button, name in [('#exportPng', 'auto-crop-frame.png'), ('#exportAnim', 'auto-crop-animation.png')]:
                if button == '#exportAnim':
                    page.select_option('#exportFmt', 'apng')
                with page.expect_download(timeout=60000) as download_info:
                    page.click(button)
                download = download_info.value
                png = Path(download.path()).read_bytes()
                assert png[:8] == b'\x89PNG\r\n\x1a\n'
                assert struct.unpack('>II', png[16:24]) == (480, 272)
                if out:
                    download.save_as(str(out / name))
            if out:
                page.screenshot(path=str(out / 'auto-crop.png'))
            page.uncheck('#cropAuto')
            assert not status()['auto']
            if out:
                page.screenshot(path=str(out / 'full-layout.png'))
            page.check('#cropAuto')
            page.click('#cropSelect')
            assert page.evaluate('window.__la2.crop.selecting')
            page.keyboard.press('Escape')
            assert status()['auto']
            page.click('#cropReset')
            assert not status()['auto']
            print('PASS real Peace Walker layout: auto screen, hidden action clip, toggle, selection cancellation and Reset')
            print(json.dumps({'initial': initial, 'action': action}))
            # A HUD keeps the game screen even when its initial artwork bounds are smaller.
            page.evaluate('''async () => {
              const f = window.__la2.S.files.find(f => f.path.endsWith('/pw_keyhelp.la3'));
              if (!f) throw new Error('Missing keyhelp fixture');
              await window.__la2.openFile(f);
            }''')
            page.select_option('#action', '-1')
            hud = status()
            assert hud['auto'] and hud['width'] == 480 and hud['height'] == 272, hud
            if out:
                page.screenshot(path=str(out / 'keyhelp-auto.png'))
            page.uncheck('#cropAuto')
            full = status()
            assert full['view'] == page.evaluate('window.__la2.S.scene.bounds()'), full
            assert full['width'] != 480 or full['height'] != 272, full
            if out:
                page.screenshot(path=str(out / 'keyhelp-full.png'))
            print('PASS real HUD framing, PNG and APNG downloads')
        assert not errors, errors
        browser.close()
finally:
    server.terminate()
    server.wait(timeout=10)
