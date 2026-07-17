# Create Automation Tracker — Aero SMP

A checklist of every craftable item in the pack, so you can mark off what's automated
and see what's left. Recipes come straight out of the game via KubeJS, so the list
matches what's *actually* loaded — no hardcoded wiki data to go stale.

**Live site:** see the repo's GitHub Pages link.

## How it works

```
Minecraft (/reload) -> kubejs/exported/automation_dump.json -> node build.js -> docs/data.js -> docs/index.html
```

## Refreshing the recipe list

1. Launch the **Aero SMP** profile and load a single-player world. (KubeJS server
   scripts run on the server, so connecting to the SMP won't dump anything — but a
   local world has the same mods, so the recipe list is identical.)
2. Run `/reload` in chat.
3. Check the log for `[automation_dump] wrote N recipes`.
4. Run `node build.js`.
5. Open `docs/index.html`, or push to publish.

Repeat whenever you add or remove a mod.

The dump script lives in the profile, not this repo:
`%APPDATA%\ModrinthApp\profiles\Aero SMP\kubejs\server_scripts\automation_dump.js`

If the profile moves, point the build at the new dump:

```
set DUMP_PATH=C:\path\to\automation_dump.json
node build.js
```

## What counts as "automatable"

`seeds.js` lists base resources obtainable without crafting, in two groups:

- **farmed** — hands-off. Cobble gens, tree farms, crop farms, animal breeding pens.
- **mined** — you dig it up and feed it in. Zinc, netherrack, copper, redstone.

From those, the solver in `build.js` marks an item automatable if any recipe makes it
from inputs that are themselves automatable, repeating until nothing new appears.
Items it never reaches get a **manual** badge — diamond, emerald, netherite. They're
"craftable" only from their own block, which is circular, so they never link back to a
seed. Nothing is hardcoded; it falls out of the graph.

### The "mined" badge

The solver runs **twice**: once from `farmed` alone, once from both groups. Anything
reachable only in the second pass depends on a mined input, and gets a blue **mined**
badge. So the flag is derived, never hand-maintained — move an entry between `farmed`
and `mined` in `seeds.js`, rebuild, and everything downstream re-flags itself.

These items are still automatable: the machines are fully automated, only the raw
supply isn't.

### Why is X manual?

```
node why.js create:clockwork_bearing
```

Walks every recipe down to the actual blocker and handles cycles. It shares the
solver rules with `build.js`, so its answer always matches the site.

### How do I actually make X? (and is a seed really necessary?)

```
node path.js create:brass_ingot
```

Prints a real, working recipe chain from seeds down to the target — the
machines you'd build, in order, with each step's chance and yield. Ends with
"Needs mining: ..." if the path touches any `mined` seed, or "Fully hands-off"
if not.

This exists because `seeds.js` had accumulated dead weight that only showed up
once someone traced a chain by hand: quartz was seeded directly, TWICE
(removed both times), when soul_sand already reached it on its own; sugar and
glass_bottle were seeded via the witch farm when they had independent routes
that had nothing to do with it. `path.js` finds these indirect routes
automatically instead of relying on someone noticing by inspection — run it
on a candidate seed's target before adding the seed, not after.

It picks the highest-yield (chance × count) recipe at each step, so a 100%
guaranteed recipe always wins over a probabilistic one. This mattered in
practice: for `minecraft:gold_nugget`, soul_sand's route (0.02%) and the
granite/red_sand route (0.125% × 3, over 18× better) are BOTH valid, and the
tool has to actually find and prefer the second one, not just whichever is
"reachable soonest".

Three implementation attempts, in case this needs touching again — the
middle one is a trap worth knowing about, since it looks correct at a glance:

1. **Greedy, no cycle handling.** Broke immediately on quartz itself: its
   highest-yield recipe cuts a quartz block, but a quartz block is *crafted
   from* quartz. "quartz ← quartz_block ← quartz" isn't a path, it's a
   requirement to already have what you're making.
2. **Restrict candidates to inputs from a strictly-earlier solver pass than
   the item itself** (reusing the same fixed-point `build.js`/`why.js` already
   compute, with the pass number recorded). This is provably cycle-free and
   was fast — but it's *wrong*, not just conservative: an item's pass number
   is set by whichever recipe reaches it FASTEST, not the best one, so this
   silently excluded any genuinely-better recipe that happens to need a
   deeper chain. It's exactly how the tool got gold_nugget wrong at first —
   soul_sand reaches it at pass 1, so the pass-5 red_sand route got thrown
   out outright, even though it's over 18× better.
3. **What's actually in the file now:** real ancestor-tracking (an id
   currently being built can't appear again beneath itself — that's the
   actual cycle check, not pass numbers) with backtracking to the next-best
   candidate on failure, PLUS caching both successes and failures
   unconditionally (first result for a given id wins, forever, regardless of
   which ancestor chain reached it). Caching only successes wasn't enough —
   this pack's granite/quartz/diorite/stone-type tags are so densely
   interconnected that some items fail constantly (e.g. anything needing a
   quartz block fails every time quartz is already an ancestor, which is
   often), and without caching THAT, every occurrence re-explores the same
   dead end from scratch. Caching failures too is what actually fixed the
   exponential blowup; runs in ~0.2s now.

`seeds.js` is deliberately thin, because Create derives more from a cobble gen than
you'd expect. Both of these were verified by deleting the seed and confirming the
output didn't change:

- **Iron**: cobble -(mill)-> gravel -(wash)-> iron nugget.
- **Gold**: cobble -> gravel -> sand -(wash)-> clay -> terracotta -(mill)-> red sand
  -(wash)-> gold nugget. There's also a faster, fully deterministic route that skips
  sand/clay entirely: cobble -> diorite -(craft w/ quartz)-> granite -(mill)-> red
  sand, all 100% guaranteed. Only the final wash step (red sand -> gold nugget,
  0.125% for 3) is random — everything upstream of it is unlimited on demand.
- **Quartz** is on the `farmed` list as piglin bartering. It used to be seeded under
  the (wrong) id `minecraft:nether_quartz` — a silent no-op for a long time, since
  that id doesn't exist (the ore block is `nether_quartz_ore`, the item is plain
  `quartz`). Fixed, and it matters now: quartz used to also be reachable via crushing
  guardian-farm prismarine crystals, but that route is gone (see below), so bartering
  is its only remaining farmed source. Losing it drops the whole granite/red-sand/
  gold-washing chain, plus rose quartz and precision mechanisms, to manual.

### Hostile-mob grinders are ruled out

No spawner/grinder farms for skeletons, spiders, creepers, zombies, endermen, blazes,
ghasts, phantoms, guardians, witches, drowned, or slimes — not "not yet", a standing
constraint, same as the missing blaze spawner. Their seeds were removed entirely from
`farmed` rather than commented out, so a future pass doesn't quietly revive one.
Passive animal breeding (chicken/cow/pig/sheep/rabbit/bee/squid) is a different thing —
no grinder needed — and stays.

This had a bigger blast radius than expected, because two of those farms turned out to
be load-bearing for things with no other route:

- **Copper** — drowned farm was its only farmed source. Moved to `mined`: ore/veridium
  mining is still on the table even though the farm isn't.
- **Redstone** — the witch farm was its only route too. Every recipe for it otherwise
  bottoms out at redstone/deepslate redstone ore. Also moved to `mined`, rather than
  left to collapse to manual and take redstone contacts/links (and a large share of
  Create automation) down with it.

Two other witch-farm seeds (sugar, glass_bottle) turned out to be redundant — both
already had independent farmed routes (sugar cane, and glass/honey bottle emptying)
that had nothing to do with the witch farm — so removing them changed nothing.

### Zinc, netherrack, copper, and redstone all need mining

None of these are renewable in this pack — no generator or farm produces any of them.
Zinc gates the whole brass tree; netherrack gates blaze cakes and Big Cannons' bronze
line; copper and redstone each gate a wide slice of vanilla/Create recipes on their own.
If a renewable source ever turns up for one, move it to `farmed` and everything
downstream loses the mined badge automatically.

Edit the file, re-run `node build.js`, nothing else changes.

## Using the site

- **Click a card** to cycle it: To do -> In progress -> Automated -> To do.
- Progress saves to your browser's localStorage automatically.
- Filter by mod, machine, or status; group by machine (what to build) or by mod.

The toggles narrow 2240 items to ~965 rows by default (numbers shift as `seeds.js`
changes — run `node build.js` and read its own summary for the current count):

- **Fold variants** *(on)* — collapses colour and wood variants into one row, so all
  27 stairs become "Stairs ×27". This is the big one. Ticking a folded row marks every
  variant under it, and the row shows in-progress until all of them are done. Progress
  is always stored per item, so folding and unfolding never disagree.
- **Create & addons only** *(on)* — hides mods with no automation angle.
- **Hide unautomatable** *(on)* — hides the `manual` items described above.
- **Hide needs-mining** *(off)* — hides the blue-badged items whose chain needs a
  mined resource (zinc, netherrack, copper, or redstone). Shown by default since
  you're mining these; turning it on gives the strictly hands-off list.
- **Specific machines only** *(off)* — hides items whose only machine is a Mechanical
  Crafter. They are *fully automatable* — anything a crafting table can make, a
  Mechanical Crafter can automate — so this is purely a focus tool, not a judgement
  about what counts.

Two machines do the vanilla work, so there's no "Crafting" or "Stonecutter" group: a
Mechanical Crafter runs any crafting-table recipe, and a Mechanical Saw runs vanilla
stonecutting. The group name is always something you'd actually go and build.

Progress is keyed by item id (e.g. `create:andesite_alloy`), so re-running `build.js`
after a mod update keeps everything already ticked off.

## Team sync

- **Copy share link** puts the whole board in a URL. Paste it in Discord; whoever opens
  it sees your ticks. This is a snapshot, not live — if two people tick at once,
  whoever shares last wins, so it's worth agreeing who posts the current link.
- **Export / Import** moves progress as a JSON file. Worth exporting occasionally as a
  backup, since clearing browser data wipes localStorage.

Progress packs into 2 bits per item (todo/wip/done) by index, gzipped and base64url'd
into the URL fragment. A realistic board of ~1550 marked items is a ~700 character
link; listing ids outright would run to tens of thousands. The fragment after `#` is
never sent to the server, so nothing is uploaded to whoever hosts the page.

Because it encodes by *index*, a link is only valid against the item list that made it.
Each build stamps a fingerprint into the URL and the site warns before applying a link
from a different one — otherwise a rebuild after a mod change would silently shift every
tick onto the wrong item. If you change mods, re-share your links.

## Known limitations

- **Fluids aren't tracked.** Only solid items are checklist entries, so mixing recipes
  that output chocolate or honey don't appear. This is why the Mixer group is small.
- **An item is filed under one machine** — the first *specific* one alphabetically, so
  Andesite Alloy lands under Mixer rather than Mechanical Crafter. Between two specific
  machines the tie-break is arbitrary: Steel Ingot files under Compacting, not Mixer.
  The card lists every machine and the machine filter matches any of them, so nothing
  is lost.
- **Variant folding is prefix matching**, not real knowledge — see `VARIANTS` in
  `build.js`. It covers colours, woods, and stone types. Anything it misses stays its
  own row, so mistakes are cosmetic.
- Recipe *quantities* are ignored; this answers "can this be made", not "at what rate".
  Several derived chains lean on low-chance washing drops (gravel -> iron nugget), so
  "automatable" sometimes means "automatable but slow".

## Files

- `seeds.js` — base resources, split into `farmed` and `mined`. **Start here if the
  results look wrong.**
- `why.js` — debugging tool: explains why an item is or isn't automatable. Not part of
  the site build.
- `path.js` — debugging tool: prints a real recipe chain from seeds to a target item.
  Also not part of the site build.
- `build.js` — dump -> site data, plus the solver. Machine names in `MACHINES`,
  tracked mods in `TRACKED_MODS`, variant prefixes in `VARIANTS`, and the
  make-anything machines in `GENERIC_MACHINES` (exported to the site, so their names
  only exist in one place). Only the Mechanical Crafter is generic — the saw is a
  specific build even though it covers all stonecutting.
- `docs/index.html` — the whole site, no dependencies. Served by GitHub Pages.
- `docs/data.js` — generated, don't edit.

## Notes for whoever touches this next

- The KubeJS script uses deliberately old-fashioned JS (`var`, no `const` in loop
  bodies) because this pack's Rhino throws `redeclaration of var` otherwise. Don't
  modernise it.
- Create 6's recipe JSON is snake_case: the field is `transitional_item`, not
  `transitionalItem`. Sequenced assembly feeds each step its own `incomplete_*` item;
  those must be excluded from inputs or the real product looks unobtainable.
- Sequenced assembly `results` is a *weighted pool*, not a product list — the
  low-chance entries are failure byproducts. `build.js` keeps only the top-weighted
  entry. Without that, precision mechanism looks like a way to make clocks and iron.
- Tags arrive as `{"tag": "c:ingots/iron"}` with no leading `#`, so they must be
  flagged explicitly or they're indistinguishable from real item ids.
- **Ingredient slots can be alternatives, not requirements.** Some recipes (e.g.
  vanilla's `minecraft:hopper`, patched by a cross-mod compat layer to also accept
  modded chests) define one slot as an array of options — "any wooden OR trapped
  chest satisfies this slot" — not "you need both". The dump script used to flatten
  every array the same way, so it read that as requiring BOTH a wooden chest and a
  trapped chest — which is circular, since a trapped chest's own only recipe needs
  one already. That silently blocked the hopper, hopper minecarts, and anything
  downstream. Fixed in `kubejs/automation_dump.js`: `collectAndList` (a list of
  required slots) is now distinct from `collectSlot` (one slot, which collapses an
  array of alternatives into a synthetic `#anyof:...` pseudo-tag the solver already
  knows how to satisfy). **This fix is copied to the profile but needs a `/reload`
  to take effect** — check the log for `synthetic OR-groups` in the tag count to
  confirm it landed, then rebuild.
