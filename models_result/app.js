const state = {
  models: [],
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
  mlp: "MLP",
  other: "Other",
};

function detectEmbedding(raw) {
  const feature = String(raw.feature_extractor || "").toLowerCase();
  if (feature.includes("tfidf")) return "tfidf";
  if (feature.includes("word2vec")) return "word2vec";
  if (feature.includes("fasttext")) return "fasttext";
  const s = String(raw.model_name || "").toLowerCase();
  if (s.startsWith("tfidf")) return "tfidf";
  if (s.startsWith("word2vec")) return "word2vec";
  if (s.startsWith("fasttext")) return "fasttext";
  return "other";
}

function normalizeSummary(raw) {
  const modelName = String(raw.model_name || "Unknown model");
  const trainAcc = Number(raw.train?.accuracy ?? 0);
  const valAcc = Number(raw.validation?.accuracy ?? 0);
  const testAcc = Number(raw.test?.accuracy ?? 0);
  return {
    model_name: modelName,
    dataset: raw.dataset || "-",
    random_state: raw.random_state ?? "-",
    split_sizes: raw.split_sizes || {},
    embedding: detectEmbedding(raw),
    classifier: /(^|_)svm($|_)/i.test(modelName) ? "svm" : /(^|_)mlp($|_)/i.test(modelName) ? "mlp" : "logistic",
    train_acc: trainAcc,
    train_f1: Number(raw.train?.macro_f1 ?? 0),
    val_acc: valAcc,
    val_f1: Number(raw.validation?.macro_f1 ?? 0),
    test_acc: testAcc,
    margin_95: Number(raw.test?.margin_95 ?? 0),
    abs_gap: Math.abs(trainAcc - testAcc),
    macro_f1: Number(raw.test?.macro_f1 ?? 0),
    macro_precision: Number(raw.test?.macro_precision ?? raw.test?.classification_report?.["macro avg"]?.precision ?? 0),
    macro_recall: Number(raw.test?.macro_recall ?? raw.test?.classification_report?.["macro avg"]?.recall ?? 0),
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
    .filter((m) => m.model_name !== "Unknown model");
  if (!state.models.length) {
    showBanner("No readable model summaries found.");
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
    `Loaded ${state.models.length} model${state.models.length === 1 ? "" : "s"} (${sourceLabel})`;
  renderAll();
}

async function loadFromManifest() {
  try {
    const manifestRes = await fetch("../models/manifest.json", { cache: "no-store" });
    if (!manifestRes.ok) throw new Error(`HTTP ${manifestRes.status}: models/manifest.json`);
    const manifest = await manifestRes.json();
    const paths = Array.isArray(manifest) ? manifest : manifest.summaries;
    if (!Array.isArray(paths) || !paths.length) throw new Error("The model manifest contains no summary paths");
    const results = await Promise.allSettled(paths.map(async (entry) => {
      const path = typeof entry === "string" ? entry : entry.path;
      if (!path) throw new Error("Invalid summary path in model manifest");
      const res = await fetch(`../${path.replace(/^\.\//, "")}`, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${path}`);
      return res.json();
    }));
    const summaries = results.filter((r) => r.status === "fulfilled").map((r) => r.value);
    if (!summaries.length) throw new Error("No frozen-embedding MLP summaries found");
    const failed = results.length - summaries.length;
    setModels(summaries, `notebook outputs${failed ? `; ${failed} unreadable` : ""}`);
  } catch (err) {
    showBanner(
      "Could not load model summaries. Run `python3 -m utils.build_models_manifest` from the repository root after the notebooks save their outputs, then run `python3 -m http.server 8000`."
    );
    document.getElementById("status-text").textContent = "Waiting for the MLP summary…";
    renderAll();
  }
}

async function loadFromFolderFiles(fileList) {
  const files = Array.from(fileList).filter((f) => f.name.endsWith("_summary.json"));
  if (!files.length) {
    showBanner("Select a folder containing model summary JSON files.");
    return;
  }
  const summaries = await Promise.all(
    files.map(async (f) => JSON.parse(await f.text()))
  );
  setModels(summaries, "from local folder");
}

function getFilteredSortedModels() {
  const direction = state.sortDir === "asc" ? 1 : -1;
  return [...state.models].sort((a, b) => {
    const left = a[state.sortKey];
    const right = b[state.sortKey];
    if (typeof left === "string") return left.localeCompare(right) * direction;
    return ((Number(left) || 0) - (Number(right) || 0)) * direction;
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
    tbody.innerHTML = `<tr><td colspan="12" style="text-align:center;color:var(--muted);padding:24px;">No models match the active filters.</td></tr>`;
    return;
  }

  const maxTest = Math.max(...models.map((m) => m.test_acc));
  const maxVal = Math.max(...models.map((m) => m.val_acc));
  const maxF1 = Math.max(...models.map((m) => m.macro_f1));
  const maxPrecision = Math.max(...models.map((m) => m.macro_precision));
  const maxRecall = Math.max(...models.map((m) => m.macro_recall));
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
          <td class="num ${m.macro_precision === maxPrecision ? "best-cell" : ""}">${pct(m.macro_precision)}</td>
          <td class="num ${m.macro_recall === maxRecall ? "best-cell" : ""}">${pct(m.macro_recall)}</td>
          <td class="num ${m.neg_recall === maxNeg ? "best-cell" : ""}">${pct(m.neg_recall)}</td>
          <td>
            <div class="f1-pills">
              <span class="f1-pill">Neg ${f1Neg !== undefined ? pct(f1Neg, 1) : "-"}</span>
              <span class="f1-pill">Neu ${f1Neu !== undefined ? pct(f1Neu, 1) : "-"}</span>
              <span class="f1-pill">Pos ${f1Pos !== undefined ? pct(f1Pos, 1) : "-"}</span>
            </div>
          </td>
          <td class="num">
            <button class="btn btn-secondary btn-small" type="button" data-inspect="${m.model_name}">Jump to details</button>
          </td>
        </tr>`;
    })
    .join("");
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

function detailId(modelName) {
  return `detail-${String(modelName).replace(/[^a-z0-9_-]/gi, "-")}`;
}

function renderDetails(models) {
  const container = document.getElementById("model-details");
  if (!models.length) {
    container.textContent = "Load model summaries to inspect confusion matrices and classification reports.";
    return;
  }
  container.innerHTML = models.map((m) => {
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

    return `
    <article class="model-detail" id="${detailId(m.model_name)}">
      <div class="model-detail-header">
        <div>
          <h3>${m.model_name}</h3>
          <p class="panel-desc">Dataset: ${m.dataset} · Saved model: ${m.saved_model_path}</p>
        </div>
        <div class="meta-pills">
          <span class="badge-muted">Train: ${(m.split_sizes.train ?? 0).toLocaleString()}</span>
          <span class="badge-muted">Val: ${(m.split_sizes.validation ?? 0).toLocaleString()}</span>
          <span class="badge-muted">Test: ${(m.split_sizes.test ?? 0).toLocaleString()}</span>
          <span class="badge-muted">Seed: ${m.random_state}</span>
        </div>
      </div>
      <div class="detail-grid">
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
    </div>
      </div>
    </article>`;
  }).join("");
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
  renderChart(models);
  renderDetails(models);
}

// Event listeners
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
  document.getElementById(detailId(modelName))?.scrollIntoView({
    behavior: "smooth", block: "start"
  });
});

document.getElementById("folder-input").addEventListener("change", (e) => {
  if (e.target.files?.length) {
    loadFromFolderFiles(e.target.files);
  }
});

document.getElementById("reload-btn").addEventListener("click", loadFromManifest);

loadFromManifest();
