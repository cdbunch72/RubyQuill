.. _help_editor:

Editor
======

The center pane is a WYSIWYG rich-text canvas (TipTap). Scenes are stored as
clean HTML on disk — not Markdown. The toolbar sits above the page; a bubble
menu appears when you select text.

Toolbar tabs
------------

The fixed toolbar uses tabs:

**Project**
  New, Open, Close, Save, Backup, Restore, Compile, Rename, Delete.
  Close saves your work and releases the write lock. Save writes
  immediately. Compile opens the compile dialog (:ref:`help_compile`).
  Backup and restore are covered in :ref:`help_backup`.

**Home**
  Paragraph and character style pickers, paintbrush (opens Styles in project
  settings), inline marks (bold, italic, underline, and related), alignment,
  indent, and blockquote.

**Lists**
  Unordered and ordered list galleries, nest/unnest, restart or continue
  numbering.

**Table**
  Insert an N×M table; add or delete rows and columns; header row; cell
  alignment. Cell merge/split is not available yet.

**Insert**
  Scene break, footnote, comment, image, and heading shortcuts.

.. _help_styles_in_editor:

Named styles and color
----------------------

Paragraph and character styles come from the project’s style set
(:ref:`help_settings_styles`). Pick a style from the Home tab rather than
hand-tuning fonts for every paragraph.

Ad-hoc text color uses named theme tokens (red, green, blue, …) or a custom
hex color. Colors adapt to light and dark editor pages; compile emits a
print-oriented palette for HTML export.

Fonts
-----

Style faces are limited to **bundled core fonts** plus any **project fonts**
you add under Fonts settings. Operating-system fonts are not listed in the
style picker: many system faces have restricted licenses that make them a
poor fit for published manuscripts. Project fonts come from Google Fonts,
which curates families with very generous licensing suitable for
distribution. Default Normal style uses Source Serif 4.

Emoji rendering (mono vs color, export preference) is configured under
:ref:`help_settings_emoji`.

.. _help_footnotes:

Footnotes
---------

Insert a footnote from the Insert tab. Markers appear inline; note bodies
live at the end of the scene as rich text. Marker style
(``ordinal``, ``symbol``, or ``id``) and placement preference are project
settings — see :ref:`help_settings_footnotes`.

Comments
--------

Comments are authoring annotations in the canvas. They are **stripped at
compile** and do not appear in the HTML book zip.

Images
------

Insert Image opens the asset picker for files under the project’s image
assets. Chapter header images use the same library. Masters stay in color
in the editor; greyscale/black-and-white variants at compile are planned
for later.

Live metrics
------------

The inspector reports word and page estimates for the open scene, its
chapter, and the manuscript (front/back matter excluded from manuscript
totals). Session deltas are measured from when you opened the project.
A rough token estimate is shown for the open scene.
