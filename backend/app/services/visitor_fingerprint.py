import re
from ipaddress import ip_address, ip_network

from app.schemas.content import VisitorFingerprint

LEGACY_VISITOR_FINGERPRINT_VERSION = "web-v1"
STABLE_VISITOR_FINGERPRINT_VERSION = "web-v2"

_PRIMARY_LANGUAGE_PATTERN = re.compile(r"^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$")


def build_fingerprint_payload(fingerprint: VisitorFingerprint) -> dict[str, object]:
    if fingerprint.version == LEGACY_VISITOR_FINGERPRINT_VERSION:
        return {
            "browser_hash": fingerprint.browser_hash,
            "composite_hash": fingerprint.composite_hash,
            "device_hash": fingerprint.device_hash,
            "language": fingerprint.language,
            "platform": fingerprint.platform,
            "screen": fingerprint.screen,
            "timezone": fingerprint.timezone,
            "version": fingerprint.version,
        }
    return {
        "browser_hash": fingerprint.browser_hash,
        "composite_hash": fingerprint.composite_hash,
        "device_hash": fingerprint.device_hash,
        "language": normalize_primary_language(fingerprint.language),
        "platform": normalize_platform(fingerprint.platform),
        "timezone": normalize_timezone(fingerprint.timezone),
        "version": fingerprint.version,
    }


def build_risk_fingerprint_payload(
    fingerprint: VisitorFingerprint,
) -> dict[str, object]:
    if fingerprint.version == LEGACY_VISITOR_FINGERPRINT_VERSION:
        return {
            "browser_hash": fingerprint.browser_hash,
            "device_hash": fingerprint.device_hash,
            "language": fingerprint.language,
            "platform": fingerprint.platform,
            "screen": fingerprint.screen,
            "timezone": fingerprint.timezone,
            "version": fingerprint.version,
        }
    return {
        "browser_hash": fingerprint.browser_hash,
        "device_hash": fingerprint.device_hash,
        "language": normalize_primary_language(fingerprint.language),
        "platform": normalize_platform(fingerprint.platform),
        "timezone": normalize_timezone(fingerprint.timezone),
        "version": fingerprint.version,
    }


def build_risk_signal_payload(
    *,
    client_ip: str | None,
    user_agent: str | None,
    accept_language: str | None,
    risk_fingerprint_hash: str,
    version: str,
) -> dict[str, object]:
    if version == LEGACY_VISITOR_FINGERPRINT_VERSION:
        return {
            "accept_language": short_text(accept_language, 96),
            "ip_prefix": ip_prefix(client_ip),
            "risk_fingerprint_hash": risk_fingerprint_hash,
            "user_agent": short_text(user_agent, 256),
        }
    return {
        "accept_language": normalize_accept_language(accept_language),
        "ip_prefix": ip_prefix(client_ip),
        "risk_fingerprint_hash": risk_fingerprint_hash,
        "user_agent_family": normalize_user_agent_family(user_agent),
    }


def ip_prefix(value: str | None) -> str:
    if not value:
        return "unknown"
    try:
        parsed = ip_address(value)
    except ValueError:
        return "invalid"
    if parsed.version == 4:
        return str(ip_network(f"{parsed}/24", strict=False).network_address)
    return str(ip_network(f"{parsed}/48", strict=False).network_address)


def short_text(value: str | None, limit: int) -> str | None:
    if value is None:
        return None
    return value[:limit]


def normalize_primary_language(value: str | None) -> str | None:
    if not value:
        return None
    candidate = value.strip().replace("_", "-").lower()
    if not candidate:
        return None
    if _PRIMARY_LANGUAGE_PATTERN.fullmatch(candidate):
        return candidate.split("-", 1)[0]
    return candidate[:16]


def normalize_accept_language(value: str | None) -> str | None:
    if not value:
        return None
    first_entry = value.split(",", 1)[0].split(";", 1)[0].strip()
    return normalize_primary_language(first_entry)


def normalize_timezone(value: str | None) -> str | None:
    if not value:
        return None
    normalized = value.strip()
    return normalized[:64] or None


def normalize_platform(value: str | None) -> str | None:
    if not value:
        return None
    lower = value.strip().lower()
    if not lower:
        return None
    if any(token in lower for token in ("iphone", "ipad", "ipod", "ios")):
        return "ios"
    if "android" in lower:
        return "android"
    if "win" in lower:
        return "windows"
    if "mac" in lower:
        return "macos"
    if "cros" in lower:
        return "chromeos"
    if "linux" in lower or "x11" in lower:
        return "linux"
    return lower[:32]


def normalize_user_agent_family(value: str | None) -> str:
    if not value:
        return "unknown|unknown"
    lower = value.lower()
    os_family = _detect_os_family(lower)
    browser_family = _detect_browser_family(lower)
    return f"{browser_family}|{os_family}"


def _detect_os_family(lower_ua: str) -> str:
    if any(token in lower_ua for token in ("iphone", "ipad", "ipod", "cpu os")):
        return "ios"
    if "android" in lower_ua:
        return "android"
    if "windows" in lower_ua:
        return "windows"
    if "mac os x" in lower_ua or "macintosh" in lower_ua:
        return "macos"
    if "cros" in lower_ua:
        return "chromeos"
    if "linux" in lower_ua or "x11" in lower_ua:
        return "linux"
    return "other"


def _detect_browser_family(lower_ua: str) -> str:
    if "edg/" in lower_ua or "edga/" in lower_ua or "edgios/" in lower_ua:
        return "edge"
    if "opr/" in lower_ua or "opera" in lower_ua:
        return "opera"
    if "firefox/" in lower_ua or "fxios/" in lower_ua:
        return "firefox"
    if "micromessenger" in lower_ua:
        return "wechat"
    if "chrome/" in lower_ua or "crios/" in lower_ua or "chromium" in lower_ua:
        return "chromium"
    if "safari/" in lower_ua and "chrome/" not in lower_ua:
        return "safari"
    return "other"
