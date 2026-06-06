# CuraBot Frontend

## Project structure

```
curabot_frontend/
├── app.py                  ← Flask API (loads the .pkl, serves HTML)
├── curabot_model.pkl       ← ⬅ place your downloaded pickle here
├── requirements.txt
├── templates/
│   └── index.html
└── static/
    ├── css/style.css
    └── js/app.js
```

## Setup (once)

```bash
pip install -r requirements.txt
```

## Step 1 — Get the pickle from Colab

Run the last two cells in CuraBot_Backend_v2.ipynb:
- Cell 1 saves `curabot_model.pkl`
- Cell 2 downloads it via `files.download(...)`

Copy the downloaded `curabot_model.pkl` into this folder (next to `app.py`).

## Step 2 — Run the server

```bash
python app.py
```

## Step 3 — Open the browser

```
http://localhost:5000
```

## API endpoints (for reference)

| Method | URL | Body | Returns |
|--------|-----|------|---------|
| GET | /api/status | — | `{ready, diseases}` |
| GET | /api/diseases | — | list of disease names |
| POST | /api/query | `{"query": "diabetes"}` | full disease report |
| POST | /api/symptom-check | `{"symptoms": ["fever","headache"]}` | ranked conditions |
