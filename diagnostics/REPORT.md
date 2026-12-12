### 1. Project summary

3-class supervised sentiment classification (Negative, Neutral, Positive).
English YouTube comments (as stated in the training notebook); no language ID model is configured.
Model: Architecture: TF-IDF + character n-grams; LinearSVC C=0.1, class_weight=balanced; word TF-IDF n-grams=(1,2), min_df=5, max_df=0.95, max_features=20,000, sublinear_tf=True; character TF-IDF char_wb n-grams=(3,5), min_df=5, max_df=0.95, max_features=40,000; L2 normalization; LinearSVC max_iter=10,000, random_state=42; sigmoid probability calibration with 3-fold stratified CV. Learning rate, batch size, epochs, optimizer, weight decay, scheduler, and dropout: not applicable to this scikit-learn model.
Tokenizer/max_len: N/A (TF-IDF; no fixed maximum sequence length and no truncation). Word branch tokenizer: str.split whitespace; character branch: char_wb character n-grams.
Split method: Frozen split assignments from data/commmnet_24k_split.csv; notebook reports stratified 70/10/20 assignments by comment ID. Video/user/time grouping is not configured.
Effective retained split counts: train=16,795, validation=2,400, test=4,801.

### 2. Dataset statistics

Source rows: 24,000; effective retained rows: 23,996.
| Split | N | Negative | Neutral | Positive |
|---|---|---|---|---|
| train | 16795 | 2944 (17.53%) | 7642 (45.50%) | 6209 (36.97%) |
| validation | 2400 | 420 (17.50%) | 1089 (45.38%) | 891 (37.12%) |
| test | 4801 | 841 (17.52%) | 2184 (45.49%) | 1776 (36.99%) |
Token lengths use the model's whitespace tokenizer (`str.split`) on the cleaned text. Max sequence length: N/A; truncation percentage: N/A.
| Split | Mean tokens | Median | P95 | Max | % beyond max length |
|---|---|---|---|---|---|
| train | 16.54 | 12.0 | 43.0 | 742 | N/A (no max_seq_length; TF-IDF does not truncate) |
| validation | 16.46 | 11.0 | 44.0 | 593 | N/A (no max_seq_length; TF-IDF does not truncate) |
| test | 16.66 | 11.0 | 44.0 | 375 | N/A (no max_seq_length; TF-IDF does not truncate) |

### 3. Data quality issues


| Issue | Distinct text groups | Rows involved | Extra duplicate rows / note |
|---|---|---|---|
| Exact repeats within train | 3 | 6 | 3 |
| Exact repeats within validation | 0 | 0 | 0 |
| Exact repeats within test | 0 | 0 | 0 |
| Exact text across train-validation | 0 | 0 | cross-split duplicate groups |
| Exact text across train-test | 0 | 0 | cross-split duplicate groups |
| Exact text across validation-test | 1 | 2 | cross-split duplicate groups |
| Normalized near-duplicate groups across train-validation | 2 |  |  |
| Normalized near-duplicate groups across train-test | 0 |  |  |
| Normalized near-duplicate groups across validation-test | 0 |  |  |
| Conflicting-label text groups | 0 | rows affected | 0 |
| Empty source comments | 0 |  |  |
| Very short (<3 whitespace tokens) | 5 |  |  |
| URL-only samples | 0 |  |  |
| Numbers-only samples | 0 |  |  |
| Encoding-garbage markers | 0 |  |  |
| Non-text heuristic union | 0 |  |  |
| Rows without a split assignment | 0 |  |  |

Counts use exact cleaned text for exact-duplicate/conflict checks. Near-duplicate counts are distinct cross-split normalized-key collisions after case-folding and removing punctuation/whitespace; counts exclude groups whose cleaned text is already identical. Junk categories are heuristic and can overlap.


#### Five random source examples per class (seed 42)
| Class | Split | Random example text |
|---|---|---|
| Negative | train | I live there and the runza is the WORST |
| Negative | test | Thats just embarrassing for the whole android community. I'm proud to be a Z Fold 8 Ultra user. |
| Negative | train | ... This Bugatti looks wierd |
| Negative | validation | Kids in Africa could've ate that cyber truck 😢 |
| Negative | train | klay was op man he was the op man 😭😭😭😭 he died why so son whyyyyyyyyyyy😭😭😭 |
| Neutral | test | What is the thing called that you played in the oculus |
| Neutral | test | I wanna see how long he can keep this truck running, maybe even break the unofficial record held by top gear |
| Neutral | train | Quirks and Features! |
| Neutral | test | i've always wanted a mexican diesel hilux. the problem is that now they are all beat into the mud pretty badly. its like getting an AE86 today. all you are really buying is a completely rebuilt car with almost no original parts, or it was never rebuilt and has 350k miles on it and barely runs |
| Neutral | train | The "Real" truck didn't have over $40K (More if you count the down time and transportation costs) of rebuild work done on it....Or did I miss that?  🤣🤔 |
| Positive | test | Can’t wait for jerryrigeverything to get his hands on the duo 😅
 It’s gonna be spectacular |
| Positive | train | you should mount your jet engine an see how fast it can go and you can  do jet powered donuts would be sick |
| Positive | validation | That is the shit screw the haters and law suits |
| Positive | validation | My favorite song is alone again by the weeknd |
| Positive | train | He is a cooilo brolio |

### 4. Model performance

#### Train

Rows: 16,795; accuracy: 0.8236; majority-class baseline: 0.4550; macro-F1: 0.8055; weighted-F1: 0.8219.

| Class | Precision | Recall | F1 | Support |
|---|---|---|---|---|
| Negative | 0.8109 | 0.6773 | 0.7381 | 2944 |
| Neutral | 0.7996 | 0.8939 | 0.8441 | 7642 |
| Positive | 0.8643 | 0.8064 | 0.8344 | 6209 |
| macro avg | 0.8249 | 0.7925 | 0.8055 | 16795 |
| weighted avg | 0.8255 | 0.8236 | 0.8219 | 16795 |

#### Validation

Rows: 2,400; accuracy: 0.7192; majority-class baseline: 0.4537; macro-F1: 0.6828; weighted-F1: 0.7144.

| Class | Precision | Recall | F1 | Support |
|---|---|---|---|---|
| Negative | 0.6465 | 0.4833 | 0.5531 | 420 |
| Neutral | 0.7037 | 0.8200 | 0.7574 | 1089 |
| Positive | 0.7711 | 0.7071 | 0.7377 | 891 |
| macro avg | 0.7071 | 0.6701 | 0.6828 | 2400 |
| weighted avg | 0.7187 | 0.7192 | 0.7144 | 2400 |

#### Test

Rows: 4,801; accuracy: 0.7126; majority-class baseline: 0.4549; macro-F1: 0.6712; weighted-F1: 0.7075.

| Class | Precision | Recall | F1 | Support |
|---|---|---|---|---|
| Negative | 0.6041 | 0.4554 | 0.5193 | 841 |
| Neutral | 0.7085 | 0.7981 | 0.7506 | 2184 |
| Positive | 0.7586 | 0.7292 | 0.7436 | 1776 |
| macro avg | 0.6904 | 0.6609 | 0.6712 | 4801 |
| weighted avg | 0.7088 | 0.7126 | 0.7075 | 4801 |

#### Validation confusion matrix

| True \ Predicted | Negative | Neutral | Positive |
|---|---|---|---|
| Negative | 203 | 154 | 63 |
| Neutral | 72 | 893 | 124 |
| Positive | 39 | 222 | 630 |

#### Top confused class pairs

| True class | Predicted class | Count |
|---|---|---|
| Positive | Neutral | 222 |
| Negative | Neutral | 154 |
| Neutral | Positive | 124 |
| Neutral | Negative | 72 |
| Negative | Positive | 63 |

#### Training curve

No epoch-level train/validation loss or accuracy logs were found. The saved model is a scikit-learn TF-IDF/SVM pipeline, not an epoch-trained neural model.

### 5. Confidence analysis

train: mean max-class probability on correct predictions=0.7564202858864654; on incorrect predictions=0.5859991170697056.
validation: mean max-class probability on correct predictions=0.746419273005779; on incorrect predictions=0.6077047142269559.
test: mean max-class probability on correct predictions=0.7461147220822077; on incorrect predictions=0.6173332821600103.

### 6. Misclassified examples

#### 30 random misclassified validation examples (seed 42)
| text | true | predicted | confidence |
|---|---|---|---|
| I figured WD would be sucking Elon's pecker by now, he is clearly a DJT fan. | Negative | Positive | 0.4253 |
| the truck is hideous but id still drive it 😂😏 | Positive | Negative | 0.4999 |
| Baguette nation... You must go to a bakery for have a true baguette not in a departement store😡 | Negative | Neutral | 0.8058 |
| Tesla fan boys will watch this video and still pick a cyber truck over a normal pickup lol | Neutral | Negative | 0.4166 |
| Quran is my favorite to listen to | Neutral | Positive | 0.9076 |
| The first flag ins’t China’s but Japan :( | Negative | Neutral | 0.6155 |
| for once you give an adult type feedback for the many 'problems' you have encountered since buying the cybertruck | Positive | Neutral | 0.8392 |
| this car is my dream (one I’ll never be able to afford) i literally screamed while watching it and had to pause at one point 😢 | Neutral | Positive | 0.4538 |
| Way I see it as it is today… it’s a $3000 4K monitor that is also an IPad… it’s cool but no where close to done yet. Wish I could’ve seen how a movie or something plays in it though | Neutral | Negative | 0.3916 |
| its costs so much because the price includes one warranty replacement | Neutral | Negative | 0.4878 |
| You can tell he’s pissed off that he can’t destroy the truck | Neutral | Negative | 0.5565 |
| You should be a regularly visiting Tesla tester at the tx factory, (without limitations) | Positive | Neutral | 0.6538 |
| 7:52 Maybe if Cody got off his octopus headset he would know what a drive shaft is | Negative | Neutral | 0.8623 |
| no youtube? thats one of the main reasons to buy one | Negative | Neutral | 0.3418 |
| Bryan is it king of the universe🗣️🗣️🗣️🗣️ | Positive | Neutral | 0.6632 |
| Bruh 😂😂  yeah I got a "couple" notifications😂😂 | Positive | Neutral | 0.7581 |
| Why the fuck is he not wearing a neck brace after that jump | Negative | Neutral | 0.5211 |
| “Thats horribly racist”FFS shoulda slapped him for saying that. 😂 | Negative | Neutral | 0.6010 |
| Nothing can surprise the world what stuff is coming from a state that has such a genius ingeneering and presidents ! | Positive | Negative | 0.4818 |
| No way you came to me in zürich without telling me or inviting me >:( | Negative | Neutral | 0.7215 |
| 28 asshats disliked this haha how can you dislike this 😂 | Positive | Neutral | 0.5636 |
| I actually live like ten minutes from Kemah boardwalk and I think you just went at a good time. During the summertime it’s quite busy….why? I do not know. It’s kinda boring. 😂🤣😂🤣 You can only ride the | Neutral | Negative | 0.5445 |
| Time to move to Florida holy fuck 😤 | Positive | Neutral | 0.5578 |
| The F150 jump gave me some nostalgic Colt Sievers vibe. ❤😅 | Positive | Neutral | 0.6953 |
| I was honestly impressed until the tow destroyed the whole thing and then it all made sense | Negative | Positive | 0.6761 |
| I own an 84 f150, thing will never quit | Positive | Neutral | 0.4547 |
| howd they manage to make the stainless steal body so wavy? the reflections look like fun mirrors. high level body work is flatter than tailor swift. | Negative | Neutral | 0.6210 |
| liability waivers don't really mean anything. they might help someone in a lawsuit, but there is no magic "liability waiver protection" that prevents Cody from still suing Tesla if the truck still hur | Neutral | Negative | 0.7571 |
| if you don't buy this phone after this video then you need holly water | Positive | Negative | 0.5084 |
| the first ted talk while doing donuts @10:30 lmao, haha! | Positive | Neutral | 0.5651 |

#### 10 highest-confidence validation errors
| text | true | predicted | confidence |
|---|---|---|---|
| He did it...son of a gun did it👌🏼 | Positive | Neutral | 0.9311 |
| I love the truck, but maintenance will be off-charts $$$. | Neutral | Positive | 0.9295 |
| Do a test on hummer ev ❤ | Positive | Neutral | 0.9251 |
| Yo can I buy the seats when you're done? They'll probably still be better then whats in mine 😂😂😂 | Positive | Neutral | 0.9147 |
| don’t know why but did anyone else get the excitement feeling for school or is it just me? | Positive | Neutral | 0.9087 |
| Quran is my favorite to listen to | Neutral | Positive | 0.9076 |
| “ what brings you here? “
 Just staying here 🤣🤣🤣 I lost it | Positive | Neutral | 0.9001 |
| Yess ur coming to Abu Dhabi Yayy im gonna wait for you im from uae too I live in Abu Dhabi too | Positive | Neutral | 0.8958 |
| 6:11 the beep after you said that 😂 | Positive | Neutral | 0.8950 |
| Him standing on tht toilet seat to make the room seem smaller 😂😂😂😂 | Positive | Neutral | 0.8928 |

### 7. Label noise

5-fold stratified out-of-fold calibrated probabilities; 3,027 of 16,795 training samples flagged (18.02%).

| Text | Label | OOF predicted probabilities (Negative, Neutral, Positive) |
|---|---|---|
| i half love this guy and half hate him for destroying good shit i wish i had | Neutral | 0.204, 0.002, 0.794 |
| i have seen you wreck a lot of things and had a good laugh. this one hurts the most :') i would love to be running that old pete. | Neutral | 0.116, 0.003, 0.881 |
| this guy love moneyman | Neutral | 0.032, 0.003, 0.964 |
| thanks for this video! for germany, from the top of my head: not roadworthy legally because of not complying with lighting regulations, sharp edges are an injury hazard, and german motorists will not  | Neutral | 0.562, 0.003, 0.434 |
| i both love and hate this video. | Neutral | 0.087, 0.004, 0.909 |
| right now this seems like a unfathomable waste of money for what is effectively a fancy virtual desktop and souped up phone. do not get me wrong, at it is core i like the idea of it fusing virtual and | Neutral | 0.630, 0.004, 0.366 |
| great and stupid product in one. apple boiis will always say all the stupid stuff is by design and fantastic lol | Neutral | 0.617, 0.005, 0.377 |
| great truck - glad to see it go | Negative | 0.006, 0.114, 0.880 |
| this car is going to turn rednecks into electric car early adopters, whou would have thought | Positive | 0.297, 0.696, 0.007 |
| psyop girl has made it to whistlindiesel i give up | Negative | 0.008, 0.484, 0.509 |
| give cyber truck 40 years to improve, ford f 150 had 40 years to improve and it is not really that much better than that cyber vehicle , plus both trucks are not made for real hard work kind of would  | Neutral | 0.481, 0.008, 0.512 |
| really? come on jerry i love the jelly with the turkey!, | Negative | 0.008, 0.085, 0.907 |
| very cool. i got the 2nd version of the htc vive about ~8 years ago. it was cool... for a few hours. not to mention the set up for it was insane. it had so many cables, and the vr sensors were basical | Neutral | 0.611, 0.008, 0.380 |
| @ i found out why car does not run because of the flat tire it must be that yeah | Positive | 0.275, 0.717, 0.009 |
| cody, if your hiring i would like a position. i am really good at fucking shit up especially cars. | Neutral | 0.261, 0.009, 0.730 |
| ryan that was nt epic | Negative | 0.009, 0.031, 0.960 |
| this is how a love story starts.. | Neutral | 0.036, 0.010, 0.955 |
| wow, this video was great. really turned me off of this truck. what a piece of crap. | Neutral | 0.568, 0.010, 0.422 |
| markus brownley wishes he was on this level lol | Negative | 0.011, 0.514, 0.476 |
| i have found that some (definitely not all) firefighters have this sense of superiority over normal citizens. it is usually the young ones, but i could definitely see how sad middle aged men could use | Neutral | 0.531, 0.011, 0.458 |

### 8. Anything unusual you noticed

The model file contains a TF-IDF word+character representation with a calibrated LinearSVC classifier. No video ID, user ID, or timestamp split grouping was found in the model input/split manifest. The project contains multiple historical model runs with different validation scores; this report evaluates the saved `svm_final_comparison/tfidf_svm.joblib` artifact. Saved metrics record that test results may overlap earlier experiments: held out during this run; may overlap earlier experiments
