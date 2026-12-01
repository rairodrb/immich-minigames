from sqlalchemy.engine import make_url

from config import Settings


class TestImmichServerUrl:
    def test_a_trailing_slash_is_stripped(self):
        # Every caller appends a path starting with "/" - kept, it would produce "//api/...".
        assert Settings(immich_server_url="http://immich:2283/").immich_server_url == "http://immich:2283"

    def test_the_public_url_fallback_is_stripped_too(self):
        settings = Settings(immich_server_url="http://immich:2283/", immich_external_url=None)
        assert settings.immich_public_url == "http://immich:2283"


class TestDatabaseUrls:
    def test_special_characters_in_the_password_survive_the_round_trip(self):
        for password in ("p@ss", "p/ss", "p%41ss", "a:b#c?d"):
            url = make_url(Settings(db_app_password=password, db_host="db.internal").app_db_url)
            assert url.password == password
            assert url.host == "db.internal"
