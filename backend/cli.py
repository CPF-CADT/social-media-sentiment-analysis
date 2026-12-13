"""Local operator commands. No passwords or artifact paths accepted through HTTP."""
import sys
from getpass import getpass
from .core import engine,DB,uid,dump
from .auth import create
from .schema import Register
from .worker import purge,erase_comments
from .models_api import remote

def main():
    with engine().begin() as conn:
        db=DB(conn)
        match sys.argv[1:]:
            case ["admin",email]:
                password=getpass()
                if password!=getpass("Repeat password: "):
                    raise SystemExit("Mismatch")
                create(db,Register(email=email,password=password,display_name="Administrator"),"admin")
            case ["register-model"]:
                info=remote()
                if not info.get("manifest_sha256"):
                    raise SystemExit("Expected verified inference manifest digest")
                db.query("LOCK TABLE model_versions IN SHARE ROW EXCLUSIVE MODE")
                prior=db.one("SELECT * FROM model_versions WHERE version=:v",v=info["version"])
                if prior:
                    from .models_api import check
                    check(prior,info)
                    key=prior["id"]
                else:
                    key=uid()
                    db.insert("model_versions",id=key,version=info["version"],manifest=dump(info),status="candidate")
                    db.audit(None,"register_model",key,version=info["version"])
                print(dump(dict(id=key,version=info["version"])))
            case ["purge",user,video]:
                purge(db,user,video)
                db.audit(user,"purge",video)
            case ["erase-comment",user,video,comment]:
                erase_comments(db,db.owned("videos",video,user,True),[int(comment)])
            case _:
                raise SystemExit("admin EMAIL | register-model | purge USER_ID VIDEO_ID")

if __name__=="__main__":
    main()
