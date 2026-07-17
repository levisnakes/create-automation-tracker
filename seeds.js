// The roots of the automation graph. Everything else is derived: an item counts as
// automatable only if some recipe makes it from inputs that are themselves
// automatable.
//
// Two groups, and the split is what drives the "needs mining" badge:
//
//   farmed — genuinely hands-off. Cobble gens, tree farms, crop farms, mob farms.
//   mined  — you dig it up and feed it in. The machine downstream is still fully
//            automated, but the supply isn't, so anything that depends on one of
//            these gets flagged.
//
// The site works out which items need mining by solving twice: once from `farmed`
// alone, once from both. Anything only reachable with `mined` is flagged. So moving
// an entry between the two groups is all it takes — nothing else to maintain.
//
// Deliberately in NEITHER group (verified against the recipe dump — nothing produces
// them from automatable inputs, so they correctly show as manual):
//   diamond, emerald, ancient_debris/netherite, mob-loot-only gear.
// Note cobblestone alone unlocks gravel -> sand -> clay via milling/crushing.

// Hands-off sources: no human in the loop.
const farmed = {
  // --- Generators: cobble/basalt/obsidian/calcite farms ----------------------
  'minecraft:cobblestone': 'Cobblestone generator',
  'minecraft:basalt': 'Basalt generator',
  'minecraft:obsidian': 'Obsidian generator (lava + water)',
  // No recipe makes this in-pack at all (world-gen only, geodes/dripstone caves) —
  // same situation as the blaze burner, an interaction outside the recipe system.
  // Confirmed hands-off: a levitation + lava rig generates it directly.
  'minecraft:calcite': 'Levitation + lava generator',

  // --- Fluids ---------------------------------------------------------------
  'minecraft:water': 'Infinite water source',
  'minecraft:lava': 'Pumped from a lava lake / nether',
  'minecraft:milk': 'Deployer milking cows',

  // --- Tree farms -----------------------------------------------------------
  'minecraft:oak_log': 'Tree farm',
  'minecraft:spruce_log': 'Tree farm',
  'minecraft:birch_log': 'Tree farm',
  'minecraft:jungle_log': 'Tree farm',
  'minecraft:acacia_log': 'Tree farm',
  'minecraft:dark_oak_log': 'Tree farm',
  'minecraft:mangrove_log': 'Tree farm',
  'minecraft:cherry_log': 'Tree farm',
  'minecraft:crimson_stem': 'Nether fungus farm',
  'minecraft:warped_stem': 'Nether fungus farm',
  'minecraft:oak_sapling': 'Tree farm',
  'minecraft:spruce_sapling': 'Tree farm',
  'minecraft:birch_sapling': 'Tree farm',
  'minecraft:jungle_sapling': 'Tree farm',
  'minecraft:acacia_sapling': 'Tree farm',
  'minecraft:dark_oak_sapling': 'Tree farm',
  'minecraft:cherry_sapling': 'Tree farm',

  // --- Crop farms -----------------------------------------------------------
  'minecraft:wheat': 'Crop farm',
  'minecraft:wheat_seeds': 'Crop farm',
  'minecraft:carrot': 'Crop farm',
  'minecraft:potato': 'Crop farm',
  'minecraft:beetroot': 'Crop farm',
  'minecraft:beetroot_seeds': 'Crop farm',
  'minecraft:melon_slice': 'Melon farm',
  'minecraft:melon': 'Melon farm',
  'minecraft:pumpkin': 'Pumpkin farm',
  'minecraft:sugar_cane': 'Sugar cane farm',
  'minecraft:bamboo': 'Bamboo farm',
  'minecraft:cactus': 'Cactus farm',
  'minecraft:kelp': 'Kelp farm',
  'minecraft:cocoa_beans': 'Cocoa farm',
  'minecraft:sweet_berries': 'Berry farm',
  'minecraft:glow_berries': 'Berry farm',
  'minecraft:brown_mushroom': 'Mushroom farm',
  'minecraft:red_mushroom': 'Mushroom farm',
  'minecraft:nether_wart': 'Nether wart farm',
  'minecraft:chorus_fruit': 'Chorus farm',
  'minecraft:sea_pickle': 'Sea pickle farm',

  // --- Flower farms (bonemeal on grass) — the dye chain depends on these -----
  'minecraft:dandelion': 'Flower farm',
  'minecraft:poppy': 'Flower farm',
  'minecraft:blue_orchid': 'Flower farm',
  'minecraft:allium': 'Flower farm',
  'minecraft:azure_bluet': 'Flower farm',
  'minecraft:oxeye_daisy': 'Flower farm',
  'minecraft:cornflower': 'Flower farm',
  'minecraft:lily_of_the_valley': 'Flower farm',
  'minecraft:orange_tulip': 'Flower farm',
  'minecraft:pink_tulip': 'Flower farm',
  'minecraft:red_tulip': 'Flower farm',
  'minecraft:white_tulip': 'Flower farm',

  // --- Animal farms ---------------------------------------------------------
  'minecraft:egg': 'Chicken farm',
  'minecraft:feather': 'Chicken farm',
  'minecraft:chicken': 'Chicken farm',
  'minecraft:beef': 'Cow farm',
  'minecraft:porkchop': 'Pig farm',
  'minecraft:mutton': 'Sheep farm',
  'minecraft:rabbit': 'Rabbit farm',
  'minecraft:rabbit_hide': 'Rabbit farm',
  'minecraft:leather': 'Cow farm',
  'minecraft:white_wool': 'Sheep farm (deployer shears)',
  'minecraft:honeycomb': 'Bee farm',
  'minecraft:honey_bottle': 'Bee farm',
  'minecraft:ink_sac': 'Squid farm',

  // --- Mob farms: RULED OUT ---------------------------------------------------
  // No hostile-mob grinder/spawner setups available. This isn't "off for now",
  // it's a standing constraint like the blaze spawner — removed entirely rather
  // than left commented, so a future pass doesn't accidentally revive one before
  // an actual farm exists. Passive animal BREEDING pens are a different thing
  // (no grinder/spawner needed) and stay in the Animal farms section above.
  //
  // Removed: skeleton farm (bone, arrow), spider farm (string, spider_eye),
  // creeper farm (gunpowder), zombie farm (rotten_flesh), slime farm (slime_ball),
  // enderman farm (ender_pearl), blaze farm (blaze_rod — same constraint as the
  // blaze burner below), ghast farm (ghast_tear), phantom farm
  // (phantom_membrane), guardian farm (prismarine_shard, prismarine_crystals),
  // witch farm (redstone, glowstone_dust, sugar, glass_bottle), drowned farm
  // (copper_ingot — moved to `mined` below, since ore mining is still on the
  // table even though the farm isn't).
  //
  // Ripple effect worth knowing about: prismarine_crystals was the only farmed
  // route to quartz, which the granite -> red_sand -> gold_nugget chain runs
  // through. With guardian farm gone, quartz falls back to the piglin-bartering
  // seed further down — bartering isn't a grinder, so it's still in scope.
  //
  // Not a mob farm — stays: snow golem "farm" (snowball) is just placing snow
  // blocks under a golem, no spawner/grinder involved. Budding amethyst
  // (amethyst_shard) is geological, not mob-derived at all.
  'minecraft:snowball': 'Snow golem farm',
  'minecraft:amethyst_shard': 'Budding amethyst farm',

  // Every recipe for these is an ore-crushing byproduct, so the solver can't reach
  // them from a cobble gen — but an XP farm produces them directly, no crafting.
  'create:experience_nugget': 'XP farm',

  // NOT seeded: create:blaze_burner. You get one by using an empty burner ON a
  // blaze — an interaction, not a recipe, so the solver can never derive it
  // regardless. A deployer could do this in a blaze farm, but there's no blaze
  // spawner available in this pack/world, so it's off the table. Leave this
  // commented until a blaze spawner turns up. Gates the Cannon Welder, which
  // stays MANUAL as a result — its brass/zinc dependency alone isn't the blocker.
  // 'create:blaze_burner': 'Deployer capturing blazes at a blaze spawner',

  // --- Metals ---------------------------------------------------------------
  // Iron and gold are deliberately NOT seeded: the solver derives them from the
  // cobble gen, and it's been verified that removing them changes nothing.
  //   iron: cobble -(mill)-> gravel -(wash)-> iron nugget
  //   gold: cobble -> gravel -> sand -(wash)-> clay -> terracotta -(mill)->
  //         red sand -(wash)-> gold nugget
  // Copper had no OTHER farmed path — only ore or veridium, both mined — so with
  // the drowned farm ruled out above, it moved to `mined` below instead of
  // dropping to manual. Ore mining is still on the table; grinding drowned isn't.

  // --- Piglin bartering: NOT NEEDED ------------------------------------------
  // There are no bartering seeds. This section is a gravestone so nobody re-adds
  // one by reflex. The saga: soul_sand was seeded here as "the only farmed source
  // of soul sand", and quartz hung off it (soul_sand -> quartz via splashing).
  // But soul_sand itself IS derivable from a cobble gen:
  //   cobble -(mill)-> gravel -(crush)-> sand -(bulk haunt)-> soul_sand   [all 100%]
  // so it never needed a seed. Verified by removing it: automatable count
  // unchanged (1491), and soul_sand / quartz / gold_nugget all stay reachable.
  //
  // Consequence worth noting: the whole gold + quartz + rose-quartz + precision
  // -mechanism chain is now fully cobble-gen-derived, with zero dependence on
  // piglin bartering or any nether trip. Run `node path.js minecraft:quartz` to
  // see it. If something here ever looks like it needs a bartering seed again,
  // trace it with path.js FIRST — this has been a false alarm three times now
  // (quartz twice, soul_sand once).
}

// Dug up and fed in by hand. The machines downstream are still fully automated —
// only the supply isn't — so these don't count as manual, they get flagged instead.
//
// Zinc is the pack's one hard bottleneck: nothing renewable makes it, only zinc ore
// and asurine. It gates brass, brass gates brass casings, and casings gate a large
// slice of Create. Mining it with a drill is the call here, so brass is automatable
// but everything downstream carries the "needs mining" badge.
const mined = {
  'create:zinc_ingot': 'Mined with a drill',

  // Not renewable — no generator makes it, you haul it out of the nether. Blocks
  // the empty blaze burner, the blaze cake chain, and Big Cannons' whole bronze line.
  'minecraft:netherrack': 'Mined in the nether',

  // Was 'Drowned farm' in `farmed` — moved here once hostile-mob grinders were
  // ruled out. Ore/veridium mining is still fine, so copper stays automatable,
  // just flagged like zinc and netherrack rather than dropping to manual.
  'minecraft:copper_ingot': 'Mined (ore or veridium)',

  // Was 'Witch farm' in `farmed`. Unlike sugar/glass_bottle (which turned out to
  // have other farmed routes and are unaffected), redstone genuinely has no
  // farm-only path in this pack — every recipe bottoms out at redstone ore or
  // deepslate redstone ore. Without a witch farm, mining is the only way in, so
  // it moves here rather than collapsing to manual — which would otherwise take
  // out redstone contacts/links and a large share of Create automation with it.
  'minecraft:redstone': 'Mined (redstone/deepslate redstone ore)'
}

module.exports = { farmed, mined }
