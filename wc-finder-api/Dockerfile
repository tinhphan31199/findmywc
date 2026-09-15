FROM python:3.12-slim
WORKDIR /code
COPY pyproject.toml .
RUN pip install -e .
COPY app ./app
COPY migrations ./migrations
EXPOSE 8000
