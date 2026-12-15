from __future__ import annotations

import os
from collections.abc import Callable, Iterator
from pathlib import Path

import pytest
from dotenv import dotenv_values
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session

BACKEND_DIR = Path(__file__).resolve().parents[1]
_file_env = dotenv_values(BACKEND_DIR / ".env")
_test_database_url = os.environ.get("TEST_DATABASE_URL") or _file_env.get("TEST_DATABASE_URL")
if not _test_database_url:
    raise RuntimeError("TEST_DATABASE_URL is not configured for tests")

os.environ["DATABASE_URL"] = _test_database_url
os.environ["ENVIRONMENT"] = "test"
os.environ["LOG_LEVEL"] = "WARNING"
if not os.environ.get("SECRET_KEY"):
    os.environ["SECRET_KEY"] = (
        _file_env.get("SECRET_KEY") or "test-only-secret-key-0123456789abcdef"
    )

from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from app.core.config import get_settings  # noqa: E402
from app.db.session import get_engine, get_session_factory, reset_engine  # noqa: E402
from app.main import app  # noqa: E402

get_settings.cache_clear()
reset_engine()

TABLES_TO_TRUNCATE = (
    "stock_movements, products, suppliers, categories, refresh_sessions, "
    "invitations, memberships, users, organizations"
)


def _migrate() -> None:
    config = Config(str(BACKEND_DIR / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    command.upgrade(config, "head")


@pytest.fixture(scope="session", autouse=True)
def _prepare_database() -> None:
    _migrate()


@pytest.fixture(scope="session", autouse=True)
def _dispose_engine_after_tests() -> Iterator[None]:
    yield
    reset_engine()


@pytest.fixture(autouse=True)
def _clean_database() -> None:
    with get_engine().begin() as connection:
        connection.execute(text(f"TRUNCATE TABLE {TABLES_TO_TRUNCATE} RESTART IDENTITY CASCADE"))


@pytest.fixture
def client() -> Iterator[TestClient]:
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def new_client() -> Iterator[Callable[[], TestClient]]:
    clients: list[TestClient] = []

    def factory() -> TestClient:
        test_client = TestClient(app)
        clients.append(test_client)
        return test_client

    yield factory
    for test_client in clients:
        test_client.close()


@pytest.fixture
def db_session() -> Iterator[Session]:
    with get_session_factory()() as session:
        yield session
