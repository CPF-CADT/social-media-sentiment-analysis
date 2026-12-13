import unittest
from types import SimpleNamespace
from inference_service.predictor import Predictor
from backend.models_api import gate

class ML(unittest.TestCase):
    def test_detailed(self):
        def scores(texts,features):
            if "bad" in texts:
                raise ValueError()
            return [[.8,.05,.15] for text in texts]
        fake=SimpleNamespace(features=list,probabilities=scores,final=SimpleNamespace(classes_=["Positive","Neutral","Negative"]))
        p=Predictor(fake,str.strip,lambda t:"en")
        rows=p.predict_detailed(["","ខ្មែរ","bad","first","first"])
        self.assertEqual([r["status"] for r in rows],["unscorable_empty","unsupported_language","error","scored","scored"])
        self.assertEqual(rows[-1]["probabilities"]["negative"],.15)
        self.assertTrue(all(r["label"] is None for r in rows[:3]))

    def test_gate(self):
        self.assertFalse(gate(dict(label_source="llm",accuracy=1),{}))
        self.assertFalse(gate(None,{}))
        metrics=dict(label_source="human_adjudicated",accuracy=.85,n=1500,
            per_class={label:dict(recall=.8) for label in ("positive","neutral","negative")})
        proof=dict(unseen_videos=True,independent_review=True,frozen=True,natural_mix=True,eval_set_sha256="a"*64,kappa=.7)
        self.assertTrue(gate(metrics,proof))
        self.assertFalse(gate(metrics|dict(accuracy=.84999),proof))
        self.assertFalse(gate(metrics,proof|dict(unseen_videos=False)))

    def test_unavailable_service(self):
        from inference_service.main import app
        from fastapi.testclient import TestClient
        import os
        from unittest.mock import patch
        from tempfile import TemporaryDirectory
        token="z"*32
        with TemporaryDirectory() as folder, patch.dict(os.environ,REGISTRY=folder,INTERNAL_TOKEN=token),TestClient(app) as client:
            self.assertEqual(client.get("/health/ready").status_code,403)
            self.assertEqual(client.get("/health/ready",headers={"X-Internal-Token":token}).status_code,503)
