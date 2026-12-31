import pytest

from app.core.url_validation import (
    validate_http_url,
    validate_https_resource_url,
    validate_public_href,
    validate_public_image_src,
)
from app.schemas.content import (
    CONTENT_MD_MAX_LENGTH,
    TAXONOMY_NAME_MAX_LENGTH,
    PostCreateRequest,
    PostEmbedBlock,
    PostRawDocument,
    PostUpdateRequest,
)
from app.schemas.encryption import ENCRYPTION_CIPHERTEXT_MAX_LENGTH, EncryptedApiRequest
from app.schemas.links import (
    FriendLinkCreateRequest,
    PublicFriendLinkApplicationRequest,
    SiteNavItemCreateRequest,
    SiteNavItemUpdateRequest,
)


def test_friend_link_url_allows_only_http_urls() -> None:
    payload = FriendLinkCreateRequest(
        name="友链",
        url="https://example.com",
        avatar_url="https://example.com/avatar.png",
    )

    assert payload.url == "https://example.com"
    with pytest.raises(ValueError):
        FriendLinkCreateRequest(name="坏链接", url="javascript:alert(1)")


def test_public_friend_application_rejects_private_protocol() -> None:
    with pytest.raises(ValueError):
        PublicFriendLinkApplicationRequest(name="坏链接", url="file:///etc/passwd")


def test_public_friend_application_rejects_invalid_http_port() -> None:
    with pytest.raises(ValueError):
        PublicFriendLinkApplicationRequest(
            name="坏端口",
            url="https://example.test:bad",
        )


def test_site_nav_item_allows_site_path_and_mailto_href_but_rejects_script() -> None:
    item = SiteNavItemCreateRequest(
        title="站内入口",
        url="mailto:admin@example.com",
        icon_url="/favicon.svg",
    )

    assert item.url == "mailto:admin@example.com"
    assert item.icon_url == "/favicon.svg"
    with pytest.raises(ValueError):
        SiteNavItemCreateRequest(title="坏入口", url="javascript:alert(1)")
    with pytest.raises(ValueError):
        SiteNavItemCreateRequest(
            title="坏图标",
            url="/posts",
            icon_url="mailto:admin@example.com",
        )
    with pytest.raises(ValueError):
        SiteNavItemUpdateRequest(icon_url="mailto:admin@example.com")


@pytest.mark.parametrize(
    "url",
    [
        "/admin",
        "/admin/users",
        "/admin?next=/posts",
        "/api/admin",
        "/api/admin/content",
        "/API/Admin/content",
        "/%61dmin",
        "/%2561dmin",
        "/%2fadmin",
        "/%5cadmin",
    ],
)
def test_public_href_rejects_admin_site_paths(url: str) -> None:
    with pytest.raises(ValueError):
        validate_public_href(url)


def test_shared_url_validator_rejects_control_characters() -> None:
    with pytest.raises(ValueError):
        validate_public_href("https://example.com/\nnext")
    with pytest.raises(ValueError):
        validate_http_url("//example.com/path")


def test_public_image_src_allows_site_path_but_rejects_mailto() -> None:
    assert validate_public_image_src("/avatar.png") == "/avatar.png"
    with pytest.raises(ValueError):
        validate_public_image_src("mailto:admin@example.com")


def test_encrypted_request_rejects_oversized_ciphertext() -> None:
    with pytest.raises(ValueError):
        EncryptedApiRequest(
            session_id="session",
            profile="content-v1",
            nonce="nonce",
            ciphertext="a" * (ENCRYPTION_CIPHERTEXT_MAX_LENGTH + 1),
        )


def test_markdown_content_rejects_oversized_body() -> None:
    with pytest.raises(ValueError):
        PostCreateRequest(
            title="长文",
            slug="long-post",
            content_md="字" * (CONTENT_MD_MAX_LENGTH + 1),
        )


def test_post_taxonomy_names_reject_oversized_items() -> None:
    with pytest.raises(ValueError):
        PostCreateRequest(
            title="长分类",
            slug="long-category",
            content_md="正文",
            category_names=["分" * (TAXONOMY_NAME_MAX_LENGTH + 1)],
        )
    with pytest.raises(ValueError):
        PostUpdateRequest(tag_names=["标" * (TAXONOMY_NAME_MAX_LENGTH + 1)])


def test_https_resource_url_allows_only_valid_https_urls() -> None:
    assert (
        validate_https_resource_url("  https://cdn.example.com/lib.min.js  ")
        == "https://cdn.example.com/lib.min.js"
    )

    invalid_urls = [
        "",
        "   ",
        "http://cdn.example.com/lib.js",
        "javascript:alert(1)",
        "data:text/javascript,alert(1)",
        "//cdn.example.com/lib.js",
        "https:///missing-host.js",
        "https://cdn.example.com/a b.js",
        "https://cdn.example.com/a\nb.js",
        "https://cdn.example.com/" + ("a" * 500),
    ]
    for bad_url in invalid_urls:
        with pytest.raises(ValueError):
            validate_https_resource_url(bad_url)


def test_post_embed_and_raw_doc_enforce_size_and_external_url_rules() -> None:
    embed = PostEmbedBlock(
        key="chart-1",
        title="折线图",
        html="<div>ok</div>",
        external_styles=[" https://cdn.example.com/style.css "],
        external_scripts=["https://cdn.example.com/app.js"],
    )
    assert embed.external_styles == ["https://cdn.example.com/style.css"]

    with pytest.raises(ValueError):
        PostEmbedBlock(
            key="chart-1",
            title="超长",
            html="a" * 60_000,
            css="b" * 30_000,
            js="c" * 10_001,
        )

    with pytest.raises(ValueError):
        PostRawDocument(html="a" * 300_001)

    with pytest.raises(ValueError):
        PostEmbedBlock(
            key="chart-1",
            title="不安全外链",
            external_scripts=["http://cdn.example.com/app.js"],
        )
