#!/usr/bin/env python3
"""Standalone version of the YouTube sentiment analysis notebook workflow.

The script preserves the notebook sequence: load frozen splits, preprocess,
explore training data, compare TF-IDF and frozen BGE features, validate,
analyze errors, and export artifacts.

Run from the repository root with: python3 notebooks/youtube_sentiment_analysis.py
Notebook dependencies: pandas numpy scikit-learn matplotlib regex nltk tqdm joblib
contractions sentence-transformers ipython.
"""

def main():
    # ----------------------------------------------------------------------------
    # # YouTube Sentiment Analysis
    # ----------------------------------------------------------------------------

    # ----------------------------------------------------------------------------
    # ## 1. Problem Definition
    #
    # Classify English YouTube comments as negative, neutral, or positive. Compare word and character TF-IDF with frozen BGE embeddings using the same LinearSVC classifier. Use validation performance to compare the two representations and reserve the test set.
    # ----------------------------------------------------------------------------

    # ----------------------------------------------------------------------------
    # ## 2. Dataset and Setup
    #
    # Start from 24,000 labeled English YouTube comments in `data/commmnet_24k.csv`. Use `data/commmnet_24k_split.csv` to recover each comment's original train, validation, or test assignment by ID.
    # ----------------------------------------------------------------------------

    # Install the listed dependencies in the active Python environment before running.

    from pathlib import Path
    import html
    import contractions
    import sys
    import re
    import unicodedata

    import joblib
    import regex
    import nltk
    import numpy as np
    import pandas as pd
    import matplotlib.pyplot as plt

    from IPython.display import display
    from tqdm import tqdm
    from nltk.stem import WordNetLemmatizer

    from sklearn.feature_extraction.text import TfidfVectorizer, ENGLISH_STOP_WORDS
    from sklearn.pipeline import Pipeline, FeatureUnion

    from sklearn.svm import LinearSVC

    from sklearn.metrics import (
        accuracy_score,
        precision_recall_fscore_support,
    )

    # ============================================================
    # 1. PROJECT PATHS
    # ============================================================

    ROOT = next(p for p in [Path(__file__).resolve().parents[1], Path.cwd(), Path.cwd().parent] if (p / 'data').is_dir())

    DATA_PATH = ROOT / "data/commmnet_24k.csv"

    OUTPUT_DIR = ROOT / "results" / "svm_final_comparison"

    SPLIT_PATH = ROOT / "data/commmnet_24k_split.csv"

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)


    # ============================================================
    # 2. GLOBAL CONFIGURATION
    # ============================================================

    SEED = 42

    TEXT_COLUMN = "comment"
    LABEL_COLUMN = "sentiment"
    ID_COLUMN = "comment_id"

    # None = use all available rows
    CANDIDATE_SIZE = None
    SAMPLE_SIZE = None

    # Sentiment labels
    LABEL_MAP = {"Negative": 0, "Neutral": 1, "Positive": 2}


    # ============================================================
    # 3. TEXT PREPROCESSING
    # ============================================================

    # Preserve sentiment-bearing words such as:
    # not, never, no, very, but
    REMOVE_STOPWORDS = False

    # Disable initially to preserve informal expressions.
    LEMMATIZE = False

    # Final settings selected by earlier training-only cross-validation.
    SVM_C = 0.1
    SVM_CLASS_WEIGHT = "balanced"
    from sklearn.calibration import CalibratedClassifierCV
    from sklearn.model_selection import StratifiedKFold, StratifiedShuffleSplit
    from sklearn.preprocessing import Normalizer
    from sklearn.decomposition import TruncatedSVD, PCA
    from sklearn.manifold import TSNE
    from matplotlib.ticker import PercentFormatter

    if str(ROOT) not in sys.path:
        sys.path.insert(0, str(ROOT))
    from utils.bge_features import FrozenBGEVectorizer

    CALIBRATION_FOLDS = 3
    PLOT_SAMPLE_SIZE = 3_000
    BGE_SETTINGS = dict(
        model_name='BAAI/bge-small-en-v1.5', revision=None,
        batch_size=32, max_length=512, device='cpu',
        cache_dir=str(OUTPUT_DIR / 'embedding_cache'),
        model_cache_dir=str(ROOT / 'results' / 'embedding_models'),
    )
    # BGE stays frozen. Longer comments are truncated to 512 model tokens.
    # Use device='mps' above for supported Apple GPU acceleration.

    from collections import Counter
    from utils.sentiment_visuals import draw_frequency_cloud

    # Frozen embeddings reuse the existing inference cache.
    BGE_SETTINGS['cache_dir'] = str(ROOT / 'results' / 'svm_validation_comparison' / 'embedding_cache')

    # Selected TF-IDF settings; fit vocabulary on training comments only.
    WORD_TFIDF_SETTINGS = dict(tokenizer=str.split, token_pattern=None, lowercase=False,
        ngram_range=(1, 2), min_df=5, max_df=0.95, max_features=20_000,
        sublinear_tf=True, dtype=np.float32)
    CHAR_TFIDF_SETTINGS = dict(analyzer='char_wb', lowercase=False,
        ngram_range=(3, 5), min_df=5, max_df=0.95, max_features=40_000,
        sublinear_tf=True, dtype=np.float32)

    # ----------------------------------------------------------------------------
    # ### Load comments and split assignments
    # ----------------------------------------------------------------------------

    columns = [ID_COLUMN, TEXT_COLUMN, LABEL_COLUMN]
    raw = pd.read_csv(DATA_PATH, usecols=columns, dtype='string', keep_default_na=False)
    source_rows = len(raw)
    if CANDIDATE_SIZE is not None and len(raw) > CANDIDATE_SIZE:
        raw = raw.sample(n=CANDIDATE_SIZE, random_state=SEED).sort_index()
    if raw.empty:
        raise ValueError('The dataset has no rows.')
    raw.index.name = 'source_row'
    label_lookup = {str(name).strip().casefold(): value for name, value in LABEL_MAP.items()}
    labels = raw[LABEL_COLUMN].fillna('').str.strip().str.casefold().map(label_lookup)
    if labels.isna().any():
        display(raw.loc[labels.isna(), [TEXT_COLUMN, LABEL_COLUMN]].head())
        raise ValueError('Review missing or unknown sentiment labels, or update LABEL_MAP.')
    data = pd.DataFrame({'text': raw[TEXT_COLUMN].fillna(''), 'label': labels.astype('int8')})
    metadata = pd.DataFrame({'CommentText': data.text,
        'Sentiment': data.label.map({v: k for k, v in LABEL_MAP.items()})})
    if raw[ID_COLUMN].eq('').any() or not raw[ID_COLUMN].is_unique:
        raise ValueError('Comment IDs must be present and unique.')
    metadata['comment_id'] = raw[ID_COLUMN]
    frozen_split = pd.read_csv(SPLIT_PATH, dtype={'comment_id': str})
    if not frozen_split.comment_id.is_unique:
        raise ValueError('Duplicate IDs in the saved split.')
    split_lookup = frozen_split.set_index('comment_id')
    if not metadata.comment_id.isin(split_lookup.index).all():
        raise ValueError('Dataset IDs do not match the saved split.')
    original_text = data.text.copy()
    removal_reason = pd.Series('', index=data.index, dtype='string')
    del raw
    print(f'{source_rows:,} source rows; {len(data):,} loaded for preprocessing')
    print(f'Text column: {TEXT_COLUMN}; label column: {LABEL_COLUMN}')


    # ----------------------------------------------------------------------------
    # ## 3. Data Cleaning and Preprocessing
    #
    # Clean the comments, filter invalid or repeated texts, and apply the saved split assignments to the retained rows.
    # ----------------------------------------------------------------------------

    # ----------------------------------------------------------------------------
    # ### Clean comments and expand contractions
    # ----------------------------------------------------------------------------

    EMOJI_RE = regex.compile(r'(?=\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier}|[#*0-9]\uFE0F?\u20E3)\X')

    def clean_comment(text):
        text = html.unescape(str(text))
        text = unicodedata.normalize("NFKC", text)
        text = text.replace("’", "'").replace("‘", "'")

        # Expand contractions before tokenization or punctuation removal.
        text = contractions.fix(text)

        # Remove URLs, video timestamps, and HTML tags.
        text = re.sub(r"https?://\S+|www\.\S+", " ", text)
        text = re.sub(r"\b(?:\d+:)?\d{1,2}:\d{2}\b", " ", text)
        text = re.sub(r"</?[A-Za-z][^>]*>", " ", text)

        # Preserve the pipeline's emoji cleaning and case normalization.
        text = EMOJI_RE.sub(" ", text)
        text = text.lower()
        text = re.sub(r"\s+", " ", text)
        return text.strip()

    # Empty rows, conflicting labels, and duplicates are handled after all cleaning.
    data['text'] = data.text.map(clean_comment)

    # ----------------------------------------------------------------------------
    # ### Optional stopword removal
    # ----------------------------------------------------------------------------

    PROTECTED_WORDS = set("""
        no not never none nobody nothing nowhere
        neither nor cannot cant

        almost barely enough even ever
        least less little more most much
        only rather so still too very

        although because but despite
        however if nevertheless otherwise
        though unless whereas whether
        while without yet

        could may might must should
        will would can

        well done top full
        always again already
        really actually
    """.split())
    stop_words = ENGLISH_STOP_WORDS - PROTECTED_WORDS

    def remove_stopwords(text):
        tokens = re.findall(r"(?u)\b\w+(?:'\w+)*\b", text)
        return ' '.join(word for word in tokens if word not in stop_words or "'" in word)

    if REMOVE_STOPWORDS:
        data['text'] = data.text.map(remove_stopwords)
    print('Stopword removal:', REMOVE_STOPWORDS)

    # ----------------------------------------------------------------------------
    # ### Optional lemmatization
    # ----------------------------------------------------------------------------

    if LEMMATIZE:
        # Use installed resources; download only when a resource is missing.
        for package, resource in [
            ('wordnet', 'corpora/wordnet'),
            ('averaged_perceptron_tagger_eng', 'taggers/averaged_perceptron_tagger_eng'),
        ]:
            try:
                nltk.data.find(resource)
            except LookupError:
                try:
                    nltk.data.find(resource + '.zip')
                except LookupError:
                    nltk.download(package, quiet=True, raise_on_error=True)
    lemmatizer = WordNetLemmatizer()

    def lemmatize_text(text):
        tokens = re.findall(r"(?u)\b\w+(?:'\w+)*\b", text)
        result = []
        for word, tag in nltk.pos_tag(tokens):
            if word not in PROTECTED_WORDS and "'" not in word and tag not in {'NNP', 'NNPS'}:
                pos = {'N': 'n', 'V': 'v', 'J': 'a', 'R': 'r'}.get(tag[:1], 'n')
                word = lemmatizer.lemmatize(word, pos=pos)
            result.append(word)
        return ' '.join(result)

    if LEMMATIZE:
        data['text'] = [lemmatize_text(t) for t in tqdm(data.text, desc='Lemmatization')]
    print('Lemmatization:', LEMMATIZE)

    # ----------------------------------------------------------------------------
    # ### Remove empty, conflicting, and duplicate texts
    # ----------------------------------------------------------------------------

    empty = data.text.str.strip().eq('')
    removal_reason.loc[data.index[empty]] = 'empty_after_cleaning'
    data = data.loc[~empty].copy()
    conflict_counts = data.groupby('text').label.nunique()
    conflicts = data.text.isin(conflict_counts.index[conflict_counts.gt(1)])
    removal_reason.loc[data.index[conflicts]] = 'conflicting_labels'
    data = data.loc[~conflicts].copy()
    # Prefer previously retained rows when newly included text duplicates them.
    previous = metadata.comment_id.map(split_lookup.previously_retained).fillna(False)
    data = pd.concat([data.loc[previous.loc[data.index]], data.loc[~previous.loc[data.index]]])
    duplicates = data.duplicated('text')
    removal_reason.loc[data.index[duplicates]] = 'duplicate'
    data = data.loc[~duplicates, ['text', 'label']].copy()
    assert data.text.is_unique and len(original_text) == len(data) + removal_reason.ne('').sum()
    audit = removal_reason.replace('', 'retained').value_counts().to_frame('rows')
    print(f"Retained {len(data):,} comments after removing empty, conflicting, and duplicate texts.")
    if data.empty:
        raise ValueError('No eligible comments remain after preprocessing.')

    # ----------------------------------------------------------------------------
    # ### Apply the saved splits and reserve the test set
    # ----------------------------------------------------------------------------

    if data.empty:
        raise ValueError('No eligible comments remain after preprocessing.')
    sample = data.copy() if SAMPLE_SIZE is None else data.sample(n=min(SAMPLE_SIZE, len(data)), random_state=SEED)
    sample_metadata = metadata.loc[sample.index].copy()

    split = sample_metadata.comment_id.map(split_lookup['split'])
    split.index = sample.index
    if split.isna().any() or not split.isin(['train', 'validation', 'test']).all():
        raise ValueError('Missing or invalid saved split assignments.')
    train = sample.loc[split.eq('train')].copy()
    validation = sample.loc[split.eq('validation')].copy()
    test = sample.loc[split.eq('test')].copy()
    previous_test_ids = set(frozen_split.loc[
        frozen_split.previously_retained & frozen_split.split.eq('test'), 'comment_id'])
    current_test_ids = set(sample_metadata.loc[test.index, 'comment_id'])
    missing_test_ids = previous_test_ids - current_test_ids
    # Cleaning can make comments empty, duplicate, or label-conflicting.
    # Retained comments keep their frozen split; never move missing test rows into training.
    removed_test_comments = frozen_split.loc[
        frozen_split.comment_id.isin(missing_test_ids), ['comment_id']].copy()
    audit_by_id = metadata[['comment_id', 'CommentText', 'Sentiment']].copy()
    audit_by_id['removal_reason'] = removal_reason.replace('', 'not_in_sample')
    removed_test_comments = removed_test_comments.merge(audit_by_id, on='comment_id', how='left')
    removed_test_comments['removal_reason'] = removed_test_comments.removal_reason.fillna('not_loaded')
    test_cohort_unchanged = current_test_ids == previous_test_ids
    print('Saved split reused; retained comments keep their original assignments.')
    if missing_test_ids:
        print(f'NOTICE: {len(missing_test_ids):,} previously retained test comments are absent '
              'after cleaning/sampling. Test scores use the remaining comments and are not '
              'directly comparable with scores on the earlier test set.')
    elif not test_cohort_unchanged:
        print('NOTICE: The test set includes additional comments; its membership differs from the earlier test set.')

    assert len(sample) == len(train) + len(validation) + len(test)
    for left, right in [(train, validation), (train, test), (validation, test)]:
        assert set(left.index).isdisjoint(right.index) and set(left.text).isdisjoint(right.text)
    for subset in [train, validation, test]:
        assert set(subset.label) == set(LABEL_MAP.values())
    manifest = sample.join(sample_metadata)
    manifest['split'] = split
    split_summary = split.value_counts().reindex(['train', 'validation', 'test']).to_frame('rows')
    split_summary['percent'] = 100 * split_summary.rows / len(sample)
    print(f'Training: {len(train):,}; validation: {len(validation):,}; reserved test: {len(test):,}')


    # ----------------------------------------------------------------------------
    # ## 4. Exploratory Data Analysis
    #
    # Review the sentiment distribution and frequent words by class using only the cleaned training comments.
    # ----------------------------------------------------------------------------

    # ----------------------------------------------------------------------------
    # ### Training sentiment distribution
    # ----------------------------------------------------------------------------

    training_label_counts = train.label.value_counts().reindex(LABEL_MAP.values())
    training_label_counts.index = pd.Index(LABEL_MAP.keys(), name='Sentiment')
    training_label_summary = training_label_counts.to_frame('Comments')
    training_label_summary['Share'] = training_label_counts / training_label_counts.sum()
    display(training_label_summary.style.format({'Comments': '{:,}', 'Share': '{:.1%}'}))

    # ----------------------------------------------------------------------------
    # ### Training sentiment word clouds
    # ----------------------------------------------------------------------------

    # Display-only filtering: this never changes either model's input text.
    # Word size shows frequency, not class importance or model coefficients.
    cloud_stopwords = ENGLISH_STOP_WORDS - {'no', 'not', 'never', 'nor', 'very', 'too', 'but'}
    wordcloud_figure, axes = plt.subplots(1, 3, figsize=(18, 5))
    wordcloud_frequencies = {}
    for ax, (sentiment, label), cmap in zip(axes, LABEL_MAP.items(), ['Reds', 'Greys', 'Greens']):
        frequencies = Counter(
            token for text in train.loc[train.label.eq(label), 'text']
            for token in re.findall(r"(?u)\b[^\W\d_]+(?:'[^\W\d_]+)*\b", text.lower())
            if len(token) > 1 and token not in cloud_stopwords
        )
        wordcloud_frequencies[sentiment] = frequencies
        draw_frequency_cloud(ax, frequencies, cmap=cmap, seed=SEED)
        ax.set_title(f'Word cloud — {sentiment}', fontsize=16)
    wordcloud_figure.suptitle('Training comments only · word size represents frequency')
    plt.tight_layout()
    plt.show()

    # ----------------------------------------------------------------------------
    # ## 5. Feature Engineering
    #
    # - **TF-IDF** combines word unigrams and bigrams with character 3–5-grams. The training pipeline fits the vocabulary and term weights.
    # - **BGE-small-en-v1.5** encodes each comment as a 384-dimensional vector using frozen pretrained weights. Longer comments are truncated to 512 model tokens.
    # ----------------------------------------------------------------------------

    # ----------------------------------------------------------------------------
    # ## 6. Model Configuration and Training
    #
    # Train both representations with the previously selected balanced LinearSVC configuration (`C=0.1`). Apply sigmoid probability calibration through three-fold cross-validation on the training split.
    # ----------------------------------------------------------------------------

    calibration_cv = StratifiedKFold(n_splits=CALIBRATION_FOLDS, shuffle=True, random_state=SEED)
    bge_vectorizer = FrozenBGEVectorizer(**BGE_SETTINGS).fit(train.text)
    bge_train_embeddings = bge_vectorizer.transform(train.text)
    bge_validation_embeddings = bge_vectorizer.transform(validation.text)
    tfidf_pipeline = Pipeline([
        ('representation', FeatureUnion([
            ('word', TfidfVectorizer(**WORD_TFIDF_SETTINGS)),
            ('char', TfidfVectorizer(**CHAR_TFIDF_SETTINGS)),
        ])),
        ('normalize', Normalizer(norm='l2')),
        ('classifier', LinearSVC(C=SVM_C, class_weight=SVM_CLASS_WEIGHT,
                                 max_iter=10_000, random_state=SEED)),
    ])
    bge_pipeline = Pipeline([
        ('normalize', Normalizer(norm='l2')),
        ('classifier', LinearSVC(C=SVM_C, class_weight=SVM_CLASS_WEIGHT,
                                 max_iter=10_000, random_state=SEED)),
    ])
    models, validation_probabilities, training_metrics = {}, {}, {}
    for name, base, train_input, validation_input in [
        ('TF-IDF + character n-grams', tfidf_pipeline, train.text, validation.text),
        ('BGE-small-en-v1.5', bge_pipeline, bge_train_embeddings, bge_validation_embeddings),
    ]:
        classifier = CalibratedClassifierCV(estimator=base, method='sigmoid',
            cv=calibration_cv, ensemble=False, n_jobs=1).fit(train_input, train.label)
        models[name] = (classifier if name.startswith('TF-IDF') else
                       Pipeline([('representation', bge_vectorizer), ('classifier', classifier)]))
        validation_probabilities[name] = classifier.predict_proba(validation_input)
        train_prediction = classifier.predict(train_input)
        precision, recall, f1, _ = precision_recall_fscore_support(
            train.label, train_prediction, labels=list(LABEL_MAP.values()), average='macro', zero_division=0)
        training_metrics[name] = {'Accuracy': accuracy_score(train.label, train_prediction),
                                 'Precision': precision, 'Recall': recall, 'F1': f1}
    tfidf_model = models['TF-IDF + character n-grams']

    # ----------------------------------------------------------------------------
    # ## 7. Validation and Error Analysis
    #
    # Compare accuracy, macro precision, macro recall, and macro F1 on the validation split. Inspect misclassified comments and review the gap between training and validation scores.
    # ----------------------------------------------------------------------------

    # ----------------------------------------------------------------------------
    # ### Validation metrics and misclassified comments
    # ----------------------------------------------------------------------------

    validation_rows, error_tables = [], []
    label_names = {value: name for name, value in LABEL_MAP.items()}
    for representation, fitted in models.items():
        probabilities = validation_probabilities[representation]
        classes = np.asarray(fitted.classes_)
        prediction = classes[np.argmax(probabilities, axis=1)]
        assert np.isfinite(probabilities).all() and np.allclose(probabilities.sum(axis=1), 1.0)
        precision, recall, f1, _ = precision_recall_fscore_support(
            validation.label, prediction, labels=list(LABEL_MAP.values()),
            average='macro', zero_division=0,
        )
        validation_rows.append({'Representation': representation,
                               'Accuracy': accuracy_score(validation.label, prediction),
                               'Precision': precision, 'Recall': recall, 'F1': f1})
        actual_columns = np.array([np.flatnonzero(classes == label)[0] for label in validation.label])
        predicted_columns = np.argmax(probabilities, axis=1)
        wrong = prediction != validation.label.to_numpy()
        rows = sample_metadata.loc[validation.index, ['comment_id', 'CommentText', 'Sentiment']].rename(
            columns={'CommentText': 'comment', 'Sentiment': 'actual_label'}).copy()
        rows.insert(0, 'representation', representation)
        rows['predicted_label'] = pd.Series(prediction, index=validation.index).map(label_names)
        rows['predicted_probability'] = probabilities[np.arange(len(validation)), predicted_columns]
        rows['actual_label_probability'] = probabilities[np.arange(len(validation)), actual_columns]
        error_tables.append(rows.loc[wrong])

    validation_results = pd.DataFrame(validation_rows).set_index('Representation')
    display(validation_results.style.format('{:.2%}'))
    validation_errors = pd.concat(error_tables, ignore_index=True).sort_values(
        ['predicted_probability', 'representation'], ascending=[False, True]).reset_index(drop=True)
    error_path = OUTPUT_DIR / 'validation_errors.csv'
    validation_errors.to_csv(error_path, index=False, encoding='utf-8-sig')

    metrics_figure, ax = plt.subplots(figsize=(12, 4.5))
    validation_results.plot.bar(ax=ax, rot=0, ylim=(0, 1), width=0.75)
    ax.yaxis.set_major_formatter(PercentFormatter(1))
    ax.set(title='Validation performance', ylabel='Score', xlabel='')
    ax.legend(ncol=4, loc='upper center', frameon=False)
    plt.tight_layout()
    plt.show()
    print(f'Saved {len(validation_errors):,} wrong predictions: {error_path.resolve()}')

    # ----------------------------------------------------------------------------
    # ### Text representation projections
    #
    # Use t-SNE to visualize fitted representations of the same training comments, colored by their true sentiment labels.
    # ----------------------------------------------------------------------------

    # Same stratified training comments for both representations.
    # t-SNE is an exploratory projection, not a measure of classification performance.
    plot_size = min(PLOT_SAMPLE_SIZE, len(train))
    if plot_size == len(train):
        plot_positions = np.arange(len(train))
    else:
        sampler = StratifiedShuffleSplit(n_splits=1, train_size=plot_size, random_state=SEED)
        plot_positions, _ = next(sampler.split(train.text, train.label))
    if len(plot_positions) < 4:
        raise ValueError('At least four training comments are required for the text visualization.')
    plot_text = train.iloc[plot_positions].text
    plot_labels = train.iloc[plot_positions].label.to_numpy()
    tfidf_fitted = tfidf_model.calibrated_classifiers_[0].estimator
    tfidf_plot = tfidf_fitted.named_steps['representation'].transform(plot_text)
    tfidf_plot = tfidf_fitted.named_steps['normalize'].transform(tfidf_plot)
    bge_plot = Normalizer(norm='l2').transform(bge_train_embeddings[plot_positions])

    text_figure, axes = plt.subplots(1, 2, figsize=(14, 5.5))
    colors = {'Negative': '#d64c4c', 'Neutral': '#78818a', 'Positive': '#2a9d66'}
    for ax, (name, features) in zip(axes, [('TF-IDF + character n-grams', tfidf_plot), ('BGE-small-en-v1.5', bge_plot)]):
        dimensions = min(50, features.shape[1] - 1, len(plot_positions) - 1)
        if dimensions < 1:
            raise ValueError('Not enough features to create the text projection.')
        reducer = (TruncatedSVD(n_components=dimensions, random_state=SEED)
                   if name.startswith('TF-IDF') else PCA(n_components=dimensions, random_state=SEED))
        reduced = reducer.fit_transform(features)
        coordinates = TSNE(
            n_components=2, perplexity=min(30, (len(plot_positions) - 1) / 3),
            init='pca' if dimensions >= 2 else 'random', learning_rate='auto', random_state=SEED,
        ).fit_transform(reduced)
        for sentiment, label in LABEL_MAP.items():
            mask = plot_labels == label
            ax.scatter(coordinates[mask, 0], coordinates[mask, 1],
                       label=sentiment, color=colors[sentiment], s=16, alpha=0.65)
        ax.set(title=name, xlabel='t-SNE dimension 1', ylabel='t-SNE dimension 2')
        ax.legend()
    text_figure.suptitle(f'{len(plot_positions):,} training comments — colored by actual sentiment')
    plt.tight_layout()
    plt.show()

    # ----------------------------------------------------------------------------
    # ### Training versus validation performance
    # ----------------------------------------------------------------------------

    diagnostic_figure, axes = plt.subplots(1, 2, figsize=(13, 4.5), sharey=True)
    for ax, name in zip(axes, models):
        scores = pd.DataFrame({'Training': training_metrics[name],
                               'Validation': validation_results.loc[name].to_dict()})
        scores.plot.bar(ax=ax, rot=0, ylim=(0, 1), color=['#457b9d', '#e76f51'])
        ax.yaxis.set_major_formatter(PercentFormatter(1))
        ax.set(title=name, ylabel='Score', xlabel='')
    plt.tight_layout()
    plt.show()

    # ----------------------------------------------------------------------------
    # ## 8. Model and Results Export
    #
    # Save both fitted models, the BGE encoder, and the figures. The validation section writes misclassified comments to `validation_errors.csv` in the same output directory.
    # ----------------------------------------------------------------------------

    # The only CSV contains incorrect validation predictions from both models.
    # Both saved models are fitted on training data; test data remains reserved.
    bge_vectorizer.export_encoder(OUTPUT_DIR / 'bge_encoder')
    for name, filename in [('TF-IDF + character n-grams', 'tfidf_svm.joblib'),
                           ('BGE-small-en-v1.5', 'bge_svm.joblib')]:
        artifact = {
            'pipeline': models[name], 'label_map': LABEL_MAP,
            'representation': name, 'fit_scope': 'training split only',
            'parameters': {'C': SVM_C, 'class_weight': SVM_CLASS_WEIGHT},
            'normalization': 'l2', 'training_metrics': training_metrics[name],
            'validation_metrics': validation_results.loc[name].to_dict(),
            'configuration': 'final settings selected by earlier training-only cross-validation',
            'probability_calibration': {'method': 'sigmoid', 'folds': CALIBRATION_FOLDS},
            'requires_notebook_preprocessing': True,
            'remove_stopwords': REMOVE_STOPWORDS, 'lemmatize': LEMMATIZE,
            'contraction_expansion': 'contractions.fix', 'remove_video_timestamps': True,
        }
        joblib.dump(artifact, OUTPUT_DIR / filename)
    metrics_figure.savefig(OUTPUT_DIR / 'validation_metrics.png', dpi=160, bbox_inches='tight')
    text_figure.savefig(OUTPUT_DIR / 'text_representations.png', dpi=160, bbox_inches='tight')
    wordcloud_figure.savefig(OUTPUT_DIR / 'sentiment_wordclouds.png', dpi=160, bbox_inches='tight')
    diagnostic_figure.savefig(OUTPUT_DIR / 'generalization_diagnostics.png', dpi=160, bbox_inches='tight')
    print('Saved both final configurations:', OUTPUT_DIR.resolve())


if __name__ == "__main__":
    main()
