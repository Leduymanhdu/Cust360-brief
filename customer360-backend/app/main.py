import os
from contextlib import asynccontextmanager
from collections.abc import AsyncIterator

from fastapi import FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.exc import SQLAlchemyError

from app.database import init_db, ping_database
from app.routers import accounts, admin, auth, briefings, crosswalk, facts

API_PREFIX = "/api/v1"
cors_origins = [
    origin.strip()
    for origin in os.getenv(
        "CORS_ORIGINS",
        "http://localhost:3000,http://localhost:5173,http://127.0.0.1:3000,http://127.0.0.1:5173",
    ).split(",")
    if origin.strip()
]

@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    # Alembic creates/updates schema before the API starts. This only seeds
    # optional demo rows when explicitly enabled in development.
    init_db()
    yield


app = FastAPI(
    title="Customer 360 Briefing Assistant API",
    summary="Source-cited account briefing API for SongNhat.",
    description=(
        "Authentication, user roles, and account-scope grants are read from PostgreSQL. "
        "Passwords are verified against secure hashes, and protected endpoints require "
        "a signed, unexpired JWT. Admin uploads pass through PDF validation, prompt-injection "
        "scanning, and PII detection before they are accepted or quarantined. Schema changes "
        "are applied through Alembic; downstream import processing and briefing generation "
        "remain integration stubs.\n\n"
        "For local demo credentials, enable `SEED_DEMO_DATA=true` in development, "
        "then use the credentials documented in the backend README."
    ),
    version="0.1.0",
    lifespan=lifespan,
    openapi_tags=[
        {"name": "Authentication", "description": "Database login and signed bearer token."},
        {"name": "Accounts", "description": "Scoped account search and identity matching."},
        {"name": "Briefings", "description": "Generate, retrieve, cite, and export briefings."},
        {"name": "Administration", "description": "Admin-only imports and access revocation."},
        {"name": "Crosswalk", "description": "Create and review source-account mappings."},
        {"name": "Facts", "description": "Review queue and detail for facts extracted from approved PDFs."},
        {"name": "System", "description": "Liveness and service metadata."},
    ],
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_origin_regex=r"https?://(localhost|127\.0\.0\.1):(3000|5173)",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["Authorization", "Content-Type"],
)

app.include_router(auth.router, prefix=API_PREFIX)
app.include_router(accounts.router, prefix=API_PREFIX)
app.include_router(briefings.router, prefix=API_PREFIX)
app.include_router(admin.router, prefix=API_PREFIX)
app.include_router(crosswalk.router, prefix=API_PREFIX)
app.include_router(facts.router, prefix=API_PREFIX)


@app.get("/", tags=["System"], summary="API service information")
def root() -> dict[str, str]:
    return {
        "service": "Customer 360 Briefing Assistant API",
        "version": app.version,
        "docs_url": "/docs",
        "openapi_url": "/openapi.json",
        "mode": "database-authentication",
    }


@app.get("/health", tags=["System"], summary="Check API liveness")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get(
    "/health/db",
    tags=["System"],
    summary="Check PostgreSQL connectivity",
    responses={503: {"description": "PostgreSQL is unreachable with the configured DATABASE_URL."}},
)
def health_db() -> dict[str, str]:
    try:
        ping_database()
    except SQLAlchemyError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="PostgreSQL is unreachable.",
        ) from exc
    return {"database": "ok"}
