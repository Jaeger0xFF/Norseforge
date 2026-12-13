// Norseforge: starts a Stripe Checkout payment for a gem pack.
// Deploy with "Verify JWT" turned OFF. The code below checks the signed-in player itself.
import Stripe from 'npm:stripe@17'
import { createClient } from 'npm:@supabase/supabase-js@2'

// Prices live on the server, so nobody can change them from the game.
const PACKS: Record<string, { gems: number; cents: number; name: string }> = {
  small: { gems: 100, cents: 99, name: 'Pouch of 100 Gems' },
  medium: { gems: 550, cents: 499, name: 'Chest of 550 Gems' },
  large: { gems: 1200, cents: 999, name: 'Hoard of 1,200 Gems' },
}
const envKey = (name: string, legacy: string) => {
  try { const v = JSON.parse(Deno.env.get(name) ?? '{}').default; if (v) return v as string } catch (_e) { /* fall back */ }
  return Deno.env.get(legacy) ?? ''
}
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, envKey('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY'), {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    })
    const { data: { user } } = await sb.auth.getUser()
    if (!user) return json({ error: 'Please sign in first.' }, 401)
    if (user.is_anonymous) return json({ error: 'Add your email first, so your gems are safe.' }, 400)
    const { pack } = await req.json()
    const P = PACKS[pack]
    if (!P) return json({ error: 'Unknown gem pack.' }, 400)
    const site = Deno.env.get('SITE_URL')!
    const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY')!)
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      line_items: [{ quantity: 1, price_data: { currency: 'usd', unit_amount: P.cents, product_data: { name: P.name } } }],
      client_reference_id: user.id,
      metadata: { user_id: user.id, pack, gems: String(P.gems) },
      success_url: site + '?paid=1',
      cancel_url: site + '?paid=0',
    })
    return json({ url: session.url })
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) }, 500)
  }
})
