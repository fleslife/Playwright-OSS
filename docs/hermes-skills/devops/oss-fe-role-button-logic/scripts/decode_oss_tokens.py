#!/usr/bin/env python3
"""Decode OSS staging tokens from a copied cURL.

Usage:
    python decode_oss_tokens.py '<JWT>' '<verification_token>'

Why: a 403 on /stg/v1/webform/submitNotifikasi is most often caused by a
stale `verification_token` (~40 min, single use) while the JWT
Authorization is still valid (~3 h). This prints both expiry times in WIB
so they can be compared with the current clock, plus the token's role and
username, which decide whether the account may run the action at all.
"""

import base64
import datetime
import json
import sys

WIB = datetime.timezone(datetime.timedelta(hours=7))


def b64d(s: str) -> bytes:
    s = s.strip().strip('"').strip("'")
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def wib(epoch: int) -> str:
    return datetime.datetime.fromtimestamp(int(epoch), WIB).strftime("%Y-%m-%d %H:%M:%S WIB")


def main() -> int:
    if len(sys.argv) < 2:
        print(__doc__)
        return 2

    jwt = sys.argv[1]
    parts = jwt.split(".")
    if len(parts) < 2:
        print("not a JWT: expected header.payload.signature")
        return 2

    payload = json.loads(b64d(parts[1]))
    data = payload.get("data", {})
    print("=== JWT payload ===")
    print(json.dumps(payload, indent=1, ensure_ascii=False))
    print("username      :", data.get("username"))
    print("id_profile    :", data.get("id_profile"))
    print("roles         :", data.get("roles"))
    print("iat           :", wib(payload["iat"]) if "iat" in payload else "-")
    print("exp (JWT)     :", wib(payload["exp"]) if "exp" in payload else "-")

    if len(sys.argv) > 2:
        vt = sys.argv[2]
        print("\n=== verification_token ===")
        try:
            raw = base64.b64decode(vt.strip().strip('"').strip("'")).decode("utf-8", "replace")
        except Exception as exc:  # noqa: BLE001
            print("cannot decode:", exc)
            return 1
        print(raw)
        fields = raw.split(":")
        if len(fields) >= 3 and fields[2].isdigit():
            print("id_permohonan_izin :", fields[0])
            print("id_profile         :", fields[1])
            print("exp (verif token)  :", wib(fields[2]))
            print("now                :", datetime.datetime.now(WIB).strftime("%Y-%m-%d %H:%M:%S WIB"))

    print(
        "\nReminder: JWT valid != verification_token valid. "
        "If the verification token has expired, reload the detail page so the FE "
        "mints a fresh one; do not replay the old cURL."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
