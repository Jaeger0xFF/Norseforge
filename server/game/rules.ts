// Norseforge game rules. The server is the only place these run for real;
// the game in the browser has a copy of the numbers only to show stats.
// deno-lint-ignore-file no-explicit-any

export const RAR = [
  { n: 'Common', a: 0, p: 0, x: 1 }, { n: 'Magic', a: 2, p: 0, x: 2 },
  { n: 'Rare', a: 3, p: 0, x: 4 }, { n: 'Legendary', a: 4, p: 1, x: 12 },
  { n: 'Mythic', a: 4, p: 2, x: 40 }]
export const SLOTS = ['helmet', 'chest', 'gloves', 'pants', 'boots', 'weapon', 'shield', 'wings']
const BN: Record<string, string[]> = {
  helmet: ['Helm', 'Greathelm', 'Coif', 'Hood', 'Seeress Hat'], chest: ['Cuirass', 'Hauberk', 'Breastplate', 'Tunic', 'Berserker Pelt', 'Jarl Coat'], gloves: ['Gauntlets', 'Gloves', 'Grips', 'Bracers', 'Jarl Cuffs'],
  pants: ['Legguards', 'Greaves', 'Trousers', 'Chausses'], boots: ['Boots', 'Sabatons', 'Treads', 'Striders'], weapon: ['Longsword', 'War Axe', 'Mace', 'Seax', 'Bearded Axe', 'Stone Club', 'Jarl Sabre'],
  shield: ['Round Shield', 'Kite Shield', 'Buckler', 'Tower Shield'], wings: ['Feathered Wings', 'Bone Wings', 'Ember Wings', 'Void Wings', 'Crystal Wings'] }
// Legendary and Mythic gear can also come from the Dread (black knight) or Rime (frost) sets
const BN3: Record<string, string[]> = { helmet: ['Dread Helm', 'Rime Helm'], chest: ['Dread Plate', 'Rime Plate'], gloves: ['Dread Gauntlets', 'Rime Fists'], pants: ['Dread Legplates', 'Rime Legguards'],
  boots: ['Dread Sabatons', 'Rime Stompers'], weapon: ['Dread Blade', 'Dread Greatsword', 'Rime Axe', 'Rime Greataxe'], shield: ['Dread Shield', 'Rime Shield'] }
// Set bonuses, for pieces of one set worn together:
// Dread 2: +10% life steal · 4: hits may frighten the foe (it freezes in place 1 s) · 6: +40% damage while below half life
// Rime 2: +15% armor · 4: hits may freeze the foe (its attacks slow by 40% for 3 s) · 6: +50% crit damage against frozen foes
// Companions fight beside the hero: an attack every iv seconds for m x the hero's hit, plus a power
// wolf: bites may bleed · raven: +6% crit chance · stag: antler blows heal you 3% of your life
// dragon: fire breath scorches the foe, which then takes 10% more damage from you for 3 s
export const PETS: Record<string, { iv: number, m: number }> = { wolf: { iv: 1.1, m: .3 }, raven: { iv: 1.6, m: .45 }, stag: { iv: 1.8, m: .55 }, dragon: { iv: 2.0, m: .6 } }
export const PET_AT = [10, 20, 30]
// Companion upgrades: each companion levels up on its own (to 50) from fights and treats, evolves at 10, 25 and 50,
// and wears gear (collar, helm, saddle). Levels raise its damage, speed and power; level 50 unlocks a second power:
// wolf bites may freeze · raven every 4th dive is a lightning strike (x3) · stag saves its master once a fight · dragon fire burns
export const PET_MAX = 50
export const petNeed = (l: number) => Math.round(20 * l ** 1.6)
export const petEvo = (l: number) => l >= 50 ? 3 : l >= 25 ? 2 : l >= 10 ? 1 : 0
export const PG_SLOTS = ['collar', 'helm', 'saddle']
export const PG_STATS: Record<string, [number, number]> = { pdmg: [4, 10], pspd: [3, 6], ppow: [4, 10], plife: [5, 12], parm: [4, 10] }
const PG_POOL: Record<string, string[]> = { collar: ['pdmg', 'ppow', 'pspd'], helm: ['plife', 'parm', 'pdmg'], saddle: ['pspd', 'plife', 'ppow'] }
const PG_NAMES: Record<string, string[]> = { collar: ['Rune Collar', 'Iron Collar', 'Wolfhide Band'], helm: ['Iron Helm', 'Horned Helm', 'Frost Mask'], saddle: ['War Saddle', 'Rune Saddle', 'Bone Harness'] }
export const PG_CAP = 40
export function genPetGear(H: any, st: number, boss: boolean, r?: number) {
  const rr = r ?? rollR(boss, false, st), slot = pick(PG_SLOTS), pool = [...PG_POOL[slot]], n = rr >= 3 ? 3 : rr >= 1 ? 2 : 1, s: Record<string, number> = {}
  for (let i = 0; i < n; i++) { const k = pool.splice(Math.floor(Math.random() * pool.length), 1)[0]; s[k] = pgRoll(k, rr, st) }
  const nm = pick(PG_NAMES[slot]), name = rr === 4 ? `Mythic ${nm}` : rr === 3 ? `Legendary ${nm}` : rr === 2 ? `${pick(PRE[2])} ${nm}` : `${pick(PRE[rr])} ${nm}`
  return { id: H.next++, slot, r: rr, st, nm, name, s, new: true, m2: 1 }
}
// Mythic stats roll from the top of the range and higher (x2.4 to x3.1 of the top), so a Mythic always beats a Legendary from the same stage (at most x2.2 of the top)
export const pgRoll = (k: string, r: number, st: number) => { const [lo, hi] = PG_STATS[k], v = r === 4 ? rand(hi, hi * 1.3) * 2.4 : rand(lo, hi) * (1 + .4 * r); return Math.round(v * (1 + Math.min(st, 150) / 150) * 10) / 10 }
// moves a Mythic stat rolled the old way (x2.6 of the range) onto the new scale, keeping how good the roll was
export const pgMyth = (k: string, v: number, st: number) => { const [lo, hi] = PG_STATS[k], sf = 1 + Math.min(st, 150) / 150, q = Math.min(1, Math.max(0, (v / (2.6 * sf) - lo) / (hi - lo))); return Math.round(hi * (1 + .3 * q) * 2.4 * sf * 10) / 10 }
export const pgPool = (slot: string) => PG_POOL[slot]
// companion gear upgrades: up to +5, each adding 8% to every stat on the piece (like hero gear); rerolling one stat costs scrap
export const pgUpGold = (it: any) => 60 * ((it.upg || 0) + 1) * Math.ceil(RAR[it.r].x / 2) * (1 + Math.floor(it.st / 10))
export const pgUpScrap = (it: any) => 8 * ((it.upg || 0) + 1) * Math.ceil(RAR[it.r].x / 2)
export const pgRerollCost = (it: any) => Math.ceil(RAR[it.r].x / 2) * 4 * ((it.rr || 0) + 1)
export const pgSalv = (it: any) => RAR[it.r].x * 2 * (1 + (it.upg || 0))
export function petLv(H: any, k: string) { const P = H.pet || {}; return (P.lv && P.lv[k] && P.lv[k].l) || 1 }
export function petMods(H: any, k: string) {
  const P = H.pet || {}, lv = petLv(H, k), g: Record<string, number> = { pdmg: 0, pspd: 0, ppow: 0, plife: 0, parm: 0 }, eq = (P.gear && P.gear[k]) || {}
  for (const sl of PG_SLOTS) { const it = (H.pitems || []).find((x: any) => x.id === eq[sl]); if (it) for (const st in it.s) g[st] += it.s[st] * (1 + .08 * (it.upg || 0)) }
  return { pl: lv, pevo: petEvo(lv), pm: (1 + .04 * (lv - 1)) * (1 + g.pdmg / 100), pspd: (1 + .006 * (lv - 1)) * (1 + g.pspd / 100), ppow: (1 + (lv - 1) / 49) * (1 + g.ppow / 100), plife: g.plife, parm: g.parm }
}
export const petSlots = (H: any) => { const cl = ((H.fjord && H.fjord.best) || 1) - 1; return 1 + PET_AT.filter((n) => cl >= n).length }
export const SETS = ['Dread', 'Rime']
export const setOf = (it: any) => it && it.r >= 3 && typeof it.nm === 'string' ? SETS.find((k) => it.nm.startsWith(k + ' ')) || null : null
export function setCount(g: Record<string, any>) { const n: Record<string, number> = { Dread: 0, Rime: 0 }; for (const sl of SLOTS) { const k = setOf(g[sl]); if (k) n[k]++ } return n }
export const AF: Record<string, { a: number, b: number, p: number }> = {
  str: { a: 3, b: 8, p: .8 }, dex: { a: 3, b: 8, p: .8 }, vit: { a: 3, b: 8, p: .8 }, life: { a: 10, b: 25, p: 4 },
  dmg: { a: 1, b: 3, p: .6 }, arm: { a: 3, b: 8, p: 1.5 }, spd: { a: 3, b: 8, p: 0 }, crit: { a: 1.5, b: 5, p: 0 },
  cdmg: { a: 8, b: 25, p: 0 }, leech: { a: 1, b: 3, p: 0 }, block: { a: 3, b: 8, p: 0 }, dodge: { a: 2, b: 5, p: 0 } }
export const POOL: Record<string, string[]> = {
  weapon: ['dmg', 'str', 'dex', 'crit', 'cdmg', 'spd', 'leech'], shield: ['arm', 'vit', 'life', 'block', 'str'], helmet: ['arm', 'vit', 'life', 'crit', 'dex'],
  chest: ['arm', 'vit', 'life', 'str', 'leech'], gloves: ['spd', 'crit', 'cdmg', 'dmg', 'dex', 'str'], pants: ['arm', 'vit', 'life', 'dex', 'str'], boots: ['arm', 'vit', 'dex', 'spd', 'life'],
  wings: ['vit', 'dex', 'dodge', 'spd', 'arm', 'crit'] }
const BASE: Record<string, [string, number, number][]> = {
  weapon: [['dmg', 4, 1.6]], shield: [['arm', 6, 2], ['block', 15, 0]], helmet: [['arm', 4, 1.2]], chest: [['arm', 8, 2.5]], gloves: [['arm', 3, 1]],
  pants: [['arm', 6, 1.8]], boots: [['arm', 3, 1]], wings: [['life', 15, 4], ['dodge', 4, 0]] }
export const POW: Record<string, string> = { vamp: 'Bloodthirst', thorns: 'Brambles', execute: 'Headsman', frenzy: 'Frenzy', bulwark: 'Bulwark',
  twin: 'Twin Strike', rage: 'Berserker', undying: 'Undying', crush: 'Crushing Blows' }
export const GEM: Record<string, { n: string, s: string, v: number }> = {
  ruby: { n: 'Ruby', s: 'life', v: 10 }, sapphire: { n: 'Sapphire', s: 'cdmg', v: 4 }, emerald: { n: 'Emerald', s: 'crit', v: 1 },
  topaz: { n: 'Topaz', s: 'dmg', v: 1 }, amethyst: { n: 'Amethyst', s: 'arm', v: 4 }, diamond: { n: 'Diamond', s: 'spd', v: 1.5 } }
export const GT = ['Chipped', 'Flawed', 'Regular', 'Flawless', 'Royal'], GM = [1, 2, 3.5, 5.5, 8]
export const ENCS: Record<string, number> = { main: 4, boss: 1, gem: 5 }
const MYTH = ['Starfall', 'Worldsplitter', 'Eclipse', 'Godshard', 'Nightcrown', 'Ragnar’s Oath']
const PRE = [['Worn', 'Plain', 'Rusty', 'Simple'], ['Sturdy', 'Keen', 'Fine', 'Polished'], ['Grim', 'Storm', 'Ashen', 'Blood', 'Frost', 'Iron', 'Raven']]
const SUF = ['of Ruin', 'of the Wolf', 'of Embers', 'of Dusk', 'of Echoes', 'of the Fjord']
const FOES = [{ k: 'skel', n: 'Bone Warrior' }, { k: 'cult', n: 'Ash Cultist' }, { k: 'ogre', n: 'Marsh Ogre' }]
const BOSSES = ['Grimtooth', 'Old Hagra', 'The Hollow Jarl', 'Skarn the Red', 'Mother of Ash']
export const CAP = 60

export const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)]
export const rand = (a: number, b: number) => a + Math.random() * (b - a)
export const gemName = (k: string) => { const [t, i] = k.split(':'); return (+i === 2 ? '' : GT[+i] + ' ') + GEM[t].n }
const gemVal = (k: string) => { const [t, i] = k.split(':'); return GEM[t].v * GM[+i] }
const gemStat = (k: string) => GEM[k.split(':')[0]].s
const flat = (k: string) => k === 'block' || k === 'dodge'
// After stage 30, gear gets 5.5% stronger per stage and enemies grow more slowly, so a well-geared hero
// can keep pushing (about stage 100+), and a perfect one much further. Percent stats do not scale.
export const KNEE = 30
export const gearScale = (st: number) => st <= KNEE ? 1 : 1.055 ** (st - KNEE)
const PCT = ['spd', 'crit', 'cdmg', 'leech', 'block', 'dodge']
export const scaled = (k: string) => !PCT.includes(k)
const grow = (st: number, early: number, late: number) => early ** (Math.min(st, KNEE) - 1) * late ** Math.max(0, st - KNEE)
export const ip = (it: any) => it.st * 10 + it.r * 15 + it.upg * 5
export const need = (l: number) => Math.round(60 * l ** 1.5)
export const upGold = (it: any) => 12 * (it.upg + 1) * Math.ceil(RAR[it.r].x / 2)
export const upScrap = (it: any) => (it.upg + 1) * Math.ceil(RAR[it.r].x / 2) * 2
export const enchCost = (it: any) => Math.ceil(RAR[it.r].x / 2) * 3 * (it.rr + 1)
export const salv = (it: any) => RAR[it.r].x * (1 + it.upg)
export const combCost = (k: string) => 15 * (+k.split(':')[1] + 1) ** 2
// crystal uses: shatter for scrap, blacksmith sockets
export const SHATTER = [1, 3, 8, 20, 50]
export const MAXSOCK = [1, 1, 2, 3, 3]
export const sockCost = (it: any) => 50 * it.st * ((it.sock || []).length + 1)
export const SOCK_CRYSTALS = 5
export function combineAll(H: State) {
  let gold = 0; const made: Record<string, number> = {}
  for (let i = 0; i < 4; i++) for (const t of Object.keys(GEM)) {
    const k = `${t}:${i}`, c = combCost(k)
    while ((H.gems[k] || 0) >= 3 && H.gold >= c) { H.gems[k] -= 3; H.gold -= c; gold += c; const nk = `${t}:${i + 1}`; H.gems[nk] = (H.gems[nk] || 0) + 1; made[nk] = (made[nk] || 0) + 1 }
  }
  return { gold, made }
}

export function fresh() {
  return { name: 'Sigrun', skin: 1, hairS: 2, hairC: 3, beard: 0, paint: 1, cape: 0, lvl: 1, xp: 0, pts: 0, attr: { str: 0, dex: 0, vit: 0 },
    gold: 0, scrap: 0, stage: 1, best: 1, gear: {} as Record<string, number>, items: [] as any[], next: 1, made: false, keys: 1, gems: {} as Record<string, number>,
    lairT: 1, app: {} as Record<string, string>, ward: {} as Record<string, number>, model3: 0, stashBonus: 0, autoScrap: true, bonus: {} as Record<string, boolean>,
    valor: 0, endless: { day: '', best: 0 }, cos: {} as Record<string, boolean>, fx: { aura: false, trail: false }, titles: {} as Record<string, string>, title: '', vkeyDay: '',
    arena: { day: '', tix: 5, pts: 0, rank: 0, top: 0, wins: 0, losses: 0, offers: [] as any[] },
    daily: { day: '', p: {} as Record<string, number>, got: {} as Record<string, boolean> }, guide: {} as Record<string, boolean>, ach: {} as Record<string, boolean>,
    fjord: { stage: 1, best: 1 }, pet: { k: '', own: [] as string[], lv: {} as Record<string, { l: number, x: number }>, gear: {} as Record<string, Record<string, number>> },
    pitems: [] as any[], crypt: { floor: 1, best: 1 } }
}
export type State = ReturnType<typeof fresh>
export const capN = (H: State) => CAP + (H.stashBonus || 0)
export const item = (H: State, id: number) => H.items.find((i) => i.id === id)
export const worn = (H: State) => { const g: Record<string, any> = {}; SLOTS.forEach((s) => g[s] = item(H, H.gear[s])); return g }
export const isOn = (H: State, id: number) => Object.values(H.gear).includes(id)
export const unlock = (H: State, it: any) => { H.ward[`${it.slot}|${it.nm}|${it.r}`] = 1 }

// Drop odds improve with the tier, reaching their best at tier 100:
// Common 55% -> 15%, Magic 30% -> 40%, Rare 13% -> 33%, Legendary 1.5% -> 12%, Mythic 0.05% -> 0.5%.
// Bosses give 5x Mythic and 4x Legendary odds; the Boss Lair another 1.5x.
export function odds(st: number, boss = false, lair = false) {
  const f = Math.min(1, Math.max(0, (st - 1) / 99)), lm = lair ? 1.5 : 1
  const M = .0005 * 10 ** f * (boss ? 5 : 1) * lm, L = Math.min(.6, (.015 + .105 * f) * (boss ? 4 : 1) * lm)
  // Common, Magic and Rare share what is left, in their normal proportions for this tier
  const r0 = .13 + .2 * f, g0 = .30 + .10 * f, c0 = 1 - .0005 * 10 ** f - (.015 + .105 * f) - r0 - g0, k = (1 - M - L) / (c0 + g0 + r0)
  return [c0 * k, g0 * k, r0 * k, L, M]
}
function rollR(boss: boolean, lair: boolean, st: number) {
  const o = odds(st, boss, lair); let r = Math.random()
  for (let i = 4; i > 0; i--) { if (r < o[i]) return i; r -= o[i] }
  return 0
}
export function rollAff(it: any, s: string) { const a = AF[s], g = it.r === 4 || (it.r >= 2 && Math.random() < .08); return { s, v: (rand(a.a, a.b) + a.p * it.st) * (g ? 1.5 : 1) * (scaled(s) ? gearScale(it.st) : 1), g } }
function pickName(slot: string, r: number, pref: string | null) {
  if (r >= 3 && BN3[slot]) {
    const own = pref ? BN3[slot].filter((n) => n.startsWith(pref + ' ')) : []
    if (own.length && Math.random() < .75) return pick(own)
    if (Math.random() < .5) return pick(BN3[slot])
  }
  return pick(BN[slot])
}
export function gen(H: State, st: number, boss: boolean, force?: { r: number, slot: string } | null, lair = false, pref: string | null = null) {
  const r = force ? force.r : rollR(boss, lair, st), slot = force ? force.slot : pick(SLOTS), R0 = RAR[r]
  const it: any = { id: H.next++, slot, r, st, upg: 0, rr: 0, base: BASE[slot].map(([s, v, p]) => ({ s, v: (v + p * st) * (flat(s) ? 1 : gearScale(st)) })), aff: [], pow: [], nm: pickName(slot, r, pref), new: true }
  const pool = [...POOL[slot]]
  for (let i = 0; i < R0.a && pool.length; i++) it.aff.push(rollAff(it, pool.splice(Math.floor(Math.random() * pool.length), 1)[0]))
  it.sock = Array(r === 4 ? 2 : r === 3 ? (Math.random() < .5 ? 2 : 1) : r === 2 ? (Math.random() < .3 ? 1 : 0) : r === 1 ? (Math.random() < .1 ? 1 : 0) : 0).fill(null)
  const pp = Object.keys(POW); for (let i = 0; i < R0.p; i++) it.pow.push(pp.splice(Math.floor(Math.random() * pp.length), 1)[0])
  it.name = r === 4 ? `${pick(MYTH)} ${it.nm}` : r === 3 ? `${it.nm} of ${POW[it.pow[0]]}` : r === 2 ? `${pick(PRE[2])} ${it.nm} ${pick(SUF)}` : `${pick(PRE[r])} ${it.nm}`
  return it
}
export function starter(H: State) {
  const w = gen(H, 1, false, { r: 0, slot: 'weapon' }); w.nm = 'Longsword'; w.name = 'Rusty Longsword'; w.new = false
  H.items.push(w); H.gear.weapon = w.id; unlock(H, w)
}

export function calc(H: State, g: Record<string, any>, tier: number) {
  const s: any = { str: 10 + H.attr.str, dex: 10 + H.attr.dex, vit: 10 + H.attr.vit, life: 0, dmg: 0, arm: 0, spd: 0, crit: 5, cdmg: 50, leech: 0, block: 0, dodge: 0, pow: [] as string[] }
  for (const sl of SLOTS) {
    const it = g[sl]; if (!it) continue; const k = 1 + .08 * it.upg
    it.base.forEach((b: any) => s[b.s] += b.v * (flat(b.s) ? 1 : k)); it.aff.forEach((a: any) => s[a.s] += a.v * k); s.pow.push(...it.pow);
    (it.sock || []).forEach((gm: string | null) => { if (gm) s[gemStat(gm)] += gemVal(gm) })
  }
  s.set = setCount(g); if (s.set.Dread >= 2) s.leech += 10; if (s.set.Rime >= 2) s.arm *= 1.15
  s.pet = (H as any).pet && PETS[(H as any).pet.k] ? (H as any).pet.k : null; if (s.pet) Object.assign(s, petMods(H, s.pet)); if (s.pet === 'raven') s.crit += 6 * s.ppow
  s.maxLife = Math.round(60 + s.vit * 8 + s.life + H.lvl * 12)
  s.hit = (3 + s.dmg) * (1 + s.str / 100)
  s.aps = 1 + s.spd / 100
  s.critC = Math.min(75, s.crit + s.dex * .1)
  s.critD = s.cdmg + (s.pow.includes('crush') ? 60 : 0)
  s.dr = Math.min(.85, s.arm / (s.arm + 60 + 12 * tier))
  s.blk = Math.min(60, s.block); s.dodge = Math.min(40, s.dodge)
  s.dps = s.hit * s.aps * (1 + s.critC / 100 * s.critD / 100)
  return s
}
const score = (d: any) => d.dps * d.maxLife / (1 - d.dr) / (1 - d.blk / 100) / (1 - d.dodge / 100)
export function better(H: State, it: any, tier: number) {
  if (it.r >= 3) return true
  const g = worn(H); return score(calc(H, { ...g, [it.slot]: it }, tier)) > score(calc(H, g, tier)) * 1.001
}
export const power = (H: State) => Object.values(worn(H)).filter(Boolean).reduce((a: number, it: any) => a + ip(it), 0)

export function spawn(st: number, m: string, b: boolean) {
  const lair = m === 'boss'
  const f = m === 'gem' ? { k: 'golem', n: b ? 'Crystal Colossus' : 'Crystal Golem' } : pick(FOES)
  const life = Math.round(34 * grow(st, 1.22, 1.12) * (b ? 3.5 : 1) * (lair ? 1.4 : 1) * (f.k === 'ogre' ? 1.3 : f.k === 'golem' ? 1.1 : 1))
  return { k: f.k, n: b && m !== 'gem' ? pick(BOSSES) : f.n, boss: b, hp: life, max: life,
    dmg: 3.5 * grow(st, 1.17, 1.10) * (b ? 1.6 : 1) * (lair ? 1.25 : 1) * (f.k === 'cult' ? 1.2 : f.k === 'golem' ? .9 : 1), aps: f.k === 'cult' ? 1 : .8 }
}
// The Frozen Fjord: its own stage ladder starting at tier 25, frost foes a little tougher than the Main Path,
// a Rime Colossus closing each stage and the Black Knight every 5th stage
export const FJ_UNLOCK = 25
export const fjTier = (stage: number) => stage + 24
const FJ_FOES = [{ k: 'fskel', n: 'Frost Skeleton' }, { k: 'fgolem', n: 'Frost Golem' }]
export function spawnFjord(tier: number, stage: number, last: boolean) {
  const knight = last && stage % 5 === 0, f = knight ? { k: 'bknight', n: 'The Black Knight' } : last ? { k: 'fgolem', n: 'Rime Colossus' } : pick(FJ_FOES)
  const life = Math.round(34 * grow(tier, 1.22, 1.12) * (knight ? 4 : last ? 3.2 : 1) * 1.15 * (f.k === 'fgolem' ? 1.25 : 1))
  return { k: f.k, n: f.n, boss: last, hp: life, max: life, frost: f.k === 'fgolem' ? 'pound' : null,
    dmg: 3.5 * grow(tier, 1.17, 1.10) * (knight ? 1.7 : last ? 1.5 : 1) * 1.12 * (f.k === 'fgolem' ? 1.15 : 1), aps: f.k === 'fgolem' ? .65 : f.k === 'bknight' ? .9 : .95 }
}
// an Arena opponent: a hero-shaped foe as tough as a boss of that tier; rank champions hit harder
export function duelFoe(t: number, champ: boolean, name: string) {
  const life = Math.round(34 * grow(t, 1.22, 1.12) * 3.5 * (champ ? 1.5 : 1.1))
  return { k: 'duel', n: name, boss: champ, hp: life, max: life, dmg: 3.5 * grow(t, 1.17, 1.10) * 1.6 * (champ ? 1.2 : 1), aps: .9 }
}
// Another hero (a player's saved hero or a CPU hero) as a duel opponent. They fight with their own damage,
// crits, attack speed, armor, block, dodge, life steal and Legendary powers, just like the attacker does.
// They also use the hero's moves (combo, leap, whirlwind) played with matching enemy animations.
export const PVP_K = 1.1
export function heroFoe(HS: any, t: number, name: string) {
  const d = calc(HS, HS.gear, t)
  return { k: 'duel', n: name, boss: false, hp: d.maxLife, max: d.maxLife, dmg: d.hit * PVP_K, aps: d.aps,
    dr: d.dr, blk: d.blk, dodge: d.dodge, pvp: { critC: d.critC, critD: d.critD, leech: d.leech, pow: d.pow as string[], set: d.set } }
}
export function soloStats(H: any, d: any) {
  const m = petMods(H, d.pet)
  return { ...d, ...m, solo: true, maxLife: Math.round(d.maxLife * .55 * (1 + .02 * (m.pl - 1)) * (1 + m.plife / 100)), dr: Math.min(.8, d.dr * .85 + m.parm / 200), blk: 0, dodge: 0, pow: [], leech: 0, set: {} }
}
// the Frost Crypt: frost foes sized for a companion fighting alone; a Crypt Warden ends each floor
export const CRYPT_AT = 10
export const cryptTier = (floor: number) => floor + 24
export function spawnCrypt(tier: number, floor: number, last: boolean) {
  const f = last ? { k: 'fgolem', n: floor % 5 === 0 ? 'Crypt Warden' : 'Crypt Guardian' } : pick([{ k: 'fskel', n: 'Crypt Skeleton' }, { k: 'skel', n: 'Restless Dead' }])
  const life = Math.round(34 * grow(tier, 1.22, 1.12) * (last ? 2.6 : 1) * 0.32 * (floor % 5 === 0 && last ? 1.3 : 1))
  return { k: f.k, n: f.n, boss: last, hp: life, max: life, frost: null, dmg: 3.5 * grow(tier, 1.17, 1.10) * (last ? 1.35 : 1) * 0.55, aps: f.k === 'fgolem' ? .65 : .9 }
}
export function rollGem(st: number) { const b = Math.min(4, Math.floor((st - 1) / 4) + (Math.random() < .15 ? 1 : 0)); return `${pick(Object.keys(GEM))}:${b}` }

/* ---------- the fight, simulated on the server ----------
   Mirrors the game's battle timing: each action has a length and hit points.
   The result is a timeline of actions with every hit already rolled, which the
   game in the browser plays back. */
type Hit = { at: number, m: number, k?: number, stun?: boolean, fire?: number, delay?: number }
const ACTS: Record<string, { dur: number, tele?: number, hits: Hit[] }> = {
  slash: { dur: .5, hits: [{ at: .55, m: 1 }] }, back: { dur: .48, hits: [{ at: .55, m: 1 }] }, chop: { dur: .62, hits: [{ at: .62, m: 1.5 }] },
  leap: { dur: 1.25, hits: [{ at: .78, m: 2.5 }] }, whirl: { dur: 1.2, hits: [{ at: .3, m: .7 }, { at: .48, m: .7 }, { at: .66, m: .7 }, { at: .84, m: .8 }] },
  bash: { dur: .55, hits: [{ at: .5, m: 1.2, stun: true }] },
  fslash: { dur: .55, hits: [{ at: .58, m: 1 }] }, thrust: { dur: .5, hits: [{ at: .55, m: 1 }] }, fchop: { dur: .7, hits: [{ at: .66, m: 1.1 }] },
  punch: { dur: .5, hits: [{ at: .55, m: 1 }] }, lunge: { dur: .95, tele: .5, hits: [{ at: .66, m: 1.6 }] },
  pound: { dur: 1.1, tele: .45, hits: [{ at: .62, m: 1.8 }] }, fireball: { dur: .9, tele: .4, hits: [{ at: .6, m: 1.5, delay: .15 }] },
  spikes: { dur: 1, tele: .4, hits: [{ at: .6, m: 1.7, delay: .22 }] } }
const BASIC: Record<string, string[]> = { skel: ['fslash', 'thrust'], cult: ['fslash'], ogre: ['fchop'], golem: ['punch'], duel: ['fslash', 'thrust'], fskel: ['fslash', 'thrust'], fgolem: ['punch'], bknight: ['fslash', 'fchop'] }
const SKILL: Record<string, string> = { skel: 'lunge', cult: 'fireball', ogre: 'pound', golem: 'spikes', duel: 'lunge', fskel: 'lunge', fgolem: 'pound', bknight: 'lunge' }
const r2 = (x: number) => Math.round(x * 100) / 100

export function fight(d: any, f: any, hp0: number, und0: boolean, hasSh: boolean) {
  const dt = 1 / 60, ev: any[] = []
  let t = 0, fhp = f.hp, hhp = hp0, sh = d.pow.includes('bulwark') ? Math.round(d.maxLife * .25) : 0, und = und0, over: null | { t: number, win: boolean } = null
  const P = f.pvp, fp = (k: string) => !!P && P.pow.includes(k)
  let fsh = fp('bulwark') ? Math.round(f.max * .25) : 0, fund = false
  const sh0 = sh
  const He: any = { act: null, cd: { leap: 3, whirl: 6.5, bash: 4.5 }, ht: .3, combo: 0, fz: 0, stun: 0, frz: 0 }
  const Fo: any = { act: null, t: .9, sp: f.boss ? 3.5 : 5.5, stun: 0, cd: { leap: 3, whirl: 6.5 }, combo: 0, fz: 0, frz: 0, sc: 0 }
  const HS = d.set || {}, PS = (P && P.set) || {}, PET = d.pet ? PETS[d.pet] : null
  const PIV = PET ? PET.iv / (d.pspd || 1) : 0, PM = d.pm || 1, PW = d.ppow || 1, EVO = d.pevo || 0
  let pt = PET ? PIV * .8 : 0, dives = 0, saved = false
  // the opponent hero's moves, as enemy animations: combo = slash, thrust, chop; leap = lunge; whirlwind = pound
  const PVPM: Record<string, number> = { fslash: 1, thrust: 1, fchop: 1.5, lunge: 2.5, pound: 2.9 }
  const later: { at: number, fn: () => void }[] = []
  const start = (who: 'h' | 'f', name: string) => {
    const A = ACTS[name], e = { t: r2(t), w: who, a: name, o: [] as any[] }; ev.push(e)
    const act = { name, A, start: t, e, hits: A.hits.map((h) => ({ ...h, at: t + h.at * A.dur, done: false })) }
    if (who === 'h') He.act = act; else Fo.act = act
  }
  const heroHit = (mult: number, twin = false): any => {
    if (fhp <= 0 || over) return null
    if ((f.dodge && Math.random() * 100 < f.dodge) || (f.blk && Math.random() * 100 < f.blk)) return { d: null }
    let x = d.hit * mult; const c = Math.random() * 100 < d.critC; if (c) x *= 1 + (d.critD + (HS.Rime >= 6 && Fo.frz > 0 ? 50 : 0)) / 100
    if (HS.Dread >= 6 && hhp < d.maxLife * .5) x *= 1.4
    if (Fo.sc > 0) x *= 1 + .1 * PW
    if (d.pow.includes('rage')) x *= 1 + .6 * (1 - hhp / d.maxLife)
    if (d.pow.includes('execute') && fhp < f.max * .25) x *= 3
    if (f.dr) x *= 1 - f.dr
    x = Math.max(1, Math.round(x))
    let rest = x; if (fsh > 0) { const a = Math.min(fsh, rest); fsh -= a; rest -= a }
    fhp = Math.max(0, fhp - rest)
    if (fhp <= 0 && fp('undying') && !fund) { fund = true; fhp = Math.round(f.max * .4) }
    if (fp('thorns')) hhp = Math.max(1, hhp - Math.round(x * .4))
    const heal = x * d.leech / 100 + (d.pow.includes('vamp') ? d.maxLife * .03 : 0); if (heal > 0) hhp = Math.min(d.maxLife, hhp + heal)
    if (d.pow.includes('frenzy') && He.fz < 15) He.fz++
    const out: any = { d: x, c: c ? 1 : 0, fh: fhp, hh: r2(hhp) }
    if (fhp > 0 && HS.Dread >= 4 && Math.random() < .12) { Fo.stun = Math.max(Fo.stun, 1); Fo.act = null; out.fear = 1 }
    if (fhp > 0 && HS.Rime >= 4 && Math.random() < .15) { Fo.frz = 3; out.frz = 1 }
    if (fhp <= 0) over = { t, win: true }
    else if (d.pow.includes('twin') && !twin && Math.random() < .2) later.push({ at: t + .12, fn: () => { const o2 = heroHit(mult * .8, true); if (o2) out.tw = o2 } })
    return out
  }
  const petHit = (): any => {
    if (fhp <= 0 || over) return { d: null }
    if (f.dodge && Math.random() * 100 < f.dodge) return { d: null }
    let x = d.hit * PET!.m * PM; const c = Math.random() * 100 < d.critC; if (c) x *= 1 + d.critD / 100
    if (Fo.sc > 0) x *= 1 + .1 * PW
    let bolt = 0; if (d.pet === 'raven' && EVO >= 3 && ++dives % 4 === 0) { x *= 3; bolt = 1 }
    if (f.dr) x *= 1 - f.dr
    x = Math.max(1, Math.round(x))
    let rest = x; if (fsh > 0) { const a = Math.min(fsh, rest); fsh -= a; rest -= a }
    fhp = Math.max(0, fhp - rest)
    if (fhp <= 0 && fp('undying') && !fund) { fund = true; fhp = Math.round(f.max * .4) }
    const out: any = { d: x, c: c ? 1 : 0, fh: fhp }; if (bolt) out.lt = 1
    if (fhp <= 0) { over = { t, win: true }; return out }
    if (d.pet === 'wolf' && Math.random() < Math.min(.45, .25 * PW)) {
      out.bl = 1
      for (let i = 1; i <= 3; i++) later.push({ at: t + i, fn: () => {
        if (fhp <= 0 || over) return
        const b = Math.max(1, Math.round(d.hit * .12 * PW * PM * (1 - (f.dr || 0)))); fhp = Math.max(0, fhp - b)
        ev.push({ t: r2(t), w: 'p', a: 'bleed', o: [{ d: b, fh: fhp }] }); if (fhp <= 0) over = { t, win: true }
      } })
    }
    if (d.pet === 'wolf' && EVO >= 3 && Math.random() < .15) { Fo.frz = Math.max(Fo.frz, 2); out.frz = 1 }
    if (d.pet === 'dragon') {
      Fo.sc = 3 + (PW - 1); out.sc = 1
      if (EVO >= 3) for (let i = 1; i <= 3; i++) later.push({ at: t + i * .8, fn: () => {
        if (fhp <= 0 || over) return
        const b = Math.max(1, Math.round(d.hit * PET!.m * PM * .2 * (1 - (f.dr || 0)))); fhp = Math.max(0, fhp - b)
        ev.push({ t: r2(t), w: 'p', a: 'burn', o: [{ d: b, fh: fhp }] }); if (fhp <= 0) over = { t, win: true }
      } })
    }
    if (d.pet === 'stag') { const h = Math.round(d.maxLife * .03 * PW); hhp = Math.min(d.maxLife, hhp + h); out.heal = h; out.hh = r2(hhp) }
    return out
  }
  const foeHit = (mult: number, frost = false): any => {
    if (fhp <= 0 || hhp <= 0 || over) return { m: 'x' }
    if (f.boss && mult > 1) mult *= 1.3
    if (Math.random() * 100 < d.dodge) return { m: 'd' }
    if (Math.random() * 100 < d.blk) return { m: 'b' }
    let raw = f.dmg * mult
    if (P) {
      if (Math.random() * 100 < P.critC) raw *= 1 + (P.critD + (PS.Rime >= 6 && He.frz > 0 ? 50 : 0)) / 100
      if (PS.Dread >= 6 && fhp < f.max * .5) raw *= 1.4
      if (fp('rage')) raw *= 1 + .6 * (1 - fhp / f.max)
      if (fp('execute') && hhp < d.maxLife * .25) raw *= 3
      if (fp('twin') && Math.random() < .2) raw *= 1.8
      if (fp('frenzy') && Fo.fz < 15) Fo.fz++
    }
    const x = Math.max(1, Math.round(raw * (1 - d.dr) * rand(.85, 1.15)))
    if (P) { const heal = x * P.leech / 100 + (fp('vamp') ? f.max * .03 : 0); if (heal > 0) fhp = Math.min(f.max, fhp + heal) }
    let rest = x; if (sh > 0) { const a = Math.min(sh, rest); sh -= a; rest -= a }
    hhp -= rest; const out: any = { m: 'h', d: x, sh }
    if (P) out.fh = Math.round(fhp)
    if (d.pow.includes('thorns')) { const th = Math.max(1, Math.round(x * .4)); fhp = Math.max(0, fhp - th); out.th = th; out.fh = fhp; if (fhp <= 0) { over = { t, win: true }; out.hh = r2(Math.max(0, hhp)); return out } }
    if (hhp <= 0 && d.pow.includes('undying') && !und) { und = true; hhp = Math.round(d.maxLife * .4); out.u = 1 }
    if (hhp <= 0 && d.pet === 'stag' && EVO >= 3 && !saved) { saved = true; hhp = Math.round(d.maxLife * .3); out.sv = 1 }
    hhp = Math.max(0, hhp); out.hh = r2(hhp)
    if (hhp <= 0) over = { t, win: false }
    else {
      if (frost) { He.frz = 2.5; out.fz = 1 }
      if (PS.Dread >= 4 && Math.random() < .12) { He.stun = 1; He.act = null; out.fear = 1 }
      if (PS.Rime >= 4 && Math.random() < .15) { He.frz = 3; out.fz = 1 }
    }
    return out
  }
  const fire = (act: any, who: 'h' | 'f') => {
    for (const h of act.hits) {
      if (h.done || t < h.at || over) continue
      h.done = true
      if (who === 'h') {
        const o = heroHit(h.m); act.e.o.push(o || { d: null })
        if (o && o.d != null && h.stun && fhp > 0 && !P) { Fo.stun = 1.3; Fo.act = null; o.st = 1 }
      } else if (h.delay) {
        const slot: any = { m: 'x' }; act.e.o.push(slot)
        later.push({ at: t + h.delay, fn: () => Object.assign(slot, foeHit(h.m, act.name === f.frost)) })
      } else act.e.o.push(foeHit(P ? PVPM[act.name] ?? h.m : h.m, act.name === f.frost))
    }
  }
  while (!over && t < 90) {
    t += dt
    // hero decides
    const hk = He.frz > 0 ? .6 : 1, fk = Fo.frz > 0 ? .6 : 1; He.frz -= dt; Fo.frz -= dt; Fo.sc -= dt; if (He.stun > 0) He.stun -= dt
    for (const k in He.cd) He.cd[k] -= dt * hk; He.ht -= dt * hk
    if (He.act && t >= He.act.start + He.act.A.dur) He.act = null
    if (Fo.act && t >= Fo.act.start + Fo.act.A.dur) Fo.act = null
    if (!He.act && !(He.stun > 0) && !d.solo) {
      const tele = !P && Fo.act && Fo.act.A.tele && (t - Fo.act.start) / Fo.act.A.dur < Fo.act.A.tele
      if (He.cd.bash <= 0 && hasSh && tele) { He.cd.bash = 9; start('h', 'bash') }
      else if (He.cd.leap <= 0) { He.cd.leap = 8; start('h', 'leap') }
      else if (He.cd.whirl <= 0) { He.cd.whirl = 11; start('h', 'whirl') }
      else if (He.cd.bash <= 0 && hasSh) { He.cd.bash = 9; start('h', 'bash') }
      else if (He.ht <= 0) { He.ht = 1 / (d.aps * (1 + .04 * He.fz)); start('h', ['slash', 'back', 'chop'][He.combo++ % 3]) }
    }
    // the companion attacks on its own timer
    if (PET && !over) { pt -= dt; if (pt <= 0) { pt = PIV; const slot: any = { d: null }; ev.push({ t: r2(t), w: 'p', a: d.pet, o: [slot] }); later.push({ at: t + .3, fn: () => Object.assign(slot, petHit()) }) } }
    // foe decides
    if (P) { for (const k in Fo.cd) Fo.cd[k] -= dt * fk }
    if (Fo.stun > 0) Fo.stun -= dt
    else if (P) {
      Fo.t -= dt * fk
      if (!Fo.act) {
        if (Fo.cd.leap <= 0) { Fo.cd.leap = 8; start('f', 'lunge') }
        else if (Fo.cd.whirl <= 0) { Fo.cd.whirl = 11; start('f', 'pound') }
        else if (Fo.t <= 0) { Fo.t = 1 / (f.aps * (1 + .04 * Fo.fz)); start('f', ['fslash', 'thrust', 'fchop'][Fo.combo++ % 3]) }
      }
    }
    else {
      Fo.t -= dt * fk; Fo.sp -= dt * fk
      if (!Fo.act) {
        if (Fo.sp <= 0) { Fo.sp = f.boss ? 6 : 9; start('f', SKILL[f.k]) }
        else if (Fo.t <= 0) { Fo.t = 1 / f.aps; start('f', pick(BASIC[f.k])) }
      }
    }
    // delayed hits, then foe hits, then hero hits (same order as the game)
    for (let i = 0; i < later.length; i++) if (later[i].at <= t) { const l = later.splice(i--, 1)[0]; l.fn() }
    if (Fo.act) fire(Fo.act, 'f')
    if (He.act) fire(He.act, 'h')
  }
  if (!over) over = { t, win: false }
  return { ev, end: { t: r2(over.t), win: over.win }, hp: hhp, und, sh0 }
}
