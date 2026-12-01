"""Guards around the two Postgres engines: tests can't wipe a non-test database, the Immich engine
carries a statement timeout, and bootstrap_db_role's libpq URIs survive special characters."""

import pytest
from psycopg.conninfo import conninfo_to_dict
from sqlalchemy import create_engine, text

from persistence.base import reset_db
from scripts.bootstrap_db_role import _url


class TestResetDbGuard:
    def test_refuses_a_database_whose_name_does_not_end_in_test(self):
        # Never connects: the guard runs before anything touches the database.
        engine = create_engine("postgresql+psycopg://user:pass@localhost:1/minigames")
        with pytest.raises(RuntimeError, match="refusing to reset"):
            reset_db(engine)

    def test_the_test_session_itself_runs_against_a_test_database(self, app_engine):
        assert app_engine.url.database.endswith("_test")


class TestImmichEngineTimeouts:
    def test_statement_timeout_is_set_on_the_immich_engine(self, immich_engine):
        with immich_engine.connect() as conn:
            assert conn.execute(text("SHOW statement_timeout")).scalar() == "30s"


class TestBootstrapUrl:
    @pytest.mark.parametrize("password", ["p@ss", "p/ss", "p%41ss", "a:b#c?d e"])
    def test_special_characters_in_the_password_survive_libpq_parsing(self, password):
        env = {"DB_HOST": "db.internal", "DB_PORT": "5432"}
        parsed = conninfo_to_dict(_url(env, user="us@r", password=password, database="minigames"))
        assert parsed["password"] == password
        assert parsed["user"] == "us@r"
        assert parsed["host"] == "db.internal"
        assert parsed["dbname"] == "minigames"
