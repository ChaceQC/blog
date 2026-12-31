import re
from collections.abc import Iterator, Sequence
from html import unescape

import bleach
from markdown_it import MarkdownIt
from markdown_it.rules_block import StateBlock
from markdown_it.token import Token
from mdit_py_plugins.dollarmath import dollarmath_plugin

from app.schemas.content_embeds import EMBED_KEY_PATTERN

ALLOWED_TAGS = {
    "a",
    "blockquote",
    "br",
    "code",
    "div",
    "em",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "hr",
    "img",
    "li",
    "ol",
    "p",
    "pre",
    "span",
    "strong",
    "table",
    "tbody",
    "td",
    "th",
    "thead",
    "tr",
    "ul",
}
ALLOWED_ATTRIBUTES = {
    "a": ["href", "rel", "title"],
    "code": ["class"],
    "div": ["class", "data-embed-key"],
    "img": ["alt", "src", "title"],
    "span": ["class"],
}
ALLOWED_PROTOCOLS = {"http", "https", "mailto"}
MATH_CLASSES = {"math", "inline", "block"}
EMBED_SLOT_CLASS = "post-embed-slot"
EMBED_KEY_RE = re.compile(EMBED_KEY_PATTERN)
EMBED_SLOT_LINE_PATTERN = re.compile(
    r"^::embed\[(?P<key>[a-z0-9][a-z0-9_-]{0,47})\]$",
)
PUBLIC_POST_IMAGE_SRC_PATTERN = re.compile(
    r"^/?api/public/posts/[a-z0-9][a-z0-9_-]{0,219}/files/[1-9][0-9]*/render$",
)
WORD_PATTERN = re.compile(
    r"[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]|[A-Za-z0-9]+(?:[-_'][A-Za-z0-9]+)*",
)
HTML_SCRIPT_STYLE_PATTERN = re.compile(
    r"<(script|style)\b[^>]*>.*?</\1\s*>",
    flags=re.IGNORECASE | re.DOTALL,
)
HTML_COMMENT_PATTERN = re.compile(r"<!--.*?-->", flags=re.DOTALL)
HTML_TAG_PATTERN = re.compile(r"<[^>]+>")


class _PostEmbedSlotAttributeFilter:
    """仅保留同时具备合法 post-embed-slot class 与 data-embed-key 的 div 属性。"""

    def __init__(self, source: Iterator[dict[str, object]]) -> None:
        self.source = source

    def __iter__(self) -> Iterator[dict[str, object]]:
        for token in self.source:
            if (
                token.get("type") in {"StartTag", "EmptyTag"}
                and token.get("name") == "div"
            ):
                data = token.get("data")
                if isinstance(data, dict):
                    _sanitize_div_embed_attributes(data)
            yield token


class MarkdownRenderer:
    def __init__(self) -> None:
        self._markdown = (
            MarkdownIt("commonmark", {"html": False})
            .enable("table")
            .use(dollarmath_plugin)
            .use(_post_embed_slot_plugin)
        )
        self._cleaner = bleach.Cleaner(
            tags=ALLOWED_TAGS,
            attributes=_allowed_attributes,
            protocols=ALLOWED_PROTOCOLS,
            strip=True,
            strip_comments=True,
            filters=[_PostEmbedSlotAttributeFilter],
        )

    def render(self, content_md: str) -> str:
        rendered = self._markdown.render(content_md)
        return self._cleaner.clean(rendered).strip()


def count_words(content_md: str) -> int:
    return len(WORD_PATTERN.findall(content_md))


def count_html_words(html: str) -> int:
    without_code = HTML_SCRIPT_STYLE_PATTERN.sub(" ", html)
    without_comments = HTML_COMMENT_PATTERN.sub(" ", without_code)
    plain_text = unescape(HTML_TAG_PATTERN.sub(" ", without_comments))
    return len(WORD_PATTERN.findall(plain_text))


def _post_embed_slot_plugin(md: MarkdownIt) -> None:
    md.block.ruler.after(
        "fence",
        "post_embed_slot",
        _post_embed_slot_rule,
        {"alt": ["paragraph", "reference", "blockquote", "list"]},
    )
    md.add_render_rule("post_embed_slot", _render_post_embed_slot)


def _post_embed_slot_rule(
    state: StateBlock,
    start_line: int,
    _end_line: int,
    silent: bool,
) -> bool:
    if state.sCount[start_line] - state.blkIndent >= 4:
        return False

    pos = state.bMarks[start_line] + state.tShift[start_line]
    maximum = state.eMarks[start_line]
    line = state.src[pos:maximum].strip()
    match = EMBED_SLOT_LINE_PATTERN.fullmatch(line)
    if match is None:
        return False
    if silent:
        return True

    state.line = start_line + 1
    token = state.push("post_embed_slot", "div", 0)
    token.block = True
    token.map = [start_line, state.line]
    token.meta = {"key": match.group("key")}
    return True


def _render_post_embed_slot(
    _renderer: object,
    tokens: Sequence[Token],
    idx: int,
    _options: object,
    _env: object,
) -> str:
    key = str(tokens[idx].meta["key"])
    return f'<div class="post-embed-slot" data-embed-key="{key}"></div>\n'


def _allowed_attributes(
    tag: str,
    name: str,
    value: str,
) -> bool:
    if name not in ALLOWED_ATTRIBUTES.get(tag, []):
        return False
    if tag == "img" and name == "src":
        return bool(PUBLIC_POST_IMAGE_SRC_PATTERN.fullmatch(value))
    if tag == "div" and name == "data-embed-key":
        return bool(EMBED_KEY_RE.fullmatch(value))
    if name != "class":
        return True

    if tag == "div" and value == EMBED_SLOT_CLASS:
        return True
    return set(value.split()).issubset(MATH_CLASSES)


def _sanitize_div_embed_attributes(data: dict[object, object]) -> None:
    class_key = (None, "class")
    embed_key_attr = (None, "data-embed-key")
    class_value = data.get(class_key)
    embed_key_value = data.get(embed_key_attr)

    is_valid_embed_slot = (
        class_value == EMBED_SLOT_CLASS
        and isinstance(embed_key_value, str)
        and bool(EMBED_KEY_RE.fullmatch(embed_key_value))
    )
    if is_valid_embed_slot:
        return

    data.pop(embed_key_attr, None)
    if isinstance(class_value, str) and not set(class_value.split()).issubset(
        MATH_CLASSES,
    ):
        data.pop(class_key, None)
