"""Create a new host-only environment before Compose initialization."""
import os
import re
import secrets
import sys
from pathlib import Path

def create(domain, version, digest, destination):
    if not re.fullmatch(r"(?:[a-z0-9][a-z0-9-]{0,62}\.)+[a-z]{2,63}", domain):
        raise ValueError("Supply the approved DNS hostname")
    if version.startswith("provisional-") or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,79}", version):
        raise ValueError("Require a final candidate version")
    if not re.fullmatch("[a-f0-9]{64}", digest):
        raise ValueError("Missing reviewed digest")
    values=dict(APP_ENV="production", APP_MODE="production", DEV_AUTO_USER="false",
                ALLOW_OVERRIDE="false", YOUTUBE_APPROVED="false", YT_GRANTS="{}",
                YT_RETENTION_DAYS="0", DOMAIN=domain, ORIGIN="https://"+domain,
                MODEL_VERSION=version, TRUSTED_MANIFEST_SHA256=digest)
    for key in ("POSTGRES_PASSWORD","INTERNAL_TOKEN","REPORT_SECRET"):
        values[key]=secrets.token_hex(48)
    with open(Path(destination),"x",opener=lambda path, flags: os.open(path, flags, 0o600)) as f:
        for key,value in values.items():
            print(f"{key}={value}",file=f)

if __name__=="__main__":
    create(*sys.argv[1:])
