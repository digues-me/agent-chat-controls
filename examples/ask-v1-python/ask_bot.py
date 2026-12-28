"""Strict webxdc-native `ask` v1 bot helper for `deltachat-rpc-client` (MIT License).

Build `dist/ask-v1.ask.xdc` first with `./scripts/pack-ask-v1.sh`.
Works with Hermes or any Python bot talking to `deltachat-rpc-server`.

Event wiring (do not block inside a RawEvent hook; offload blocking work in asyncio hosts):

    from deltachat_rpc_client import EventType

    @hooks.on(events.RawEvent(EventType.WEBXDC_STATUS_UPDATE))
    def on_webxdc_update(event):
        pending = pending_by_msg.get(event.msg_id)
        if pending is not None:
            answer = poll_ask_answer(account, pending)
            if answer is not None:
                pending_by_msg.pop(event.msg_id, None)
                resume_agent_turn(answer)
"""

from __future__ import annotations

import json
import re
import threading
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,32}$")
BIDI_RE = re.compile(r"[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]")
CTRL_SINGLE_RE = re.compile(r"[\u0000-\u001F\u007F-\u009F]")
CTRL_MULTI_RE = re.compile(r"[\u0000-\u0009\u000B-\u001F\u007F-\u009F]")
MAX_UPDATE_BYTES = 8_192
VALID_KINDS = {"question", "approval"}
VALID_SELECTIONS = {"single", "multiple"}
VALID_STYLES = {"default", "primary", "destructive"}


@dataclass
class PendingAsk:
    msg_id: int
    snapshot: dict[str, Any]
    last_serial: int = 0
    _lock: threading.Lock = field(default_factory=threading.Lock, repr=False, compare=False)


def sanitize_text(value: Any, *, max_code_points: int, multiline: bool = False) -> str | None:
    if not isinstance(value, str):
        return None
    cleaned = BIDI_RE.sub("", value)
    cleaned = (CTRL_MULTI_RE if multiline else CTRL_SINGLE_RE).sub("", cleaned)
    cleaned = cleaned.strip()
    if len(cleaned) < 1 or len(cleaned) > max_code_points:
        return None
    return cleaned


def _encode_envelope(envelope: dict[str, Any]) -> str:
    encoded = json.dumps(envelope, ensure_ascii=False, separators=(",", ":"))
    if len(encoded.encode("utf-8")) > MAX_UPDATE_BYTES:
        raise ValueError(f"ask v1 update exceeds {MAX_UPDATE_BYTES} UTF-8 bytes")
    return encoded


def _build_validated_snapshot(
    *,
    prompt: str,
    options: list[dict[str, str]],
    kind: str,
    title: str | None,
    details: str | None,
    selection: str,
    allow_free_text: bool,
) -> dict[str, Any]:
    if kind not in VALID_KINDS:
        raise ValueError(f"invalid kind: {kind!r}")
    if selection not in VALID_SELECTIONS:
        raise ValueError(f"invalid selection: {selection!r}")
    if kind == "approval" and selection == "multiple":
        raise ValueError("approval cards must use selection='single'")

    clean_prompt = sanitize_text(prompt, max_code_points=500, multiline=True)
    if clean_prompt is None:
        raise ValueError("prompt must be 1..500 code points after sanitization")

    clean_title = None
    if title is not None:
        clean_title = sanitize_text(title, max_code_points=80, multiline=False)
        if clean_title is None:
            raise ValueError("title must be 1..80 code points after sanitization")

    clean_details = None
    if details is not None:
        clean_details = sanitize_text(details, max_code_points=500, multiline=True)
        if clean_details is None:
            raise ValueError("details must be 1..500 code points after sanitization")

    if not isinstance(options, list) or not (1 <= len(options) <= 8):
        raise ValueError("options must have 1..8 items")

    normalized_options: list[dict[str, str]] = []
    seen_ids: set[str] = set()
    for raw in options:
        opt_id = raw.get("id")
        if not isinstance(opt_id, str) or not ID_RE.match(opt_id) or opt_id in seen_ids:
            raise ValueError(f"invalid or duplicate option id: {opt_id!r}")
        label = sanitize_text(raw.get("label"), max_code_points=60, multiline=False)
        if label is None:
            raise ValueError(f"invalid label for option {opt_id!r}")
        style = raw.get("style") or "default"
        if style not in VALID_STYLES:
            raise ValueError(f"invalid style {style!r} for option {opt_id!r}")
        opt: dict[str, str] = {"id": opt_id, "label": label, "style": style}
        if raw.get("description") is not None:
            desc = sanitize_text(raw.get("description"), max_code_points=120, multiline=False)
            if desc is None:
                raise ValueError(f"invalid description for option {opt_id!r}")
            opt["description"] = desc
        seen_ids.add(opt_id)
        normalized_options.append(opt)

    snapshot: dict[str, Any] = {
        "v": 1,
        "seq": 1,
        "state": "open",
        "kind": kind,
        "prompt": clean_prompt,
        "selection": selection,
        "options": normalized_options,
        "allowFreeText": bool(allow_free_text),
    }
    if clean_title is not None:
        snapshot["title"] = clean_title
    if clean_details is not None:
        snapshot["details"] = clean_details
    return snapshot


def _validate_action(payload: Any, snapshot: dict[str, Any]) -> dict[str, Any] | None:
    if (
        not isinstance(payload, dict)
        or snapshot.get("state") != "open"
        or type(payload.get("v")) is not int
        or payload.get("v") != 1
    ):
        return None
    action = payload.get("action")
    if action == "dismiss":
        return {"action": "dismiss"}
    if action != "answer":
        return None

    valid_ids = {o["id"] for o in snapshot["options"]}
    raw_opts = payload.get("options")
    chosen: list[str] = []
    if raw_opts is not None:
        if not isinstance(raw_opts, list) or not (1 <= len(raw_opts) <= 8):
            return None
        seen: set[str] = set()
        for item in raw_opts:
            if not isinstance(item, str) or not ID_RE.match(item) or item not in valid_ids or item in seen:
                return None
            seen.add(item)
            chosen.append(item)
        if snapshot["selection"] == "single" and len(chosen) > 1:
            return None

    raw_text = payload.get("text")
    clean_text = None
    if raw_text is not None:
        if not snapshot.get("allowFreeText"):
            return None
        clean_text = sanitize_text(raw_text, max_code_points=500, multiline=True)
        if clean_text is None:
            return None

    if not chosen and clean_text is None:
        return None

    out: dict[str, Any] = {"action": "answer", "options": chosen}
    if clean_text is not None:
        out["text"] = clean_text
    return out


def ensure_bot_account(account: Any, display_name: str = "Agent Bot") -> None:
    """Native v1 clients require `bot = 1` on the sender account."""
    account.set_config("bot", "1")
    if not account.get_config("displayname"):
        account.set_config("displayname", display_name)


def send_ask(
    chat: Any,
    xdc_path: str | Path,
    *,
    prompt: str,
    options: list[dict[str, str]],
    kind: str = "question",
    title: str | None = None,
    details: str | None = None,
    selection: str = "single",
    allow_free_text: bool = False,
) -> PendingAsk:
    """Validate and send an `.ask.xdc` card in a 1:1 direct chat with its opening `seq: 1` snapshot."""
    basic = chat.get_basic_snapshot()
    if basic.chat_type != "Single":
        raise ValueError("ask v1 cards must only be sent in 1:1 direct chats")

    snapshot = _build_validated_snapshot(
        prompt=prompt,
        options=options,
        kind=kind,
        title=title,
        details=details,
        selection=selection,
        allow_free_text=allow_free_text,
    )

    if kind == "approval" and snapshot.get("title"):
        summary = f"Approval needed: {snapshot['title']}"
    else:
        summary = snapshot["prompt"]

    envelope = {
        "payload": snapshot,
        "summary": summary,
        "document": snapshot.get("title") or "Ask",
        "notify": {"*": summary},
    }
    encoded = _encode_envelope(envelope)

    msg = chat.send_message(file=str(xdc_path), viewtype="Webxdc")
    msg.send_webxdc_status_update(encoded, summary)
    return PendingAsk(msg_id=msg.id, snapshot=snapshot)


def poll_ask_answer(account: Any, pending: PendingAsk) -> dict[str, Any] | None:
    """Check new status updates on `pending`. Strictly validates actions, echoes `seq: 2`, and returns the answer."""
    with pending._lock:
        if pending.snapshot["state"] != "open":
            return None

        msg = account.get_message_by_id(pending.msg_id)
        updates = msg.get_webxdc_status_updates(pending.last_serial)
        if isinstance(updates, str):
            updates = json.loads(updates)

        highest_seen = pending.last_serial
        for update in updates:
            serial = int(update.get("serial", 0))
            validated = _validate_action(update.get("payload"), pending.snapshot)
            if validated is None:
                highest_seen = max(highest_seen, serial)
                continue

            if validated["action"] == "dismiss":
                _finalize(msg, pending, state="cancelled", answer=None, summary="Cancelled")
                pending.last_serial = max(highest_seen, serial)
                return {"dismissed": True}

            answer: dict[str, Any] = {}
            if validated["options"]:
                answer["options"] = validated["options"]
            if "text" in validated:
                answer["text"] = validated["text"]

            labels = [o["label"] for o in pending.snapshot["options"] if o["id"] in validated["options"]]
            summary = f"Answered: {', '.join(labels)}" if labels else "Answered"
            _finalize(msg, pending, state="answered", answer=answer, summary=summary)
            pending.last_serial = max(highest_seen, serial)
            return answer

        pending.last_serial = highest_seen
        return None


def close_ask(account: Any, pending: PendingAsk, *, state: str = "cancelled") -> bool:
    """Close an open card as `cancelled` or `expired` (safe against races with `poll_ask_answer`)."""
    if state not in {"cancelled", "expired"}:
        raise ValueError("state must be 'cancelled' or 'expired'")
    with pending._lock:
        if pending.snapshot["state"] != "open":
            return False
        msg = account.get_message_by_id(pending.msg_id)
        summary = "Cancelled" if state == "cancelled" else "Expired"
        _finalize(msg, pending, state=state, answer=None, summary=summary)
        return True


def _finalize(
    msg: Any,
    pending: PendingAsk,
    *,
    state: str,
    answer: dict[str, Any] | None,
    summary: str,
) -> None:
    terminal = {
        **pending.snapshot,
        "seq": pending.snapshot["seq"] + 1,
        "state": state,
    }
    if answer is not None:
        terminal["answer"] = answer
    encoded = _encode_envelope({"payload": terminal, "summary": summary})
    msg.send_webxdc_status_update(encoded, summary)
    pending.snapshot = terminal
