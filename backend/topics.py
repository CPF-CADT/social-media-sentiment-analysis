import json
import math
from .core import dump,uid,fail
from .analytics import corpus,aggregate
from .models_api import remote,available
from .worker import guard,reschedule

def generate(db,t,r):
    rows=[i for i in corpus(db,r) if i["label"]]
    minimum=max(10,math.ceil(len(rows)*.01))
    topics=[]
    if len(rows)>=minimum:
        params=json.loads(t["params"])
        vectors=params.get("vectors",[])
        batch=rows[len(vectors):len(vectors)+256]
        if batch:
            if available(db)!=r["model_version"]:
                fail(503,"MODEL_UNAVAILABLE")
            response=remote("/v1/embed",[i["body"] for i in batch])
            if response["model_version"]!=r["model_version"] or len(response["vectors"])!=len(batch):
                fail(503,"MODEL_UNAVAILABLE")
            vectors.extend(response["vectors"])
            guard(db,t)
            if len(vectors)<len(rows):
                reschedule(db,t,params=dump(dict(vectors=vectors)))
                return
        topics=cluster(rows,vectors,minimum)
    guard(db,t)
    db.update("tasks",t["id"],status="ready",lease=None,params="{}",
        result=dump(dict(status="ready" if topics else "insufficient_data",topics=topics)))

def cluster(rows,vectors,minimum):
    import numpy as np
    from sklearn.cluster import KMeans
    from sklearn.feature_extraction.text import TfidfVectorizer
    x=np.asarray(vectors)
    model=KMeans(n_clusters=min(12,len(rows)//minimum),random_state=42,n_init=5).fit(x)
    groups=[np.flatnonzero(model.labels_==k) for k in range(len(model.cluster_centers_))]
    vectorizer=TfidfVectorizer(stop_words="english",max_features=10000)
    try:
        scores=vectorizer.fit_transform([" ".join(rows[i]["body"] for i in group) for group in groups])
    except ValueError:
        return []
    result=[]
    for k,group in enumerate(groups):
        if len(group)<minimum:
            continue
        weights=scores[k].toarray()[0]
        keywords=[str(vectorizer.get_feature_names_out()[j]) for j in weights.argsort()[::-1][:6] if weights[j]>0]
        if not keywords:
            continue
        nearest=group[np.linalg.norm(x[group]-model.cluster_centers_[k],axis=1).argsort()[:5]]
        result.append(dict(id=uid(),label=", ".join(keywords[:3]),keywords=keywords,size=len(group),
            share_of_scored=len(group)/len(rows),sentiment_counts=aggregate([rows[i] for i in group])["counts"],
            evidence_comment_ids=[rows[i]["id"] for i in nearest]))
    return result
