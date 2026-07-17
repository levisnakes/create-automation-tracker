// Traces a real, working derivation path from seeds to a target item — the
// actual recipe chain you'd build, not just "yes/no automatable".
//
//   node path.js create:brass_ingot
//   node path.js minecraft:quartz
//
// Answers questions like "how does X actually get made" and "is Y really
// necessary, or is there another route" — the second one matters: several
// seeds in seeds.js turned out to be redundant (quartz twice over, sugar,
// glass_bottle) because an indirect path existed that nobody had traced by
// hand. Run this before adding a seed "because it looks right" — check
// whether a path already exists without it.
//
// Kept out of the site build on purpose, like why.js — a debugging tool, not
// part of docs/data.js generation.

const fs = require('fs')
const path = require('path')
const { farmed: FARMED, mined: MINED } = require('./seeds')
const SEEDS = { ...FARMED, ...MINED }

const DUMP = process.env.DUMP_PATH || path.join(
  process.env.APPDATA || '',
  'ModrinthApp', 'profiles', 'Aero SMP', 'kubejs', 'exported', 'automation_dump.json'
)

const target = process.argv[2]
if (!target) {
  console.error('usage: node path.js <item id>   e.g. node path.js create:brass_ingot')
  process.exit(1)
}

const dump = JSON.parse(fs.readFileSync(DUMP, 'utf8'))
const tags = dump.tags || {}

// Same rules as build.js/why.js, or this tool's answer wouldn't match the site.
function realOutputs(r) {
  const outs = r.outputs || []
  if (r.type !== 'create:sequenced_assembly' || outs.length < 2) return outs
  const weight = o => (typeof o.chance === 'number' ? o.chance : 1)
  const best = Math.max(...outs.map(weight))
  return outs.filter(o => weight(o) === best)
}

const yieldOf = o => (o.chance != null ? o.chance / 100 : 1) * (o.count || 1)

// Fixed-point solve that ALSO records, for every id, the pass number at which
// it first became reachable (seeds = pass 0). This is the key to making the
// trace both fast and provably acyclic: a recipe can only have been what
// produced `id` at pass D if every one of its inputs already existed at some
// STRICTLY earlier pass. Building the explanation by only ever following
// strictly-decreasing depth means recursion can't cycle, full stop — no
// ancestor-tracking or cache-invalidation needed, which matters a lot here:
// this pack's granite/quartz/diorite/stone-type tags are so densely
// interconnected that an ancestor-tracking backtracker (an earlier version of
// this tool) blew up exponentially trying to re-derive the same handful of
// items under every slightly different ancestor combination. Depth ordering
// sidesteps the whole problem structurally instead of detecting it after the
// fact.
function solveWithDepth(seeds) {
  const depth = new Map()
  for (const id of Object.keys(seeds)) depth.set(id, 0)

  const tagDepth = (tagId) => {
    let best = Infinity
    for (const m of (tags[tagId] || [])) if (depth.has(m)) best = Math.min(best, depth.get(m))
    return best
  }
  const inputDepth = (inp) => (inp.id.startsWith('#') ? tagDepth(inp.id) : (depth.has(inp.id) ? depth.get(inp.id) : Infinity))

  let pass = 0
  for (;;) {
    pass++
    let added = 0
    for (const r of dump.recipes) {
      let maxD = -1
      let ok = true
      for (const inp of (r.inputs || [])) {
        const d = inputDepth(inp)
        if (d === Infinity) { ok = false; break }
        if (d > maxD) maxD = d
      }
      if (!ok) continue
      for (const o of realOutputs(r)) {
        if (o.fluid || o.id.startsWith('#')) continue
        if (!depth.has(o.id)) { depth.set(o.id, maxD + 1); added++ }
      }
    }
    if (!added) break
  }
  return depth
}

const depth = solveWithDepth(SEEDS)

if (!depth.has(target)) {
  console.log(`\n=== automation path for ${target} ===\n`)
  console.log(`${target} is not automatable. Run: node why.js ${target}`)
  process.exit(0)
}

// Every recipe that makes this id as a real (non-fluid) output, cheapest
// dependency-depth first, best yield as the tiebreak.
const makersCache = new Map()
function makersOf(id) {
  if (makersCache.has(id)) return makersCache.get(id)
  const rs = []
  for (const r of dump.recipes) {
    const o = realOutputs(r).find(x => x.id === id && !x.fluid)
    if (o) rs.push({ recipe: r, out: o })
  }
  makersCache.set(id, rs)
  return rs
}

// Picks, for a tag input, the lowest-depth automatable member (ties broken by
// preferring an actual seed, since that ends the branch immediately).
function bestTagMember(tagId, belowDepth) {
  const members = (tags[tagId] || []).filter(m => depth.has(m) && depth.get(m) < belowDepth)
  members.sort((a, b) => {
    const da = depth.get(a), db = depth.get(b)
    if (da !== db) return da - db
    return (SEEDS[a] !== undefined ? 0 : 1) - (SEEDS[b] !== undefined ? 0 : 1)
  })
  return members
}

const touchedMined = new Set()
const resultCache = new Map() // id -> rel lines (indent-relative) — safe, unconditional: no cycles possible.

// Builds the (indent-relative) derivation lines for `id`, which must already
// be known-reachable at `depth.get(id)`. Only ever recurses into inputs whose
// depth is strictly less than `id`'s own depth, which is what the fixed-point
// pass structure guarantees exists for at least one real recipe.
function build(id) {
  if (resultCache.has(id)) return resultCache.get(id)

  if (SEEDS[id] !== undefined) {
    if (MINED[id] !== undefined) touchedMined.add(id)
    const kind = FARMED[id] !== undefined ? 'FARMED SEED' : 'MINED SEED'
    const rel = [{ depth: 0, text: `${id}  — [${kind}: ${SEEDS[id]}]` }]
    resultCache.set(id, rel)
    return rel
  }

  const myDepth = depth.get(id)
  const candidates = makersOf(id).filter(c =>
    (c.recipe.inputs || []).every(inp => inp.id.startsWith('#')
      ? bestTagMember(inp.id, myDepth).length > 0
      : depth.has(inp.id) && depth.get(inp.id) < myDepth))
  candidates.sort((a, b) => yieldOf(b.out) - yieldOf(a.out))

  if (!candidates.length) {
    // Shouldn't happen — depth.has(id) with no valid strictly-earlier recipe
    // would mean solveWithDepth's own bookkeeping disagrees with itself.
    const rel = [{ depth: 0, text: `${id}  — (internal error: reachable but no depth-valid recipe found — treat as a bug)` }]
    resultCache.set(id, rel)
    return rel
  }

  const { recipe: r, out } = candidates[0]
  // Sequenced assembly's `chance` is a pool WEIGHT (values like 120, 8, 5, 2 —
  // see realOutputs above), not a 0-100 probability, so "chance=120%" would be
  // actively misleading. Everything else genuinely is a percentage.
  const rate = r.type === 'create:sequenced_assembly'
    ? `weight=${out.chance}/pool`
    : `chance=${out.chance != null ? out.chance + '%' : '100%'}`
  const alt = candidates.length > 1
    ? `  (${candidates.length - 1} other recipe(s) also work, worse yield)`
    : ''
  const rel = [{ depth: 0, text: `${id}  <-  [${r.type}] ${rate} x${out.count || 1}${alt}` }]

  for (const inp of (r.inputs || [])) {
    if (inp.id.startsWith('#')) {
      const cands = bestTagMember(inp.id, myDepth)
      const pick = cands[0]
      const note = cands.length > 1 ? `  (any of ${cands.length}: ${cands.join(', ')})` : ''
      rel.push({ depth: 1, text: `${inp.id} (tag)${note}` })
      for (const l of build(pick)) rel.push({ depth: l.depth + 2, text: l.text })
    } else {
      for (const l of build(inp.id)) rel.push({ depth: l.depth + 1, text: l.text })
    }
  }

  resultCache.set(id, rel)
  return rel
}

// The first time an id's own construction line appears, print it in full;
// later occurrences (the same intermediate needed by two different branches
// — very common: half the tree might touch iron) collapse to a one-line
// reference so the output stays readable.
function render(rel) {
  const out = []
  const printed = new Set()
  let skipUntilDepth = null

  for (const line of rel) {
    if (skipUntilDepth !== null) {
      if (line.depth > skipUntilDepth) continue
      skipUntilDepth = null
    }

    const m = /^([^\s]+)\s+(<-|—)/.exec(line.text)
    const id = m ? m[1] : null

    if (id && printed.has(id)) {
      out.push('  '.repeat(line.depth) + id + '  — (already shown above)')
      skipUntilDepth = line.depth
      continue
    }
    if (id) printed.add(id)

    out.push('  '.repeat(line.depth) + line.text)
  }
  return out
}

console.log(`\n=== automation path for ${target} ===\n`)
console.log(render(build(target)).join('\n'))

console.log('')
console.log(touchedMined.size
  ? `Needs mining: ${[...touchedMined].map(id => `${id} (${MINED[id]})`).join(', ')}`
  : 'Fully hands-off — no mined input anywhere in this path.')
