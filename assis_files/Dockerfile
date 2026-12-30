FROM python:3.13-alpine
RUN apk add --no-cache git tzdata
RUN pip install --no-cache-dir aiohttp==3.* pyyaml==6.* && ln -s /homeassistant /config
ENV PYTHONUNBUFFERED=1 LANG=C.UTF-8
COPY app.py drive.py idioma.py tipos.py versoes.py config.yaml /app/
COPY web /app/web
CMD ["python", "/app/app.py"]
