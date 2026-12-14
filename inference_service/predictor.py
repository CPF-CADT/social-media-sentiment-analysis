import hashlib
import json
import re
import os
import time
import unicodedata
import math
from pathlib import Path
from .package import select_root, verify, digest
from importlib.metadata import version, PackageNotFoundError
from collections import OrderedDict

LIBRARIES=("torch","transformers","sentence-transformers","scikit-learn","numpy","joblib","regex","contractions",
           "langid","scipy","tokenizers","safetensors","huggingface-hub")

CARDIFF="cardiffnlp/twitter-roberta-base-sentiment-latest"
WEIGHTS=json.loads((Path(__file__).resolve().parents[1]/"ml"/"weights.json").read_text())

def snapshot_hashes(revisions):
    from huggingface_hub import snapshot_download
    hashes={}
    for repo,rev in revisions.items():
        if not re.fullmatch("[0-9a-f]{40}",rev) or WEIGHTS.get(repo,{}).get("revision")!=rev:
            raise ValueError("Revision required")
        root=Path(snapshot_download(repo,revision=rev,local_files_only=True))
        weight=WEIGHTS[repo]["file"]
        if not (root/weight).is_file():
            raise ValueError("Safe weights required")
        for path in sorted(root.rglob("*")):
            if path.is_file():
                if path!=root/weight and path.suffix not in {".json",".txt"}:
                    raise ValueError("Unexpected snapshot file")
                with path.open("rb") as stream:
                    sha=hashlib.file_digest(stream,"sha256").hexdigest()
                    if path==root/weight and sha!=WEIGHTS[repo]["sha256"]:
                        raise ValueError("Checkpoint digest mismatch")
                    hashes[repo+"/"+path.relative_to(root).as_posix()]=sha
    return hashes
LABELS={"positive","negative","neutral"}

def outcome(status):
    return dict(status=status,label=None,confidence=None,probabilities=None,low_confidence=False)

def language(text,identify):
    letters=[ch for ch in text if ch.isalpha()]
    if not letters:
        return "unscorable_empty"
    if any("LATIN" not in unicodedata.name(ch,"") for ch in letters) or identify(text)!="en":
        return "unsupported_language"
    return None

def ordered(classes,row):
    probs={str(k).lower():float(v) for k,v in zip(classes,row,strict=True)}
    if len(classes)!=3 or set(probs)!=LABELS or not all(0<=x<=1 for x in probs.values()) or not math.isclose(sum(probs.values()),1,abs_tol=.00001):
        raise ValueError("Invalid probabilities")
    label=max(probs,key=probs.get)
    return dict(status="scored",language="en",probabilities=probs,label=label,confidence=probs[label],low_confidence=probs[label]<.6)

class Predictor:
    def __init__(self,model,clean,identify):
        self.model,self.clean,self.identify=model,clean,identify
        self.cache=OrderedDict()

    def predict_one(self,text):
        return self.predict_detailed([text])[0]

    def embed(self,texts):
        return self.model.features._embed("BAAI/bge-small-en-v1.5","",[self.clean(t) for t in texts]).tolist()

    def close(self):
        self.cache.clear()
        self.model=None

    def predict_detailed(self,texts,cache=False):
        if not isinstance(texts,list) or not 1<=len(texts)<=256 or any(
                not isinstance(t,str) or len(t)>5000 for t in texts):
            raise ValueError("Invalid model input")
        answers=[]
        pending={}
        for i,raw in enumerate(texts):
            text=self.clean(raw)
            key=hashlib.sha256(text.encode()).hexdigest()
            cached=self.cache.get(key) if cache else None
            if cached and cached[0]>time.monotonic():
                answers.append(cached[1])
                continue
            status=language(text,self.identify)
            answers.append(outcome(status or "error"))
            if not status:
                pending.setdefault(text,[]).append((i,key))

        def score(batch):
            if not batch:
                return
            try:
                matrix=self.model.probabilities(batch,self.model.features(batch))
                results=[ordered(self.model.final.classes_,row) for row in matrix]
                for text,result in zip(batch,results,strict=True):
                    for i,key in pending[text]:
                        answers[i]=result
                        if cache:
                            self.cache[key]=(time.monotonic()+300,result)
                            if len(self.cache)>4096:
                                self.cache.popitem(last=False)
            except Exception:
                if len(batch)>1:
                    middle=len(batch)//2
                    score(batch[:middle])
                    score(batch[middle:])
        score(list(pending))
        return answers

def load():
    root=select_root()
    name=os.getenv("MODEL_VERSION","")
    if name.startswith("provisional-fasttext-"):
        from .fasttext_adapter import load_private
        return load_private(root,name,os.getenv("TRUSTED_MANIFEST_SHA256"))
    manifest=verify(root,os.environ.get("TRUSTED_MANIFEST_SHA256"),os.getenv("MODEL_VERSION",""))
    # Adapter code is reviewed with the image, never imported from a package.
    adapters={"frozen-ensemble-v1":load_ensemble}
    loader=adapters.get(manifest.get("architecture","frozen-ensemble-v1"))
    if not loader:
        raise ValueError("Unsupported model architecture")
    return loader(root,manifest)

def load_ensemble(root,manifest):
    artifact=root/"model.joblib"
    if "schema_version" in manifest:
        if (manifest["preprocessing_version"]!="research-clean-v1" or manifest["languages"]!=["en"]
                or manifest["tokenizer_revisions"]!=manifest["pretrained"]
                or manifest["files"]["requirements.lock"]!=digest(Path(__file__).with_name("runtime.lock"))):
            raise ValueError("Incompatible ensemble settings")
        os.environ["HF_HUB_CACHE"]=str(root/"hub")
    try:
        installed={k:version(k) for k in LIBRARIES}
    except PackageNotFoundError as exc:
        raise ValueError("Runtime mismatch: missing dependency") from exc
    if manifest["library_versions"]!=installed:
        raise ValueError("Runtime mismatch")
    os.environ["HF_HUB_OFFLINE"]="1"
    from utils import sentiment_predictor as research
    import langid
    if manifest["snapshot_sha256"]!=snapshot_hashes(manifest["pretrained"]):
        raise ValueError("Snapshot mismatch")
    if manifest["research_sha256"]!=hashlib.sha256(Path(research.__file__).read_bytes()).hexdigest():
        raise ValueError("Research code mismatch")
    features=pinned_features(research,manifest["pretrained"])
    model=research.SentimentModel.load(artifact,features)
    if "label_order" in manifest and [str(x).lower() for x in model.final.classes_]!=manifest["label_order"]:
        raise ValueError("Classifier order does not match package")
    predictor=Predictor(model,research.clean,lambda text:langid.classify(text)[0])
    if predictor.predict_detailed(["This is an English comment about the video."])[0]["status"]!="scored":
        raise ValueError("Warmup failed")
    return predictor,manifest

def pinned_features(research,revisions):
    if set(revisions)!={research.SENTIMENT,research.EMOTION,*research.ENCODERS}:
        raise ValueError("Encoder mismatch")
    features=research.Features()
    for name,rev in revisions.items():
        if not re.fullmatch("[0-9a-f]{40}",rev):
            raise ValueError("Revision required")
        kwargs=dict(revision=rev,local_files_only=True)
        if name in research.ENCODERS:
            encoder=research.SentenceTransformer(name,device=features.device,**kwargs)
            encoder.max_seq_length=256
            features._loaded[name]=encoder
        else:
            tokenizer=research.AutoTokenizer.from_pretrained(name,**kwargs)
            head=research.AutoModelForSequenceClassification.from_pretrained(name,weights_only=True,**kwargs)
            features._loaded[name]=(tokenizer,head.to(features.device).eval())
    return features
