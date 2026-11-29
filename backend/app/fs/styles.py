"""Default custom_styles seed and migration for rq.project_config.json."""

from __future__ import annotations

from copy import deepcopy
from typing import Any


def _para(
    name: str,
    *,
    key: str,
    builtin: bool = True,
    font_family: str = "Source Serif 4",
    font_size_pt: float = 12,
    font_weight: int = 400,
    italic: bool = False,
    underline: bool = False,
    line_height: float = 1.75,
    space_before_em: float = 0,
    space_after_em: float = 0.85,
    align: str = "left",
    indent_em: float = 0,
    first_line_indent_em: float = 0,
    based_on: str | None = None,
    next_style: str | None = "normal",
    docx_style: str | None = None,
    odt_style: str | None = None,
    css_class: str | None = None,
    html_tag: str = "p",
) -> dict[str, Any]:
    return {
        "name": name,
        "builtin": builtin,
        "based_on": based_on,
        "next_style": next_style,
        "attrs": {
            "font_family": font_family,
            "font_size_pt": font_size_pt,
            "font_weight": font_weight,
            "italic": italic,
            "underline": underline,
            "line_height": line_height,
            "space_before_em": space_before_em,
            "space_after_em": space_after_em,
            "align": align,
            "indent_em": indent_em,
            "first_line_indent_em": first_line_indent_em,
        },
        "export": {
            "docx_style": docx_style or name,
            "odt_style": odt_style or name.replace(" ", "_20_"),
            "css_class": css_class or f"rq-{key}",
            "html_tag": html_tag,
        },
    }


def _char(
    name: str,
    *,
    key: str,
    italic: bool = False,
    font_weight: int = 400,
    underline: bool = False,
    font_family: str | None = None,
) -> dict[str, Any]:
    attrs: dict[str, Any] = {
        "font_weight": font_weight,
        "italic": italic,
        "underline": underline,
    }
    if font_family:
        attrs["font_family"] = font_family
    return {
        "name": name,
        "builtin": True,
        "based_on": None,
        "next_style": None,
        "attrs": attrs,
        "export": {
            "docx_style": name,
            "odt_style": name.replace(" ", "_20_"),
            "css_class": f"rq-char-{key}",
            "html_tag": "span",
        },
    }


def default_custom_styles() -> dict[str, Any]:
    return {
        "paragraph": {
            "normal": _para("Normal", key="normal", next_style="normal"),
            "heading_1": _para(
                "Heading 1",
                key="heading_1",
                font_size_pt=22,
                font_weight=600,
                space_before_em=1.2,
                space_after_em=0.6,
                line_height=1.3,
                next_style="normal",
                html_tag="h1",
                docx_style="Heading 1",
            ),
            "heading_2": _para(
                "Heading 2",
                key="heading_2",
                font_size_pt=18,
                font_weight=600,
                space_before_em=1.0,
                space_after_em=0.5,
                line_height=1.35,
                next_style="normal",
                html_tag="h2",
                docx_style="Heading 2",
            ),
            "heading_3": _para(
                "Heading 3",
                key="heading_3",
                font_size_pt=14,
                font_weight=600,
                space_before_em=0.85,
                space_after_em=0.4,
                line_height=1.4,
                next_style="normal",
                html_tag="h3",
                docx_style="Heading 3",
            ),
            "block_quote": _para(
                "Block Quote",
                key="block_quote",
                italic=True,
                indent_em=1.5,
                space_before_em=0.75,
                space_after_em=0.75,
                next_style="normal",
                html_tag="blockquote",
                docx_style="Quote",
            ),
        },
        "character": {
            "emphasis": _char("Emphasis", key="emphasis", italic=True),
            "strong_emphasis": _char(
                "Strong Emphasis", key="strong_emphasis", font_weight=700
            ),
        },
    }


def migrate_custom_styles(existing: Any) -> dict[str, Any]:
    """Merge missing built-in styles into an existing custom_styles object."""
    defaults = default_custom_styles()
    if not isinstance(existing, dict) or not existing:
        return defaults

    out = deepcopy(existing)
    for kind in ("paragraph", "character"):
        bucket = out.setdefault(kind, {})
        if not isinstance(bucket, dict):
            out[kind] = deepcopy(defaults[kind])
            continue
        for key, style in defaults[kind].items():
            if key not in bucket or not isinstance(bucket[key], dict):
                bucket[key] = deepcopy(style)
            else:
                # Ensure builtin flag and export map exist
                if "builtin" not in bucket[key]:
                    bucket[key]["builtin"] = style["builtin"]
                if "export" not in bucket[key]:
                    bucket[key]["export"] = deepcopy(style["export"])
                if "attrs" not in bucket[key]:
                    bucket[key]["attrs"] = deepcopy(style["attrs"])
                if "name" not in bucket[key]:
                    bucket[key]["name"] = style["name"]
    return out
