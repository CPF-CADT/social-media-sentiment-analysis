"""Run only on a trusted notebook in a clean private workspace."""
import json,logging,sys,re
from pathlib import Path
from ml.export_fasttext import export
logging.basicConfig(level=logging.INFO)
name=sys.argv[1]
if not re.fullmatch(r"provisional-fasttext-repro-[A-Za-z0-9._-]{1,48}",name):
    raise ValueError("Expected a new provisional-fasttext-repro- version")
if Path("models/fasttext_svm").exists() or (Path("models/registry")/name).exists():
    raise FileExistsError("Use a clean private research workspace")
cells=[ ''.join(c['source']) for c in json.loads(Path('notebooks/fasttext_logistic_svm.ipynb').read_text('utf8'))['cells'] if c['cell_type']=='code']
for cell in cells[:-1]:
    exec(cell.replace('from IPython.display import display',''))

exec(next(x.strip().rstrip(',') for x in cells[-1].splitlines() if 'evaluate_and_save(Calibrated' in x))
export(globals(),name)

from pathlib import Path
import hashlib,json,sys
from importlib.metadata import version
import pandas as pd
from sklearn.model_selection import train_test_split
from sklearn.metrics import confusion_matrix,classification_report
root=Path('models/registry')/name
src=Path('models/fasttext_svm')
def digest(p):
 with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
manifest=root/'manifest.json'
m=json.loads(manifest.read_text())
assert not (root/'evaluation.json').exists()
assert digest(src/'fasttext_svm.joblib')==m['artifact_sha256']
data=pd.read_csv('data/comments_fasttext.csv')[['comment_id','comment','sentiment']].dropna().copy()
data['comment_id']=data.comment_id.astype(str)
tv,test=train_test_split(data,test_size=.15,random_state=42,stratify=data.sentiment)
train,val=train_test_split(tv,test_size=.15/.85,random_state=42,stratify=tv.sentiment)
pred=pd.read_csv(src/'fasttext_svm_test_predictions.csv',dtype={'comment_id':str})
assert list(test.comment_id)==list(pred.comment_id)
assert list(test.sentiment)==list(pred.sentiment)
report=json.loads((src/'fasttext_svm_summary.json').read_text())
metrics=classification_report(test.sentiment,pred.predicted,output_dict=True)
assert metrics==report['test']['classification_report']
assert confusion_matrix(test.sentiment,pred.predicted,labels=m['label_order']).tolist()==report['test']['confusion_matrix']['matrix']
report['splits']={k:dict(rows=len(v),ordered_id_sha256=hashlib.sha256(json.dumps(v.comment_id.tolist()).encode()).hexdigest()) for k,v in [('train',train),('validation',val),('test',test)]}
report.update(reproduced=True,independently_verified=False,python=sys.version,pandas=version("pandas"),stratification='sentiment',training='notebook FastText + calibrated LinearSVC, seed 42')
(root/'evaluation.json').write_text(json.dumps(report,indent=2))
m['files']['evaluation.json']=digest(root/'evaluation.json')
manifest.write_text(json.dumps(m,indent=2,sort_keys=True))
print(report['test'],digest(manifest))
