FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

COPY customer360-backend/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

COPY customer360-backend/app ./customer360-backend/app
COPY customer360-backend/alembic.ini ./customer360-backend/alembic.ini
COPY customer360-backend/alembic ./customer360-backend/alembic
COPY security_scripts ./security_scripts
COPY data_cleaning/validators/pdf_validator.py ./data_cleaning/validators/pdf_validator.py

WORKDIR /app/customer360-backend

EXPOSE 8000

CMD ["sh", "-c", "python -m app.migrate && uvicorn app.main:app --host 0.0.0.0 --port 8000"]
