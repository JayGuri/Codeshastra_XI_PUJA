"""Structured-output LLM calls over two wire formats.

- "anthropic": Messages API with a forced tool call whose input_schema is the target schema.
- "openai": any OpenAI-compatible /chat/completions endpoint (OpenAI, Gemini, Groq, OpenRouter,
  Ollama…) with response_format json_schema.

Each call is validated against a Pydantic model; on failure it is retried once with the
validation errors shown to the model.
"""

import asyncio
import copy
import json
import logging
import re
import time
from typing import TypeVar

import httpx
from pydantic import BaseModel, ValidationError

from ..config import Settings

log = logging.getLogger("safarnama.llm")
T = TypeVar("T", bound=BaseModel)


class LLMError(Exception):
    """The provider could not produce a valid answer."""


class LLMQuotaError(LLMError):
    """The provider refused for rate limit or daily quota (HTTP 429)."""


def inline_refs(schema: dict) -> dict:
    """Replace $ref with the referenced definition (some providers reject $defs)."""
    defs = schema.get("$defs", {})

    def walk(node):
        if isinstance(node, dict):
            if "$ref" in node:
                return walk(copy.deepcopy(defs[node["$ref"].split("/")[-1]]))
            return {k: walk(v) for k, v in node.items() if k != "$defs"}
        if isinstance(node, list):
            return [walk(v) for v in node]
        return node

    return walk(schema)


def _extract_json(text: str) -> dict:
    text = text.strip()
    m = re.search(r"```(?:json)?\s*(.*?)```", text, re.S)
    if m:
        text = m.group(1)
    start, end = text.find("{"), text.rfind("}")
    if start == -1 or end == -1:
        raise ValueError("no JSON object in response")
    return json.loads(text[start : end + 1])


class LLM:
    def __init__(self, settings: Settings, http: httpx.AsyncClient):
        self.s, self.http = settings, http

    @property
    def label(self) -> str:
        return f"{self.s.llm_provider}:{self.s.llm_model}"

    async def json(self, system: str, user: str, model: type[T], name: str) -> T:
        schema = inline_refs(model.model_json_schema())
        prompt = user
        for attempt in (1, 2):
            raw = await self._call(system, prompt, schema, name)
            try:
                return model.model_validate(raw)
            except ValidationError as exc:
                log.warning("%s: invalid output on attempt %d (%d errors)", name, attempt,
                            exc.error_count())
                errors = "; ".join(
                    f"{'.'.join(map(str, e['loc']))}: {e['msg']}" for e in exc.errors()[:10]
                )
                prompt = (f"{user}\n\nYour previous answer was invalid: {errors}. "
                          "Return a corrected, complete answer that matches the schema.")
        raise LLMError(f"{name}: output did not match the schema")

    def _providers(self) -> list[dict]:
        """The primary provider, then any free OpenAI-compatible fallbacks (LLM_FALLBACKS)."""
        first = {"kind": self.s.llm_provider, "base_url": self.s.llm_base_url,
                 "model": self.s.llm_model, "api_key": self.s.llm_api_key}
        extra = json.loads(self.s.llm_fallbacks) if self.s.llm_fallbacks.strip() else []
        return [first, *({"kind": "openai", **f} for f in extra)]

    async def _call(self, system: str, user: str, schema: dict, name: str) -> dict:
        providers = self._providers()
        for i, p in enumerate(providers):
            last = i == len(providers) - 1
            try:
                return await self._call_one(p, system, user, schema, name, retry=last)
            except LLMError as exc:
                if last:
                    raise
                log.warning("llm %s:%s failed (%s); trying the next provider", p["kind"], p["model"], exc)
        raise LLMError("no provider configured")  # pragma: no cover

    async def _call_one(self, p: dict, system, user, schema, name, retry: bool) -> dict:
        """One provider. With `retry`, transient failures are retried with backoff; without it
        (a backup is waiting) the first failure is raised at once."""
        started, label = time.monotonic(), f"{p['kind']}:{p['model']}"
        tries = 3 if retry else 1
        for attempt in range(tries):
            try:
                if p["kind"] == "anthropic":
                    out, usage = await self._anthropic(p, system, user, schema, name)
                else:
                    out, usage = await self._openai(p, system, user, schema, name)
                log.info("llm %s %s ok in %.1fs tokens=%s", label, name, time.monotonic() - started, usage)
                return out
            except httpx.HTTPStatusError as exc:
                status = exc.response.status_code
                if status in (429, 500, 502, 503, 504, 529) and attempt < tries - 1:
                    # Honour Retry-After when given; free tiers often need ~a minute.
                    wait = exc.response.headers.get("retry-after", "")
                    await asyncio.sleep(min(float(wait), 60) if wait.isdigit() else 10 * (attempt + 1))
                    continue
                log.warning("llm %s %s http %s", label, name, status)
                if status == 429:
                    raise LLMQuotaError("provider rate limit or quota reached") from exc
                raise LLMError(f"provider returned HTTP {status}") from exc
            except (httpx.TimeoutException, httpx.TransportError) as exc:
                if attempt < tries - 1:
                    await asyncio.sleep(2 * (attempt + 1))
                    continue
                raise LLMError(f"provider unreachable: {type(exc).__name__}") from exc
            except (ValueError, KeyError, IndexError, TypeError) as exc:
                if attempt < tries - 1:
                    continue
                raise LLMError(f"unparseable provider response: {exc}") from exc
        raise LLMError("provider failed")  # pragma: no cover

    async def _anthropic(self, p, system, user, schema, name):
        base = (p["base_url"] or "https://api.anthropic.com").rstrip("/")
        r = await self.http.post(
            f"{base}/v1/messages",
            headers={"x-api-key": p["api_key"], "anthropic-version": "2023-06-01"},
            json={
                "model": p["model"],
                "max_tokens": self.s.llm_max_tokens,
                "temperature": self.s.llm_temperature,
                "system": system,
                "messages": [{"role": "user", "content": user}],
                "tools": [{"name": name, "description": "Submit the answer.",
                           "input_schema": schema}],
                "tool_choice": {"type": "tool", "name": name},
            },
            timeout=self.s.llm_timeout_s,
        )
        r.raise_for_status()
        body = r.json()
        block = next(b for b in body["content"] if b["type"] == "tool_use")
        return block["input"], body.get("usage")

    async def _openai(self, p, system, user, schema, name):
        base = (p["base_url"] or "https://api.openai.com/v1").rstrip("/")
        headers = {"Authorization": f"Bearer {p['api_key']}"} if p["api_key"] else {}
        r = await self.http.post(
            f"{base}/chat/completions",
            headers=headers,
            json={
                "model": p["model"],
                "max_tokens": self.s.llm_max_tokens,
                "temperature": self.s.llm_temperature,
                "messages": [{"role": "system", "content": system},
                             {"role": "user", "content": user}],
                "response_format": {"type": "json_schema",
                                    "json_schema": {"name": name, "schema": schema}},
                # Gemini 2.5 counts hidden "thinking" against max_tokens, which can cut the JSON off.
                **({"reasoning_effort": "none"}
                   if "generativelanguage" in base and "flash" in p["model"] else {}),
            },
            timeout=self.s.llm_timeout_s,
        )
        r.raise_for_status()
        body = r.json()
        return _extract_json(body["choices"][0]["message"]["content"]), body.get("usage")
