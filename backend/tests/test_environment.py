from pathlib import Path

from dotenv import dotenv_values
from sqlalchemy import create_engine, text

BACKEND_DIR = Path(__file__).resolve().parents[1]


def test_test_database_is_reachable() -> None:
    config = dotenv_values(BACKEND_DIR / ".env")
    url = config.get("TEST_DATABASE_URL")
    assert url, "TEST_DATABASE_URL is not configured in backend/.env"

    engine = create_engine(url)
    try:
        with engine.connect() as connection:
            assert connection.execute(text("SELECT 1")).scalar_one() == 1
    finally:
        engine.dispose()
