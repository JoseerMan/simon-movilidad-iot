FROM python:3.12-slim

# Evitar prompts interactivos durante instalación de paquetes del SO
ENV DEBIAN_FRONTEND=noninteractive

WORKDIR /app

# Dependencias del sistema necesarias para asyncpg y compilación
RUN apt-get update && apt-get install -y --no-install-recommends \
    gcc \
    libpq-dev \
    && rm -rf /var/lib/apt/lists/*

# Copiar e instalar dependencias Python primero (aprovecha cache de Docker)
COPY requirements.txt .
RUN pip install --no-cache-dir --upgrade pip \
    && pip install --no-cache-dir -r requirements.txt

# Copiar el código fuente
COPY . .

EXPOSE 8000

# El comando real lo define docker-compose para permitir --reload en dev
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
