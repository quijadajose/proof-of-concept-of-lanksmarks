# LSV Landmark Recorder

Este es un entorno web para capturar señas en tiempo real, extraer sus landmarks y previsualizarlos antes de enviarlos a una API.

## Estructura
- `index.html`: Interfaz de usuario.
- `index.js`: Lógica de extracción (MediaPipe Holistic) y normalización.
- `backend/api_landmarks.py`: API en Flask para recibir los datos.

## Instrucciones de Uso
1. Presiona "Iniciar Grabación", realiza la seña y presiona "Detener".
2. Revisa la previsualización del esqueleto normalizado.
3. Si estás conforme, pulsa "Enviar a la API". Los datos se guardarán como archivos `.npy` en `backend/captured_data/`.

## Lógica de Extracción
Los landmarks se extraen y normalizan:
- Se calcula el centro del pecho promediando los hombros (puntos 11 y 12 de Pose).
- Todos los puntos se centran respecto a ese origen.
- El vector resultante tiene 258 valores:
  - 132 de Pose (33 puntos * x, y, z, v).
  - 63 de Mano Izquierda (21 puntos * x, y, z).
  - 63 de Mano Derecha (21 puntos * x, y, z).
