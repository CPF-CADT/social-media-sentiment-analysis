"""Offline diagnostic for the frozen sentiment feature only. Never serves predictions."""
import json
import os
from pathlib import Path
from time import perf_counter

from inference_service.predictor import CARDIFF, snapshot_hashes


def main():
    os.environ["HF_HUB_OFFLINE"]="1"
    pins=json.loads(Path("ml/revisions.json").read_text())
    snapshot_hashes({CARDIFF:pins[CARDIFF]})
    from utils import sentiment_predictor as research
    import numpy as np
    kwargs=dict(revision=pins[CARDIFF],local_files_only=True)
    features=research.Features(device="cpu")
    start=perf_counter()
    tokenizer=research.AutoTokenizer.from_pretrained(CARDIFF,**kwargs)
    head=research.AutoModelForSequenceClassification.from_pretrained(CARDIFF,weights_only=True,**kwargs)
    features._loaded[CARDIFF]=(tokenizer,head.eval())
    loaded=perf_counter()
    inputs=["I really enjoyed this video.", "I did not enjoy this video."]
    single=features._classify(CARDIFF,inputs[:1])
    warm=perf_counter()
    batch=features._classify(CARDIFF,inputs)
    end=perf_counter()
    if (batch.shape!=(2,3) or not np.isfinite(batch).all() or (batch<0).any()
            or not np.allclose(batch.sum(axis=1),1,atol=1e-5)
            or not np.allclose(single,batch[:1],atol=1e-4)):
        raise ValueError("Invalid component output")
    print(json.dumps(dict(component=CARDIFF,revision=pins[CARDIFF],load_s=loaded-start,
        first_s=warm-loaded,batch_two_s=end-warm,classes=research.LABELS,probabilities=batch.tolist())))


if __name__=="__main__":
    main()
