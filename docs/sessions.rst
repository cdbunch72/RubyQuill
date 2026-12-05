.. _help_sessions:

Sessions and locking
====================

RubyQuill allows **one writer** per project at a time so two tabs cannot
corrupt the same files.

How locking works
-----------------

* Opening a project for write creates or claims ``.rq.lock``.
* Ownership is tied to your browser session and tab id.
* Reloading the **same** tab can resume writing.
* A **second** tab opens the project **read-only**.

Force acquire
-------------

If you are stuck read-only and you know no other tab is actively editing,
use **Force Acquire Lock** in the header. That takes write ownership for the
current tab.

Stale locks
-----------

If the writer stops heartbeating (closed laptop, crashed tab), the lock
becomes **stale** after the configured timeout (default on the order of
thirty minutes). Another tab can then take the lock without force-acquire.
Exact timing comes from server config — see ``INSTALL.md``.

Closing cleanly
---------------

Use **Close** on the Project ribbon (or leave via home) so RubyQuill can
create a Restore Point, release the lock, and disconnect cleanly. Prefer that
over killing the browser tab when you can — a hard tab close still tries to
flush unsaved HTML for crash safety, but it does **not** create a Restore
Point. See :ref:`help_restore_points`.
