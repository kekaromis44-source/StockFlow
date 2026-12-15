from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.health import router as health_router
from app.api.v1.router import api_router
from app.core.config import get_settings
from app.core.errors import register_exception_handlers
from app.core.logging import configure_logging
from app.core.middleware import RequestContextMiddleware

API_VERSION = "0.1.0"


def create_app() -> FastAPI:
    settings = get_settings()
    configure_logging(settings.log_level)

    app = FastAPI(
        title="StockFlow API",
        description="REST API for StockFlow inventory management.",
        version=API_VERSION,
        docs_url="/docs" if settings.docs_enabled else None,
        redoc_url="/redoc" if settings.docs_enabled else None,
        openapi_url="/openapi.json" if settings.docs_enabled else None,
        openapi_tags=[
            {"name": "auth", "description": "Authentication, setup, and sessions."},
            {"name": "users", "description": "Organization user administration (Admin only)."},
            {"name": "invitations", "description": "Invitation-based onboarding (Admin only)."},
            {"name": "organization", "description": "Organization profile and settings."},
            {"name": "categories", "description": "Product categories with stock statistics."},
            {
                "name": "suppliers",
                "description": "Suppliers, their products, and stock-in history.",
            },
            {
                "name": "products",
                "description": "Products, filters, archive lifecycle, and CSV import/export.",
            },
            {
                "name": "stock-movements",
                "description": "Immutable stock-in, stock-out, and adjustment history.",
            },
            {"name": "alerts", "description": "Low-stock and out-of-stock products."},
            {"name": "dashboard", "description": "KPIs, charts, and recent inventory activity."},
            {"name": "health", "description": "Liveness and readiness probes."},
        ],
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-Request-ID"],
        expose_headers=["X-Request-ID"],
    )
    app.add_middleware(RequestContextMiddleware)

    register_exception_handlers(app)
    app.include_router(health_router)
    app.include_router(api_router, prefix="/api/v1")

    @app.get("/", include_in_schema=False)
    def root() -> dict[str, str | None]:
        return {
            "name": "StockFlow API",
            "version": API_VERSION,
            "docs": "/docs" if settings.docs_enabled else None,
        }

    return app


app = create_app()
