// Norseforge game server: every change to a hero happens here.
// The browser sends what the player wants to do; this checks it, rolls the dice and saves.
// deno-lint-ignore-file no-explicit-any
import { createClient } from 'npm:@supabase/supabase-js@2'
import * as G from './rules.ts'
import { createRemoteJWKSet, jwtVerify } from 'npm:jose@5'

const envKey = (name: string, legacy: string) => {
  try { const v = JSON.parse(Deno.env.get(name) ?? '{}').default; if (v) return v as string } catch (_e) { /* fall back */ }
  return Deno.env.get(legacy) ?? ''
}
const URL_ = Deno.env.get('SUPABASE_URL')!
const admin = createClient(URL_, envKey('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } })
// x-region lets the game ask for the server next to the database; max-age lets browsers skip the permission check before every call
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-region', 'Access-Control-Max-Age': '86400' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
// Sign-in check done here with the project's public keys (cached while the server is warm),
// instead of asking the auth server on every request: that extra trip was a big part of the wait.
const PUB_URL = URL_.startsWith('https://') ? URL_ : 'https://alolmscwphqmrodbzvkc.supabase.co'
const JWKS = createRemoteJWKSet(new URL(PUB_URL + '/auth/v1/.well-known/jwks.json'))
// fetch the keys while the server starts, rather than when the first request is already waiting
try { (JWKS as any).reload?.().catch?.(() => {}) } catch (_e) { /* fetched on first use instead */ }
async function whoIs(req: Request, sbFallback: () => Promise<any>) {
  const tok = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!tok) return null
  try {
    const { payload } = await jwtVerify(tok, JWKS, { issuer: PUB_URL + '/auth/v1' })
    if (!payload.sub || payload.role !== 'authenticated') return null
    return { id: payload.sub as string, is_anonymous: !!(payload as any).is_anonymous, email: ((payload as any).email || null) as string | null }
  } catch (_e) {
    // keys we cannot check locally (for example an older shared-secret token): ask the auth server
    const u = await sbFallback(); return u ? { id: u.id, is_anonymous: !!u.is_anonymous, email: u.email ?? null } : null
  }
}
// timing: each request logs how long its steps took (auth, before, load, work, save, after), so slow steps can be found
let WARM = false
class Nope extends Error {}
const no = (m: string) => { throw new Nope(m) }
const int = (v: unknown, lo: number, hi: number) => { const n = Math.floor(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo }

/* ---------- loading and saving ---------- */
function norm(H: any) {
  const F = G.fresh() as any
  for (const k in F) if (H[k] === undefined) H[k] = F[k]
  H.items = Array.isArray(H.items) ? H.items : []; H.gear = H.gear || {}; H.gems = H.gems || {}; H.app = H.app || {}; H.ward = H.ward || {}; H.bonus = H.bonus || {}
  // companions that have left (bear, arctic fox, husky) become a wolf
  H.pitems = Array.isArray(H.pitems) ? H.pitems : []; for (const it of H.pitems) if (it && it.r === 4 && !it.m2 && it.s) { for (const k in it.s) if (G.PG_STATS[k]) it.s[k] = G.pgMyth(k, it.s[k], it.st); it.m2 = 1 } if (H.pet) { H.pet.lv = H.pet.lv || {}; H.pet.gear = H.pet.gear || {} }
  if (H.pet && Array.isArray(H.pet.own)) { const own = [...new Set(H.pet.own.map((k: string) => G.PETS[k] ? k : 'wolf'))]; H.pet.own = own; if (!G.PETS[H.pet.k]) H.pet.k = own[0] || '' }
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

async function loadState(uid: string, pre?: Promise<any> | null) {
  const { data, error } = await (pre ?? admin.from('game_state').select('state,version').eq('user_id', uid).maybeSingle())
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
    const rw: any = { gold: go, xp: gx, valor: v, pxp: petXP(H, tier * (boss ? 3 : 1)) }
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
  qAdd(H, 'rift')
  return { mode: 'endless', tier: 1, won: false, encs, endless: { reached, record, best: H.endless.best, valor, gold, xp, ups, keys, gems: gems.map(G.gemName), loot, scrap, unlocked, paid, week: weekOf(day) } }
}
// the weekly Frost Crypt board: the deepest floor cleared this week
async function cryptBoard(uid: string, H: any, floor: number) {
  const week = weekOf(chiDay())
  const { data } = await admin.from('crypt_board').select('best').eq('week', week).eq('user_id', uid).maybeSingle()
  if (data && data.best >= floor) return
  await admin.from('crypt_board').upsert({ week, user_id: uid, name: String(H.name || 'Hero').slice(0, 16), best: floor, pet: String((H.pet && H.pet.k) || ''), updated_at: new Date().toISOString() })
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


/* ---------- Arena: duel other players' saved heroes; CPU heroes fill in when nobody fits ---------- */
// Every player who enters the Arena saves a copy of their hero (gear, stats, powers) in arena_heroes.
// Others fight that copy, so nobody has to be online. Points decide the rank; Valhalla's Gate is the top.
const ARANKS = ['Bronze', 'Silver', 'Gold', 'Einherjar', "Valhalla's Gate"], ARANK_AT = [0, 200, 500, 1000, 1800]
const AFIRST = ['Sigurd', 'Astrid', 'Bjorn', 'Freydis', 'Ivar', 'Gunnhild', 'Leif', 'Sigrid', 'Halfdan', 'Thyra', 'Erik', 'Ragna', 'Torvald', 'Helga', 'Arne', 'Solveig', 'Knut', 'Ingrid', 'Harald', 'Yrsa']
const AEPI = ['the Grey', 'Ironhand', 'the Bold', 'Wolfsbane', 'Stormborn', 'the Red', 'Axebiter', 'Frostbeard', 'the Fair', 'Shieldbreaker', 'Ravenfriend', 'the Quiet', 'Longstride', 'Bloodaxe', 'Ashwalker']
const ATIX = 5
const rankOf = (pts: number) => { let r = 0; for (let i = 0; i < ARANK_AT.length; i++) if (pts >= ARANK_AT[i]) r = i; return r }
// what a duel needs from a hero, small enough to store
const slim = (it: any) => it && ({ slot: it.slot, r: it.r, st: it.st, upg: it.upg, nm: it.nm, base: it.base, aff: it.aff, pow: it.pow, sock: it.sock })
function snapOf(H: G.State) { const g = G.worn(H), gear: any = {}; for (const sl of G.SLOTS) if (g[sl]) gear[sl] = slim(g[sl]); return { lvl: H.lvl, attr: { ...H.attr }, gear } }
// how strong a hero is: the tier where it beats a standard opponent about half the time
function strengthTier(HS: any) {
  const sh = !!HS.gear.shield, wr = (t: number) => { let w = 0; for (let i = 0; i < 6; i++) { const d = G.calc(HS, HS.gear, t), f = G.duelFoe(t, false, 'x'); if (G.fight(d, f, d.maxLife, false, sh).end.win) w++ } return w / 6 }
  let lo = 1, hi = 400; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (wr(mid) >= .5) lo = mid; else hi = mid } return lo
}
// chance that `me` beats `opp`, from a handful of simulated duels
function duelOdds(me: any, opp: any, t: number, n = 10) {
  let w = 0; for (let i = 0; i < n; i++) { const d = G.calc(me, me.gear, t), f = G.heroFoe(opp, t, 'x'); if (G.fight(d, f, d.maxLife, false, !!me.gear.shield).end.win) w++ }
  return w / n
}
// a CPU hero built like you: same level and points, gear of similar rarity and stage, random powers
function cpuHero(H: G.State, shift: number) {
  const mine = G.worn(H), fake: any = { next: 1 }, gear: any = {}
  for (const sl of G.SLOTS) {
    const it = mine[sl]; if (!it && sl === 'shield' && Math.random() < .5) continue
    const r = Math.max(0, Math.min(4, (it ? it.r : 1) + (Math.random() < .3 ? (Math.random() < .5 ? -1 : 1) : 0)))
    const x = G.gen(fake, Math.max(1, (it ? it.st : H.best) + shift), false, { r, slot: sl }); x.upg = it ? it.upg : 0; gear[sl] = slim(x)
  }
  return { lvl: H.lvl, attr: { ...H.attr }, gear }
}
async function arenaSave(uid: string, H: G.State, A: any) {
  const snap = snapOf(H), t50 = strengthTier(snap); A.t50 = t50
  await admin.from('arena_heroes').upsert({ user_id: uid, name: String(H.name || 'Hero').slice(0, 16), model3: H.model3 || 0, t50, pts: A.pts, rank: A.rank, snap, updated_at: new Date().toISOString() })
  return snap
}
async function arenaOffers(uid: string, H: G.State, A: any, me: any) {
  const t = A.t50 || 1
  const { data } = await admin.from('arena_heroes').select('user_id,name,model3,t50,pts,rank,snap').neq('user_id', uid).gte('t50', t - 10).lte('t50', t + 10).limit(30)
  const real = (data || []).sort(() => Math.random() - .5).slice(0, 3)
  const offers: any[] = real.map((p: any) => ({ kind: 'player', id: p.user_id, n: p.name, model3: p.model3, pts: p.pts, rank: p.rank, snap: p.snap }))
  const shifts = [-5, -1, 2]
  while (offers.length < 3) offers.push({ kind: 'cpu', n: `${G.pick(AFIRST)} ${G.pick(AEPI)}`, model3: Math.floor(Math.random() * 6), snap: cpuHero(H, shifts[offers.length]) })
  for (const o of offers) {
    const w = o.snap.gear.weapon, s = o.snap.gear.shield
    o.wp = w ? { nm: w.nm, r: w.r } : null; o.sh = s ? { nm: s.nm } : null
    o.pow = [...new Set(Object.values(o.snap.gear).flatMap((x: any) => x.pow || []))]
    o.odds = duelOdds(me, o.snap, t)
    o.win = Math.round(15 + 30 * (1 - o.odds)); o.lose = Math.round(5 + 15 * o.odds)
  }
  A.offers = offers.sort((a, b) => b.odds - a.odds)
}
const pub = (o: any) => { const { snap: _s, ...rest } = o; return rest }
async function arenaTop() {
  const { data } = await admin.from('arena_heroes').select('name,pts,rank').order('pts', { ascending: false }).limit(10)
  return data || []
}
async function arenaOpen(uid: string, H: G.State) {
  const A: any = H.arena, d = chiDay()
  if (A.day !== d) { A.day = d; A.tix = ATIX }
  A.rank = rankOf(A.pts || 0); delete A.offers
  const me = await arenaSave(uid, H, A); await arenaOffers(uid, H, A, me)
  const { data: mine } = await admin.from('arena_heroes').select('def_w,def_l').eq('user_id', uid).maybeSingle()
  return { arena: { offers: A.offers.map(pub), top: await arenaTop(), def: mine || { def_w: 0, def_l: 0 }, at: ARANK_AT } }
}
async function arenaFight(uid: string, H: G.State, body: any) {
  const A: any = H.arena, d0 = chiDay()
  if (A.day !== d0) { A.day = d0; A.tix = ATIX }
  if (A.tix < 1) no('No Arena tickets left today. You get 5 new ones tomorrow.')
  const pick = int(body.pick, 0, 2), opp = A.offers && A.offers[pick]; if (!opp || !opp.snap) no('Open the Arena again to see your opponents.')
  let oppSnap = opp.snap
  if (opp.kind === 'player') { const { data } = await admin.from('arena_heroes').select('snap,name').eq('user_id', opp.id).maybeSingle(); if (data) oppSnap = data.snap }
  const me = snapOf(H), t = Math.max(1, Math.round(((A.t50 || 1) + strengthTier(oppSnap)) / 2))
  // points come from the odds with the gear worn right now, so swapping gear around does not pay
  const odds = duelOdds(me, oppSnap, t), winPts = Math.round(15 + 30 * (1 - odds)), losePts = Math.round(5 + 15 * odds)
  A.tix--; qAdd(H, 'arena')
  const g = G.worn(H), d = G.calc(H, g, t), f = G.heroFoe(oppSnap, t, opp.n)
  const sim = G.fight(d, f, d.maxLife, false, !!g.shield), won = sim.end.win
  const before = rankOf(A.pts || 0), res: any = { won, name: opp.n, kind: opp.kind }
  if (won) {
    A.pts = (A.pts || 0) + winPts; A.wins = (A.wins || 0) + 1; res.pts = winPts
    const gold = Math.round(G.rand(6, 10) * t * 3), valor = 8 + 4 * before; H.gold += gold; H.valor += valor; res.gold = gold; res.valor = valor
  } else {
    const floor = ARANK_AT[before], lost = Math.min(losePts, Math.max(0, (A.pts || 0) - floor)); A.pts = (A.pts || 0) - lost; A.losses = (A.losses || 0) + 1; res.lost = lost
  }
  A.rank = rankOf(A.pts)
  if (A.rank > (A.top || 0)) {
    // first time reaching a rank: a chest, and the title at Valhalla's Gate
    A.top = A.rank; res.rankUp = ARANKS[A.rank]
    const r = A.rank >= 4 ? 4 : A.rank === 3 ? 3 : A.rank === 2 ? (Math.random() < .5 ? 3 : 2) : 2
    const it = G.gen(H, Math.max(1, H.best), false, { r, slot: G.pick(G.SLOTS) }); G.unlock(H, it)
    if (H.items.length < G.capN(H)) { H.items.push(it); res.chest = { name: it.name, r: it.r, id: it.id } } else { H.scrap += G.salv(it); res.chest = { name: it.name, r: it.r, scrapped: true } }
    if (A.rank >= 4) { H.titles['arena'] = "Valhalla's Chosen"; H.title = "Valhalla's Chosen"; res.title = "Valhalla's Chosen" }
  }
  if (opp.kind === 'player') {
    const { data: row } = await admin.from('arena_heroes').select('def_w,def_l').eq('user_id', opp.id).maybeSingle()
    if (row) await admin.from('arena_heroes').update(won ? { def_l: row.def_l + 1 } : { def_w: row.def_w + 1 }).eq('user_id', opp.id)
  }
  const mine = await arenaSave(uid, H, A); await arenaOffers(uid, H, A, mine)
  Object.assign(res, { rank: A.rank, rankName: ARANKS[A.rank], total: A.pts, tix: A.tix, next: ARANK_AT[A.rank + 1] ?? null })
  const w = oppSnap.gear.weapon, s = oppSnap.gear.shield
  const foe = { k: 'duel', n: f.n, boss: false, max: f.max, model3: opp.model3, wp: w ? { nm: w.nm, r: w.r } : null, sh: s ? { nm: s.nm } : null }
  const snap = { gold: H.gold, xp: H.xp, lvl: H.lvl, pts: H.pts, keys: H.keys, scrap: H.scrap, valor: H.valor }
  return { mode: 'arena', tier: t, won, maxLife: d.maxLife, arena: { ...res, offers: A.offers.map(pub) },
    encs: [{ foe, hp0: d.maxLife, sh0: sim.sh0, ev: sim.ev, end: sim.end, rew: { gold: res.gold || 0, xp: 0, ups: 0, snap } }] }
}

/* ---------- daily quests: six goals that reset at midnight (Chicago); each pays out, and finishing all six pays a bonus ---------- */
const QUESTS = [
  { k: 'main', need: 3 }, { k: 'rift', need: 1 }, { k: 'boss', need: 1 },
  { k: 'arena', need: 5 }, { k: 'gem', need: 1 }, { k: 'sock', need: 1 }, { k: 'fjord', need: 2 }, { k: 'crypt', need: 2 }]
// quests for places you have not opened yet are left out, so the finish-all bonus never needs them
const cryptOpen = (H: any) => ((H.fjord && H.fjord.best) || 1) - 1 >= G.CRYPT_AT
const activeQ = (H: G.State) => QUESTS.filter((q) => (q.k !== 'fjord' || H.best >= G.FJ_UNLOCK) && (q.k !== 'crypt' || cryptOpen(H)))
function dq(H: G.State) { const d = chiDay(); if (!H.daily || H.daily.day !== d) H.daily = { day: d, p: {}, got: {} }; return H.daily }
function qAdd(H: G.State, k: string, n = 1) { const D = dq(H), Q = QUESTS.find((q) => q.k === k)!; D.p[k] = Math.min(Q.need, (D.p[k] || 0) + n) }
function qClaim(H: G.State, k: string) {
  const D = dq(H), best = Math.max(1, H.best), gem = (t: number) => { const g = G.rollGem(t); H.gems[g] = (H.gems[g] || 0) + 1; return G.gemName(g) }
  if (k === 'all') {
    if (D.got.all) no('Bonus already claimed today.')
    if (!activeQ(H).every((q) => D.got[q.k])) no('Claim all your quests first.')
    D.got.all = true; H.keys++; H.valor += 50; return { reward: '1 boss key and 50 Valor' }
  }
  const Q = QUESTS.find((q) => q.k === k); if (!Q) no('Unknown quest.')
  if (D.got[k]) no('Already claimed today.'); if ((D.p[k] || 0) < Q!.need) no('That quest is not finished yet.')
  D.got[k] = true
  switch (k) {
    case 'main': { const g = 40 * best; H.gold += g; return { reward: `${g} gold` } }
    case 'rift': H.valor += 25; return { reward: '25 Valor' }
    case 'boss': return { reward: gem(best) }
    case 'arena': H.valor += 30; return { reward: '30 Valor' }
    case 'gem': return { reward: gem(best + 4) }
    case 'fjord': H.valor += 30; return { reward: '30 Valor' }
    case 'crypt': { const r = petXP(H, 1500); if (r) return { reward: `1,500 XP for your companion${r.up ? ` (now level ${r.l})` : ''}` }; H.valor += 30; return { reward: '30 Valor' } }
    default: { const g = 40 * best; H.gold += g; return { reward: `${g} gold` } }
  }
}

/* ---------- achievements: lifetime goals, each paid once; gem rewards are recorded in ach_claims so they can't repeat ---------- */
const nLooks = (H: G.State, r: number) => Object.keys(H.ward || {}).filter((k) => k.endsWith('|' + r)).length
const ACH: { k: string, ok: (H: G.State) => boolean, gems?: number, valor?: number, gold?: number, title?: string }[] = [
  { k: 'st10', ok: (H) => H.best >= 10, gems: 10 }, { k: 'st25', ok: (H) => H.best >= 25, gems: 15 }, { k: 'st50', ok: (H) => H.best >= 50, gems: 25 },
  { k: 'st75', ok: (H) => H.best >= 75, gems: 40 }, { k: 'st100', ok: (H) => H.best >= 100, gems: 60, title: 'Mountain Breaker' },
  { k: 'lv25', ok: (H) => H.lvl >= 25, valor: 50 }, { k: 'lv50', ok: (H) => H.lvl >= 50, valor: 100 }, { k: 'lv100', ok: (H) => H.lvl >= 100, valor: 250, title: 'Ageless' },
  { k: 'rf25', ok: (H) => H.endless.best >= 25, valor: 50 }, { k: 'rf50', ok: (H) => H.endless.best >= 50, valor: 100 },
  { k: 'rf100', ok: (H) => H.endless.best >= 100, gems: 50, title: 'Riftwalker' },
  { k: 'ar1', ok: (H) => (H.arena.top || 0) >= 1, valor: 50 }, { k: 'ar2', ok: (H) => (H.arena.top || 0) >= 2, valor: 100 },
  { k: 'ar3', ok: (H) => (H.arena.top || 0) >= 3, gems: 30 }, { k: 'ar4', ok: (H) => (H.arena.top || 0) >= 4, gems: 60 },
  { k: 'lg1', ok: (H) => nLooks(H, 3) >= 1, gold: 100 }, { k: 'my1', ok: (H) => nLooks(H, 4) >= 1, gems: 20, title: 'Mythbearer' },
  { k: 'my5', ok: (H) => nLooks(H, 4) >= 5, gems: 40 },
  { k: 'fj5', ok: (H) => ((H as any).fjord?.best || 1) > 5, gems: 25, title: 'Knightsbane' }, { k: 'fj25', ok: (H) => ((H as any).fjord?.best || 1) > 25, valor: 150 },
  { k: 'fj50', ok: (H) => ((H as any).fjord?.best || 1) > 50, gems: 50, title: 'Rimewalker' },
  { k: 'set6', ok: (H) => Object.values(G.setCount(G.worn(H))).some((n) => n >= 6), gems: 40, title: 'Fully Forged' },
  { k: 'pets4', ok: (H) => (((H as any).pet || {}).own || []).length >= 4, gems: 25 },
  { k: 'crw', ok: (H) => ((H as any).crypt?.best || 1) > 5, valor: 50 },
  { k: 'cr10', ok: (H) => ((H as any).crypt?.best || 1) > 10, gems: 20 }, { k: 'cr25', ok: (H) => ((H as any).crypt?.best || 1) > 25, valor: 150 },
  { k: 'cr50', ok: (H) => ((H as any).crypt?.best || 1) > 50, gems: 50, title: 'Beastmaster' },
  { k: 'evo3', ok: (H) => Object.values(((H as any).pet || {}).lv || {}).some((x: any) => x && x.l >= G.PET_MAX), gems: 40, title: 'Legend Tamer' }]
async function achClaim(uid: string, H: G.State, k: string, cache: any) {
  const A = ACH.find((x) => x.k === k); if (!A) no('Unknown achievement.')
  H.ach = H.ach || {}; if (H.ach[k]) no('Already claimed.'); if (!A!.ok(H)) no('Not reached yet.')
  const got: string[] = []
  if (A!.gems) {
    // the database step runs once even if the save has to be retried
    if (cache.paid === undefined) { const { data, error } = await admin.rpc('claim_ach_for', { p_user: uid, p_ach: k, p_gems: A!.gems }); if (error) throw error; cache.paid = data !== null }
    if (cache.paid) got.push(`${A!.gems} gems`)
  }
  if (A!.valor) { H.valor += A!.valor; got.push(`${A!.valor} Valor`) }
  if (A!.gold) { const g = A!.gold * Math.max(1, H.best); H.gold += g; got.push(`${g} gold`) }
  if (A!.title) { H.titles['ach_' + k] = A!.title; got.push(`the title "${A!.title}"`) }
  H.ach[k] = true
  return { reward: got.join(' and ') || 'nothing new (already given)' }
}

/* ---------- actions ---------- */
function gainXP(H: G.State, x: number) { H.xp += x; let up = 0; while (H.xp >= G.need(H.lvl)) { H.xp -= G.need(H.lvl); H.lvl++; H.pts += 5; up++ } return up }

function petXP(H: any, x: number) {
  const P = H.pet, k = P && P.k; if (!k || !G.PETS[k]) return null
  const L = P.lv[k] = P.lv[k] || { l: 1, x: 0 }, e0 = G.petEvo(L.l); let up = 0
  if (L.l >= G.PET_MAX) return { k, l: L.l, x: 0, up: 0 }
  L.x += Math.round(x); while (L.l < G.PET_MAX && L.x >= G.petNeed(L.l)) { L.x -= G.petNeed(L.l); L.l++; up++ }
  if (L.l >= G.PET_MAX) L.x = 0
  const r: any = { k, l: L.l, x: Math.round(x), up }; if (G.petEvo(L.l) > e0) r.evo = G.petEvo(L.l); return r
}
// companion gear: kept up to the cap, past it salvaged for scrap
function keepPG(H: any, it: any) { if (H.pitems.length >= G.PG_CAP) { const v = G.pgSalv(it); H.scrap += v; return { name: it.name, r: it.r, scrapped: true } } H.pitems.push(it); return { name: it.name, r: it.r, id: it.id } }

function runCrypt(H: G.State) {
  const Fj: any = (H as any).fjord || { best: 1 }
  if ((Fj.best || 1) - 1 < G.CRYPT_AT) no(`Clear Frozen Fjord stage ${G.CRYPT_AT} to open the Frost Crypt.`)
  const P: any = (H as any).pet; if (!P || !G.PETS[P.k]) no('Call a companion at the den first: only animals go into the Frost Crypt.')
  const C: any = (H as any).crypt = (H as any).crypt || { floor: 1, best: 1 }, floor = C.floor, tier = G.cryptTier(floor)
  const d = G.soloStats(H, G.calc(H, G.worn(H), tier)), N = 3, encs: any[] = []
  let hp = d.maxLife, won = true
  for (let e = 0; e < N; e++) {
    const last = e === N - 1, f = G.spawnCrypt(tier, floor, last)
    const sim = G.fight(d, f, hp, false, false)
    const enc: any = { foe: { k: f.k, n: f.n, boss: f.boss, max: f.max }, hp0: Math.round(hp * 100) / 100, sh0: 0, ev: sim.ev, end: sim.end }
    encs.push(enc)
    if (!sim.end.win) { won = false; break }
    const gold = Math.round(G.rand(3, 6) * tier * (last ? 4 : 1)); H.gold += gold
    const px = petXP(H, tier * 6 * (last ? 3 : 1))
    const gear: any[] = []
    if (Math.random() < (last ? (floor % 5 === 0 ? 1 : .35) : .12)) gear.push(keepPG(H, G.genPetGear(H, tier, last, floor % 5 === 0 && last ? 2 + (Math.random() < .3 ? 1 : 0) + (Math.random() < .03 ? 1 : 0) : undefined)))
    enc.rew = { gold, xp: 0, ups: 0, pxp: px, pgear: gear, snap: { gold: H.gold, xp: H.xp, lvl: H.lvl, pts: H.pts, keys: H.keys, scrap: H.scrap } }
    if (!last) hp = Math.min(d.maxLife, sim.hp + d.maxLife * .3)
  }
  if (won) { C.floor++; C.best = Math.max(C.best, C.floor); qAdd(H, 'crypt') }
  return { mode: 'crypt', tier, floor, won, encs, maxLife: d.maxLife, pet: P.k }
}

function runFjord(H: G.State) {
  if (H.best < G.FJ_UNLOCK) no(`Reach Main Path stage ${G.FJ_UNLOCK} to sail to the Frozen Fjord.`)
  const F: any = H.fjord = H.fjord || { stage: 1, best: 1 }, stage = F.stage, tier = G.fjTier(stage)
  const d = G.calc(H, G.worn(H), tier), hasSh = !!G.worn(H).shield, N = 4, encs: any[] = []
  let hp = d.maxLife, und = false, won = true
  for (let e = 0; e < N; e++) {
    const last = e === N - 1, f = G.spawnFjord(tier, stage, last), knight = f.k === 'bknight'
    const sim = G.fight(d, f, hp, und, hasSh); und = sim.und
    const enc: any = { foe: { k: f.k, n: f.n, boss: f.boss, max: f.max }, hp0: Math.round(hp * 100) / 100, sh0: sim.sh0, ev: sim.ev, end: sim.end }
    encs.push(enc)
    if (!sim.end.win) { won = false; break }
    const xp = Math.round(14 * tier * (last ? 5 : 1) * (knight ? 1.5 : 1)), gold = Math.round(G.rand(5, 9) * tier * (last ? 6 : 1) * (knight ? 1.5 : 1))
    H.gold += gold; const ups = gainXP(H, xp)
    // the Black Knight favours Dread pieces, everything else in the fjord favours Rime
    const n = knight ? 3 : last ? 2 : (Math.random() < .45 ? 1 : 0), drops: any[] = []
    for (let i = 0; i < n; i++) drops.push(G.gen(H, tier, last, null, knight, knight ? 'Dread' : 'Rime'))
    const gems: string[] = []; if (Math.random() < (last ? 1 : .25)) gems.push(G.rollGem(tier))
    gems.forEach((k) => H.gems[k] = (H.gems[k] || 0) + 1)
    const key = knight; if (key) H.keys++
    let auto = 0, sv = 0; const kept: number[] = []
    drops.forEach((it) => {
      G.unlock(H, it)
      if ((H.autoScrap !== false && !G.better(H, it, tier)) || H.items.length >= G.capN(H)) { sv += G.salv(it); auto++ }
      else { H.items.push(it); kept.push(it.id) }
    })
    H.scrap += sv
    const best = [...drops].sort((a, b) => b.r - a.r)[0]
    const pxp = petXP(H, tier * 2 * (last ? 3 : 1)), pgear: any[] = []
    if ((H as any).pet?.k && (knight || (last && Math.random() < .3))) pgear.push(keepPG(H, G.genPetGear(H, tier, true)))
    enc.rew = { gold, xp, ups, key, auto, sv, gems: gems.map(G.gemName), kept, best: best ? { name: best.name, r: best.r, n: drops.length } : null, pxp, pgear,
      snap: { gold: H.gold, xp: H.xp, lvl: H.lvl, pts: H.pts, keys: H.keys, scrap: H.scrap } }
    if (!last) hp = Math.min(d.maxLife, sim.hp + d.maxLife * .25)
  }
  if (won) { F.stage++; F.best = Math.max(F.best, F.stage); qAdd(H, 'fjord') }
  return { mode: 'fjord', tier, stage, won, encs, maxLife: d.maxLife }
}

function runFight(H: G.State, body: any): any {
  let m = String(body.mode || 'main'), replay = false, tier: number
  if (m === 'endless') return runEndless(H)
  if (m === 'fjord') return runFjord(H)
  if (m === 'crypt') return runCrypt(H)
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
    const pxp = petXP(H, tier * (f.boss ? 3 : 1))
    enc.rew = { gold, xp, ups, key, auto, sv, gems: gems.map(G.gemName), kept, best: best ? { name: best.name, r: best.r, n: drops.length } : null, pxp,
      snap: { gold: H.gold, xp: H.xp, lvl: H.lvl, pts: H.pts, keys: H.keys, scrap: H.scrap } }
    if (e < N - 1) hp = Math.min(d.maxLife, sim.hp + d.maxLife * .25)
  }
  if (won && m === 'main' && !replay) { H.stage++; H.best = Math.max(H.best, H.stage) }
  if (won && m === 'main') qAdd(H, 'main'); if (m === 'boss') qAdd(H, 'boss'); if (won && m === 'gem') qAdd(H, 'gem')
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
    case 'socket': { const x = needIt(), j = int(b.j, 0, 9), g = String(b.g || ''); if (!H.gems[g]) no('You have none of that crystal.'); if (j >= (x.sock || []).length || x.sock[j]) no('That socket is not free.'); H.gems[g]--; x.sock[j] = g; qAdd(H, 'sock'); return {} }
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
    case 'quest': return qClaim(H, String(b.k || ''))
    case 'pet': {
      // adopt a companion (the first is free; more open at Frozen Fjord stages 10, 20 and 30) or call an adopted one
      const k = String(b.k || ''); if (!G.PETS[k]) no('Unknown companion.'); if (H.best < G.FJ_UNLOCK) no('Companions live at the Frozen Fjord camp.')
      const P: any = (H as any).pet = (H as any).pet || { k: '', own: [] }
      if (!P.own.includes(k)) { if (P.own.length >= G.petSlots(H)) no(`Clear Frozen Fjord stage ${G.PET_AT[P.own.length - 1]} to adopt another companion.`); P.own.push(k) }
      P.k = k; return { pet: k }
    }
    case 'pfeed': {
      // treats: 100 scrap = 150 XP, or the 10 lowest crystals (40 / 90 / 200 / 450 / 1000 XP each by tier)
      const P: any = (H as any).pet, k = String(b.k || ''); if (!P || !P.own.includes(k)) no('Adopt that companion first.')
      if (G.petLv(H, k) >= G.PET_MAX) no('That companion is already level 50.')
      const was = P.k; P.k = k; let xp = 0, used = ''
      if (b.what === 'gems') {
        const have = Object.entries(H.gems).filter(([, c]) => c > 0).sort((a, c) => +a[0].split(':')[1] - +c[0].split(':')[1]); let left = 10, n = 0
        for (const [g, c] of have) { const u = Math.min(c, left); H.gems[g] -= u; left -= u; n += u; xp += u * [40, 90, 200, 450, 1000][+g.split(':')[1]]; if (!left) break }
        if (!n) { P.k = was; no('You have no crystals to feed.') } used = `${n} crystal${n > 1 ? 's' : ''}`
      } else {
        const packs = int(b.n ?? 1, 1, 100); if (H.scrap < packs * 100) { P.k = was; no('Not enough scrap.') } H.scrap -= packs * 100; xp = packs * 150; used = `${packs * 100} scrap`
      }
      const r = petXP(H, xp); P.k = was; return { fed: r, used }
    }
    case 'pequip': {
      const P: any = (H as any).pet, k = String(b.k || ''); if (!P || !P.own.includes(k)) no('Adopt that companion first.')
      const it = (H as any).pitems.find((x: any) => x.id === int(b.id, 0, 1e9)); if (!it) no('That gear is gone.')
      for (const kk in P.gear) for (const sl in P.gear[kk]) if (P.gear[kk][sl] === it.id) delete P.gear[kk][sl]
      P.gear[k] = P.gear[k] || {}; P.gear[k][it.slot] = it.id; it.new = false; return {}
    }
    case 'punequip': { const P: any = (H as any).pet, k = String(b.k || ''), sl = String(b.slot || ''); if (P?.gear?.[k]) delete P.gear[k][sl]; return {} }
    case 'pgup': {
      const it = (H as any).pitems.find((x: any) => x.id === int(b.id, 0, 1e9)); if (!it) no('That gear is gone.'); if ((it.upg || 0) >= 5) no('Fully upgraded.')
      const g = G.pgUpGold(it), sc = G.pgUpScrap(it); if (H.gold < g || H.scrap < sc) no('Not enough gold or scrap.')
      H.gold -= g; H.scrap -= sc; it.upg = (it.upg || 0) + 1; return { upg: it.upg }
    }
    case 'pgreroll': {
      const it = (H as any).pitems.find((x: any) => x.id === int(b.id, 0, 1e9)); if (!it) no('That gear is gone.')
      const k = String(b.s || ''); if (it.s[k] == null) no('No such stat.'); const c = G.pgRerollCost(it); if (H.scrap < c) no('Not enough scrap.')
      const pool = G.pgPool(it.slot).filter((x: string) => x === k || it.s[x] == null), nk = G.pick(pool); H.scrap -= c; it.rr = (it.rr || 0) + 1
      const s2: Record<string, number> = {}; for (const x in it.s) s2[x === k ? nk : x] = x === k ? G.pgRoll(nk, it.r, it.st) : it.s[x]; it.s = s2; return { stat: nk }
    }
    case 'psalv': {
      const P: any = (H as any).pet, id = int(b.id, 0, 1e9), it = (H as any).pitems.find((x: any) => x.id === id); if (!it) no('That gear is gone.')
      for (const kk in P.gear) for (const sl in P.gear[kk]) if (P.gear[kk][sl] === id) no('Take it off first.')
      const v = G.pgSalv(it); H.scrap += v; (H as any).pitems = (H as any).pitems.filter((x: any) => x.id !== id); return { scrap: v }
    }
    case 'points': {
      // several attribute points at once (the game batches quick clicks)
      const add: Record<string, number> = {}; let n = 0
      for (const k of ['str', 'dex', 'vit']) { add[k] = int(b[k] ?? 0, 0, 5000); n += add[k] }
      if (n < 1) no('No points chosen.'); if (H.pts < n) no('Not enough points to spend.')
      H.pts -= n; for (const k in add) (H.attr as any)[k] += add[k]; return {}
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
    case 'prefs': { if (b.autoScrap != null) H.autoScrap = !!b.autoScrap; if (b.lairT != null) H.lairT = int(b.lairT, 1, Math.max(1, H.stage - 1)); return {} }
    case 'reset': {
      const keep = { stashBonus: H.stashBonus, bonus: H.bonus, keys: Math.max(1, H.keys), titles: H.titles, title: H.title, guide: H.guide, ach: H.ach }
      const F = G.fresh(); Object.keys(H).forEach((k) => delete (H as any)[k]); Object.assign(H, F, keep); G.starter(H); return {}
    }
    default: no('Unknown action.')
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const T0 = performance.now(), tm: Record<string, number> = {}, cold = !WARM; WARM = true
  let last = T0; const mark = (k: string) => { const n = performance.now(); tm[k] = Math.round(n - last); last = n }
  let act_ = ''
  try {
    // who the token claims to be, read without checking yet: only used to start reading that hero early
    let claimed = ''
    try { const t = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').split('.')[1]; claimed = JSON.parse(atob(t.replace(/-/g, '+').replace(/_/g, '/'))).sub || '' } catch (_e) { /* no early read */ }
    const early = /^[0-9a-f-]{36}$/.test(claimed) ? Promise.resolve(admin.from('game_state').select('state,version').eq('user_id', claimed).maybeSingle()) : null
    early?.catch(() => {})
    const user = await whoIs(req, async () => {
      const sb = createClient(URL_, envKey('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY'), { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false } })
      const { data } = await sb.auth.getUser(); return data.user
    })
    mark('auth')
    if (!user) return json({ error: 'Please sign in first.' }, 401)
    const uid = user.id, body = await req.json().catch(() => ({})), a = String(body.action || 'state')
    act_ = a + (body.mode ? ':' + body.mode : '')
    const extra: any = {}
    if (a === 'shop') {
      const item = String(body.item); if (user.is_anonymous) return json({ error: 'Add your email to use the store.' }, 400)
      const { data: left, error } = await admin.rpc('spend_gems_for', { p_user: uid, p_item: item })
      if (error) return json({ error: error.message }, 400)
      extra.gems = left; extra.item = item
    }
    if (a === 'guide') {
      // 5 gems for reading a section of the guide, once per section per account (the database keeps the record)
      const sec = String(body.k || '')
      if (!['drops', 'gear', 'powers', 'crystals', 'modes', 'stats'].includes(sec)) return json({ error: 'Unknown guide section.' }, 400)
      const { data: left, error } = await admin.rpc('claim_guide_for', { p_user: uid, p_section: sec })
      if (error) throw error
      extra.guide = sec; extra.paid = left !== null
    }
    mark('before')
    // the gem wallet is read alongside the hero rather than after the save
    const achCache: any = {}
    const walletQ = Promise.resolve(admin.from('wallets').select('gems').eq('user_id', uid).maybeSingle())
    let login: any = null
    for (let tries = 0; tries < 4; tries++) {
      const { H, v } = await loadState(uid, tries === 0 && user.id === claimed ? early : null)
      mark('load')
      let out: any = {}, titleCheck: string | null = null, marked = false
      if (a === 'state') {
        // the daily key and the one-time sign-up bonus are claimed by the server clock, but only asked for when
        // the save says they may be due: most launches skip both database calls
        if (!login) {
          const today = chiDay(), H0: any = H, needDaily = H0.loginDay !== today, needBonus = !user.is_anonymous && !(H.bonus as any).signup
          const [d, b] = await Promise.all([needDaily ? admin.rpc('claim_daily_for', { p_user: uid }) : null, needBonus ? admin.rpc('claim_signup_bonus_for', { p_user: uid }) : null])
          login = { today, needDaily, needBonus, daily: !!d?.data, bonus: !!b?.data }
          if (login.daily) extra.daily = true; if (login.bonus) extra.bonus = true
        }
        if (login.daily) H.keys++; if (login.bonus) H.keys++
        if (login.needDaily) { (H as any).loginDay = login.today; marked = true }
        if (login.needBonus && (login.bonus || user.email)) { (H.bonus as any).signup = true; marked = true }
        titleCheck = await weeklyTitles(uid, H); if (titleCheck) extra.title = titleCheck
      }
      else if (a === 'shop') { if (extra.item === 'key') H.keys++; if (extra.item === 'stash') H.stashBonus = (H.stashBonus || 0) + 10; if (extra.item === 'gold') { out.gold = 250 * Math.max(1, H.stage); H.gold += out.gold } }
      else if (a === 'guide') { H.guide = H.guide || {}; H.guide[extra.guide] = true; out.reward = extra.paid ? '5 gems' : '' }
      else if (a === 'ach') out = await achClaim(uid, H, String(body.k || ''), achCache)
      else if (a === 'arena') out = await arenaOpen(uid, H)
      else if (a === 'fight' && body.mode === 'arena') out = await arenaFight(uid, H, body)
      else if (a === 'fight') out = runFight(H, body)
      else out = act(H, a, body)
      mark('work')
      const changed = a !== 'state' || extra.daily || extra.bonus || titleCheck !== null || marked
      if (changed && !(await saveState(uid, H, v))) continue
      mark('save')
      // leaderboards are updated after the reply goes out, so the player does not wait for them
      const boards = Promise.all([
        a === 'fight' && out.endless ? endlessBoard(uid, H, out.endless.week, out.endless.reached) : null,
        a === 'fight' && out.mode === 'crypt' && out.won ? cryptBoard(uid, H, out.floor) : null,
        a === 'fight' || a === 'look' || a === 'reset' || a === 'equip' || a === 'unequip' || a === 'upgrade' ? board(uid, H) : null]).catch((e) => console.error('boards', e))
      const ER = (globalThis as any).EdgeRuntime
      if (ER && ER.waitUntil) ER.waitUntil(boards); else await boards
      const { data: w } = a === 'shop' || a === 'guide' || a === 'ach' ? await admin.from('wallets').select('gems').eq('user_id', uid).maybeSingle() : await walletQ
      mark('after')
      // ver: the save number, so the game can ignore a reply older than one it has already shown
      const resp = json({ ok: true, ver: changed ? v + 1 : v, state: H, ...extra, ...out, wallet: w ? w.gems : 0, guest: !!user.is_anonymous, email: user.email ?? null })
      tm.json = Math.round(performance.now() - last)
      console.log('timing ' + JSON.stringify({ a: act_, cold, total: Math.round(performance.now() - T0), ...tm }))
      return resp
    }
    return json({ error: 'Busy, please try again.' }, 409)
  } catch (e) {
    if (e instanceof Nope) return json({ error: e.message }, 400)
    console.error(e)
    return json({ error: 'Server error: ' + String((e as Error).message ?? e) }, 500)
  }
})
