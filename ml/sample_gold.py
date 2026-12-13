"""Sample once from a reviewed, authorized unseen-video pool."""
from pathlib import Path
import sys
import csv
import random
from .evaluate import read

def main():
    pool,training,validation,out=map(Path,sys.argv[1:])
    seen={r["video_id"] for r in read(training)+read(validation)}
    candidates=[r for r in read(pool) if r["video_id"] and r["video_id"] not in seen]
    if len({r["id"] for r in candidates})!=len(candidates):
        raise ValueError("Duplicate IDs")
    sample=random.Random(42).sample(candidates,1500)
    out.mkdir(exist_ok=False)
    for role in ("a","b","key"):
        with (out/(role+".csv")).open("x",encoding="utf8",newline="") as file:
            writer=csv.writer(file)
            writer.writerow(["id","video_id","text"] if role=="key" else ["id","text","label"])
            for row in sample:
                if role=="key":
                    writer.writerow([row["id"],row["video_id"],row["text"]])
                else:
                    from backend.reports import safe
                    writer.writerow([safe(row["id"]),safe(row["text"]),""])

if __name__=="__main__":
    main()
