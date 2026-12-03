"""One-time Coolify transfer; prints no environment variable values."""
import json
import os
import urllib.request
from email.utils import parseaddr

base = os.environ['COOLIFY_API_BASE_URL'].rstrip('/') + '/api/v1'
token = os.environ['COOLIFY_API_TOKEN']
target = os.environ['COOLIFY_SERVICE_UUID']


def request(path, method='GET', payload=None):
    body = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(
        base + path,
        data=body,
        method=method,
        headers={
            'Authorization': 'Bearer ' + token,
            'Accept': 'application/json',
            **({'Content-Type': 'application/json'} if body else {}),
        },
    )
    with urllib.request.urlopen(req, timeout=30) as response:
        return response.status, json.load(response)


_, services = request('/services')
if isinstance(services, dict):
    services = services.get('data', [])
sources = [s for s in services if s.get('name', '').lower() == 'selecta']
if len(sources) != 1:
    sources = [s for s in services if 'selecta' in s.get('name', '').lower() and 'staging' not in s.get('name', '').lower()]
if len(sources) != 1:
    raise RuntimeError('Could not identify exactly one production Selecta service.')
_, envs = request('/services/' + sources[0]['uuid'] + '/envs')
if isinstance(envs, dict):
    envs = envs.get('data', [])


def value_for(key):
    matches = [e for e in envs if e.get('key') == key]
    if len(matches) != 1 or matches[0].get('is_shown_once'):
        raise RuntimeError(key + ' is missing or locked; Coolify does not expose its value for copying.')
    return matches[0].get('real_value') or matches[0].get('value') or ''


resend_key = value_for('RESEND_API_KEY')
if not resend_key.startswith('re_'):
    raise RuntimeError('Selecta Resend key is unavailable or redacted.')
source_from = value_for('MAIL_FROM')
sender_address = parseaddr(source_from)[1]
if not sender_address:
    raise RuntimeError('Selecta sender is unavailable.')
sender = 'Cluehunt <' + sender_address + '>'

status, _ = request('/services/' + target + '/envs/bulk', 'PATCH', {
    'data': [
        {'key': 'RESEND_API_KEY', 'value': resend_key, 'is_shown_once': True},
        {'key': 'MAIL_FROM', 'value': sender},
    ]
})
if status != 201:
    raise RuntimeError('Coolify rejected the environment update.')
_, target_envs = request('/services/' + target + '/envs')
if isinstance(target_envs, dict):
    target_envs = target_envs.get('data', [])
if not {'RESEND_API_KEY', 'MAIL_FROM'}.issubset({e.get('key') for e in target_envs}):
    raise RuntimeError('The Cluehunt service does not list both mail settings after the update.')
print('Cluehunt Resend settings copied from Selecta; no values printed.')
