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
      if (id && id.charAt(0) === '#') wanted[id] = true
    }
  }

  names = Object.keys(wanted)
  for (i = 0; i < names.length; i++) {
    items = tagItems(names[i])
    if (items !== null) tags[names[i]] = items
  }

  console.info('[automation_dump] resolved ' + Object.keys(tags).length + '/' +
    names.length + ' tags')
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
  collectStacks(json.transitional_item, found)
  collectStacks(json.transitionalItem, found)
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
function outputsOf(json) {
  var out = []
  collectStacks(json.result, out)
  collectStacks(json.results, out)
  collectStacks(json.output, out)
  collectStacks(json.outputs, out)
  return out
}

function inputsOf(json) {
  var all = []
  var out = []
  var skip
  var i

  collectStacks(json.ingredients, all)
  collectStacks(json.ingredient, all)
  collectStacks(json.key, all)
  collectStacks(json.input, all)
  collectStacks(json.inputs, all)
  // Sequenced assembly keeps its real ingredients inside the per-step sequence.
  collectStacks(json.sequence, all)

  skip = transitionalIds(json)
  for (i = 0; i < all.length; i++) {
    if (!skip[all[i].id]) out.push(all[i])
  }
  return out
}

// Values may be a plain id string, {id,count}, {item:{id}}, or a list of those.
function collectStacks(node, out) {
  var i
  var keys
  var id

  if (node === undefined || node === null) return

  if (typeof node === 'string') {
    // Bare id, or a tag reference like "#c:ingots/iron".
    out.push({ id: node, fluid: false })
    return
  }

  if (Array.isArray(node)) {
    for (i = 0; i < node.length; i++) collectStacks(node[i], out)
    return
  }

  if (typeof node !== 'object') return

  // Tags arrive as {"tag":"c:ingots/iron"} with no leading '#'. Mark them, or
  // they're indistinguishable from a real item id (e.g. the minecraft:planks tag).
  if (typeof node.tag === 'string') {
    out.push({
      id: '#' + node.tag,
      tag: true,
      fluid: node.amount !== undefined
    })
    return
  }

  // Fluids carry `amount`; items carry `count` (or nothing).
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

  // Nested shapes: {item:{id:...}}, {value:[...]}, shaped-crafting `key` maps.
  keys = Object.keys(node)
  for (i = 0; i < keys.length; i++) {
    if (keys[i] === 'type') continue
    collectStacks(node[keys[i]], out)
  }
}
