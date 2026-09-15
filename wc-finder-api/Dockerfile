FROM python:3.12-slim
WORKDIR /code
COPY pyproject.toml .
RUN pip install -e .
COPY app ./app
COPY migrations ./migrations
COPY alembic.ini ./alembic.ini
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
