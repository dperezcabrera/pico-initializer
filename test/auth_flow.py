"""A token issued by the configured issuer must get past the generated app's auth.

Run from a generated project: python auth_flow.py ISSUER_URL APP_URL EMAIL PASSWORD
"""

import sys

import httpx
import jwt

issuer, app, email, password = sys.argv[1:]
r = httpx.post(f"{issuer}/api/v1/auth/login", json={"email": email, "password": password})
assert r.status_code == 200, r.text
token = r.json()["access_token"]
assert jwt.get_unverified_header(token)["alg"] == "ML-DSA-87"

url = f"{app}/api/secure/greet/bob"
assert httpx.get(url).status_code == 401
r = httpx.get(url, headers={"Authorization": f"Bearer {token}"})
# 403 = the token was accepted and only the "user" role is missing
assert r.status_code in (200, 403), r.text
print(f"auth flow OK: {r.status_code}")
