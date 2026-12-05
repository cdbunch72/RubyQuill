.. _help_compile:

Compile and export
==================

Compile builds a downloadable **HTML site zip** from the current manuscript
using the **book** profile. DOCX and EPUB targets are planned but not
enabled in the dialog yet.

Open Compile
------------

From the Project ribbon, choose **Compile**. Confirm **HTML site zip** and
start the job. Progress polls until the job finishes; then download the
archive.

What the book zip contains
--------------------------

* A generated ``index.html`` (title, author, content note, front matter,
  table of contents, copyright/imprint)
* One HTML file per chapter (scenes concatenated; scene titles omitted by
  default; scene breaks preserved)
* Back-matter scenes as pages after the chapters
* CSS, the WOFF2 fonts actually used, and referenced images

Comments are stripped. Closed ``<$…>`` placeholders and template variables
are expanded. Glossary placeholders can inject Story Bible glossaries when
cards are marked for inclusion.

Templates
---------

Book HTML comes from the project’s editable book template pack under the
export templates path. Advanced template editing is optional; defaults are
enough for a first compile.

After download
--------------

Unzip the archive and open ``index.html`` in a browser, or host the folder
as a static site. This is a **reader-facing** package, not a substitute for
keeping your RubyQuill project backups (:ref:`help_backup`).
