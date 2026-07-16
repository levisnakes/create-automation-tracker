# KubeJS dump script

`automation_dump.js` is the source of truth for the recipe list. It does **not** run
from here — copy it to your profile:

```
%APPDATA%\ModrinthApp\profiles\Aero SMP\kubejs\server_scripts\automation_dump.js
```

Then load a single-player world and run `/reload`. It writes
`kubejs/exported/automation_dump.json` in the profile, which `../build.js` reads.

This copy is kept in the repo so the script is versioned and a teammate can set up the
pipeline without having it handed to them.
