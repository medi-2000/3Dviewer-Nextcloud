FROM debian:trixie-slim
RUN apt-get update && apt-get -y upgrade && apt-get install -y --no-install-recommends ghostscript python3 python3-pil && rm -rf /var/lib/apt/lists/*
WORKDIR /opt/ai8
COPY render_ai8.py worker.py test_render_ai8.py test_worker.py ./
RUN python3 -m unittest discover -v
USER 33:33
ENV PYTHONDONTWRITEBYTECODE=1
ENTRYPOINT ["python3", "/opt/ai8/worker.py"]
