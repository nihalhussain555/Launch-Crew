import os

# Must be set before app modules read settings.
# NETLIFY_AUTH_TOKEN is blanked deliberately: approving a run deploys it, and with a real token in .env every
# test that reaches the gate creates a live site on that account and leaves it there. Empty token -> deploy.py's
# own simulated branch, which is also what a fresh install without a token does. test_deploy_bundle.py covers
# both branches explicitly and builds its own Settings, so it is unaffected.
# The provider keys are blanked for the same reason in reverse: test_config_api asserts a fresh install
# reports them as unset, and test_key_pool builds a pool from the keys it names. A developer's real .env (a
# second Groq key, a chosen model) must not decide whether the suite passes - those tests describe the
# empty-key case, and each one that wants a populated Settings constructs one itself.
# LLM_PROVIDER is pinned for the same reason: which service a run would call is the developer's choice, and
# every test that reaches a provider builds its own settings and passes an explicit provider object.
os.environ.update({"MOCK_LLM": "true", "MONGO_URI": "mock://", "JWT_SECRET": "test-secret",
                   "STORAGE_DIR": "/tmp/launchcrew-test-artifacts", "LLM_BACKOFF_BASE_S": "0.01",
                   "NETLIFY_AUTH_TOKEN": "", "GROQ_API_KEY": "", "GROQ_MODEL": "", "TAVILY_API_KEY": "",
                   "LLM_PROVIDER": "groq", "NVIDIA_API_KEY": "", "NVIDIA_API_KEYS": "", "NVIDIA_MODEL": "",
                   "NVIDIA_FAST_MODEL": "", "NVIDIA_VISION_MODEL": ""})

import pytest

from app.api import routes_auth
from app.config import Settings
from app.llm.client import LLMClient
from app.orchestrator.state import RunContext, RunState
from app.tools.file_writer import LocalStorage

GOOD_CHECKS = [{"id": "overflow", "label": "x", "viewport": "mobile", "passed": True, "severity": "error", "detail": ""}]
BAD_CHECKS = [{"id": "contrast", "label": "x", "viewport": "desktop", "passed": False, "severity": "error", "detail": "bad"}]


@pytest.fixture(autouse=True)
def _no_auth_rate_limit():
    """The suite registers and logs in far more often in one minute than any real client can.

    The limiter is production behaviour and stays armed; only its memory of this test process is cleared,
    so a 429 in a test always means the route under test decided it, not the suite's own traffic.
    """
    routes_auth._auth_limiter._hits.clear()
    yield
    routes_auth._auth_limiter._hits.clear()


def make_settings(**kw) -> Settings:
    base = dict(mock_llm=True, mongo_uri="mock://", jwt_secret="test-secret", storage_dir="/tmp/launchcrew-test-artifacts")
    base.update(kw)
    return Settings(**base)


@pytest.fixture
def make_ctx(tmp_path):
    def _make(idea="A habit tracker for night-shift workers", spec=None, **settings_kw):
        events: list[tuple[str, dict]] = []

        async def sink(t, d):
            events.append((t, d))

        s = make_settings(storage_dir=str(tmp_path), **settings_kw)
        ctx = RunContext(run_id="run1", settings=s, llm=LLMClient(s),
                         state=RunState(idea=idea, spec=spec or {}),
                         sink=sink, storage=LocalStorage(str(tmp_path)))
        return ctx, events
    return _make
