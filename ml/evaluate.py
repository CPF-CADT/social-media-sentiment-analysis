"""Operator-only evaluation via authenticated inference. Gold never enters training."""
import json
import csv
import sys
import math
from pathlib import Path
from backend.core import DB,engine,uid,now,digest,dump
from backend.models_api import check,infer,labels,gate

def metrics(rows,predictions):
    from sklearn.metrics import cohen_kappa_score,confusion_matrix,precision_recall_fscore_support
    truth=[r["label"] for r in rows]
    outputs=[p["label"] for p in predictions]
    if any(p["status"]!="scored" for p in predictions) or len(rows)!=len(predictions):
        raise ValueError("Incomplete inference. Report coverage and investigate before evaluating")
    if set(truth)!=set(labels):
        raise ValueError("Invalid label coverage")
    n=len(rows)
    accuracy=sum(x==y for x,y in zip(truth,outputs))/n
    z=1.95996398454
    center=(accuracy+z*z/(2*n))/(1+z*z/n)
    radius=z*math.sqrt(accuracy*(1-accuracy)/n+z*z/(4*n*n))/(1+z*z/n)
    precision,recall,f1,_=precision_recall_fscore_support(truth,outputs,labels=list(labels),average=None,zero_division=0)
    bins=[0.0]*10
    for label,item in zip(truth,predictions):
        bins[min(int(item["confidence"]*10),9)]+=int(label==item["label"])-item["confidence"]
    kappa=float(cohen_kappa_score([r["a"] for r in rows],[r["b"] for r in rows]))
    return dict(label_source="human_adjudicated",n=n,accuracy=accuracy,accuracy_ci_low=center-radius,
        accuracy_ci_high=center+radius,macro_f1=float(f1.mean()),ece=sum(map(abs,bins))/n,
        confusion=confusion_matrix(truth,outputs,labels=list(labels)).tolist(),evaluated_at=now(),
        per_class={k:dict(precision=float(precision[i]),recall=float(recall[i]),f1=float(f1[i])) for i,k in enumerate(labels)}),kappa

def read(path):
    with path.open(encoding="utf-8-sig",newline="") as f:
        return list(csv.DictReader(f))

def reject_leakage(rows, seen):
    import unicodedata
    def key(row):
        return " ".join(unicodedata.normalize("NFKC", row["text"]).casefold().split())
    texts = [key(row) for row in rows]
    ids = {row["id"].strip() for row in rows}
    if not texts or "" in texts or "" in ids or len(set(texts)) != len(rows):
        raise ValueError("Missing or duplicate evaluation examples")
    if ids.intersection(row.get("id", "").strip() for row in seen) or set(texts).intersection(map(key, seen)):
        raise ValueError("Evaluation overlap by identity or normalized content")

def main():
    version,gold,training,validation,attestation=sys.argv[1:]
    gold=Path(gold)
    rows=read(gold)
    proof=json.loads(Path(attestation).read_text())
    seen=read(Path(training))+read(Path(validation))
    reject_leakage(rows,seen)
    if not seen or not all(r["video_id"] for r in rows+seen) or {r["video_id"] for r in rows}&{r["video_id"] for r in seen}:
        raise ValueError("Missing or overlapping video provenance")
    if len(set(r["id"] for r in rows))!=len(rows) or any(r["a"] not in labels or r["b"] not in labels or
            (r["a"]!=r["b"] and not r["adjudicator"]) or (r["a"]==r["b"] and r["label"]!=r["a"]) for r in rows):
        raise ValueError("Review incomplete")
    if proof["eval_set_sha256"]!=digest(gold.read_bytes()) or not proof["reviewer"] or not all(
            proof.get(k) is True for k in ("independent_review","natural_mix","frozen")):
        raise ValueError("Signed-off evidence required")
    with engine().begin() as conn:
        db=DB(conn)
        model=db.one("SELECT * FROM model_versions WHERE version=:v",v=version)
        check(model)
        if digest(Path(training).read_bytes())!=json.loads(model["manifest"])["training_dataset_sha256"]:
            raise ValueError("Different training corpus")
        results=[]
        for start in range(0,len(rows),256):
            results.extend(infer(version,[r["text"] for r in rows[start:start+256]],.6))
        scored=sum(p["status"]=="scored" for p in results)
        print(dump(dict(total=len(rows),scored=scored,coverage=scored/len(rows))))
        data,kappa=metrics(rows,results)
        proof.update(weighted_f1=sum(data["per_class"][r["label"]]["f1"] for r in rows)/len(rows),
                     coverage=scored/len(rows),class_order=list(labels),
                     validation_sha256=digest(Path(validation).read_bytes()))
        proof.update(unseen_videos=True,kappa=kappa)
        db.insert("model_evaluations",id=uid(),model_id=model["id"],metrics=dump(data),provenance=dump(proof),evaluated_at=data["evaluated_at"])
    print(dump(dict(metrics=data,kappa=kappa,weighted_f1=proof["weighted_f1"],class_order=list(labels))))
    if not gate(data,proof):
        raise SystemExit("Evaluation recorded below gate")

if __name__=="__main__":
    main()
