"""The NVIDIA NIM provider: same client, different service.

Nemotron is reached through an OpenAI-compatible endpoint, so these tests hold the provider to the
contract the rest of the crew already depends on - key pooling, retry-after, request shape, model
lookup - and to the couple of things that are its own: the base URL, the env family it reads, and
which provider LLM_PROVIDER actually selects.
"""
import sys
import types
from types import SimpleNamespace

import pytest

from app.llm.client import (LLMClient, LLMError, NvidiaProvider, RateLimitedError, TransientLLMError,
                            GroqProvider, PROVIDERS)
from tests.conftest import make_settings

MODEL = "nvidia/nemotron-3.5-super-vl-120b-a12b"


class FakeRateLimit(Exception):
    def __init__(self, retry_after=None):
        super().__init__("429")
        headers = {"retry-after": str(retry_after)} if retry_after is not None else {}
        self.response = SimpleNamespace(headers=headers)


class FakeStatusError(Exception):
    def __init__(self, status_code=503):
        super().__init__(f"status {status_code}")
        self.status_code = status_code


@pytest.fixture
def fake_openai(monkeypatch):
    """Install a stand-in `openai` module so the provider never touches the network."""
    created: list[FakeClient] = []

    class FakeClient:
        def __init__(self, api_key, **kwargs):
            self.api_key = api_key
            self.init_kwargs = kwargs
            self.errors: list[Exception] = []
            self.calls = 0
            self.requests = []
            created.append(self)
            self.chat = SimpleNamespace(completions=SimpleNamespace(create=self._create))

        async def _create(self, **kwargs):
            self.calls += 1
            self.requests.append(kwargs)
            if self.errors:
                raise self.errors.pop(0)
            return SimpleNamespace(
                choices=[SimpleNamespace(
                    message=SimpleNamespace(content=f"from:{self.api_key}", tool_calls=None),
                    finish_reason="stop")],
                usage=SimpleNamespace(prompt_tokens=11, completion_tokens=7, total_tokens=18),
            )

    module = types.ModuleType("openai")
    module.AsyncOpenAI = FakeClient
    module.RateLimitError = FakeRateLimit
    module.APIConnectionError = ConnectionError
    module.APITimeoutError = TimeoutError
    module.BadRequestError = ValueError
    module.APIStatusError = FakeStatusError
    monkeypatch.setitem(sys.modules, "openai", module)
    return created


def nvidia_settings(**kw):
    base = dict(mock_llm=False, llm_provider="nvidia", nvidia_api_key="nvapi-k1", nvidia_model=MODEL)
    base.update(kw)
    return make_settings(**base)


def build(fake_openai, keys="nvapi-k1,nvapi-k2", **settings_kw):
    settings = nvidia_settings(nvidia_api_key="", nvidia_api_keys=keys, **settings_kw)
    return NvidiaProvider(settings), fake_openai


async def call(p, **kw):
    args = dict(agent="engineer", model=MODEL, messages=[{"role": "user", "content": "hi"}],
                json_mode=False, tools=None, temperature=0.4, max_tokens=512)
    args.update(kw)
    return await p.complete(**args)


# ----------------------------------------------------------------- provider selection
def test_llm_provider_picks_which_service_a_run_uses(fake_openai):
    client = LLMClient(nvidia_settings())
    assert isinstance(client.provider, NvidiaProvider)
    assert PROVIDERS["groq"] is GroqProvider and PROVIDERS["nvidia"] is NvidiaProvider


def test_groq_stays_the_default_provider():
    s = make_settings(mock_llm=False, groq_api_key="gsk-1", groq_model="m")
    assert s.llm_provider == "groq"
    assert isinstance(LLMClient(s).provider, GroqProvider)


def test_an_unknown_provider_is_refused_not_silently_ignored():
    with pytest.raises(LLMError, match="Unknown LLM_PROVIDER"):
        LLMClient(make_settings(mock_llm=False, llm_provider="nvida", groq_api_key="gsk-1", groq_model="m"))


def test_the_nvidia_client_is_pointed_at_the_configured_endpoint(fake_openai):
    _, clients = build(fake_openai, keys="nvapi-k1")
    assert clients[0].init_kwargs["base_url"] == "https://integrate.api.nvidia.com/v1"
    assert clients[0].init_kwargs["max_retries"] == 0  # all retrying stays in call_with_retries

    s = nvidia_settings(nvidia_api_key="", nvidia_api_keys="nvapi-k1", nvidia_base_url="http://localhost:8000/v1")
    NvidiaProvider(s)
    assert fake_openai[-1].init_kwargs["base_url"] == "http://localhost:8000/v1"


def test_one_client_per_key(fake_openai):
    p, clients = build(fake_openai, keys="nvapi-a,nvapi-b,nvapi-a")
    assert p.key_count == 2 and [c.api_key for c in clients] == ["nvapi-a", "nvapi-b"]


# ----------------------------------------------------------------- model lookup
def test_models_come_from_the_nvidia_variables_and_fast_falls_back():
    client = LLMClient(nvidia_settings(nvidia_fast_model="", nvidia_vision_model="nvidia/nemotron-vl"))
    assert client.model_for("default") == MODEL
    assert client.model_for("fast") == MODEL  # nothing cheaper configured, so the default answers
    assert client.model_for("vision") == "nvidia/nemotron-vl"


def test_a_missing_model_names_the_variable_to_fill_in():
    client = LLMClient(nvidia_settings(nvidia_vision_model=""))
    with pytest.raises(LLMError, match="NVIDIA_VISION_MODEL"):
        client.model_for("vision")


def test_the_groq_names_are_ignored_while_nvidia_is_active(fake_openai):
    s = nvidia_settings(groq_model="llama-70b", nvidia_model="nvidia/other")
    assert LLMClient(s).model_for("default") == "nvidia/other"
    assert s.llm_models["fast"] == "nvidia/other"


# ----------------------------------------------------------------- request shape
async def test_the_request_sends_the_same_shape_nim_expectations_require(fake_openai):
    p, clients = build(fake_openai, keys="nvapi-k1")
    await call(p, json_mode=True, tools=[{"type": "function", "function": {"name": "search"}}])
    sent = clients[0].requests[0]
    assert sent["model"] == MODEL and sent["max_tokens"] == 512
    assert sent["response_format"] == {"type": "json_object"}
    assert sent["tool_choice"] == "auto"

    await call(p)  # a tool-less request declares no tool_choice at all
    assert "tool_choice" not in clients[0].requests[1] and "tools" not in clients[0].requests[1]


async def test_usage_and_finish_reason_survive_the_translation(fake_openai):
    p, _ = build(fake_openai, keys="nvapi-k1")
    res = await call(p)
    assert (res.usage.prompt_tokens, res.usage.completion_tokens, res.usage.total_tokens) == (11, 7, 18)
    assert res.model == MODEL and res.finish_reason == "stop" and res.text == "from:nvapi-k1"


# ----------------------------------------------------------------- pooling + errors
async def test_429_on_one_key_moves_to_the_next(fake_openai):
    p, clients = build(fake_openai)
    clients[0].errors.append(FakeRateLimit(30))
    res = await call(p, agent="copywriter")
    assert res.text == "from:nvapi-k2"
    assert (clients[0].calls, clients[1].calls) == (1, 1)


async def test_all_keys_limited_raises_with_the_shortest_wait(fake_openai):
    p, clients = build(fake_openai, keys="nvapi-a,nvapi-b,nvapi-c")
    for i, wait in enumerate((40, 6, 25)):
        clients[i].errors.append(FakeRateLimit(wait))
    with pytest.raises(RateLimitedError) as exc:
        await call(p)
    assert exc.value.retry_after == 6
    assert "NVIDIA keys rate limited" in str(exc.value)


async def test_a_5xx_is_transient_and_says_which_service_said_it(fake_openai):
    p, clients = build(fake_openai, keys="nvapi-k1")
    clients[0].errors.append(FakeStatusError(503))
    with pytest.raises(TransientLLMError, match="nvidia 503"):
        await call(p)


async def test_a_400_is_classified_the_same_way_as_on_groq(fake_openai):
    p, clients = build(fake_openai, keys="nvapi-k1")
    clients[0].errors.append(ValueError("model produced invalid_json"))
    with pytest.raises(LLMError, match="invalid output"):
        await call(p)


def test_missing_key_gives_a_clear_error(fake_openai):
    with pytest.raises(RuntimeError, match="NVIDIA_API_KEY"):
        NvidiaProvider(nvidia_settings(nvidia_api_key="", nvidia_api_keys=""))


def test_runtime_validation_reads_the_active_provider_only():
    nvidia_settings(nvidia_api_key="", nvidia_api_keys="nvapi-a,nvapi-b").validate_for_runtime()
    with pytest.raises(RuntimeError, match="NVIDIA_API_KEY"):
        nvidia_settings(nvidia_api_key="", nvidia_api_keys="").validate_for_runtime()
    with pytest.raises(RuntimeError, match="NVIDIA_MODEL"):
        nvidia_settings(nvidia_model="").validate_for_runtime()
    with pytest.raises(RuntimeError, match="LLM_PROVIDER"):
        nvidia_settings(llm_provider="openrouter").validate_for_runtime()


def test_a_blank_provider_or_endpoint_in_the_env_file_falls_back():
    """A key left empty in .env means "not set here": a blank LLM_PROVIDER would otherwise reach
    PROVIDERS.get("") and look like a typo, and a blank base URL would go straight to the SDK."""
    s = make_settings(llm_provider="  ", nvidia_base_url="")
    assert s.llm_provider == "groq" and s.is_nvidia is False
    assert s.nvidia_base_url == "https://integrate.api.nvidia.com/v1"
