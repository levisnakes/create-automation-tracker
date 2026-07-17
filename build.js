// Turns the KubeJS recipe dump into docs/data.js.
// Usage: node build.js
//
// Writes a plain `window.AUTOMATION_DATA = {...}` assignment rather than JSON so
// the site works when opened straight off disk (file:// blocks fetch).

const fs = require('fs')
const path = require('path')
const { farmed: FARMED, mined: MINED } = require('./seeds')
const SEEDS = { ...FARMED, ...MINED }

// Generic machines. These are fully automatable — a Mechanical Crafter does any
// crafting-table recipe — they're just the least *informative* answer to "what do I
// build for this?", since they'll make almost anything. An item that also has a
// specific machine gets filed under that one instead, and the "specific machines
// only" filter matches items that have nothing but these.
//
// Stonecutter isn't here: stonecutting recipes map to the Mechanical Saw, which is a
// real, specific build.
const GENERIC_MACHINES = new Set(['Mechanical Crafter'])

// Variant prefixes to fold into one row. Deliberately ONLY colours and wood types:
// those are cosmetic, and every variant automates the same way, so collapsing them
// is safe. Material prefixes (copper/brass/andesite/stone/...) are intentionally NOT
// here — the material *is* the recipe chain, so an "Ingot" row folding brass and zinc
// together, or a "Casing" row mixing an auto andesite casing with a mined brass one,
// would hide exactly the distinction this tool exists to show. Verified: folding
// materials created 37 rows that mixed automatable and manual variants.
// Longest first — "light_blue" must beat "light".
const VARIANTS = [
  'light_blue', 'light_gray', 'dark_oak',
  'stripped_oak', 'stripped_spruce', 'stripped_birch', 'stripped_jungle',
  'stripped_acacia', 'stripped_dark_oak', 'stripped_mangrove', 'stripped_cherry',
  'stripped_crimson', 'stripped_warped', 'stripped_bamboo',
  'white', 'orange', 'magenta', 'yellow', 'lime', 'pink', 'gray', 'cyan',
  'purple', 'blue', 'brown', 'green', 'red', 'black',
  'oak', 'spruce', 'birch', 'jungle', 'acacia', 'mangrove', 'cherry', 'bamboo',
  'crimson', 'warped'
].sort((a, b) => b.length - a.length)

// "minecraft:oak_stairs" -> family "minecraft:stairs", variant "oak".
// Keeps the mod in the key so two mods' "gears" never merge.
function familyOf(id) {
  const [mod, rawName] = id.includes(':') ? id.split(':') : ['minecraft', id]
  const name = rawName.split('/').pop()

  for (const v of VARIANTS) {
    if (!name.startsWith(v + '_')) continue
    const rest = name.slice(v.length + 1)
    // Don't fold away the whole name ("oak_log" -> "log" is fine, "oak" isn't).
    if (rest) return { family: mod + ':' + rest, variant: v }
  }
  return { family: id, variant: null }
}

const DUMP = process.env.DUMP_PATH || path.join(
  process.env.APPDATA || '',
  'ModrinthApp', 'profiles', 'Aero SMP', 'kubejs', 'exported', 'automation_dump.json'
)
// GitHub Pages serves from /docs, hence the folder name.
const OUT = path.join(__dirname, 'docs', 'data.js')

// Recipe type -> the machine you'd build to automate it.
const MACHINES = {
  // Anything a crafting table can make, a Mechanical Crafter can automate — so the
  // machine you'd build for these is a crafter, not "crafting".
  'minecraft:crafting_shaped': 'Mechanical Crafter',
  'minecraft:crafting_shapeless': 'Mechanical Crafter',
  'minecraft:smelting': 'Furnace',
  'minecraft:blasting': 'Blast Furnace',
  'minecraft:smoking': 'Smoker',
  'minecraft:campfire_cooking': 'Campfire',
  // The Mechanical Saw runs vanilla stonecutting recipes, so it's the machine you'd
  // build for these — same reasoning as crafting -> Mechanical Crafter. Merges with
  // create:cutting below.
  'minecraft:stonecutting': 'Mechanical Saw',
  'minecraft:smithing_transform': 'Smithing',
  'minecraft:smithing_trim': 'Smithing',
  'create:mixing': 'Mixer',
  'create:compacting': 'Compacting',
  'create:pressing': 'Mechanical Press',
  'create:cutting': 'Mechanical Saw',
  'create:milling': 'Millstone',
  'create:crushing': 'Crushing Wheels',
  'create:splashing': 'Bulk Washing',
  'create:haunting': 'Bulk Haunting',
  'create:smoking': 'Bulk Smoking',
  'create:blasting': 'Bulk Blasting',
  'create:filling': 'Spout',
  'create:emptying': 'Item Drain',
  'create:deploying': 'Deployer',
  'create:item_application': 'Item Application',
  // A distinct recipe type: these *only* work in a crafter multiblock, they can't
  // be hand-crafted at all. Named apart from plain crafter-able recipes.
  'create:mechanical_crafting': 'Mechanical Crafter (multiblock only)',
  'create:sequenced_assembly': 'Sequenced Assembly',
  'create:sandpaper_polishing': 'Sandpaper Polishing',
  'create:mystery_conversion': 'Mystery Conversion',
  'create:crafting_shaped': 'Mechanical Crafter',
  'create:crafting_shapeless': 'Mechanical Crafter',
  'createbigcannons:casting': 'Cannon Casting',
  'createbigcannons:drill_boring': 'Cannon Boring',
  'createbigcannons:melting': 'Melting',
  'sliceanddice:cutting_board': 'Cutting Board',
  'farmersdelight:cooking': 'Cooking Pot',
  'farmersdelight:cutting': 'Cutting Board'
}

// Mods worth tracking, i.e. the ones with an automation angle. Unticking
// "Create & addons only" on the site shows everything regardless.
// Note: the Aeronautics bundle registers under aeronautics/offroad/simulated,
// not `sable` — `sable` is the ship physics layer and has no items of its own.
const TRACKED_MODS = new Set([
  'create', 'aeronautics', 'offroad', 'simulated', 'createbigcannons',
  'numismatics', 'create_radar', 'copycats', 'sliceanddice',
  'farmersdelight', 'moredelight', 'ends_delight', 'oceansdelight',
  'mynethersdelight', 'minecraft'
])

function prettify(id) {
  const name = id.includes(':') ? id.split(':')[1] : id
  return name.split('/').pop().split('_')
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')
}

function machineFor(type) {
  return MACHINES[type] || prettify(type)
}

// The machine an item is filed under. Prefer a specific machine over a generic one,
// so Andesite Alloy files under Mixer rather than Mechanical Crafter.
function primaryMachine(machines) {
  return machines.find(m => !GENERIC_MACHINES.has(m)) || machines[0]
}

// A sequenced assembly's `results` is a weighted pool, not a list of products:
// the high-chance entry is what you actually get, and the rest are failure
// byproducts (precision mechanism can spit out a clock or an iron ingot). Only the
// top entry is a real way to make something.
function realOutputs(recipe) {
  const outs = recipe.outputs || []
  if (recipe.type !== 'create:sequenced_assembly' || outs.length < 2) return outs

  const weight = o => (typeof o.chance === 'number' ? o.chance : 1)
  const best = Math.max(...outs.map(weight))
  return outs.filter(o => weight(o) === best)
}

// Works out what's automatable by fixpoint: start from the seed resources, then
// repeatedly mark any item that some recipe can make from already-automatable
// inputs. Stops when a pass adds nothing new.
//
// Cycles fall out correctly for free: diamond only comes from a diamond block,
// which only comes from diamonds, so neither is ever reached from a seed.
function solve(recipes, tags, seeds) {
  const auto = new Set(Object.keys(seeds))

  // A tag is satisfied if ANY item in it is automatable.
  const tagOk = tag => (tags[tag] || []).some(id => auto.has(id))
  const inputOk = i => (i.id.startsWith('#') ? tagOk(i.id) : auto.has(i.id))

  let pass = 0
  for (;;) {
    let added = 0
    pass++

    for (const r of recipes) {
      if (!(r.inputs || []).every(inputOk)) continue
      for (const o of realOutputs(r)) {
        if (o.fluid || o.id.startsWith('#')) continue
        if (!auto.has(o.id)) {
          auto.add(o.id)
          added++
        }
      }
    }

    if (!added) break
  }

  return auto
}

function main() {
  if (!fs.existsSync(DUMP)) {
    console.error(`No dump at:\n  ${DUMP}\n\nRun /reload in-game first (see README).`)
    process.exit(1)
  }

  const dump = JSON.parse(fs.readFileSync(DUMP, 'utf8'))
  const tags = dump.tags || {}

  // Solve twice. Anything reachable only when the mined seeds are included is, by
  // definition, mining-dependent — so the badge is derived, never hand-maintained.
  const autoFarmed = solve(dump.recipes, tags, FARMED)
  const auto = solve(dump.recipes, tags, SEEDS)
  console.log(`Automatable: ${autoFarmed.size} hands-off, ${auto.size} once mined ` +
    `input(s) are supplied (+${auto.size - autoFarmed.size}).`)

  // Work out WHICH mined resource each item actually needs, by re-solving with that
  // one seed held back. Anything that drops out depended on it. Without this the
  // tooltip can only name the whole mined set, which is wrong for any item that
  // needs just one of them.
  const blame = new Map()
  for (const id of Object.keys(MINED)) {
    const without = { ...SEEDS }
    delete without[id]
    const reachable = solve(dump.recipes, tags, without)
    const name = prettify(id).toLowerCase()
    for (const item of auto) {
      if (!reachable.has(item)) {
        if (!blame.has(item)) blame.set(item, [])
        blame.get(item).push(name)
      }
    }
  }

  // One entry per craftable item, listing every way to make it.
  const items = new Map()

  for (const recipe of dump.recipes) {
    const machine = machineFor(recipe.type)

    for (const out of realOutputs(recipe)) {
      // Tags can't be an output in practice, and fluids aren't a checklist item.
      if (out.fluid || out.id.startsWith('#')) continue

      const mod = out.id.split(':')[0]
      if (!items.has(out.id)) {
        items.set(out.id, {
          id: out.id,
          name: prettify(out.id),
          mod: mod,
          tracked: TRACKED_MODS.has(mod),
          machines: new Set(),
          recipes: []
        })
      }
      const item = items.get(out.id)
      item.machines.add(machine)
      item.recipes.push({
        machine: machine,
        type: recipe.type,
        inputs: (recipe.inputs || []).map(i => i.id).filter((v, i, a) => a.indexOf(v) === i)
      })
    }
  }

  const list = [...items.values()]
    .map(i => {
      const machines = [...i.machines].sort()
      const fam = familyOf(i.id)
      return {
        ...i,
        machines: machines,
        primary: primaryMachine(machines),
        // Has no machine beyond a crafter/stonecutter. Still fully automatable —
        // this only drives an optional "focus on specific machines" filter.
        generic: machines.every(m => GENERIC_MACHINES.has(m)),
        auto: auto.has(i.id) || SEEDS[i.id] !== undefined,
        // Automatable, but only because something in its chain gets mined.
        needsMining: (auto.has(i.id) || SEEDS[i.id] !== undefined) &&
                     !(autoFarmed.has(i.id) || FARMED[i.id] !== undefined),
        // Which mined resource(s) it actually depends on. Empty when an item has
        // alternative routes through different mined seeds, so no single one is
        // load-bearing on its own.
        minedVia: blame.get(i.id) || [],
        seed: SEEDS[i.id] || null,
        family: fam.family,
        variant: fam.variant
      }
    })
    .sort((a, b) => a.id.localeCompare(b.id))

  // Share links encode progress by item index, so they're only valid against the
  // exact item list that produced them. This fingerprint lets the site detect a
  // link made before the pack changed instead of applying it to the wrong items.
  let h = 0
  for (const i of list) {
    for (let c = 0; c < i.id.length; c++) h = (Math.imul(h, 31) + i.id.charCodeAt(c)) | 0
  }
  const fingerprint = list.length.toString(36) + '-' + (h >>> 0).toString(36)

  const data = {
    generated: dump.generated,
    sourceRecipeCount: dump.recipeCount,
    fingerprint: fingerprint,
    // Exported so the site doesn't hardcode these names in a second place.
    genericMachines: [...GENERIC_MACHINES],
    // Plain names of the mined seeds, for tooltip wording.
    minedSeeds: Object.keys(MINED).map(id => prettify(id).toLowerCase()),
    items: list
  }

  fs.mkdirSync(path.dirname(OUT), { recursive: true })
  fs.writeFileSync(OUT, `window.AUTOMATION_DATA = ${JSON.stringify(data)}\n`)

  const mods = [...new Set(list.map(i => i.mod))].sort()
  const shown = list.filter(i => i.tracked && i.auto)
  const rows = new Set(shown.map(i => i.family))
  console.log(`Read ${dump.recipeCount} recipes and ${Object.keys(tags).length} tags.`)
  console.log(`Wrote ${list.length} items across ${mods.length} mods to docs/data.js`)
  console.log(`  automatable: ${list.filter(i => i.auto).length}` +
    ` (of which ${list.filter(i => i.needsMining).length} need mined input)`)
  console.log(`  manual (no automatable recipe): ${list.filter(i => !i.auto).length}`)
  console.log(`  crafter/stonecutter only: ${list.filter(i => i.generic).length}`)
  console.log(`Default view: ${shown.length} items folded into ${rows.size} rows.`)
  console.log(`Fingerprint: ${fingerprint} (share links are tied to this)`)
}

main()

