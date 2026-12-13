// Norseforge game server: every change to a hero happens here.
// The browser sends what the player wants to do; this checks it, rolls the dice and saves.
// deno-lint-ignore-file no-explicit-any
import { createClient } from 'npm:@supabase/supabase-js@2'
import * as G from './rules.ts'

const envKey = (name: string, legacy: string) => {
  try { const v = JSON.parse(Deno.env.get(name) ?? '{}').default; if (v) return v as string } catch (_e) { /* fall back */ }
  return Deno.env.get(legacy) ?? ''
}
const URL_ = Deno.env.get('SUPABASE_URL')!
const admin = createClient(URL_, envKey('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } })
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
class Nope extends Error {}
const no = (m: string) => { throw new Nope(m) }
const int = (v: unknown, lo: number, hi: number) => { const n = Math.floor(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo }

/* ---------- loading and saving ---------- */
function norm(H: any) {
  const F = G.fresh() as any
  for (const k in F) if (H[k] === undefined) H[k] = F[k]
  H.items = Array.isArray(H.items) ? H.items : []; H.gear = H.gear || {}; H.gems = H.gems || {}; H.app = H.app || {}; H.ward = H.ward || {}; H.bonus = H.bonus || {}
  return H as G.State
}
// One-time move of an old cloud save into the server, with every number checked.
function importOld(old: any): G.State | null {
  if (!old || !Array.isArray(old.items)) return null
  const H = G.fresh()
  const num = (v: any, lo: number, hi: number) => int(v, lo, hi)
  H.name = String(old.name || 'Hero').slice(0, 16)
  for (const k of ['skin', 'hairS', 'hairC', 'beard', 'paint', 'cape', 'model3'] as const) (H as any)[k] = num(old[k], 0, 6)
  H.stage = num(old.stage, 1, 200); H.best = Math.max(H.stage, num(old.best, 1, 200)); H.lvl = num(old.lvl, 1, 300); H.xp = num(old.xp, 0, 1e9)
  H.attr = { str: num(old.attr?.str, 0, 1500), dex: num(old.attr?.dex, 0, 1500), vit: num(old.attr?.vit, 0, 1500) }
  const spent = H.attr.str + H.attr.dex + H.attr.vit, allowed = (H.lvl - 1) * 5
  if (spent > allowed) H.attr = { str: 0, dex: 0, vit: 0 }
  H.pts = allowed - (H.attr.str + H.attr.dex + H.attr.vit)
  H.gold = num(old.gold, 0, 1e9); H.scrap = num(old.scrap, 0, 1e9); H.keys = num(old.keys, 0, 50); H.stashBonus = num(old.stashBonus, 0, 2000)
  H.made = !!old.made; H.autoScrap = old.autoScrap !== false; H.lairT = num(old.lairT, 1, 200)
  for (const [k, v] of Object.entries(old.gems || {})) { const [t, i] = String(k).split(':'); if (G.GEM[t] && +i >= 0 && +i <= 4) H.gems[`${t}:${+i}`] = num(v, 0, 999) }
  for (const it of old.items.slice(0, G.CAP + H.stashBonus)) {
    if (!it || !G.POOL[it.slot] || !(it.r >= 0 && it.r <= 4)) continue
    const st = num(it.st, 1, H.best), r = num(it.r, 0, 4)
    const clean: any = { id: H.next++, slot: it.slot, r, st, upg: num(it.upg, 0, 5), rr: num(it.rr, 0, 999), nm: String(it.nm || '').slice(0, 30), name: String(it.name || '').slice(0, 60), new: false,
      base: [], aff: [], pow: [], sock: [] }
    // base, stats and powers are rebuilt within the item's real limits
    const fresh = G.gen({ ...H, next: 0 } as any, st, false, { r, slot: it.slot })
    clean.base = fresh.base
    const pool = G.POOL[it.slot]
    for (const a of (it.aff || []).slice(0, G.RAR[r].a)) {
      if (!pool.includes(a.s) || clean.aff.some((x: any) => x.s === a.s)) continue
      const A = G.AF[a.s], gk = G.scaled(a.s) ? G.gearScale(st) : 1, hi = (A.b + A.p * st) * 1.5 * gk, lo = A.a + A.p * st
      clean.aff.push({ s: a.s, v: Math.min(hi, Math.max(lo, Number(a.v) || lo)), g: !!a.g && (r === 4 || r >= 2) })
    }
    clean.pow = (it.pow || []).filter((p: string) => G.POW[p]).slice(0, G.RAR[r].p)
    while (clean.pow.length < G.RAR[r].p) clean.pow.push(G.pick(Object.keys(G.POW).filter((p) => !clean.pow.includes(p))))
    const ns = Math.min(r === 4 ? 2 : r === 3 ? 2 : r >= 1 ? 1 : 0, (it.sock || []).length)
    clean.sock = Array(ns).fill(null).map((_, j) => { const g = it.sock[j]; if (!g) return null; const [t, i] = String(g).split(':'); return G.GEM[t] && +i >= 0 && +i <= 4 ? `${t}:${+i}` : null })
    if (!clean.nm) clean.nm = fresh.nm; if (!clean.name) clean.name = fresh.name
    for (const [sl, gid] of Object.entries(old.gear || {})) if (gid === it.id && sl === it.slot) H.gear[sl] = clean.id
    H.items.push(clean); G.unlock(H, clean)
  }
  if (!H.items.length) G.starter(H)
  for (const [sl, v] of Object.entries(old.app || {})) if (G.SLOTS.includes(sl) && typeof v === 'string' && (v === 'hide' || H.ward[v])) H.app[sl] = v
  return H
}

async function loadState(uid: string) {
  const { data, error } = await admin.from('game_state').select('state,version').eq('user_id', uid).maybeSingle()
  if (error) throw error
  if (data) return { H: norm(data.state), v: data.version as number }
  let H: G.State | null = null
  const { data: old } = await admin.from('saves').select('data').eq('user_id', uid).maybeSingle()
  if (old?.data) H = importOld(old.data)
  if (!H) { H = G.fresh(); G.starter(H) }
  const { error: e2 } = await admin.from('game_state').insert({ user_id: uid, state: H, version: 1 })
  if (e2) { const again = await admin.from('game_state').select('state,version').eq('user_id', uid).single(); return { H: norm(again.data!.state), v: again.data!.version } }
  return { H, v: 1 }
}
async function saveState(uid: string, H: G.State, v: number) {
  const { data, error } = await admin.from('game_state').update({ state: H, version: v + 1, updated_at: new Date().toISOString() }).eq('user_id', uid).eq('version', v).select('version')
  if (error) throw error
  return !!(data && data.length)
}
async function board(uid: string, H: G.State) {
  await admin.from('leaderboard').upsert({ user_id: uid, name: String(H.name || 'Hero').slice(0, 16), stage: H.best, level: H.lvl, power: G.power(H), updated_at: new Date().toISOString() })
}

/* ---------- Endless Rift ---------- */
const chiDay = (d = new Date()) => d.toLocaleDateString('en-CA', { timeZone: 'America/Chicago' })
const weekOf = (day: string) => { const d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); return d.toISOString().slice(0, 10) }
// looks you unlock by reaching a wave
const LOOKS = [{ w: 30, k: 'valkyrie', n: 'Valkyrie Wings' }, { w: 50, k: 'trail', n: 'Rift Weapon Trail' }, { w: 75, k: 'aura', n: 'Rift Aura' }]
const VSHOP: Record<string, number> = { r2: 40, r3: 300, r4: 2500, key: 60 }
const chestFor = (w: number) => w % 25 === 0 ? (w >= 100 ? 4 : w === 50 ? (Math.random() < .25 ? 4 : 3) : w === 75 ? (Math.random() < .5 ? 4 : 3) : 3) : w % 10 === 0 ? 2 : -1

function runEndless(H: G.State) {
  const day = chiDay(); let paid = false
  if (H.endless.day === day) { if (H.keys < 1) no('Your free Endless run today is used. Extra runs cost 1 key.'); H.keys--; paid = true }
  H.endless.day = day
  const g = G.worn(H), hasSh = !!g.shield, encs: any[] = []
  let hp = G.calc(H, g, 1).maxLife, und = false, w = 0, valor = 0
  const loot: any[] = [], gems: string[] = []; let keys = 0, gold = 0, xp = 0, ups = 0, scrap = 0
  while (w < 300) {
    w++
    const tier = w, boss = w % 10 === 0, d = G.calc(H, g, tier), f = G.spawn(tier, 'main', boss)
    const sim = G.fight(d, f, hp, und, hasSh); und = sim.und
    const enc: any = { wave: w, foe: { k: f.k, n: f.n, boss: f.boss, max: f.max }, hp0: Math.round(hp * 100) / 100, sh0: sim.sh0, ev: sim.ev, end: sim.end, maxLife: d.maxLife }
    encs.push(enc)
    if (!sim.end.win) break
    const go = Math.round(G.rand(3, 6) * tier * (boss ? 4 : 1)), gx = Math.round(8 * tier * (boss ? 4 : 1)), v = 1 + Math.floor(w / 10)
    H.gold += go; gold += go; xp += gx; ups += gainXP(H, gx); H.valor += v; valor += v
    const rw: any = { gold: go, xp: gx, valor: v }
    if (w % 5 === 0) { const k = G.rollGem(tier); H.gems[k] = (H.gems[k] || 0) + 1; gems.push(k); rw.gem = G.gemName(k) }
    // no keys from the Rift: they paid for runs, which made an endless loop. Every 20 waves gives a bonus crystal instead.
    if (w % 20 === 0) { const k = G.rollGem(tier + 8); H.gems[k] = (H.gems[k] || 0) + 1; gems.push(k); rw.gem2 = G.gemName(k) }
    const cr = chestFor(w)
    if (cr >= 0) {
      const it = G.gen(H, tier, false, { r: cr, slot: G.pick(G.SLOTS) }); G.unlock(H, it)
      if (H.items.length >= G.capN(H)) { H.scrap += G.salv(it); scrap += G.salv(it); rw.chest = { name: it.name, r: it.r, scrapped: true } }
      else { H.items.push(it); loot.push({ id: it.id, name: it.name, r: it.r }); rw.chest = { name: it.name, r: it.r, id: it.id } }
    }
    enc.rew = { ...rw, snap: { gold: H.gold, xp: H.xp, lvl: H.lvl, pts: H.pts, keys: H.keys, scrap: H.scrap, valor: H.valor } }
    hp = Math.min(d.maxLife, sim.hp + d.maxLife * .15)
  }
  const reached = encs[encs.length - 1].end.win ? w : w - 1
  const record = reached > H.endless.best; if (record) H.endless.best = reached
  const unlocked: string[] = []
  for (const L of LOOKS) if (reached >= L.w && !H.cos[L.k]) {
    H.cos[L.k] = true; unlocked.push(L.n)
    if (L.k === 'valkyrie') H.ward['wings|Valkyrie Wings|4'] = 1
    else (H.fx as any)[L.k] = true
  }
  return { mode: 'endless', tier: 1, won: false, encs, endless: { reached, record, best: H.endless.best, valor, gold, xp, ups, keys, gems: gems.map(G.gemName), loot, scrap, unlocked, paid, week: weekOf(day) } }
}
async function endlessBoard(uid: string, H: G.State, week: string, reached: number) {
  const { data } = await admin.from('endless_board').select('best').eq('week', week).eq('user_id', uid).maybeSingle()
  if (data && data.best >= reached) return
  await admin.from('endless_board').upsert({ week, user_id: uid, name: String(H.name || 'Hero').slice(0, 16), best: reached, updated_at: new Date().toISOString() })
}
// last week's top 3 earn a title the next time they open the game
async function weeklyTitles(uid: string, H: G.State) {
  const last = weekOf(chiDay(new Date(Date.now() - 7 * 864e5)))
  if (H.titles[last] !== undefined) return null
  const { data } = await admin.from('endless_board').select('user_id,best').eq('week', last).gt('best', 0).order('best', { ascending: false }).limit(3)
  const rank = (data || []).findIndex((r: any) => r.user_id === uid)
  H.titles[last] = rank < 0 ? '' : rank === 0 ? 'Rift Champion' : 'Rift Veteran'
  if (rank >= 0) H.title = H.titles[last]
  return H.titles[last]
}


/* ---------- Arena: an NPC ladder now; saved real-player champions can join it later ---------- */
const ARANKS = ['Bronze', 'Silver', 'Gold', 'Einherjar', "Valhalla's Gate"]
const ACHAMP = [
  { n: 'Ulf Bonebreaker', m: 'Barbarian', wp: 'kk_mace', sh: 'shield_round_barbarian' },
  { n: 'Hild the Shieldmaiden', m: 'Knight', wp: 'kk_longsword', sh: 'kk_kite' },
  { n: 'Jarl Ragnvald', m: 'Barbarian', wp: 'kk_beardaxe', sh: 'kk_tower' },
  { n: 'Brynhild the Valkyrie', m: 'Knight', wp: 'kk_greatsword', sh: 'kk_tower' }]
const AFIRST = ['Sigurd', 'Astrid', 'Bjorn', 'Freydis', 'Ivar', 'Gunnhild', 'Leif', 'Sigrid', 'Halfdan', 'Thyra', 'Erik', 'Ragna', 'Torvald', 'Helga', 'Arne', 'Solveig', 'Knut', 'Ingrid', 'Harald', 'Yrsa']
const AEPI = ['the Grey', 'Ironhand', 'the Bold', 'Wolfsbane', 'Stormborn', 'the Red', 'Axebiter', 'Frostbeard', 'the Fair', 'Shieldbreaker', 'Ravenfriend', 'the Quiet', 'Longstride', 'Bloodaxe', 'Ashwalker']
const AMODELS = ['Knight', 'Barbarian', 'Rogue', 'Ranger', 'Rogue_Hooded']
const AWP = ['kk_longsword', 'kk_waraxe', 'kk_beardaxe', 'kk_mace', 'kk_seax', 'kk_greatsword']
const ASH = ['shield_round', 'shield_round_barbarian', 'kk_kite', 'kk_tower']
const ATIX = 5, APTS = 100
// Opponents are matched to the hero's real strength (not stage), measured by simulating duels.
function winRate(H: G.State, t: number, n = 8) { const g = G.worn(H), sh = !!g.shield; let w = 0; for (let i = 0; i < n; i++) { const d = G.calc(H, g, t), f = G.duelFoe(t, false, 'x'); if (G.fight(d, f, d.maxLife, false, sh).end.win) w++ } return w / n }
function coinTier(H: G.State) { let lo = 1, hi = 400; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (winRate(H, mid) >= .5) lo = mid; else hi = mid } return lo }
// Duels are close to all-or-nothing: one tier past the coin flip and the hero nearly always loses.
// Everyday opponents follow your strength, so points can always be earned. Champions stand at fixed tiers:
// reaching the next rank means your hero really got stronger.
const CHAMP_T = [12, 35, 70, 110]
function makeOffers(H: G.State) {
  const t = coinTier(H); (H.arena as any).t50 = t
  return ([[-3, 'Easy', 10], [-1, 'Even', 20], [0, 'Hard', 35]] as [number, string, number][]).map(([o, lbl, pts]) =>
    ({ n: `${G.pick(AFIRST)} ${G.pick(AEPI)}`, m: G.pick(AMODELS), wp: G.pick(AWP), sh: G.pick(ASH), tier: Math.max(1, t + o), off: o, lbl, pts }))
}
function arenaState(H: G.State) {
  const A: any = H.arena, d = chiDay()
  if (A.day !== d) { A.day = d; A.tix = ATIX }
  if (!Array.isArray(A.offers) || A.offers.length !== 3) A.offers = makeOffers(H)
  return A
}
function runArena(H: G.State, body: any) {
  const A = arenaState(H); if (A.tix < 1) no('No Arena tickets left today. You get 5 new ones tomorrow.')
  const pick = int(body.pick, 0, 3); let opp: any, champ = false
  if (pick === 3) {
    if (A.rank >= 4) no("You already stand at Valhalla's Gate.")
    if (A.pts < APTS) no(`Earn ${APTS} Arena points to challenge the champion.`)
    const c = ACHAMP[A.rank]; champ = true; opp = { ...c, tier: CHAMP_T[A.rank], lbl: 'Champion', pts: 0 }
  } else opp = A.offers[pick]
  if (!opp) no('Pick an opponent.')
  // re-checked with the gear worn now, so taking gear off to get weaker offers and putting it back on does not help
  if (!champ) opp = { ...opp, tier: Math.max(opp.tier, Math.max(1, coinTier(H) + (opp.off ?? 0))) }
  A.tix--
  const g = G.worn(H), d = G.calc(H, g, opp.tier), f = G.duelFoe(opp.tier, champ, opp.n)
  const sim = G.fight(d, f, d.maxLife, false, !!g.shield), won = sim.end.win, res: any = { won, champ, name: opp.n, lbl: opp.lbl }
  if (won) {
    const gold = Math.round(G.rand(6, 10) * opp.tier * (champ ? 8 : 3)), valor = champ ? 50 * (A.rank + 1) : Math.round(opp.pts / 2)
    H.gold += gold; H.valor += valor; res.gold = gold; res.valor = valor; A.wins++
    if (champ) {
      A.rank++; A.pts = 0; res.rankUp = ARANKS[A.rank]
      const r = A.rank >= 4 ? 4 : A.rank === 3 ? 3 : A.rank === 2 ? (Math.random() < .5 ? 3 : 2) : 2
      const it = G.gen(H, Math.max(1, H.best), false, { r, slot: G.pick(G.SLOTS) }); G.unlock(H, it)
      if (H.items.length < G.capN(H)) { H.items.push(it); res.chest = { name: it.name, r: it.r, id: it.id } }
      else { H.scrap += G.salv(it); res.chest = { name: it.name, r: it.r, scrapped: true } }
      if (A.rank >= 4) { H.titles['arena'] = "Valhalla's Chosen"; H.title = "Valhalla's Chosen"; res.title = "Valhalla's Chosen" }
    } else {
      A.pts = A.rank >= 4 ? A.pts + opp.pts : Math.min(APTS, A.pts + opp.pts); res.pts = opp.pts
      if (A.rank >= 4) A.best = Math.max(A.best || 0, A.pts)
    }
  } else { A.losses++; if (!champ) { const lost = Math.min(5, A.pts); A.pts -= lost; res.lost = lost } }
  A.offers = makeOffers(H)
  Object.assign(res, { rank: A.rank, rankName: ARANKS[A.rank], total: A.pts, tix: A.tix })
  const foe = { k: 'duel', n: f.n, boss: champ, max: f.max, m: opp.m, wp: opp.wp, sh: opp.sh }
  const snap = { gold: H.gold, xp: H.xp, lvl: H.lvl, pts: H.pts, keys: H.keys, scrap: H.scrap, valor: H.valor }
  return { mode: 'arena', tier: opp.tier, won, maxLife: d.maxLife, arena: res,
    encs: [{ foe, hp0: d.maxLife, sh0: sim.sh0, ev: sim.ev, end: sim.end, rew: { gold: res.gold || 0, xp: 0, ups: 0, snap } }] }
}

/* ---------- actions ---------- */
function gainXP(H: G.State, x: number) { H.xp += x; let up = 0; while (H.xp >= G.need(H.lvl)) { H.xp -= G.need(H.lvl); H.lvl++; H.pts += 5; up++ } return up }

function runFight(H: G.State, body: any): any {
  let m = String(body.mode || 'main'), replay = false, tier: number
  if (m === 'endless') return runEndless(H)
  if (m === 'arena') return runArena(H, body)
  if (m === 'replay') { if (H.stage < 2) no('Clear stage 1 first.'); m = 'main'; replay = true }
  if (!['main', 'boss', 'gem'].includes(m)) no('Unknown mode.')
  if (m === 'main') tier = replay ? H.stage - 1 : H.stage
  else if (m === 'boss') { if (H.stage < 2) no('Clear stage 1 to open the Boss Lair.'); if (H.keys < 1) no('You need a key for the Boss Lair.'); tier = int(body.tier, 1, H.stage - 1); H.lairT = tier; H.keys-- }
  else tier = Math.max(1, H.stage - 1)
  const d = G.calc(H, G.worn(H), tier), hasSh = !!G.worn(H).shield, N = G.ENCS[m], encs: any[] = []
  let hp = d.maxLife, und = false, won = true
  for (let e = 0; e < N; e++) {
    const boss = e === N - 1, f = G.spawn(tier, m, boss)
    const sim = G.fight(d, f, hp, und, hasSh)
    und = sim.und
    const enc: any = { foe: { k: f.k, n: f.n, boss: f.boss, max: f.max }, hp0: Math.round(hp * 100) / 100, sh0: sim.sh0, ev: sim.ev, end: sim.end }
    encs.push(enc)
    if (!sim.end.win) { won = false; break }
    // rewards for this foe
    const mult = m === 'boss' ? 2 : 1
    const xp = Math.round(12 * tier * (f.boss ? 5 : 1) * mult * (m === 'gem' ? .6 : 1)), gold = Math.round(G.rand(4, 8) * tier * (f.boss ? 6 : 1) * mult)
    H.gold += gold; const ups = gainXP(H, xp)
    const drops: any[] = [], gems: string[] = []
    if (m === 'gem') { const n = f.boss ? 4 : 1 + (Math.random() < .5 ? 1 : 0); for (let i = 0; i < n; i++) gems.push(G.rollGem(tier)) }
    else {
      const n = m === 'boss' ? 3 : f.boss ? 2 : (Math.random() < .4 ? 1 : 0)
      for (let i = 0; i < n; i++) drops.push(G.gen(H, tier, f.boss, null, m === 'boss'))
      if (m === 'boss' && drops.every((x) => x.r < 2)) drops[0] = G.gen(H, tier, true, { r: 2, slot: G.pick(G.SLOTS) })
    }
    gems.forEach((k) => H.gems[k] = (H.gems[k] || 0) + 1)
    const key = f.boss && m === 'main' && !replay; if (key) H.keys++
    let auto = 0, sv = 0; const kept: number[] = []
    drops.forEach((it) => {
      G.unlock(H, it)
      if ((H.autoScrap !== false && !G.better(H, it, tier)) || H.items.length >= G.capN(H)) { sv += G.salv(it); auto++ }
      else { H.items.push(it); kept.push(it.id) }
    })
    H.scrap += sv
    const best = [...drops].sort((a, b) => b.r - a.r)[0]
    enc.rew = { gold, xp, ups, key, auto, sv, gems: gems.map(G.gemName), kept, best: best ? { name: best.name, r: best.r, n: drops.length } : null,
      snap: { gold: H.gold, xp: H.xp, lvl: H.lvl, pts: H.pts, keys: H.keys, scrap: H.scrap } }
    if (e < N - 1) hp = Math.min(d.maxLife, sim.hp + d.maxLife * .25)
  }
  if (won && m === 'main' && !replay) { H.stage++; H.best = Math.max(H.best, H.stage) }
  return { mode: m, replay, tier, won, encs, maxLife: d.maxLife }
}

function act(H: G.State, a: string, b: any): any {
  const it = b.id != null ? G.item(H, int(b.id, 0, 1e9)) : null
  const needIt = () => it || no('That item is gone.')
  switch (a) {
    case 'equip': { const x = needIt(); H.gear[x.slot] = x.id; x.new = false; return {} }
    case 'unequip': { const x = needIt(); if (H.gear[x.slot] === x.id) delete H.gear[x.slot]; return {} }
    case 'seen': { const x = needIt(); x.new = false; return {} }
    case 'upgrade': { const x = needIt(); if (x.upg >= 5) no('Fully upgraded.'); const g = G.upGold(x), s = G.upScrap(x); if (H.gold < g || H.scrap < s) no('Not enough gold or scrap.'); H.gold -= g; H.scrap -= s; x.upg++; return {} }
    case 'enchant': {
      const x = needIt(), j = int(b.j, 0, 9), c = G.enchCost(x); if (!x.aff[j]) no('No such stat.'); if (H.scrap < c) no('Not enough scrap.')
      H.scrap -= c; x.rr++; const others = x.aff.filter((_: any, i: number) => i !== j).map((y: any) => y.s), pool = G.POOL[x.slot].filter((s) => !others.includes(s))
      x.aff[j] = G.rollAff(x, G.pick(pool)); return {}
    }
    case 'socket': { const x = needIt(), j = int(b.j, 0, 9), g = String(b.g || ''); if (!H.gems[g]) no('You have none of that crystal.'); if (j >= (x.sock || []).length || x.sock[j]) no('That socket is not free.'); H.gems[g]--; x.sock[j] = g; return {} }
    case 'unsocket': { const x = needIt(), j = int(b.j, 0, 9), g = x.sock?.[j]; if (!g) no('Nothing in that socket.'); H.gems[g] = (H.gems[g] || 0) + 1; x.sock[j] = null; return {} }
    case 'salvage': {
      const x = needIt(); if (G.isOn(H, x.id)) no('Unequip it first.')
      ;(x.sock || []).forEach((g: string | null) => { if (g) H.gems[g] = (H.gems[g] || 0) + 1 })
      const v = G.salv(x); H.scrap += v; H.items = H.items.filter((i) => i.id !== x.id); return { scrap: v }
    }
    case 'bulk': {
      const tier = H.stage, spare = H.items.filter((i) => i.r <= 2 && !G.isOn(H, i.id) && !G.better(H, i, tier)), got = spare.reduce((n, i) => n + G.salv(i), 0)
      spare.forEach((x) => (x.sock || []).forEach((g: string | null) => { if (g) H.gems[g] = (H.gems[g] || 0) + 1 }))
      H.items = H.items.filter((i) => !spare.includes(i)); H.scrap += got; return { n: spare.length, scrap: got }
    }
    case 'combine': {
      const k = String(b.g || ''), [t, i] = k.split(':'); if (!G.GEM[t] || !(+i >= 0 && +i < 4)) no('Cannot combine that.'); const c = G.combCost(k)
      if ((H.gems[k] || 0) < 3 || H.gold < c) no('Need 3 crystals and enough gold.'); H.gems[k] -= 3; H.gold -= c; const nk = `${t}:${+i + 1}`; H.gems[nk] = (H.gems[nk] || 0) + 1; return { made: nk }
    }
    case 'combineAll': { const r = G.combineAll(H); if (!r.gold) no('Nothing to combine: you need 3 of the same crystal and enough gold.'); return r }
    case 'shatter': {
      const k = String(b.g || ''), [t, i] = k.split(':'); if (!G.GEM[t] || !(+i >= 0 && +i <= 4)) no('Unknown crystal.')
      const n = Math.min(H.gems[k] || 0, int(b.n, 1, 1e6)); if (n < 1) no('You have none of that crystal.')
      H.gems[k] -= n; const sc = n * G.SHATTER[+i]; H.scrap += sc; return { scrap: sc, n }
    }
    case 'shatterBelow': {
      const tier = int(b.tier, 1, 5); let sc = 0, n = 0
      for (const [k, c] of Object.entries(H.gems)) { const i = +k.split(':')[1]; if (i < tier && c > 0) { sc += c * G.SHATTER[i]; n += c; H.gems[k] = 0 } }
      if (!n) no('No crystals below that tier.'); H.scrap += sc; return { scrap: sc, n }
    }
    case 'addSocket': {
      const x = needIt(), cur = (x.sock || []).length; if (cur >= G.MAXSOCK[x.r]) no('This item has all the sockets it can hold.')
      const g = G.sockCost(x); if (H.gold < g) no('Not enough gold.')
      const have = Object.entries(H.gems).filter(([, c]) => c > 0).sort((a, b) => +a[0].split(':')[1] - +b[0].split(':')[1])
      if (have.reduce((s, [, c]) => s + c, 0) < G.SOCK_CRYSTALS) no(`You need ${G.SOCK_CRYSTALS} crystals.`)
      let left = G.SOCK_CRYSTALS; for (const [k, c] of have) { const u = Math.min(c, left); H.gems[k] -= u; left -= u; if (!left) break }
      H.gold -= g; x.sock = [...(x.sock || []), null]; return { gold: g }
    }
    case 'point': { const k = String(b.k); if (!['str', 'dex', 'vit'].includes(k)) no('Unknown attribute.'); if (H.pts < 1) no('No points to spend.'); H.pts--; (H.attr as any)[k]++; return {} }
    case 'look': {
      const L = b.look || {}
      if (L.name != null) H.name = String(L.name).replace(/[<>]/g, '').trim().slice(0, 16) || 'Hero'
      const lim: Record<string, number> = { skin: 4, hairS: 3, hairC: 5, beard: 2, paint: 3, cape: 3, model3: 5 }
      for (const k in lim) if (L[k] != null) (H as any)[k] = int(L[k], 0, lim[k])
      if (L.app && typeof L.app === 'object') for (const sl of G.SLOTS) { const v = L.app[sl]; if (v === undefined) continue; if (!v) delete H.app[sl]; else if (v === 'hide' || H.ward[v]) H.app[sl] = String(v) }
      if (L.made) H.made = true
      if (L.fx && typeof L.fx === 'object') for (const k of ['aura', 'trail']) if (L.fx[k] != null) (H.fx as any)[k] = !!L.fx[k] && !!H.cos[k]
      if (L.title != null) H.title = Object.values(H.titles).includes(String(L.title)) ? String(L.title) : ''
      return {}
    }
    case 'vshop': {
      const k = String(b.k || ''), price = VSHOP[k]; if (!price) no('Unknown item.'); if (H.valor < price) no('Not enough Valor.')
      if (k === 'key') { const d = chiDay(); if (H.vkeyDay === d) no('You can buy 1 key a day with Valor. Come back tomorrow.'); H.valor -= price; H.keys++; H.vkeyDay = d; return { bought: 'a boss key' } }
      const slot = String(b.slot || ''); if (!G.SLOTS.includes(slot)) no('Pick a slot.'); if (H.items.length >= G.capN(H)) no('Your stash is full.')
      H.valor -= price; const it = G.gen(H, Math.max(1, H.best), false, { r: +k.slice(1), slot }); it.new = true; H.items.push(it); G.unlock(H, it); return { bought: it.name, id: it.id }
    }
    case 'arena': { arenaState(H); return {} }
    case 'prefs': { if (b.autoScrap != null) H.autoScrap = !!b.autoScrap; if (b.lairT != null) H.lairT = int(b.lairT, 1, Math.max(1, H.stage - 1)); return {} }
    case 'reset': {
      const keep = { stashBonus: H.stashBonus, bonus: H.bonus, keys: Math.max(1, H.keys), titles: H.titles, title: H.title }
      const F = G.fresh(); Object.keys(H).forEach((k) => delete (H as any)[k]); Object.assign(H, F, keep); G.starter(H); return {}
    }
    default: no('Unknown action.')
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const sb = createClient(URL_, envKey('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY'), { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false } })
    const { data: { user } } = await sb.auth.getUser()
    if (!user) return json({ error: 'Please sign in first.' }, 401)
    const uid = user.id, body = await req.json().catch(() => ({})), a = String(body.action || 'state')
    const extra: any = {}
    if (a === 'state') {
      // daily key and the one-time sign-up bonus are claimed here, by the server clock
      const { data: daily } = await admin.rpc('claim_daily_for', { p_user: uid }); if (daily) extra.daily = true
      const { data: bonus } = await admin.rpc('claim_signup_bonus_for', { p_user: uid }); if (bonus) extra.bonus = true
    }
    if (a === 'shop') {
      const item = String(body.item); if (user.is_anonymous) return json({ error: 'Add your email to use the store.' }, 400)
      const { data: left, error } = await admin.rpc('spend_gems_for', { p_user: uid, p_item: item })
      if (error) return json({ error: error.message }, 400)
      extra.gems = left; extra.item = item
    }
    for (let tries = 0; tries < 4; tries++) {
      const { H, v } = await loadState(uid)
      let out: any = {}, titleCheck: string | null = null
      if (a === 'state') { if (extra.daily) H.keys++; if (extra.bonus) H.keys++; titleCheck = await weeklyTitles(uid, H); if (titleCheck) extra.title = titleCheck }
      else if (a === 'shop') { if (extra.item === 'key') H.keys++; if (extra.item === 'stash') H.stashBonus = (H.stashBonus || 0) + 10; if (extra.item === 'gold') { out.gold = 250 * Math.max(1, H.stage); H.gold += out.gold } }
      else if (a === 'fight') out = runFight(H, body)
      else out = act(H, a, body)
      const changed = a !== 'state' || extra.daily || extra.bonus || titleCheck !== null
      if (changed && !(await saveState(uid, H, v))) continue
      if (a === 'fight' && out.endless) await endlessBoard(uid, H, out.endless.week, out.endless.reached)
      if (a === 'fight' || a === 'look' || a === 'reset' || a === 'equip' || a === 'unequip' || a === 'upgrade') await board(uid, H)
      const { data: w } = await admin.from('wallets').select('gems').eq('user_id', uid).maybeSingle()
      return json({ ok: true, state: H, ...extra, ...out, wallet: w ? w.gems : 0, guest: !!user.is_anonymous, email: user.email ?? null })
    }
    return json({ error: 'Busy, please try again.' }, 409)
  } catch (e) {
    if (e instanceof Nope) return json({ error: e.message }, 400)
    console.error(e)
    return json({ error: 'Server error: ' + String((e as Error).message ?? e) }, 500)
  }
})
