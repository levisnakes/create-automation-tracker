// Explains why an item is or isn't automatable, by walking its recipes down to
// whatever's actually blocking it.
//
//   node why.js create:clockwork_bearing
//
// Kept out of the site build on purpose — this is a debugging tool for when the
// tracker says something surprising and you want to know if it's right.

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
  console.error('usage: node why.js <item id>   e.g. node why.js create:clockwork_bearing')
  process.exit(1)
}

const dump = JSON.parse(fs.readFileSync(DUMP, 'utf8'))
const tags = dump.tags || {}

// Same rules as build.js, or the answer here wouldn't match the site.
function realOutputs(r) {
  const outs = r.outputs || []
  if (r.type !== 'create:sequenced_assembly' || outs.length < 2) return outs
  const weight = o => (typeof o.chance === 'number' ? o.chance : 1)
  const best = Math.max(...outs.map(weight))
  return outs.filter(o => weight(o) === best)
}

function solve(seeds) {
  const set = new Set(Object.keys(seeds))
  const ok = i => (i.id.startsWith('#')
    ? (tags[i.id] || []).some(id => set.has(id))
    : set.has(i.id))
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

const auto = solve(SEEDS)
const autoFarmed = solve(FARMED)
const tagOk = t => (tags[t] || []).some(id => auto.has(id))
const inputOk = i => (i.id.startsWith('#') ? tagOk(i.id) : auto.has(i.id))

// Every recipe that makes a given item.
const makers = id => dump.recipes.filter(r => realOutputs(r).some(o => o.id === id && !o.fluid))

function label(id) {
  if (MINED[id]) return `MINED SEED (${MINED[id]})`
  if (FARMED[id]) return `FARMED SEED (${FARMED[id]})`
  if (auto.has(id)) return autoFarmed.has(id) ? 'automatable' : 'automatable (needs mined input)'
  return 'BLOCKED'
}

// Walks down through blocked inputs to the root cause, and stops on cycles.
function explain(id, depth, seen) {
  const pad = '  '.repeat(depth)
  if (seen.has(id)) { console.log(`${pad}${id} — (cycle, already above)`); return }
  seen = new Set(seen).add(id)

  if (auto.has(id)) { console.log(`${pad}${id} — ${label(id)}`); return }

  const rs = makers(id)
  if (!rs.length) {
    console.log(`${pad}${id} — BLOCKED: nothing produces it (mined, or mob/chest loot only)`)
    return
  }

  console.log(`${pad}${id} — BLOCKED, ${rs.length} recipe(s), each needs something blocked:`)
  if (depth >= 3) { console.log(`${pad}  ...`); return }

  for (const r of rs) {
    const bad = (r.inputs || []).filter(i => !inputOk(i))
    const uniq = [...new Set(bad.map(i => i.id))]
    console.log(`${pad}  [${r.type}] blocked by: ${uniq.join(', ') || '(nothing?)'}`)
    for (const b of uniq) {
      if (b.startsWith('#')) {
        const members = tags[b] || []
        console.log(`${pad}    ${b} — tag, no member automatable (${members.length} members)`)
        // A tag needs only ONE member, so show the most promising.
        for (const m of members.slice(0, 4)) explain(m, depth + 3, seen)
      } else {
        explain(b, depth + 2, seen)
      }
    }
  }
}

console.log(`\n${target} — ${label(target)}\n`)
explain(target, 0, new Set())
