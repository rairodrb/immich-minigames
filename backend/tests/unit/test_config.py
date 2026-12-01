from config import Settings


class TestImmichServerUrl:
    def test_a_trailing_slash_is_stripped(self):
        # Every caller appends a path starting with "/" - kept, it would produce "//api/...".
        assert Settings(immich_server_url="http://immich:2283/").immich_server_url == "http://immich:2283"

    def test_the_public_url_fallback_is_stripped_too(self):
        settings = Settings(immich_server_url="http://immich:2283/", immich_external_url=None)
        assert settings.immich_public_url == "http://immich:2283"
