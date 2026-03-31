import os
import json
import numpy as np
import hashlib
import sqlite3
import zipfile
import io
from flask import Flask, request, jsonify, send_file
from flask_cors import CORS
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address

app = Flask(__name__)
CORS(app) # Habilitar CORS para que el frontend pueda comunicarse

# Configurar Rate Limiting (en memoria por ahora)
limiter = Limiter(
    key_func=get_remote_address,
    app=app,
    default_limits=["200 per day", "50 per hour"],
    storage_uri="memory://",
)

# Carpeta para guardar los datos capturados e info
CAPTURE_DIR = os.getenv('CAPTURE_DIR', 'captured_data')
os.makedirs(CAPTURE_DIR, exist_ok=True)
STATS_FILE = os.path.join(CAPTURE_DIR, 'stats.json')
DB_FILE = os.path.join(CAPTURE_DIR, 'uploads.db')

def init_db():
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS uploads (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            hash TEXT UNIQUE,
            target_sign TEXT,
            timestamp TEXT,
            filepath TEXT
        )
    ''')
    conn.commit()
    conn.close()

init_db()

def load_stats():
    if not os.path.exists(STATS_FILE):
        return {"total": 0, "approved": 0}
    with open(STATS_FILE, 'r') as f:
        return json.load(f)

def save_stats(stats):
    with open(STATS_FILE, 'w') as f:
        json.dump(stats, f)

def get_hash(data):
    # Convertir la secuencia a bytes para hashear
    data_bytes = json.dumps(data, sort_keys=True).encode('utf-8')
    return hashlib.sha256(data_bytes).hexdigest()

@app.route('/stats', methods=['GET'])
def get_stats():
    return jsonify(load_stats())

@app.route('/predict', methods=['POST'])
@limiter.limit("100 per hour")
def predict():
    try:
        data = request.json
        if not data:
            return jsonify({"status": "error", "message": "No data received"}), 400
            
        landmarks = data.get('landmarks', [])
        timestamp = data.get('timestamp', 'unknown')
        target_sign = data.get('target_sign', 'unknown')
        
        if not landmarks:
            return jsonify({"status": "error", "message": "Empty sequence"}), 400
            
        # Generar Hash para deduplicación
        data_hash = get_hash(landmarks)
        
        # Verificar si ya existe en la DB
        conn = sqlite3.connect(DB_FILE)
        cursor = conn.cursor()
        cursor.execute('SELECT id FROM uploads WHERE hash = ?', (data_hash,))
        if cursor.fetchone():
            conn.close()
            return jsonify({"status": "warning", "message": "Esta secuencia ya ha sido subida anteriormente.", "is_duplicate": True}), 200

        # Convertir a numpy
        sequence_np = np.array(landmarks)
        
        # Guardar el archivo .npy incluyendo el nombre de la seña
        filename = f"capture_{target_sign}_{timestamp}.npy"
        filepath = os.path.join(CAPTURE_DIR, filename)
        np.save(filepath, sequence_np)
        
        # Guardar en DB
        cursor.execute('''
            INSERT INTO uploads (hash, target_sign, timestamp, filepath)
            VALUES (?, ?, ?, ?)
        ''', (data_hash, target_sign, str(timestamp), filepath))
        conn.commit()
        conn.close()

        # Actualizar estadísticas
        stats = load_stats()
        stats['total'] += 1
        save_stats(stats)
        
        print(f"✅ Recibida seña '{target_sign}' ({len(landmarks)} frames). Guardada en: {filepath}")
        
        return jsonify({
            "status": "success",
            "message": f"¡Enviado! Seña '{target_sign}' guardada correctamente.",
            "stats": stats
        })
        
    except Exception as e:
        print(f"❌ Error en API: {str(e)}")
        return jsonify({"status": "error", "message": str(e)}), 500

@app.route('/captures', methods=['GET'])
def get_captures():
    try:
        conn = sqlite3.connect(DB_FILE)
        cursor = conn.cursor()
        cursor.execute('SELECT target_sign, timestamp, filepath FROM uploads ORDER BY id DESC')
        rows = cursor.fetchall()
        conn.close()
        
        captures = []
        for row in rows:
            try:
                if os.path.exists(row[2]):
                    landmarks = np.load(row[2]).tolist()
                    captures.append({
                        "target_sign": row[0],
                        "timestamp": row[1],
                        "landmarks": landmarks
                    })
            except Exception as e:
                print(f"Error loading {row[2]}: {e}")

        return jsonify(captures)
    except Exception as e:
        return jsonify({"status": "error", "message": str(e)}), 500

@app.route('/download', methods=['GET'])
@limiter.limit("5 per hour")
def download_all():
    try:
        # Consultar la DB para saber qué archivo pertenece a qué seña
        conn = sqlite3.connect(DB_FILE)
        cursor = conn.cursor()
        cursor.execute('SELECT target_sign, filepath FROM uploads')
        rows = cursor.fetchall()
        conn.close()

        memory_file = io.BytesIO()
        with zipfile.ZipFile(memory_file, 'w', zipfile.ZIP_DEFLATED) as zf:
            for row in rows:
                target_sign = row[0]
                filepath = row[1]
                
                if os.path.exists(filepath):
                    # Limpiar el nombre de la seña para la carpeta (quitar "Letra " si existe)
                    folder_name = target_sign.replace("Letra ", "").strip()
                    # El nombre del archivo dentro del zip será: Seña/NombreOriginal.npy
                    zip_path = os.path.join(folder_name, os.path.basename(filepath))
                    zf.write(filepath, zip_path)
        
        memory_file.seek(0)
        return send_file(
            memory_file,
            mimetype='application/zip',
            as_attachment=True,
            download_name='lsv_dataset.zip'
        )
    except Exception as e:
        print(f"❌ Error al generar ZIP: {str(e)}")
        return jsonify({"status": "error", "message": str(e)}), 500

if __name__ == '__main__':
    print("🚀 API de Landmarks iniciada en http://0.0.0.0:3001")
    debug_mode = os.getenv('FLASK_DEBUG', '0') == '1'
    app.run(debug=debug_mode, host='0.0.0.0', port=3001)

