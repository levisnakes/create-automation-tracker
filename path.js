// Traces a real, working derivation path from seeds to a target item — the
// actual recipe chain you'd build, not just "yes/no automatable".
//
//   node path.js create:brass_ingot
//   node path.js minecraft:gold_nugget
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

function solve(seeds) {
  const set = new Set(Object.keys(seeds))
  const ok = i => (i.id.startsWith('#') ? (tags[i.id] || []).some(id => set.has(id)) : set.has(i.id))
  for (;;) {
    let added = 0
    for (const r of dump.recipes) {
      if (!(r.inputs || []).every(ok)) continue
      for (const o of realOutputs(r)) {
        if (o.fluid || o.id.startsWith('#')) continue
        if (!set.has(o.id)) { set.add(o.id); added++ }
      }
    }
    if (!added) break
  }
  return set
}

// Also compute a rough "depth" (fixed-point pass number), used ONLY as a
// heuristic for which tag member or recipe to TRY FIRST — not as a hard
// filter. An earlier version required every input to be STRICTLY shallower
// than the target's own precomputed depth, which seemed like a clean way to
// guarantee no cycles, but it's actually a bias bug: an item's depth is set
// by whatever recipe reaches it FASTEST, not the one with the best yield, so
// a genuinely better (but longer) chain gets excluded outright. Concretely:
// gold_nugget's fastest route is soul_sand splashing (0.02%, depth 1), but
// the actually-better route through granite -> red_sand (0.125% x3, depth 5)
// got silently thrown out because depth 5 isn't < depth 1. Ancestor-tracking
// below is what actually guarantees no cycles; depth here is just ordering.
function solveWithDepth(seeds) {
  const depth = new Map()
  for (const id of Object.keys(seeds)) depth.set(id, 0)
  const tagDepth = t => { let b = Infinity; for (const m of (tags[t] || [])) if (depth.has(m)) b = Math.min(b, depth.get(m)); return b }
  const inputDepth = i => (i.id.startsWith('#') ? tagDepth(i.id) : (depth.has(i.id) ? depth.get(i.id) : Infinity))
  for (;;) {
    let added = 0
    for (const r of dump.recipes) {
      let maxD = -1, ok = true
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

const auto = solve(SEEDS)
const depth = solveWithDepth(SEEDS) // heuristic ordering only, see above

if (!(SEEDS[target] !== undefined || auto.has(target))) {
  console.log(`\n=== automation path for ${target} ===\n`)
  console.log(`${target} is not automatable. Run: node why.js ${target}`)
  process.exit(0)
}

// Every recipe that makes this id as a real (non-fluid) output, best yield first.
const makersCache = new Map()
function makersOf(id) {
  if (makersCache.has(id)) return makersCache.get(id)
  const rs = []
  for (const r of dump.recipes) {
    const o = realOutputs(r).find(x => x.id === id && !x.fluid)
    if (o) rs.push({ recipe: r, out: o })
  }
  rs.sort((a, b) => yieldOf(b.out) - yieldOf(a.out))
  makersCache.set(id, rs)
  return rs
}

// Candidates for a tag, automatable/seed members only, cheapest-looking first
// (a seed ends the branch immediately; otherwise lower heuristic depth first).
const tagCandCache = new Map()
function tagCandidates(tagId) {
  if (tagCandCache.has(tagId)) return tagCandCache.get(tagId)
  const members = (tags[tagId] || []).filter(m => auto.has(m) || SEEDS[m] !== undefined)
  members.sort((a, b) => {
    const sa = SEEDS[a] !== undefined ? 0 : 1, sb = SEEDS[b] !== undefined ? 0 : 1
    if (sa !== sb) return sa - sb
    return (depth.get(a) ?? Infinity) - (depth.get(b) ?? Infinity)
  })
  tagCandCache.set(tagId, members)
  return members
}

const touchedMined = new Set()

// Successful derivations, cached by id and reused UNCONDITIONALLY regardless
// of which ancestor chain first produced them — no overlap re-check. Once a
// derivation for id is found (which required not looping back through
// whatever id's OWN ancestors were at the time), it's a self-contained, valid
// witness; the only new risk from reusing it elsewhere is a rare situation
// where the id doing the reusing turns out to be inside id's own cached
// witness too — for a debugging/estimation tool, that's an acceptable trade
// against the alternative, which is genuinely exponential blowup: an earlier
// version invalidated the cache whenever the current ancestor set overlapped
// the cached subtree's ids, which sounds safer but meant this pack's densely
// interconnected granite/quartz/diorite/stone-type tags got re-explored from
// scratch over and over under every slightly different ancestor combination —
// still running after 15s and millions of calls on create:precision_mechanism.
const resultCache = new Map()

// Ids that failed to find ANY valid candidate, cached the same unconditional
// way as successes, for the same reason: an item like the vanilla quartz
// block fails every time 'minecraft:quartz' happens to be an ancestor (which
// is often, since quartz feeds a lot of this pack's recipe graph), and
// without remembering that failure, every single occurrence re-explores that
// item's full candidate list — including its own tag alternatives — from
// scratch. That repeated re-exploration, not the earlier cache-invalidation
// logic, turned out to be the actual source of the exponential blowup.
const failedIds = new Set()

// rel lines are indent-RELATIVE (0 = this id's own line) so a cached result
// can be spliced in at any actual depth just by adding an offset.
function trace(id, ancestors) {
  if (SEEDS[id] !== undefined) {
    if (MINED[id] !== undefined) touchedMined.add(id)
    const kind = FARMED[id] !== undefined ? 'FARMED SEED' : 'MINED SEED'
    return { ok: true, rel: [{ depth: 0, text: `${id}  — [${kind}: ${SEEDS[id]}]` }] }
  }

  if (!auto.has(id)) return { ok: false }
  if (ancestors.has(id)) return { ok: false } // live cycle — the actual safety net
  if (failedIds.has(id)) return { ok: false }

  if (resultCache.has(id)) return { ok: true, rel: resultCache.get(id) }

  const nextAncestors = new Set(ancestors).add(id)
  const candidates = makersOf(id)

  for (let ci = 0; ci < candidates.length; ci++) {
    const { recipe: r, out } = candidates[ci]
    const childRel = []
    let failed = false

    for (const inp of (r.inputs || [])) {
      if (inp.id.startsWith('#')) {
        const cands = tagCandidates(inp.id)
        let picked = null
        for (const m of cands) {
          const attempt = trace(m, nextAncestors)
          if (attempt.ok) { picked = { member: m, attempt }; break }
        }
        if (!picked) { failed = true; break }
        const note = cands.length > 1 ? `  (any of ${cands.length}: ${cands.join(', ')})` : ''
        childRel.push({ depth: 1, text: `${inp.id} (tag)${note}` })
        for (const l of picked.attempt.rel) childRel.push({ depth: l.depth + 2, text: l.text })
      } else {
        const attempt = trace(inp.id, nextAncestors)
        if (!attempt.ok) { failed = true; break }
        for (const l of attempt.rel) childRel.push({ depth: l.depth + 1, text: l.text })
      }
    }

    if (failed) continue // next-best candidate recipe for `id`

    // Sequenced assembly's `chance` is a pool WEIGHT (values like 120, 8, 5, 2
    // — see realOutputs above), not a 0-100 probability, so "chance=120%"
    // would be actively misleading. Everything else genuinely is a percentage.
    const rate = r.type === 'create:sequenced_assembly'
      ? `weight=${out.chance}/pool`
      : `chance=${out.chance != null ? out.chance + '%' : '100%'}`
    const alt = candidates.length > ci + 1
      ? `  (${candidates.length - ci - 1} other recipe(s) also work, worse yield)`
      : ''
    const rel = [{ depth: 0, text: `${id}  <-  [${r.type}] ${rate} x${out.count || 1}${alt}` }, ...childRel]
    resultCache.set(id, rel)
    return { ok: true, rel }
  }

  failedIds.add(id)
  return { ok: false }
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

const result = trace(target, new Set())
if (!result.ok) {
  console.log(`${target} is automatable per the solver, but every recipe circles back on itself\n` +
    `(a chain like A needs B needs A, with no seed breaking the loop). This would be a genuine\n` +
    `solver/trace disagreement — run: node why.js ${target} and treat it as a bug report.`)
  process.exit(1)
}

console.log(render(result.rel).join('\n'))

console.log('')
console.log(touchedMined.size
  ? `Needs mining: ${[...touchedMined].map(id => `${id} (${MINED[id]})`).join(', ')}`
  : 'Fully hands-off — no mined input anywhere in this path.')
