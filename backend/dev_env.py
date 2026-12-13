"""Create a local .env once, without printing secrets."""
import secrets
from pathlib import Path

def main():
    template=Path(".env.example").read_text()
    with Path(".env").open("x") as outfile:
        for line in template.splitlines():
            if line in ("POSTGRES_PASSWORD=","INTERNAL_TOKEN=","REPORT_SECRET="):
                line+=secrets.token_hex(32)
            print(line,file=outfile)

if __name__=="__main__":
    main()
