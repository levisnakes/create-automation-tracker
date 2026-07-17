// Dumps every loaded recipe to kubejs/exported/automation_dump.json on /reload.
// Read by create-automation-tracker/build.js to generate the website data.
//
// NOTE: this pack's Rhino (rhino-2101.2.7) throws "redeclaration of var" when a
// const/let is declared inside a loop body. Everything here uses `var` declared
// once per function. Don't "modernise" this file.

ServerEvents.recipes(event => {
  var recipes = []
  var failed = 0
  var firstError = null

  event.forEachRecipe({}, r => {
    try {
      recipes.push(extract(r))
    } catch (e) {
      failed++
      if (firstError === null) {
        firstError = String(r) + ' -> ' + e
        console.error('[automation_dump] first failure: ' + firstError)
      }
    }
  })

  var tags = resolveTags(recipes)

  // Confirms the alternatives-vs-required fix (see collectSlot below) landed
  // correctly. Remove once verified — it's not used by build.js.
  logRawSample('minecraft:hopper')
  logRawSample('minecraft:trapped_chest')

  // JsonIO paths are relative to the profile root, and it won't create missing dirs.
  JsonIO.write('kubejs/exported/automation_dump.json', {
    generated: new Date().toString(),
    recipeCount: recipes.length,
    failed: failed,
    tags: tags,
    recipes: recipes
  })

  console.info('[automation_dump] wrote ' + recipes.length + ' recipes (' + failed +
    ' skipped), ' + Object.keys(tags).length + ' tags')
})

function logRawSample(id) {
  var r = recipeById(id)
  if (!r) { console.info('[automation_dump] sample ' + id + ': not found'); return }
  console.info('[automation_dump] RAW ' + id + ': ' + rawJson(r))
}

function recipeById(id) {
  var found = null
  event.forEachRecipe({}, r => {
    if (found) return
    if (idOf(r) === id) found = r
  })
  return found
}

// Most Create recipes take tag inputs (#c:ingots/iron), so the tracker needs to
// know what's in each tag to work out whether an input is obtainable.
function resolveTags(recipes) {
  var tags = {}
  var wanted = {}
  var i
  var j
  var inputs
  var id
  var names
  var items

  for (i = 0; i < recipes.length; i++) {
    inputs = recipes[i].inputs
    for (j = 0; j < inputs.length; j++) {
      id = inputs[j].id
      // Synthetic OR-groups (see collectSlot) already know their own members —
      // no game API to call, just register them directly.
      if (inputs[j].anyOf) { tags[id] = inputs[j].anyOf; continue }
      if (id && id.charAt(0) === '#') wanted[id] = true
    }
  }

  names = Object.keys(wanted)
  for (i = 0; i < names.length; i++) {
    items = tagItems(names[i])
    if (items !== null) tags[names[i]] = items
  }

  console.info('[automation_dump] resolved ' + Object.keys(tags).length + ' tags total (' +
    names.length + ' real, ' + (Object.keys(tags).length - names.length) + ' synthetic OR-groups)')
  return tags
}

function tagItems(tag) {
  var ing = null
  var ids = null
  var out = []
  var i

  try { ing = Ingredient.of(tag) } catch (e) { return null }
  if (!ing) return null

  try { ids = ing.itemIds } catch (e) { ids = null }
  if (!ids) { try { ids = ing.getItemIds() } catch (e) { ids = null } }
  if (!ids) {
    // Last resort: walk the matching stacks.
    try {
      ids = []
      var stacks = ing.getItemStacks()
      for (i = 0; i < stacks.length; i++) ids.push(stacks[i].getId())
    } catch (e) { return null }
  }

  // May be a Java collection rather than a JS array.
  try {
    ids.forEach(v => out.push(String(v)))
  } catch (e) {
    try {
      for (i = 0; i < ids.length; i++) out.push(String(ids[i]))
    } catch (x) { return null }
  }

  return out.length ? out : null
}

function extract(r) {
  var json = JSON.parse(rawJson(r))
  return {
    id: idOf(r),
    type: String(json.type || ''),
    outputs: outputsOf(json),
    inputs: inputsOf(json)
  }
}

// Sequenced assembly feeds each step its own half-finished item
// (create:incomplete_precision_mechanism). Nothing "produces" those, so leaving
// them in the input list makes the real product look unobtainable.
function transitionalIds(json) {
  var found = []
  var out = {}
  var i

  // Create 6 spells this snake_case; older/other mods may use camelCase.
  collectAndList(json.transitional_item, found)
  collectAndList(json.transitionalItem, found)
  for (i = 0; i < found.length; i++) out[found[i].id] = true
  return out
}

// Accessor names drift between KubeJS versions, so try each in turn.
function rawJson(r) {
  var j = null
  try { j = r.json } catch (e) { j = null }
  if (!j) { try { j = r.getJson() } catch (e) { j = null } }
  if (!j) { try { j = r.originalJson } catch (e) { j = null } }
  if (!j) throw new Error('no json accessor')
  return j.toString()
}

function idOf(r) {
  var v = null
  try { v = r.getOrCreateId() } catch (e) { v = null }
  if (!v) { try { v = r.getId() } catch (e) { v = null } }
  if (!v) { try { v = r.id } catch (e) { v = null } }
  return v ? String(v) : 'unknown'
}

// Create 6 uses `results`; vanilla uses `result`; a few addons use `output(s)`.
// Outputs aren't alternatives (a recipe has one product), so this stays a flat
// AND-flatten — only inputs need the OR-vs-AND distinction below.
function outputsOf(json) {
  var out = []
  collectFlat(json.result, out)
  collectFlat(json.results, out)
  collectFlat(json.output, out)
  collectFlat(json.outputs, out)
  return out
}

function inputsOf(json) {
  var all = []
  var out = []
  var skip
  var i

  collectAndList(json.ingredients, all)
  collectSlot(json.ingredient, all)
  collectAndList(json.key, all)
  collectSlot(json.input, all)
  collectAndList(json.inputs, all)
  collectSequence(json.sequence, all)

  skip = transitionalIds(json)
  for (i = 0; i < all.length; i++) {
    if (!skip[all[i].id]) out.push(all[i])
  }
  return out
}

// A collection of AND-required slots: either an array (each element is one slot)
// or a map (each property is one slot — e.g. shaped recipes' `key`, symbol -> slot).
function collectAndList(node, out) {
  var i
  var keys

  if (node === undefined || node === null) return

  if (Array.isArray(node)) {
    for (i = 0; i < node.length; i++) collectSlot(node[i], out)
    return
  }

  if (typeof node === 'object') {
    keys = Object.keys(node)
    for (i = 0; i < keys.length; i++) {
      if (keys[i] === 'type') continue
      collectSlot(node[keys[i]], out)
    }
    return
  }

  collectSlot(node, out)
}

// ONE required ingredient slot. An array here means alternatives — e.g. a modded
// cross-compat recipe accepting "any wooden OR trapped chest" for one slot — and
// only one of them needs to be satisfiable, not all. This used to be the bug:
// collectStacks flattened every alternative as if it were separately required,
// which made e.g. minecraft:hopper look like it needed BOTH a wooden chest AND a
// trapped chest (a chest that can only be made from itself), wrongly blocking it
// and everything downstream (hopper minecarts, etc).
//
// Collapsed into one synthetic "#anyof:..." pseudo-tag so the existing "any tag
// member automatable" solver logic (tagOk in build.js/why.js) covers it for free —
// no separate OR-handling needed on the solver side.
function collectSlot(node, out) {
  var leaves = []
  var ids = []
  var i

  if (node === undefined || node === null) return

  if (Array.isArray(node)) {
    for (i = 0; i < node.length; i++) collectLeaf(node[i], leaves)
    if (!leaves.length) return
    for (i = 0; i < leaves.length; i++) ids.push(leaves[i].id)
    ids.sort()
    out.push({ id: '#anyof:' + ids.join('|'), tag: true, anyOf: ids, fluid: false })
    return
  }

  collectLeaf(node, out)
}

// A single non-array ingredient value: bare id/tag string, {tag:...}, {id/item/
// fluid:...}, or a nested wrapper like {item:{id:...}}.
function collectLeaf(node, out) {
  var id
  var keys
  var i

  if (node === undefined || node === null) return

  if (typeof node === 'string') {
    out.push({ id: node, fluid: false })
    return
  }

  if (typeof node !== 'object') return

  if (typeof node.tag === 'string') {
    out.push({ id: '#' + node.tag, tag: true, fluid: node.amount !== undefined })
    return
  }

  id = node.id || node.item || node.fluid
  if (typeof id === 'string') {
    out.push({
      id: id,
      count: node.count || 1,
      fluid: node.amount !== undefined,
      chance: node.chance
    })
    return
  }

  keys = Object.keys(node)
  for (i = 0; i < keys.length; i++) {
    if (keys[i] === 'type') continue
    collectLeaf(node[keys[i]], out)
  }
}

// Sequenced assembly's `sequence` is a list of STEP objects (each its own little
// recipe with `ingredients`/`results`), not plain ingredient slots.
function collectSequence(node, out) {
  var i
  if (!Array.isArray(node)) return
  for (i = 0; i < node.length; i++) {
    collectAndList(node[i].ingredients, out)
    collectSlot(node[i].ingredient, out)
  }
}

// Old unconditional flatten, kept only for outputs (see outputsOf above).
function collectFlat(node, out) {
  var i
  var keys
  var id

  if (node === undefined || node === null) return

  if (typeof node === 'string') {
    out.push({ id: node, fluid: false })
    return
  }

  if (Array.isArray(node)) {
    for (i = 0; i < node.length; i++) collectFlat(node[i], out)
    return
  }

  if (typeof node !== 'object') return

  if (typeof node.tag === 'string') {
    out.push({ id: '#' + node.tag, tag: true, fluid: node.amount !== undefined })
    return
  }

  id = node.id || node.item || node.fluid
  if (typeof id === 'string') {
    out.push({
      id: id,
      count: node.count || 1,
      fluid: node.amount !== undefined,
      chance: node.chance
    })
    return
  }

  keys = Object.keys(node)
  for (i = 0; i < keys.length; i++) {
    if (keys[i] === 'type') continue
    collectFlat(node[keys[i]], out)
  }
}
