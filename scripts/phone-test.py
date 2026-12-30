"""Drives the release APK on a connected Android device or emulator against a server on this computer.

Sign in, set a reminder, lose the connection, write, have Android kill the app, start it again, reconnect, sync;
then the reminder arrives with the app closed. Changes the device clock, so use an emulator, not your own phone.
Needs: adb, `pip install uiautomator2==3.15.2`, a freshly seeded server on port 3000.  Usage: phone-test.py <apk> <screenshot folder>
"""
import datetime, json, os, re, subprocess, sys, time, urllib.request
import xml.etree.ElementTree as ET

import uiautomator2 as u2

APK, SHOTS = sys.argv[1], sys.argv[2]
PKG, SERVER = 'com.mindful.mindful', 'http://localhost:3000'
EMAIL, PASSWORD = 'asha@demo.local', 'DemoUser#2026'
TITLE = 'Written with no connection'
os.makedirs(SHOTS, exist_ok=True)


def adb(*args, check=True):
    r = subprocess.run(['adb', *args], capture_output=True, text=True)
    if check and r.returncode:
        raise SystemExit(f'adb {args} failed: {r.stdout}{r.stderr}')
    return r.stdout


def step(text):
    print(f'== {text}', flush=True)


def nodes():
    """(label, class, bounds, clickable) of everything on screen. Flutter puts labels in different attributes per widget."""
    out = []
    for n in ET.fromstring(d.dump_hierarchy()).iter('node'):
        x1, y1, x2, y2 = map(int, re.findall(r'-?\d+', n.get('bounds')))
        out.append(('\n'.join(filter(None, (n.get('text'), n.get('content-desc'), n.get('hint')))), n.get('class'), (x1, y1, x2, y2), n.get('clickable') == 'true'))
    # A slow emulator's own apps can freeze and cover ours with a dialog. A freeze of ours must fail the test.
    if any(re.search("isn't responding", n[0]) and 'Mindful' not in n[0] for n in out):
        d(text='Wait').click_exists(timeout=2)
        return []
    return out


def find(pattern, timeout=20, scroll=False, clickable=False):
    """Waits for a label with the pattern (at its start, for something to tap); the smallest match is the most specific."""
    matches = re.match if clickable else re.search
    end = time.time() + timeout
    while time.time() < end:
        seen = nodes()
        hits = [n for n in seen if matches(pattern, n[0]) and n[2][3] > n[2][1] and (n[3] or not clickable)]
        if hits:
            return min(hits, key=lambda n: (n[2][2] - n[2][0]) * (n[2][3] - n[2][1]))
        if scroll:
            d.swipe_ext('up', scale=0.5)
        time.sleep(0.4)
    d.screenshot(f'{SHOTS}/failure.png')
    raise SystemExit(f'not on screen: {pattern!r}\non screen: {[n[0] for n in nodes() if n[0]]}')


def tap(pattern, **kw):
    x1, y1, x2, y2 = find(pattern, clickable=True, **kw)[2]
    d.click((x1 + x2) // 2, (y1 + y2) // 2)
    time.sleep(0.6)


def type_into(index, text):
    end = time.time() + 20
    while len(fields := [n for n in nodes() if n[1] == 'android.widget.EditText']) <= index:
        if time.time() > end:
            d.screenshot(f'{SHOTS}/failure.png')
            raise SystemExit(f'no text field {index}\non screen: {[(n[0], n[1]) for n in nodes() if n[0]]}')
        time.sleep(0.4)
    x1, y1, x2, y2 = fields[index][2]
    d.click((x1 + x2) // 2, (y1 + y2) // 2)
    time.sleep(0.8)
    # Not `adb shell input text`: a slow emulator drops all but the first key.
    d(className='android.widget.EditText', instance=index).set_text(text)
    time.sleep(0.4)


def hide_keyboard():
    if 'mInputShown=true' in adb('shell', 'dumpsys input_method'):
        d.press('back')
        time.sleep(0.6)


def shot(name):
    time.sleep(0.8)
    d.screenshot(f'{SHOTS}/{name}.png')


def tab(name):
    tap(rf'{name}\s*\n?Tab \d')


def start():
    adb('shell', 'am', 'start', '-n', f'{PKG}/.MainActivity')


def kill():
    """As Android does to reclaim memory. A force-stop would also cancel alarms, which a real kill does not."""
    d.press('home')
    end = time.time() + 40
    while adb('shell', 'pidof', PKG, check=False).strip():
        assert time.time() < end, 'the app is still running'
        time.sleep(2)  # Android refuses until the app has finished going to the background
        adb('shell', 'am', 'kill', PKG)


def alarms():
    return len(re.findall(rf'RTC_WAKEUP #\d+: Alarm\{{[^}}]*{re.escape(PKG)}', adb('shell', 'dumpsys', 'alarm')))


def server_entries():
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor())
    headers = {'content-type': 'application/json', 'x-mh-client': '1'}
    opener.open(urllib.request.Request(f'{SERVER}/api/auth/login', json.dumps({'email': EMAIL, 'password': PASSWORD}).encode(), headers))
    records = json.load(opener.open(f'{SERVER}/api/sync/pull?since=0'))['records']
    return [r['data'] for r in records if r['kind'] == 'journal' and r['data'].get('title') == TITLE]


step('install and sign in')
adb('install', '-r', APK)
adb('reverse', 'tcp:3000', 'tcp:3000')
adb('logcat', '-c')
adb('shell', 'settings', 'put', 'secure', 'autofill_service', 'null')  # its popup covers the sign-in fields
d = u2.connect()
start()
find('Email', timeout=60)
shot('01-sign-in')
type_into(0, EMAIL)
type_into(1, PASSWORD)
hide_keyboard()
tap('Sign in$', scroll=True)
find('Synced', timeout=40)
shot('02-today')

step('look at each screen')
for i, name in enumerate(['Journal', 'Activities', 'Chat', 'Me'], 3):
    tab(name)
    shot(f'0{i}-{name.lower()}')
for i, (name, title) in enumerate([('Self reflection', 'self-reflection'), ('Dashboard', 'dashboard'), ('Professional sessions', 'sessions'), ('Events near you', 'events'), ('About me', 'about-me'), ('Consent centre', 'consent')], 7):
    tap(name)
    time.sleep(1)
    shot(f'{i:02}-{title}')
    d.press('back')
    time.sleep(0.6)

step('set a reminder')
tap('Settings and your data', scroll=True)
shot('12-settings')
tap('Turn on reminder', scroll=True)
tap('OK$')
tap('Allow$')
if any(n[0] == 'Allow' for n in nodes()):  # tapped while the dialog was still sliding in
    tap('Allow$')
find('Reminder set for', timeout=20)
shot('13-reminder')
count = alarms()
print('alarms', count)
assert 13 <= count <= 14, f'{count} reminders scheduled'
d.press('back')

step('breathing')
tab('Activities')
tap('.*[Bb]reathing')
tap('Start$', scroll=True)
time.sleep(3)
shot('14-breathing')
d.press('back')

step('offline: write an entry, then Android kills the app')
adb('reverse', '--remove-all')
find('Offline', timeout=60)
tab('Journal')
tap('New entry')
type_into(0, TITLE)
type_into(1, 'Saved on the phone first')
hide_keyboard()
tap('Save$', scroll=True)
find('aved on this device', timeout=20)
shot('15-saved-offline')
d.press('back')
kill()
start()
find('Offline · 1 to sync', timeout=60)
tab('Me')
tap('Dashboard')
find('last updated', timeout=20)
shot('16-dashboard-offline')
d.press('back')
tab('Journal')
find(TITLE)
find('Not synced yet')
shot('17-journal-after-restart')
assert server_entries() == [], 'nothing should have reached the server yet'

step('reconnect')
adb('reverse', 'tcp:3000', 'tcp:3000')
find('Synced', timeout=90)
assert len(server_entries()) == 1, server_entries()

step('the reminder arrives with the app closed')
kill()
assert alarms() == count, 'reminders were lost when the app was killed'
adb('root')
adb('wait-for-device')
time.sleep(2)
adb('shell', 'settings', 'put', 'global', 'auto_time', '0')
tomorrow = datetime.date.fromisoformat(adb('shell', 'date', '+%F').strip()) + datetime.timedelta(days=1)
adb('shell', f"date {tomorrow:%m%d}2130{tomorrow:%Y}.00 && am broadcast -a android.intent.action.TIME_SET")
end = time.time() + 60
while 'Time for your check-in' not in adb('shell', 'dumpsys notification --noredact'):
    assert time.time() < end, 'no reminder appeared'
    time.sleep(2)
adb('shell', 'cmd', 'statusbar', 'expand-notifications')
time.sleep(2)
subprocess.run(['adb', 'exec-out', 'screencap', '-p'], stdout=open(f'{SHOTS}/18-reminder-app-closed.png', 'wb'), check=True)

crashes = [l for l in adb('logcat', '-d', '-b', 'crash').splitlines() if PKG in l]
crashes += [l for l in adb('logcat', '-d').splitlines() if f'ANR in {PKG}' in l]
assert not crashes, '\n'.join(crashes)
print('phone test passed')
