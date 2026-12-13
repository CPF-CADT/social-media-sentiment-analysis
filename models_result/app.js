const state = {
  models: [],
  embeddingFilter: "all",
  classifierFilter: "all",
  sortKey: "test_acc",
  sortDir: "desc",
  selectedModel: "",
};

const EMBEDDING_LABELS = {
  tfidf: "TF-IDF",
  word2vec: "Word2Vec",
  fasttext: "FastText",
  other: "Other",
};

const CLASSIFIER_LABELS = {
  logistic: "Logistic Regression",
  svm: "Linear SVM",
  cnn_bilstm: "CNN + Bi-LSTM",
  other: "Other",
};

function detectEmbedding(raw) {
  if (raw.feature_extractor && EMBEDDING_LABELS[raw.feature_extractor]) {
    return raw.feature_extractor;
  }
  const s = raw.model_name.toLowerCase();
  if (s.startsWith("tfidf")) return "tfidf";
  if (s.startsWith("word2vec")) return "word2vec";
  if (s.startsWith("fasttext")) return "fasttext";
  return "other";
}

function detectClassifier(name) {
  const s = name.toLowerCase();
  if (s.includes("logistic")) return "logistic";
  if (s.includes("svm")) return "svm";
  if (s.includes("cnn_bilstm")) return "cnn_bilstm";
  return "other";
}

function normalizeSummary(raw) {
  const trainAcc = Number(raw.train?.accuracy ?? 0);
  const valAcc = Number(raw.validation?.accuracy ?? 0);
  const testAcc = Number(raw.test?.accuracy ?? 0);
  return {
    model_name: raw.model_name,
    dataset: raw.dataset || "-",
    random_state: raw.random_state ?? "-",
    split_sizes: raw.split_sizes || {},
    embedding: detectEmbedding(raw),
    classifier: detectClassifier(raw.model_name),
    train_acc: trainAcc,
    train_f1: Number(raw.train?.macro_f1 ?? 0),
    val_acc: valAcc,
    val_f1: Number(raw.validation?.macro_f1 ?? 0),
    test_acc: testAcc,
    margin_95: Number(raw.test?.margin_95 ?? 0),
    abs_gap: Math.abs(trainAcc - testAcc),
    macro_f1: Number(raw.test?.macro_f1 ?? 0),
    neg_recall: Number(raw.test?.negative_recall ?? 0),
    report: raw.test?.classification_report || {},
    confusion_matrix: raw.test?.confusion_matrix || { labels: [], matrix: [] },
    saved_model_path: raw.saved_model_path || "-",
  };
}

function pct(val, digits = 2) {
  return `${(val * 100).toFixed(digits)}%`;
}

function showBanner(msg) {
  const el = document.getElementById("banner");
  if (!msg) {
    el.classList.add("hidden");
    el.textContent = "";
    return;
  }
  el.textContent = msg;
  el.classList.remove("hidden");
}

function setModels(rawSummaries, sourceLabel) {
  state.models = rawSummaries
    .map(normalizeSummary)
    .filter((m) => ["tfidf", "word2vec", "fasttext"].includes(m.embedding)
      && ["logistic", "svm", "cnn_bilstm"].includes(m.classifier));
  if (!state.models.length) {
    showBanner("No *_summary.json files found.");
    document.getElementById("status-text").textContent = "0 models loaded";
    renderAll();
    return;
  }
  showBanner("");
  const sortedByTest = [...state.models].sort((a, b) => b.test_acc - a.test_acc);
  if (!state.models.some((m) => m.model_name === state.selectedModel)) {
    state.selectedModel = sortedByTest[0].model_name;
  }
  document.getElementById("status-text").textContent =
    `Loaded ${state.models.length} models (${sourceLabel})`;
  renderAll();
}

async function loadFromManifest() {
  try {
    const res = await fetch("../models/manifest.json", { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const manifest = await res.json();
    const paths = manifest.summaries || [];
    const summaries = await Promise.all(
      paths.map(async (relPath) => {
        const r = await fetch(`../${relPath}`, { cache: "no-store" });
        if (!r.ok) throw new Error(`Failed to fetch ${relPath}`);
        return r.json();
      })
    );
    setModels(summaries, "via models/manifest.json");
  } catch (err) {
    showBanner(
      "Could not auto-fetch ../models/manifest.json (common when opening via file://). " +
      "Click 'Load models/ folder' above, or run `python3 -m http.server 8000` in the repo root and open http://localhost:8000/dashboard/."
    );
    document.getElementById("status-text").textContent = "Waiting for models/ folder…";
    renderAll();
  }
}

async function loadFromFolderFiles(fileList) {
  const files = Array.from(fileList).filter((f) => f.name.endsWith("_summary.json"));
  if (!files.length) {
    showBanner("No *_summary.json files found in the selected folder.");
    return;
  }
  const summaries = await Promise.all(
    files.map(async (f) => JSON.parse(await f.text()))
  );
  setModels(summaries, "from local folder");
}

function getFilteredSortedModels() {
  const filtered = state.models.filter((m) => {
    const embOk = state.embeddingFilter === "all" || m.embedding === state.embeddingFilter;
    const clsOk = state.classifierFilter === "all" || m.classifier === state.classifierFilter;
    return embOk && clsOk;
  });

  const dir = state.sortDir === "asc" ? 1 : -1;
  return filtered.sort((a, b) => {
    const va = a[state.sortKey];
    const vb = b[state.sortKey];
    if (typeof va === "string") return va.localeCompare(vb) * dir;
    return (va - vb) * dir;
  });
}

function renderKpis(models) {
  const grid = document.getElementById("kpi-grid");
  if (!models.length) {
    grid.innerHTML = "";
    return;
  }
  const bestGeneralizing = [...models].sort((a, b) =>
    b.test_acc - a.test_acc || a.abs_gap - b.abs_gap
  )[0];
  const bestF1 = [...models].sort((a, b) => b.macro_f1 - a.macro_f1)[0];
  const bestNeg = [...models].sort((a, b) => b.neg_recall - a.neg_recall)[0];
  const lowestGap = [...models].sort((a, b) => a.abs_gap - b.abs_gap)[0];

  const cards = [
    {
      label: "Best Generalizing Model",
      value: `${pct(bestGeneralizing.test_acc)} ± ${pct(bestGeneralizing.margin_95)}`,
      model: `${bestGeneralizing.model_name} · absolute gap ${pct(bestGeneralizing.abs_gap)}`,
    },
    {
      label: "Best Test Macro F1",
      value: pct(bestF1.macro_f1),
      model: bestF1.model_name,
    },
    {
      label: "Best Negative Recall",
      value: pct(bestNeg.neg_recall),
      model: bestNeg.model_name,
    },
    {
      label: "Smallest Absolute Train–Test Gap",
      value: pct(lowestGap.abs_gap),
      model: lowestGap.model_name,
    },
  ];

  grid.innerHTML = cards
    .map(
      (c) => `
      <div class="kpi-card">
        <div class="kpi-label">${c.label}</div>
        <div class="kpi-value">${c.value}</div>
        <div class="kpi-model">${c.model}</div>
      </div>`
    )
    .join("");
}

function renderTable(models) {
  const tbody = document.getElementById("comparison-tbody");
  document.getElementById("row-count-badge").textContent = `${models.length} model${models.length === 1 ? "" : "s"}`;

  if (!models.length) {
    tbody.innerHTML = `<tr><td colspan="10" style="text-align:center;color:var(--muted);padding:24px;">No models match the active filters.</td></tr>`;
    return;
  }

  const maxTest = Math.max(...models.map((m) => m.test_acc));
  const maxVal = Math.max(...models.map((m) => m.val_acc));
  const maxF1 = Math.max(...models.map((m) => m.macro_f1));
  const maxNeg = Math.max(...models.map((m) => m.neg_recall));
  const minGap = Math.min(...models.map((m) => m.abs_gap));

  tbody.innerHTML = models
    .map((m) => {
      const f1Neg = m.report.Negative?.["f1-score"];
      const f1Neu = m.report.Neutral?.["f1-score"];
      const f1Pos = m.report.Positive?.["f1-score"];
      const isSelected = m.model_name === state.selectedModel;

      return `
        <tr data-model="${m.model_name}" class="${isSelected ? "selected-row" : ""}">
          <td>
            <div class="model-cell">
              <span class="model-title">${m.model_name}</span>
              <div class="tag-row">
                <span class="tag tag-${m.embedding}">${EMBEDDING_LABELS[m.embedding]}</span>
                <span class="tag">${CLASSIFIER_LABELS[m.classifier]}</span>
              </div>
            </div>
          </td>
          <td><code>${m.dataset}</code></td>
          <td class="num">${pct(m.train_acc)}</td>
          <td class="num ${m.val_acc === maxVal ? "best-cell" : ""}">${pct(m.val_acc)}</td>
          <td class="num ${m.test_acc === maxTest ? "best-cell" : ""}">
            ${pct(m.test_acc)} <span style="color:var(--muted);font-weight:400;">± ${pct(m.margin_95)}</span>
          </td>
          <td class="num ${m.abs_gap === minGap ? "best-cell" : ""}">${pct(m.abs_gap)}</td>
          <td class="num ${m.macro_f1 === maxF1 ? "best-cell" : ""}">${pct(m.macro_f1)}</td>
          <td class="num ${m.neg_recall === maxNeg ? "best-cell" : ""}">${pct(m.neg_recall)}</td>
          <td>
            <div class="f1-pills">
              <span class="f1-pill">Neg ${f1Neg !== undefined ? pct(f1Neg, 1) : "-"}</span>
              <span class="f1-pill">Neu ${f1Neu !== undefined ? pct(f1Neu, 1) : "-"}</span>
              <span class="f1-pill">Pos ${f1Pos !== undefined ? pct(f1Pos, 1) : "-"}</span>
            </div>
          </td>
          <td class="num">
            <button class="btn btn-secondary btn-small" type="button" data-inspect="${m.model_name}">Inspect</button>
          </td>
        </tr>`;
    })
    .join("");
}

function renderMatrix() {
  const wrap = document.getElementById("matrix-grid");
  if (!state.models.length) {
    wrap.innerHTML = "";
    return;
  }
  const embeddings = ["tfidf", "word2vec", "fasttext"];
  const classifiers = ["logistic", "svm", "cnn_bilstm"];
  const maxTest = Math.max(...state.models.map((m) => m.test_acc));

  const rows = embeddings
    .map((emb) => {
      const cells = classifiers
        .map((cls) => {
          const m = state.models.find((x) => x.embedding === emb && x.classifier === cls);
          if (!m) return `<td><span style="color:var(--muted);">—</span></td>`;
          const bestCls = m.test_acc === maxTest ? "matrix-cell-best" : "";
          return `
            <td class="${bestCls}" style="cursor:pointer;" data-inspect="${m.model_name}">
              <div class="matrix-main">${pct(m.test_acc)}</div>
              <div class="matrix-sub">F1 ${pct(m.macro_f1)} · Abs gap ${pct(m.abs_gap)}</div>
            </td>`;
        })
        .join("");
      return `<tr><th style="text-align:left;">${EMBEDDING_LABELS[emb]}</th>${cells}</tr>`;
    })
    .join("");

  wrap.innerHTML = `
    <table class="matrix-table">
      <thead>
        <tr>
          <th>Feature Extractor</th>
          <th>Logistic Regression</th>
          <th>Linear SVM</th>
          <th>CNN + Bi-LSTM</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>`;
}

function renderChart(models) {
  const container = document.getElementById("chart-container");
  if (!models.length) {
    container.innerHTML = "";
    return;
  }

  const width = Math.max(540, models.length * 105);
  const height = 260;
  const pad = { top: 20, right: 16, bottom: 56, left: 44 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const minAcc = 0.0;
  const maxAcc = 1.0;
  const yScale = (v) => pad.top + plotH * (1 - (v - minAcc) / (maxAcc - minAcc));

  const series = [
    { key: "train_acc", label: "Train", color: "#60a5fa" },
    { key: "val_acc", label: "Validation", color: "#fbbf24" },
    { key: "test_acc", label: "Test", color: "#34d399" },
  ];

  const groupW = plotW / models.length;
  const barW = Math.min(20, (groupW - 18) / 3);

  let gridLines = "";
  for (let t = 0; t <= 1.0001; t += 0.2) {
    const y = yScale(t);
    gridLines += `
      <line x1="${pad.left}" y1="${y}" x2="${width - pad.right}" y2="${y}" stroke="#27345c" stroke-dasharray="3,3" />
      <text x="${pad.left - 6}" y="${y + 4}" text-anchor="end" fill="#98a6c9" font-size="11">${Math.round(t * 100)}%</text>`;
  }

  let bars = "";
  models.forEach((m, idx) => {
    const gx = pad.left + idx * groupW + (groupW - barW * 3 - 6) / 2;
    series.forEach((s, si) => {
      const val = m[s.key];
      const y = yScale(val);
      const h = pad.top + plotH - y;
      const x = gx + si * (barW + 3);
      bars += `<rect x="${x}" y="${y}" width="${barW}" height="${Math.max(h, 0)}" rx="3" fill="${s.color}"><title>${m.model_name} ${s.label}: ${pct(val)}</title></rect>`;
    });
    const labelX = pad.left + idx * groupW + groupW / 2;
    const parts = m.model_name.split("_");
    const line1 = parts[0] || m.model_name;
    const line2 = parts.slice(1).join("_");
    bars += `
      <text x="${labelX}" y="${height - 28}" text-anchor="middle" fill="#e8eefc" font-size="11" font-weight="600">${line1 || m.model_name}</text>
      <text x="${labelX}" y="${height - 14}" text-anchor="middle" fill="#98a6c9" font-size="10.5">${line2 || ""}</text>`;
  });

  const legend = series
    .map(
      (s, i) => `
      <g transform="translate(${pad.left + i * 95}, 6)">
        <rect width="10" height="10" rx="2" fill="${s.color}" />
        <text x="14" y="9" fill="#98a6c9" font-size="11">${s.label}</text>
      </g>`
    )
    .join("");

  container.innerHTML = `
    <svg viewBox="0 0 ${width} ${height}" width="100%" style="display:block;max-width:100%;height:auto;">
      ${legend}
      ${gridLines}
      ${bars}
    </svg>`;
}

function renderDetails() {
  const m = state.models.find((x) => x.model_name === state.selectedModel) || state.models[0];
  const titleEl = document.getElementById("detail-title");
  const subEl = document.getElementById("detail-subtitle");
  const metaEl = document.getElementById("detail-meta");
  const bodyEl = document.getElementById("detail-body");

  if (!m) {
    titleEl.textContent = "Model Details";
    subEl.textContent = "Load model summaries to inspect confusion matrices and classification reports.";
    metaEl.innerHTML = "";
    bodyEl.innerHTML = "";
    return;
  }

  titleEl.textContent = m.model_name;
  subEl.textContent = `Dataset: ${m.dataset} · Saved model: ${m.saved_model_path}`;
  metaEl.innerHTML = `
    <span class="badge-muted">Train: ${(m.split_sizes.train ?? 0).toLocaleString()}</span>
    <span class="badge-muted">Val: ${(m.split_sizes.validation ?? 0).toLocaleString()}</span>
    <span class="badge-muted">Test: ${(m.split_sizes.test ?? 0).toLocaleString()}</span>
    <span class="badge-muted">Seed: ${m.random_state}</span>`;

  const labels = m.confusion_matrix.labels || [];
  const matrix = m.confusion_matrix.matrix || [];
  const maxCell = Math.max(1, ...matrix.flat());

  const cmRows = matrix
    .map((row, rIdx) => {
      const rowTotal = row.reduce((a, b) => a + b, 0) || 1;
      const tds = row
        .map((val, cIdx) => {
          const alpha = 0.12 + 0.68 * (val / maxCell);
          const bg = rIdx === cIdx
            ? `rgba(52, 211, 153, ${alpha.toFixed(2)})`
            : `rgba(248, 113, 113, ${(alpha * 0.65).toFixed(2)})`;
          return `
            <td style="background:${bg};">
              <div class="cm-count">${val.toLocaleString()}</div>
              <div class="cm-pct">${((val / rowTotal) * 100).toFixed(1)}%</div>
            </td>`;
        })
        .join("");
      return `<tr><th>${labels[rIdx]}</th>${tds}</tr>`;
    })
    .join("");

  const reportKeys = [...labels, "macro avg", "weighted avg"].filter((k) => m.report[k]);
  const reportRows = reportKeys
    .map((k) => {
      const r = m.report[k];
      return `
        <tr>
          <td><strong>${k}</strong></td>
          <td class="num">${pct(r.precision)}</td>
          <td class="num">${pct(r.recall)}</td>
          <td class="num">${pct(r["f1-score"])}</td>
          <td class="num">${Math.round(r.support).toLocaleString()}</td>
        </tr>`;
    })
    .join("");

  bodyEl.innerHTML = `
    <div>
      <h3 style="margin:0 0 10px;font-size:14px;">Confusion Matrix (Rows = Truth, Cols = Pred)</h3>
      <table class="cm-table">
        <thead>
          <tr><th>Truth \\ Pred</th>${labels.map((l) => `<th>${l}</th>`).join("")}</tr>
        </thead>
        <tbody>${cmRows}</tbody>
      </table>
    </div>
    <div class="table-wrap">
      <h3 style="margin:0 0 10px;font-size:14px;">Test Classification Report</h3>
      <table>
        <thead>
          <tr>
            <th>Class</th>
            <th class="num">Precision</th>
            <th class="num">Recall</th>
            <th class="num">F1-Score</th>
            <th class="num">Support</th>
          </tr>
        </thead>
        <tbody>${reportRows}</tbody>
      </table>
    </div>`;
}

function updateSortHeaders() {
  document.querySelectorAll("#comparison-table thead th[data-sort]").forEach((th) => {
    th.classList.remove("sorted-asc", "sorted-desc");
    if (th.dataset.sort === state.sortKey) {
      th.classList.add(state.sortDir === "asc" ? "sorted-asc" : "sorted-desc");
    }
  });
}

function renderAll() {
  const models = getFilteredSortedModels();
  renderKpis(models);
  updateSortHeaders();
  renderTable(models);
  renderMatrix();
  renderChart(models);
  renderDetails();
}

// Event listeners
document.getElementById("embedding-filters").addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-filter]");
  if (!btn) return;
  state.embeddingFilter = btn.dataset.filter;
  document.querySelectorAll("#embedding-filters .pill").forEach((b) => b.classList.remove("active"));
  btn.classList.add("active");
  renderAll();
});

document.getElementById("classifier-filters").addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-filter]");
  if (!btn) return;
  state.classifierFilter = btn.dataset.filter;
  document.querySelectorAll("#classifier-filters .pill").forEach((b) => b.classList.remove("active"));
  btn.classList.add("active");
  renderAll();
});

document.querySelectorAll("#comparison-table thead th[data-sort]").forEach((th) => {
  th.addEventListener("click", () => {
    const key = th.dataset.sort;
    if (state.sortKey === key) {
      state.sortDir = state.sortDir === "asc" ? "desc" : "asc";
    } else {
      state.sortKey = key;
      state.sortDir = key === "model_name" || key === "dataset" || key === "abs_gap" ? "asc" : "desc";
    }
    renderAll();
  });
});

document.addEventListener("click", (e) => {
  const inspectEl = e.target.closest("[data-inspect]");
  const rowEl = e.target.closest("tr[data-model]");
  const modelName = inspectEl?.dataset.inspect || rowEl?.dataset.model;
  if (!modelName) return;
  state.selectedModel = modelName;
  renderAll();
  if (inspectEl) {
    document.getElementById("detail-panel").scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
});

document.getElementById("folder-input").addEventListener("change", (e) => {
  if (e.target.files?.length) {
    loadFromFolderFiles(e.target.files);
  }
});

document.getElementById("reload-btn").addEventListener("click", loadFromManifest);

loadFromManifest();
