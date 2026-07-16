// Base resources you can obtain automatically WITHOUT crafting — the roots of the
// automation graph. Everything else is derived: an item counts as automatable only
// if some recipe makes it from inputs that are themselves automatable.
//
// This list is a judgement call, and it's the main dial on this tool. If you think
// an iron golem farm is fair game, iron stays in. If you'd rather only count things
// you can build with Create alone, take it out and rebuild. Nothing else needs to
// change — the solver re-derives everything downstream.
//
// Deliberately NOT seeded (verified against the recipe dump — nothing produces them
// from automatable inputs, so they'll correctly show as manual):
//   diamond, emerald, ancient_debris/netherite, mob-loot-only gear.
// Note cobblestone alone unlocks gravel -> sand -> clay via milling/crushing.

module.exports = {
  // --- Generators: cobble/basalt/obsidian farms -----------------------------
  'minecraft:cobblestone': 'Cobblestone generator',
  'minecraft:basalt': 'Basalt generator',
  'minecraft:obsidian': 'Obsidian generator (lava + water)',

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

  // --- Mob farms ------------------------------------------------------------
  'minecraft:bone': 'Skeleton farm',
  'minecraft:arrow': 'Skeleton farm',
  'minecraft:string': 'Spider farm',
  'minecraft:spider_eye': 'Spider farm',
  'minecraft:gunpowder': 'Creeper farm',
  'minecraft:rotten_flesh': 'Zombie farm',
  'minecraft:slime_ball': 'Slime farm',
  'minecraft:ender_pearl': 'Enderman farm',
  'minecraft:blaze_rod': 'Blaze farm',
  'minecraft:ghast_tear': 'Ghast farm',
  'minecraft:phantom_membrane': 'Phantom farm',
  'minecraft:snowball': 'Snow golem farm',
  'minecraft:prismarine_shard': 'Guardian farm',
  'minecraft:prismarine_crystals': 'Guardian farm',
  'minecraft:amethyst_shard': 'Budding amethyst farm',

  // --- Metals ---------------------------------------------------------------
  // Iron and gold are deliberately NOT seeded: the solver derives them from the
  // cobble gen, and it's been verified that removing them changes nothing.
  //   iron: cobble -(mill)-> gravel -(wash)-> iron nugget
  //   gold: cobble -> gravel -> sand -(wash)-> clay -> terracotta -(mill)->
  //         red sand -(wash)-> gold nugget
  // Copper has no such path — it only comes from ore or veridium, both mined —
  // so it needs a real farm. Remove this and the whole copper tree goes manual.
  'minecraft:copper_ingot': 'Drowned farm',

  // ZINC IS THE PACK'S ONE HARD BOTTLENECK. Nothing renewable makes it: only
  // zinc ore and asurine, both mined. So brass, and everything brass gates, is
  // strictly not automatable end-to-end. Uncomment to declare you're supplying
  // zinc from a stockpile or mining setup — brass and its whole tree flip to
  // automatable.
  // 'create:zinc_ingot': 'Mined / supplied by hand',

  // --- Witch farm drops -----------------------------------------------------
  'minecraft:redstone': 'Witch farm',
  'minecraft:glowstone_dust': 'Witch farm',
  'minecraft:sugar': 'Witch farm',
  'minecraft:glass_bottle': 'Witch farm',

  // --- Piglin bartering (gold is derivable from a cobble gen, so this works) --
  // Bartering isn't a recipe, so these can't be derived. Drop them if you don't
  // want to count it — nether_quartz has no other source, so rose quartz and
  // precision mechanisms would become manual.
  'minecraft:nether_quartz': 'Piglin bartering',
  'minecraft:soul_sand': 'Piglin bartering'
}
