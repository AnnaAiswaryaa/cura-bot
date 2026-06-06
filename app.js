// ── CuraBot Frontend JS ───────────────────────────────────────────────────────
const API = "";   // same origin — Flask serves both HTML and API

// ── Symptom list ──────────────────────────────────────────────────────────────
const SYMPTOMS = [
  "Fever","Headache","Fatigue","Nausea","Cough","Chest pain",
  "Vomiting","Dizziness","Rash","Joint pain","Breathlessness",
  "Weight loss","Itching","Blurred vision","Chills","Sweating",
  "Sore throat","Runny nose","Abdominal pain","Loss of appetite",
  "Muscle pain","Back pain","Yellowing of skin","Dark urine","Swelling"
];

let customSymptoms = [];

// ── Init ──────────────────────────────────────────────────────────────────────
document.addEventListener("DOMContentLoaded", () => {
  buildTagGrid();
  checkStatus();
});

function checkStatus() {
  fetch(`${API}/api/status`)
    .then(r => r.json())
    .then(d => {
      const dot = document.getElementById("status-dot");
      if (d.ready) {
        dot.className = "status-dot ready";
        dot.textContent = `Model ready · ${d.diseases} diseases`;
        loadDiseaseList();
      } else {
        dot.className = "status-dot error";
        dot.textContent = "Model not loaded";
      }
    })
    .catch(() => {
      const dot = document.getElementById("status-dot");
      dot.className = "status-dot error";
      dot.textContent = "Server offline";
    });
}

function loadDiseaseList() {
  fetch(`${API}/api/diseases`)
    .then(r => r.json())
    .then(diseases => {
      const list = document.getElementById("quick-list");
      list.innerHTML = "";
      diseases.slice(0, 12).forEach(d => {
        const el = document.createElement("span");
        el.className = "quick-item";
        el.textContent = d;
        el.onclick = () => fillQuery(d);
        list.appendChild(el);
      });
    });
}

// ── Tab switching ─────────────────────────────────────────────────────────────
function switchTab(tab) {
  document.querySelectorAll(".tab-content").forEach(el => el.classList.remove("active"));
  document.querySelectorAll(".nav-btn").forEach(el => el.classList.remove("active"));
  document.getElementById(`tab-${tab}`).classList.add("active");
  document.getElementById(`nav-${tab}`).classList.add("active");
}

// ── Chat ──────────────────────────────────────────────────────────────────────
function fillQuery(text) {
  switchTab("chat");
  document.getElementById("chat-input").value = text;
  document.getElementById("chat-input").focus();
}

function sendQuery() {
  const input = document.getElementById("chat-input");
  const q = input.value.trim();
  if (!q) return;

  addUserMsg(q);
  input.value = "";
  document.getElementById("chips").style.display = "none";

  const typingId = showTyping();

  fetch(`${API}/api/query`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query: q })
  })
    .then(r => r.json())
    .then(data => {
      removeTyping(typingId);
      if (data.error) {
        addBotMsg(`<span style="color:#ef4444">⚠️ ${data.error}</span>`);
      } else if (!data.found) {
        let html = `<p>I couldn't find <strong>${escHtml(data.query)}</strong> in the database.</p>`;
        if (data.suggestions && data.suggestions.length) {
          html += `<div class="suggestion-box"><p>Did you mean:</p>`;
          data.suggestions.forEach(s => {
            html += `<span class="sug-btn" onclick="fillQuery('${escHtml(s)}')">${escHtml(s)}</span>`;
          });
          html += `</div>`;
        }
        addBotMsg(html);
      } else {
        addBotMsg(buildReportHtml(data));
      }
    })
    .catch(() => {
      removeTyping(typingId);
      addBotMsg(`<span style="color:#ef4444">Connection error. Is the Flask server running?</span>`);
    });
}

function buildReportHtml(data) {
  const sections = parseExplanation(data.explanation);
  let html = `<div class="report-block">
    <strong style="font-size:15px">${escHtml(data.disease)}</strong>`;

  sections.forEach(s => {
    html += `<h4>${escHtml(s.title)}</h4><p>${escHtml(s.body)}</p>`;
  });

  if (data.precautions && data.precautions.length) {
    html += `<h4>Precautions</h4><ul class="prec-list">`;
    data.precautions.forEach(p => { html += `<li>${escHtml(p)}</li>`; });
    html += `</ul>`;
  }
  html += `</div>`;
  return html;
}

function parseExplanation(text) {
  if (!text) return [];
  // Split on numbered section headers like "1. Title" or "2. Title"
  const parts = text.split(/\n?\d+\.\s+/).filter(Boolean);
  const headers = [...text.matchAll(/\d+\.\s+([^\n]+)/g)].map(m => m[1]);
  return headers.map((h, i) => ({
    title: h.trim(),
    body: (parts[i + 1] || "").split("\n")[0].trim()
  })).filter(s => s.body);
}

function addUserMsg(text) {
  addMsg("user", escHtml(text));
}

function addBotMsg(html) {
  addMsg("bot", html);
}

function addMsg(role, html) {
  const wrap = document.getElementById("chat-messages");
  const div = document.createElement("div");
  div.className = `msg ${role}`;

  const av = document.createElement("div");
  av.className = `avatar ${role === "bot" ? "bot-avatar" : "user-avatar"}`;
  av.textContent = role === "bot" ? "C" : "U";

  const bubble = document.createElement("div");
  bubble.className = "bubble";
  bubble.innerHTML = html;

  div.appendChild(av);
  div.appendChild(bubble);
  wrap.appendChild(div);
  wrap.scrollTop = wrap.scrollHeight;
}

let typingCounter = 0;
function showTyping() {
  const id = "typing-" + (++typingCounter);
  const wrap = document.getElementById("chat-messages");
  const div = document.createElement("div");
  div.className = "msg bot";
  div.id = id;
  div.innerHTML = `
    <div class="avatar bot-avatar">C</div>
    <div class="bubble">
      <div class="typing-dots"><span></span><span></span><span></span></div>
    </div>`;
  wrap.appendChild(div);
  wrap.scrollTop = wrap.scrollHeight;
  return id;
}

function removeTyping(id) {
  const el = document.getElementById(id);
  if (el) el.remove();
}

// ── Symptom checker ───────────────────────────────────────────────────────────
function buildTagGrid() {
  const grid = document.getElementById("tag-grid");
  SYMPTOMS.forEach(s => {
    const t = document.createElement("span");
    t.className = "tag";
    t.textContent = s;
    t.onclick = () => {
      t.classList.toggle("active");
      updateSelCount();
    };
    grid.appendChild(t);
  });
}

function addCustomSymptom() {
  const input = document.getElementById("custom-symptom");
  const val = input.value.trim();
  if (!val || customSymptoms.includes(val.toLowerCase())) { input.value = ""; return; }
  customSymptoms.push(val.toLowerCase());

  const container = document.getElementById("custom-tags");
  const t = document.createElement("span");
  t.className = "tag active";
  t.style.cursor = "default";
  t.innerHTML = `${escHtml(val)} <span style="cursor:pointer;margin-left:4px" onclick="removeCustom(this,'${escHtml(val.toLowerCase())}')">×</span>`;
  container.appendChild(t);
  input.value = "";
  updateSelCount();
}

function removeCustom(el, val) {
  customSymptoms = customSymptoms.filter(s => s !== val);
  el.parentElement.remove();
  updateSelCount();
}

function updateSelCount() {
  const active = document.querySelectorAll("#tag-grid .tag.active").length + customSymptoms.length;
  document.getElementById("sel-count").textContent = `${active} selected`;
}

function clearSymptoms() {
  document.querySelectorAll("#tag-grid .tag.active").forEach(t => t.classList.remove("active"));
  customSymptoms = [];
  document.getElementById("custom-tags").innerHTML = "";
  updateSelCount();
  document.getElementById("symptom-results").innerHTML = `
    <div class="empty-state">
      <div class="empty-icon">📋</div>
      <p>Select symptoms and click <strong>Check symptoms</strong> to see possible conditions</p>
    </div>`;
}

function runSymptomCheck() {
  const selected = [...document.querySelectorAll("#tag-grid .tag.active")].map(t => t.textContent.toLowerCase());
  const all = [...selected, ...customSymptoms];

  if (!all.length) {
    alert("Please select at least one symptom.");
    return;
  }

  const resultsDiv = document.getElementById("symptom-results");
  resultsDiv.innerHTML = `<div class="empty-state"><div class="typing-dots" style="justify-content:center;margin:0 auto"><span></span><span></span><span></span></div><p style="margin-top:12px">Analysing symptoms…</p></div>`;

  fetch(`${API}/api/symptom-check`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ symptoms: all })
  })
    .then(r => r.json())
    .then(data => {
      if (data.error) {
        resultsDiv.innerHTML = `<p style="color:#ef4444;padding:20px">${escHtml(data.error)}</p>`;
        return;
      }
      if (!data.results || !data.results.length) {
        resultsDiv.innerHTML = `<div class="empty-state"><div class="empty-icon">🔍</div><p>No matching conditions found. Try selecting more symptoms.</p></div>`;
        return;
      }
      let html = `<h3 style="font-size:13px;font-weight:600;margin-bottom:12px;color:var(--text-muted)">Top ${data.results.length} possible conditions</h3>`;
      data.results.forEach((r, i) => {
        html += `
          <div class="result-item">
            <div class="rank-badge">${i + 1}</div>
            <div style="flex:1">
              <div class="result-name">${escHtml(r.disease)}</div>
              <div class="result-desc">${escHtml(r.description)}</div>
              ${r.precautions && r.precautions.length ? `
                <div class="result-precs">
                  ${r.precautions.slice(0, 3).map(p => `<span class="prec-tag">${escHtml(p)}</span>`).join("")}
                </div>` : ""}
              <button class="view-full-btn" onclick="fillQuery('${escHtml(r.disease)}')">Full report →</button>
            </div>
          </div>`;
      });
      resultsDiv.innerHTML = html;
    })
    .catch(() => {
      resultsDiv.innerHTML = `<p style="color:#ef4444;padding:20px">Connection error. Is the Flask server running?</p>`;
    });
}

// ── Utility ───────────────────────────────────────────────────────────────────
function escHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
