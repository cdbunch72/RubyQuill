.. _help_troubleshooting:

Troubleshooting
===============

User-facing fixes for common problems while running the app. For install,
ports, and environment variables, use the repository ``INSTALL.md``.

===============================  ===========================================
Symptom                          What to try
===============================  ===========================================
API / network errors in the UI   Confirm the backend is running and healthy
                                 (``/api/health``). Restart uvicorn if needed.
Blank UI in the container        Rebuild the image; confirm static assets
                                 exist. Open ``/help/`` to verify the manual
                                 was baked in.
Stuck read-only                  Use **Force Acquire Lock**, wait for a stale
                                 lock, or ensure no other tab is writing.
                                 See :ref:`help_sessions`.
Spellcheck empty or errors       Reinstall backend dependencies so ``spylls``
                                 is present; confirm API reachability.
Proper names flagged             Add a Story Bible card (name/aliases) or
                                 **Add to Dictionary**. See
                                 :ref:`help_spellcheck`.
Compile fails                    Check the compile dialog error text; fix
                                 template/metadata issues and retry.
                                 See :ref:`help_compile`.
Backup/restore conflict          Choose overwrite vs restore-as when the slug
                                 already exists. See :ref:`help_backup`.
Unexpected project location      Check ``XDG_DATA_HOME`` / ``projects_dir`` in
                                 config (``INSTALL.md``).
===============================  ===========================================

Still stuck?
------------

* Review ``INSTALL.md`` troubleshooting for LAN access, ports, and Dulwich
  / Git project folder issues.
* Developer-oriented design notes live under ``doc/devs/`` in the repository
  (not required for normal writing).
