FROM python:3.12-slim

WORKDIR /app

# Instalar dependencias del sistema necesarias para numpy/flask si hicieran falta
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    && rm -rf /var/lib/apt/lists/*

# Copiar requirements primero para aprovechar la cache de Docker
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copiar el grueso del proyecto
COPY api_landmarks.py .

# Crear la carpeta de experimentos si no existe
RUN mkdir -p /app/experiment/frontend_captured

# Exponer el puerto de la API
EXPOSE 3001

# Definir variables de entorno por defecto
ENV CAPTURE_DIR=/app/experiment/frontend_captured
ENV FLASK_DEBUG=0

# Comando para lanzar la API con Gunicorn (Producción)
CMD ["gunicorn", "--bind", "0.0.0.0:3001", "api_landmarks:app"]
