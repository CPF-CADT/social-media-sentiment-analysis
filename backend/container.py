"""Read generated local credentials inside Compose before dropping privileges."""
from pathlib import Path
import os
import secrets
import sys

root = Path("/run/creator")
names = ["POSTGRES_PASSWORD", "INTERNAL_TOKEN", "REPORT_SECRET"]

def main():
    if sys.argv[1] == "initialize":
        for name in names:
            file = root / name
            supplied = os.getenv(name)
            if os.getenv("APP_ENV") == "production" and (
                not supplied or len(supplied.strip()) < 32 or supplied != supplied.strip()
                or sum(os.getenv(key) == supplied for key in names) != 1
            ):
                raise SystemExit(f"Require a distinct production secret of at least 32 characters for {name}")
            if not file.exists():
                file.write_text(supplied or secrets.token_hex(32))
                file.chmod(0o600)
            if supplied and file.read_text() != supplied:
                raise SystemExit(f"Rotate {name} explicitly before restarting")
        # Expose only one credential to each downstream container.
        for folder,name,mode in (("/run/pg-secret","POSTGRES_PASSWORD",0o444),
                                 ("/run/ml-secret","INTERNAL_TOKEN",0o600)):
            destination=Path(folder)/name
            destination.write_bytes((root/name).read_bytes())
            destination.chmod(mode)
        return
    import pwd
    from urllib.parse import quote
    for name in names:
        if name == "INTERNAL_TOKEN" or sys.argv[1] != "inference":
            os.environ[name] = (root / name).read_text().strip()
    if sys.argv[1] != "inference":
        password = quote(os.environ.pop("POSTGRES_PASSWORD"), safe="")
        os.environ["DATABASE_URL"] = f"postgresql+psycopg://creator:{password}@postgres:5432/creator"
    user = pwd.getpwnam("insights")
    os.setgroups([])
    os.setgid(user.pw_gid)
    os.setuid(user.pw_uid)
    os.environ["HOME"] = user.pw_dir
    if sys.argv[1] == "app":
        from backend.runtime import validate_environment
        validate_environment()
    os.execvp(sys.argv[2], sys.argv[2:])

if __name__ == "__main__":
    main()
