"""Application settings loaded from environment variables (and .env)."""
from functools import lru_cache

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEFAULT_JWT_SECRET = "change-me-to-a-long-random-string"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", case_sensitive=False)

    # General
    app_env: str = "development"
    allowed_origin: str = "http://localhost:5173"  # comma-separated list
    jwt_secret: str = DEFAULT_JWT_SECRET
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 720

    # Database. `mock://` uses an in-memory mongomock DB (dev/tests only).
    mongo_uri: str = "mongodb://localhost:27017"
    mongo_db: str = "launchcrew"

    # LLM. Model names intentionally have NO defaults: set them in .env.
    mock_llm: bool = True
    # Which service answers when MOCK_LLM=false. Both speak the OpenAI chat-completions shape, so one
    # client drives either; only the SDK, the base URL and the variable names differ.
    llm_provider: str = "groq"  # groq | nvidia
    groq_api_key: str = ""
    # Optional comma-separated pool. Several keys let the client rotate between
    # them and cool down only the key that returned 429, so one rate limit does
    # not stall a run. Merged with groq_api_key; duplicates ignored.
    groq_api_keys: str = ""
    groq_model: str = ""
    groq_fast_model: str = ""
    groq_vision_model: str = ""
    # NVIDIA NIM (https://build.nvidia.com). Keys are the `nvapi-...` tokens from that console; the
    # pool works exactly like Groq's. Model ids are namespaced, e.g.
    # nvidia/nemotron-3.5-super-vl-120b-a12b.
    nvidia_api_key: str = ""
    nvidia_api_keys: str = ""
    nvidia_base_url: str = "https://integrate.api.nvidia.com/v1"
    nvidia_model: str = ""
    nvidia_fast_model: str = ""
    nvidia_vision_model: str = ""
    llm_max_concurrency: int = 2
    llm_max_retries: int = 5
    # How long a key stays parked after a 429 that carries no retry-after header.
    llm_key_cooldown_s: float = 60.0
    llm_request_timeout_s: float = 90.0
    llm_backoff_base_s: float = 1.0
    llm_backoff_max_s: float = 30.0

    # Tools
    tavily_api_key: str = ""
    netlify_auth_token: str = ""

    # Password reset. The link goes to the browser app, which is a different origin from this API in
    # development, so it is configured rather than guessed from the request headers.
    app_base_url: str = "http://localhost:5173"
    password_reset_ttl_minutes: int = 30
    # With SMTP_HOST set, reset links are mailed; without it they are written to the server log.
    # See app/services/password_reset.py for what each path does and what it tells the user.
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = ""
    smtp_starttls: bool = True

    # Guardrails
    max_steps: int = 30
    max_token_budget: int = 150_000
    agent_timeout_s: float = 240.0
    max_critic_iterations: int = 3
    tool_rounds_cap: int = 3
    runs_per_hour: int = 10
    max_revisions: int = 5
    engineer_max_tokens: int = 6000

    # Workspace history: whole-file-set snapshots kept per run. Each one is the state an undo, a redo
    # or a restore returns to, so a larger number buys a longer rollback window and stores more blobs.
    workspace_versions_keep: int = 20

    # Preview links: how long one expiring, revocable "open in a new tab" ticket stays valid, and how many
    # may be live for a single run at once. Both are ceilings, not quotas - a run is normally on one.
    preview_ttl_seconds: int = 300
    preview_tickets_per_run: int = 5

    # Project execution. This backend deliberately runs no workspace code: the IDE's status endpoint only
    # reports whether a runtime is named and installed, so an operator standing up a real sandbox can
    # record what the host offers here before any runner exists to use it.
    sandbox_runtime: str = ""

    # Artifact storage (HTML + screenshots): "mongo" (default, survives redeploys) or "local" (STORAGE_DIR).
    storage_backend: str = "mongo"
    storage_dir: str = "./data/artifacts"

    @field_validator("mongo_uri", "mongo_db", "allowed_origin", "storage_backend", "storage_dir",
                     "llm_provider", "nvidia_base_url", mode="before")
    @classmethod
    def _blank_is_unset(cls, value, info):
        """A key left empty in .env means "not set", not "the empty string": an empty MONGO_URI
        reaches motor as a host list of one blank entry and wedges startup before the first request."""
        if isinstance(value, str) and not value.strip():
            return cls.model_fields[info.field_name].default
        return value

    @property
    def origins(self) -> list[str]:
        return self.allowed_origins

    @property
    def allowed_origins(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.allowed_origin.split(",") if o.strip()]

    @property
    def email_configured(self) -> bool:
        """Enough SMTP settings to actually send. A host with no return address would fail on
        the first message, so both are required rather than half a configuration."""
        return bool(self.smtp_host.strip() and (self.smtp_from.strip() or self.smtp_user.strip()))

    def reset_link(self, token: str) -> str:
        return f"{self.app_base_url.strip().rstrip('/')}/reset-password?token={token}"

    @property
    def groq_key_pool(self) -> list[str]:
        """Keys to rotate between: GROQ_API_KEY plus any comma-separated GROQ_API_KEYS,
        deduplicated in the order they were written."""
        return self._pool(self.groq_api_key, self.groq_api_keys)

    @property
    def nvidia_key_pool(self) -> list[str]:
        return self._pool(self.nvidia_api_key, self.nvidia_api_keys)

    @staticmethod
    def _pool(single: str, many: str) -> list[str]:
        seen: set[str] = set()
        pool: list[str] = []
        for chunk in f"{single},{many}".split(","):
            key = chunk.strip()
            if key and key not in seen:
                seen.add(key)
                pool.append(key)
        return pool

    @property
    def is_nvidia(self) -> bool:
        return self.llm_provider.strip().lower() == "nvidia"

    @property
    def provider_label(self) -> str:
        """Provider name as it should read in messages, alongside the env var family it uses."""
        return "NVIDIA" if self.is_nvidia else "Groq"

    @property
    def provider_env(self) -> str:
        return "NVIDIA" if self.is_nvidia else "GROQ"

    @property
    def llm_key_pool(self) -> list[str]:
        """Keys for the provider this service is configured to use."""
        return self.nvidia_key_pool if self.is_nvidia else self.groq_key_pool

    @property
    def llm_models(self) -> dict[str, str]:
        """default/fast/vision names for the provider in use. `fast` falls back to `default`."""
        default, fast, vision = (
            (self.nvidia_model, self.nvidia_fast_model, self.nvidia_vision_model)
            if self.is_nvidia
            else (self.groq_model, self.groq_fast_model, self.groq_vision_model)
        )
        return {"default": default, "fast": fast or default, "vision": vision}

    def validate_for_runtime(self) -> None:
        """Fail fast on configuration that would otherwise break mid-run."""
        if self.app_env == "production" and self.jwt_secret == DEFAULT_JWT_SECRET:
            raise RuntimeError("JWT_SECRET must be changed in production.")
        if self.mock_llm:
            return
        if self.llm_provider.strip().lower() not in ("groq", "nvidia"):
            raise RuntimeError(
                f"LLM_PROVIDER={self.llm_provider!r} is not a provider this build knows. "
                "Use groq or nvidia, or set MOCK_LLM=true."
            )
        env = self.provider_env
        missing = [n for n, v in ((f"{env}_API_KEY", self.llm_key_pool),
                                  (f"{env}_MODEL", self.llm_models["default"])) if not v]
        if missing:
            raise RuntimeError(
                f"MOCK_LLM=false but {', '.join(missing)} not set. Set them in .env "
                f"(check model names in {self.provider_label}'s model list) or use MOCK_LLM=true."
            )


@lru_cache
def get_settings() -> Settings:
    return Settings()