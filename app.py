"""
CuraBot Flask API
Run: python app.py
Then open: http://localhost:5000
"""

import pickle
import torch
import os
import io
from difflib import get_close_matches
from flask import Flask, request, jsonify, render_template
from flask_cors import CORS
from transformers import AutoTokenizer, AutoModelForSeq2SeqLM

app = Flask(__name__)
CORS(app)

PICKLE_PATH = "curabot_model.pkl"
MODEL_NAME = "google/flan-t5-large"

bundle = None
disease_info = {}
symptom_to_diseases = {}
tokenizer = None
model = None
DEVICE = "cpu"


class CPU_Unpickler(pickle.Unpickler):
    def find_class(self, module, name):
        if module == "torch.storage" and name == "_load_from_bytes":
            return lambda b: torch.load(
                io.BytesIO(b),
                map_location=torch.device("cpu"),
                weights_only=False
            )
        return super().find_class(module, name)


def load_bundle():
    global bundle
    global disease_info
    global symptom_to_diseases
    global tokenizer
    global model
    global DEVICE

    if not os.path.exists(PICKLE_PATH):
        print(f"⚠️ {PICKLE_PATH} not found.")
        return False

    try:
        print("Loading disease data from curabot_model.pkl ...")

        with open(PICKLE_PATH, "rb") as f:
            bundle = CPU_Unpickler(f).load()

        print("✅ Pickle loaded successfully")
        print("Available keys:", list(bundle.keys()))

        disease_info = bundle.get("disease_info", {})
        symptom_to_diseases = bundle.get("symptom_to_diseases", {})

        DEVICE = "cuda" if torch.cuda.is_available() else "cpu"

        print(f"Loading {MODEL_NAME}...")

        tokenizer = AutoTokenizer.from_pretrained(MODEL_NAME)

        model = AutoModelForSeq2SeqLM.from_pretrained(
            MODEL_NAME
        ).to(DEVICE)

        model.eval()

        print(
            f"✅ Ready — {len(disease_info)} diseases | Device: {DEVICE}"
        )

        return True

    except Exception as e:
        print(f"❌ Error loading bundle: {e}")
        return False


MODEL_READY = load_bundle()

_cache = {}


def fuzzy_match(query):
    q = query.lower().strip()

    if q in disease_info:
        return q

    matches = get_close_matches(
        q,
        list(disease_info.keys()),
        n=1,
        cutoff=0.55
    )

    return matches[0] if matches else None


def generate(prompt, max_new_tokens=400):
    key = prompt[:180]

    if key in _cache:
        return _cache[key]

    inputs = tokenizer(
        prompt,
        return_tensors="pt",
        truncation=True,
        max_length=512
    ).to(DEVICE)

    with torch.no_grad():
        output = model.generate(
            **inputs,
            max_new_tokens=max_new_tokens,
            num_beams=4,
            early_stopping=True,
            no_repeat_ngram_size=3,
            length_penalty=1.2
        )

    text = tokenizer.decode(
        output[0],
        skip_special_tokens=True
    ).strip()

    _cache[key] = text
    return text


def diseases_from_symptoms(symptoms, top_n=5):
    scores = {}

    for symptom in symptoms:
        symptom = symptom.lower().strip()

        for disease in symptom_to_diseases.get(symptom, []):
            scores[disease] = scores.get(disease, 0) + 1

        fuzzy_symptoms = get_close_matches(
            symptom,
            list(symptom_to_diseases.keys()),
            n=2,
            cutoff=0.75
        )

        for fs in fuzzy_symptoms:
            for disease in symptom_to_diseases[fs]:
                scores[disease] = scores.get(disease, 0) + 0.5

    ranked = sorted(
        scores.items(),
        key=lambda x: x[1],
        reverse=True
    )

    return [d for d, _ in ranked[:top_n]]


# ---------------- ROUTES ---------------- #

@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/status")
def status():
    return jsonify({
        "ready": MODEL_READY,
        "diseases": len(disease_info)
    })


@app.route("/api/diseases")
def list_diseases():
    return jsonify([
        info.get("display_name", key.title())
        for key, info in disease_info.items()
    ])


@app.route("/api/query", methods=["POST"])
def query():

    if not MODEL_READY:
        return jsonify({
            "error": "Model not loaded"
        }), 503

    data = request.get_json() or {}
    query_text = data.get("query", "").strip()

    if not query_text:
        return jsonify({
            "error": "Query cannot be empty"
        }), 400

    matched = fuzzy_match(query_text)

    if not matched:
        suggestions = get_close_matches(
            query_text.lower(),
            list(disease_info.keys()),
            n=5,
            cutoff=0.35
        )

        return jsonify({
            "found": False,
            "query": query_text,
            "suggestions": suggestions
        })

    info = disease_info[matched]

    disease_name = info.get(
        "display_name",
        matched.title()
    )

    description = info.get(
        "description",
        "No description available."
    )

    precautions = info.get(
        "precautions",
        []
    )

    symptoms = info.get(
        "symptoms",
        []
    )

    prompt = f"""
You are CuraBot, a helpful medical assistant.

Disease: {disease_name}

Description:
{description}

Precautions:
{', '.join(precautions)}

Explain:
1. What is this disease?
2. Common symptoms
3. Diagnosis
4. Treatment
5. Precautions

Use simple language.
"""

    explanation = generate(prompt)

    return jsonify({
        "found": True,
        "disease": disease_name,
        "description": description,
        "symptoms": symptoms,
        "precautions": precautions,
        "explanation": explanation
    })


@app.route("/api/symptom-check", methods=["POST"])
def symptom_check():

    if not MODEL_READY:
        return jsonify({
            "error": "Model not loaded"
        }), 503

    data = request.get_json() or {}

    symptoms = data.get("symptoms", [])

    if not symptoms:
        return jsonify({
            "error": "No symptoms provided"
        }), 400

    diseases = diseases_from_symptoms(symptoms)

    results = []

    for disease in diseases:
        info = disease_info.get(disease, {})

        results.append({
            "disease": info.get(
                "display_name",
                disease.title()
            ),
            "description": info.get(
                "description",
                ""
            ),
            "precautions": info.get(
                "precautions",
                []
            )
        })

    return jsonify({
        "symptoms": symptoms,
        "results": results
    })


if __name__ == "__main__":
    print(app.url_map)

    app.run(
        host="0.0.0.0",
        port=5000,
        debug=True
    )