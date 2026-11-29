import { useEffect, useMemo, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { api } from "@/api/client";
import type { CustomStyles, NamedStyle, ProjectFont } from "@/api/types";
import { CORE_FONTS } from "@/fonts/core";
import { Button } from "@/components/ui/button";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectSlug: string;
  styles: CustomStyles;
  projectFonts: ProjectFont[];
  onSaved: (styles: CustomStyles, fonts: ProjectFont[]) => void;
};

function blankStyle(name: string): NamedStyle {
  return {
    name,
    builtin: false,
    based_on: "normal",
    next_style: "normal",
    attrs: {
      font_family: "Source Serif 4",
      font_size_pt: 12,
      font_weight: 400,
      italic: false,
      underline: false,
      line_height: 1.75,
      space_before_em: 0,
      space_after_em: 0.85,
      align: "left",
      indent_em: 0,
      first_line_indent_em: 0,
    },
    export: {
      docx_style: name,
      odt_style: name.replace(/ /g, "_"),
      css_class: `rq-${name.toLowerCase().replace(/\s+/g, "_")}`,
      html_tag: "p",
    },
  };
}

export function ManageStylesDialog({
  open,
  onOpenChange,
  projectSlug,
  styles,
  projectFonts,
  onSaved,
}: Props) {
  const [draft, setDraft] = useState<CustomStyles>(styles);
  const [fonts, setFonts] = useState<ProjectFont[]>(projectFonts);
  const [kind, setKind] = useState<"paragraph" | "character">("paragraph");
  const [selected, setSelected] = useState<string>("normal");
  const [saving, setSaving] = useState(false);
  const [fontQuery, setFontQuery] = useState("");
  const [fontHits, setFontHits] = useState<{ family: string }[]>([]);
  const [fontBusy, setFontBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setDraft(structuredClone(styles));
      setFonts([...projectFonts]);
      setSelected(
        Object.keys(styles.paragraph)[0] ||
          Object.keys(styles.character)[0] ||
          "normal"
      );
      setKind("paragraph");
    }
  }, [open, styles, projectFonts]);

  const ids = useMemo(
    () => Object.keys(draft[kind] || {}),
    [draft, kind]
  );
  const current = draft[kind]?.[selected];

  const fontFamilies = useMemo(() => {
    const set = new Set<string>(CORE_FONTS.map((f) => f.family));
    fonts.forEach((f) => set.add(f.family));
    return [...set];
  }, [fonts]);

  const updateCurrent = (patch: Partial<NamedStyle>) => {
    if (!current) return;
    setDraft((d) => ({
      ...d,
      [kind]: {
        ...d[kind],
        [selected]: {
          ...current,
          ...patch,
          attrs: { ...current.attrs, ...(patch.attrs || {}) },
          export: { ...current.export, ...(patch.export || {}) },
        },
      },
    }));
  };

  const save = async () => {
    setSaving(true);
    try {
      const res = await api.patchProjectConfig(projectSlug, {
        custom_styles: draft,
      });
      onSaved(
        res.project.custom_styles || draft,
        res.project.project_fonts || fonts
      );
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-ink-900/40" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 flex max-h-[88vh] w-[min(52rem,94vw)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-lg border border-ink-200 bg-paper shadow-lg">
          <div className="flex items-center justify-between border-b border-ink-200 px-4 py-3">
            <Dialog.Title className="font-display text-lg">
              Manage Styles
            </Dialog.Title>
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" onClick={() => void save()} disabled={saving}>
                Save
              </Button>
              <Dialog.Close asChild>
                <Button size="sm" variant="ghost">
                  Cancel
                </Button>
              </Dialog.Close>
            </div>
          </div>
          <div className="grid min-h-0 flex-1 grid-cols-[12rem_1fr] overflow-hidden">
            <aside className="overflow-y-auto border-r border-ink-200 p-2">
              <div className="mb-2 flex gap-1">
                <Button
                  size="sm"
                  variant={kind === "paragraph" ? "default" : "ghost"}
                  onClick={() => {
                    setKind("paragraph");
                    setSelected(Object.keys(draft.paragraph)[0] || "normal");
                  }}
                >
                  Para
                </Button>
                <Button
                  size="sm"
                  variant={kind === "character" ? "default" : "ghost"}
                  onClick={() => {
                    setKind("character");
                    setSelected(Object.keys(draft.character)[0] || "emphasis");
                  }}
                >
                  Char
                </Button>
              </div>
              <ul className="space-y-0.5">
                {ids.map((id) => (
                  <li key={id}>
                    <button
                      type="button"
                      className={`w-full rounded px-2 py-1 text-left text-sm ${
                        selected === id
                          ? "bg-ink-100 font-medium"
                          : "hover:bg-ink-50"
                      }`}
                      onClick={() => setSelected(id)}
                    >
                      {draft[kind][id]?.name || id}
                      {draft[kind][id]?.builtin ? " *" : ""}
                    </button>
                  </li>
                ))}
              </ul>
              <Button
                size="sm"
                variant="secondary"
                className="mt-2 w-full"
                onClick={() => {
                  const name = window.prompt("New style name", "Custom")?.trim();
                  if (!name) return;
                  const id = name.toLowerCase().replace(/\s+/g, "_");
                  setDraft((d) => ({
                    ...d,
                    [kind]: { ...d[kind], [id]: blankStyle(name) },
                  }));
                  setSelected(id);
                }}
              >
                New style
              </Button>
              {current && !current.builtin && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="mt-1 w-full text-quill-600"
                  onClick={() => {
                    setDraft((d) => {
                      const next = { ...d[kind] };
                      delete next[selected];
                      return { ...d, [kind]: next };
                    });
                    setSelected(Object.keys(draft[kind]).find((k) => k !== selected) || "normal");
                  }}
                >
                  Delete
                </Button>
              )}
            </aside>
            <div className="overflow-y-auto p-4 text-sm">
              {!current ? (
                <p className="text-ink-500">Select a style</p>
              ) : (
                <div className="space-y-3">
                  <label className="block">
                    <span className="text-xs text-ink-500">Name</span>
                    <input
                      className="mt-0.5 w-full rounded border border-ink-200 px-2 py-1"
                      value={current.name}
                      onChange={(e) => updateCurrent({ name: e.target.value })}
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs text-ink-500">Font family</span>
                    <select
                      className="mt-0.5 w-full rounded border border-ink-200 px-2 py-1"
                      value={current.attrs.font_family || "Source Serif 4"}
                      onChange={(e) =>
                        updateCurrent({
                          attrs: { font_family: e.target.value },
                        })
                      }
                    >
                      {fontFamilies.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block">
                      <span className="text-xs text-ink-500">Size (pt)</span>
                      <input
                        type="number"
                        className="mt-0.5 w-full rounded border border-ink-200 px-2 py-1"
                        value={current.attrs.font_size_pt ?? 12}
                        onChange={(e) =>
                          updateCurrent({
                            attrs: { font_size_pt: Number(e.target.value) },
                          })
                        }
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs text-ink-500">Weight</span>
                      <input
                        type="number"
                        className="mt-0.5 w-full rounded border border-ink-200 px-2 py-1"
                        value={current.attrs.font_weight ?? 400}
                        onChange={(e) =>
                          updateCurrent({
                            attrs: { font_weight: Number(e.target.value) },
                          })
                        }
                      />
                    </label>
                  </div>
                  <div className="flex gap-4">
                    <label className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={!!current.attrs.italic}
                        onChange={(e) =>
                          updateCurrent({
                            attrs: { italic: e.target.checked },
                          })
                        }
                      />
                      Italic
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={!!current.attrs.underline}
                        onChange={(e) =>
                          updateCurrent({
                            attrs: { underline: e.target.checked },
                          })
                        }
                      />
                      Underline
                    </label>
                  </div>
                  {kind === "paragraph" && (
                    <>
                      <label className="block">
                        <span className="text-xs text-ink-500">Align</span>
                        <select
                          className="mt-0.5 w-full rounded border border-ink-200 px-2 py-1"
                          value={current.attrs.align || "left"}
                          onChange={(e) =>
                            updateCurrent({
                              attrs: {
                                align: e.target.value as NamedStyle["attrs"]["align"],
                              },
                            })
                          }
                        >
                          <option value="left">Left</option>
                          <option value="center">Center</option>
                          <option value="right">Right</option>
                          <option value="justify">Justify</option>
                        </select>
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="block">
                          <span className="text-xs text-ink-500">
                            Space before (em)
                          </span>
                          <input
                            type="number"
                            step="0.05"
                            className="mt-0.5 w-full rounded border border-ink-200 px-2 py-1"
                            value={current.attrs.space_before_em ?? 0}
                            onChange={(e) =>
                              updateCurrent({
                                attrs: {
                                  space_before_em: Number(e.target.value),
                                },
                              })
                            }
                          />
                        </label>
                        <label className="block">
                          <span className="text-xs text-ink-500">
                            Space after (em)
                          </span>
                          <input
                            type="number"
                            step="0.05"
                            className="mt-0.5 w-full rounded border border-ink-200 px-2 py-1"
                            value={current.attrs.space_after_em ?? 0.85}
                            onChange={(e) =>
                              updateCurrent({
                                attrs: {
                                  space_after_em: Number(e.target.value),
                                },
                              })
                            }
                          />
                        </label>
                      </div>
                    </>
                  )}
                  <fieldset className="rounded border border-ink-200 p-2">
                    <legend className="px-1 text-xs text-ink-500">
                      Export map
                    </legend>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          "docx_style",
                          "odt_style",
                          "css_class",
                          "html_tag",
                        ] as const
                      ).map((key) => (
                        <label key={key} className="block">
                          <span className="text-[11px] text-ink-500">{key}</span>
                          <input
                            className="mt-0.5 w-full rounded border border-ink-200 px-2 py-1"
                            value={current.export[key]}
                            onChange={(e) =>
                              updateCurrent({
                                export: { [key]: e.target.value } as NamedStyle["export"],
                              })
                            }
                          />
                        </label>
                      ))}
                    </div>
                  </fieldset>
                </div>
              )}

              <div className="mt-6 border-t border-ink-200 pt-4">
                <p className="mb-2 font-medium text-ink-800">Project fonts</p>
                <ul className="mb-2 space-y-1 text-xs text-ink-600">
                  {fonts.map((f) => (
                    <li key={f.id} className="flex items-center justify-between">
                      <span>{f.family}</span>
                      <button
                        type="button"
                        className="text-quill-600"
                        onClick={() => {
                          void api
                            .deleteProjectFont(projectSlug, f.id)
                            .then((res) => setFonts(res.project_fonts));
                        }}
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                  {fonts.length === 0 && <li>None added yet</li>}
                </ul>
                <div className="flex gap-2">
                  <input
                    className="flex-1 rounded border border-ink-200 px-2 py-1"
                    placeholder="Search Google Fonts…"
                    value={fontQuery}
                    onChange={(e) => setFontQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        setFontBusy(true);
                        void api
                          .searchGoogleFonts(fontQuery)
                          .then((res) => setFontHits(res.results))
                          .finally(() => setFontBusy(false));
                      }
                    }}
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={fontBusy}
                    onClick={() => {
                      setFontBusy(true);
                      void api
                        .searchGoogleFonts(fontQuery)
                        .then((res) => setFontHits(res.results))
                        .finally(() => setFontBusy(false));
                    }}
                  >
                    Search
                  </Button>
                </div>
                <ul className="mt-2 max-h-32 overflow-y-auto text-sm">
                  {fontHits.map((h) => (
                    <li key={h.family}>
                      <button
                        type="button"
                        className="w-full rounded px-2 py-1 text-left hover:bg-ink-50"
                        disabled={fontBusy}
                        onClick={() => {
                          setFontBusy(true);
                          void api
                            .addGoogleFont(projectSlug, h.family)
                            .then((res) => {
                              setFonts(res.project_fonts);
                              setFontHits([]);
                              setFontQuery("");
                            })
                            .finally(() => setFontBusy(false));
                        }}
                      >
                        Add {h.family}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
