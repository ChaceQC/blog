from app.providers.markdown import MarkdownRenderer, count_html_words, count_words


def test_markdown_renderer_outputs_basic_markdown_html() -> None:
    html = MarkdownRenderer().render("# 标题\n\n正文")

    assert "<h1>标题</h1>" in html
    assert "<p>正文</p>" in html


def test_markdown_renderer_outputs_emphasis_table_and_hr() -> None:
    html = MarkdownRenderer().render(
        "*斜体*\n\n"
        "---\n\n"
        "First Header | Second Header | Third Header\n"
        "------------ | ------------- | ------------\n"
        "Content Cell | Content Cell | Content Cell",
    )

    assert "<em>斜体</em>" in html
    assert "<hr>" in html
    assert "<table>" in html
    assert "<th>First Header</th>" in html
    assert "<th>Third Header</th>" in html
    assert "<td>Content Cell</td>" in html


def test_markdown_renderer_keeps_latex_math_nodes() -> None:
    html = MarkdownRenderer().render("行内 $E=mc^2$\n\n$$\\int_0^1 x dx$$")

    assert '<span class="math inline">E=mc^2</span>' in html
    assert '<div class="math block">' in html
    assert "\\int_0^1 x dx" in html


def test_markdown_renderer_keeps_public_post_image_route() -> None:
    html = MarkdownRenderer().render(
        "![封面](/api/public/posts/public-post/files/1/render)",
    )

    assert 'src="/api/public/posts/public-post/files/1/render"' in html
    assert 'alt="封面"' in html


def test_markdown_renderer_strips_external_image_sources() -> None:
    html = MarkdownRenderer().render(
        "![外链](https://example.com/pixel.png)\n\n"
        "![协议相对](//example.com/pixel.png)\n\n"
        "[正常链接](https://example.com)",
    )

    assert "https://example.com/pixel.png" not in html
    assert "//example.com/pixel.png" not in html
    assert 'alt="外链"' in html
    assert 'alt="协议相对"' in html
    assert 'href="https://example.com"' in html


def test_markdown_renderer_sanitizes_dangerous_html_and_urls() -> None:
    html = MarkdownRenderer().render(
        "<script>alert(1)</script>\n\n"
        '[危险链接](javascript:alert("x"))\n\n'
        '<span class="math inline evil">x</span>',
    )

    assert "<script>" not in html
    assert '<a href="javascript:' not in html
    assert 'class="math inline evil"' not in html


def test_count_words_counts_chinese_characters_and_english_words() -> None:
    assert count_words("中文阅读时长 test-article 2026") == 8


def test_markdown_renderer_converts_standalone_embed_slot() -> None:
    html = MarkdownRenderer().render(
        "前言\n\n  ::embed[demo-card_1]  \n\n后记",
    )

    assert '<div class="post-embed-slot" data-embed-key="demo-card_1"></div>' in html
    assert "<p>前言</p>" in html
    assert "<p>后记</p>" in html


def test_markdown_renderer_interrupts_paragraph_for_embed_slot() -> None:
    html = MarkdownRenderer().render("上一段\n::embed[chart-1]\n下一段")

    assert "<p>上一段</p>" in html
    assert '<div class="post-embed-slot" data-embed-key="chart-1"></div>' in html
    assert "<p>下一段</p>" in html


def test_markdown_renderer_ignores_embed_slot_in_code_blocks_and_inline() -> None:
    html = MarkdownRenderer().render(
        "```md\n::embed[fenced]\n```\n\n"
        "~~~\n::embed[tilde]\n~~~\n\n"
        "    ::embed[indented]\n\n"
        "行内提及 ::embed[inline_ref] 不替换\n\n"
        "::embed[Invalid_Key]\n\n"
        "::embed[-bad-start]",
    )

    assert "post-embed-slot" not in html
    assert "data-embed-key" not in html
    assert "::embed[fenced]" in html
    assert "::embed[tilde]" in html
    assert "::embed[indented]" in html
    assert "::embed[inline_ref]" in html


def test_markdown_cleaner_strictly_validates_div_embed_attributes() -> None:
    cleaner = MarkdownRenderer()._cleaner

    valid = cleaner.clean(
        '<div class="post-embed-slot" data-embed-key="demo_1"></div>',
    )
    missing_key = cleaner.clean('<div class="post-embed-slot">x</div>')
    missing_class = cleaner.clean('<div data-embed-key="demo_1">x</div>')
    invalid_key = cleaner.clean(
        '<div class="post-embed-slot" data-embed-key="BAD_KEY">x</div>',
    )
    wrong_tag = cleaner.clean(
        '<span class="post-embed-slot" data-embed-key="demo_1">x</span>',
    )
    mixed_math = cleaner.clean(
        '<div class="math block" data-embed-key="demo_1">x</div>',
    )

    assert valid == '<div class="post-embed-slot" data-embed-key="demo_1"></div>'
    assert missing_key == "<div>x</div>"
    assert missing_class == "<div>x</div>"
    assert invalid_key == "<div>x</div>"
    assert wrong_tag == "<span>x</span>"
    assert mixed_math == '<div class="math block">x</div>'


def test_count_html_words_strips_scripts_styles_comments_and_tags() -> None:
    html = (
        "<style>.card { color: red; font-size: 14px; }</style>"
        "<script>const hiddenWord = 'should-not-count';</script>"
        "<!-- hidden comment 注释 -->"
        "<article><h1>交互组件</h1><p>Hello&nbsp;World &amp; 测试-2026</p></article>"
    )

    assert count_html_words(html) == 9
