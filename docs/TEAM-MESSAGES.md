# Messages to send (Dec 19, 2026)

Copy each block and send it as is. The full list with tick boxes is in `docs/TEST-LOG.md`.

**For both of you:** to run the AI locally, make your own free Gemini key at Google AI Studio (aistudio.google.com) and put it in your own `.env` as `GEMINI_API_KEY=...` (see `.env.example`). Never commit `.env`. Without a key, everything except the AI works. Please also test the app yourselves: I tested as much as I could, but fresh eyes catch different things.

---

## To Anas (backend)

Hi Anas, I tested the whole app end to end with the real Supabase backend. The money maths, stock, weighted average cost and the "can't go below zero" checks all work. A few backend things need you:

**1. Bug, fix already written, please push it**
When a shop purchase or sale is deleted (voided), `void_business_transaction` puts the quantity back but not the average cost. Example: Rice was Rs. 120/kg, I bought some at a different price and deleted that purchase, and Rice stayed at Rs. 125.71/kg.
I wrote the fix as a new migration (did not edit old ones): `supabase/migrations/20261218184611_void_restores_avg_cost.sql` on branch `feat/integration`.
Please run `npx supabase db push --dry-run` first, check it only touches `void_business_transaction`, then push. It needs the DB password, so I didn't push it.

**2. Things that need backend work**
- Grocery "Mark as urgent / Priority" has no column, so it's lost on save. Can we add a `priority` (boolean) column to grocery items?
- Products can't be deleted or hidden. Could we have an `is_active` flag plus an RPC to deactivate a product?
- Workspaces can't be renamed or deleted (owner only).
- Product names aren't unique per workspace in the database. I now block duplicates in the app, but a unique index on `(workspace_id, lower(name))` would be safer.
- Future dates are accepted for transactions. Should the RPC refuse dates after today (Asia/Karachi)?
- Small one, already handled on our side: the app now rewords "Voiding would reduce stock below zero" to "Deleting this would make X stock go below zero", so users see Delete-language. If you ever change that message text, tell me so the rewording keeps working.

**3. Putting the app online (your area, as it's backend/hosting)**
We need a live https link soon: some things can't be tested on a real phone without it (the AI's microphone only works on https), and the judges will need a link.
- `server.ts` runs the AI endpoint and holds the Gemini key, so the key must live on a server, never in the browser or GitHub.
- Option A: frontend on GitHub Pages + the AI endpoint moved to a Supabase Edge Function, with `GEMINI_API_KEY` as a Supabase secret (free, always on). Usman can help move the AI code.
- Option B: Render/Railway running `server.ts` as it is, with the 3 values from `.env.example` set as host secrets (simplest; the free Render plan sleeps when idle).
- Either way: add the live address to Supabase Auth's allowed site URLs so login emails point to it.

**4. FYI**
The AI does not use `ai_drafts` / `confirm_ai_draft` (they only accept home types). The AI fills the normal forms and saves through `create_transaction`, `create_sale` and `create_purchase`, after the user checks every entry.

Thanks!

---

## To Maheen (UI)

Hi Maheen, I tested every screen on desktop and on a phone-sized screen. It looks good and works well overall. These are the things I found in the UI. I didn't change your design for any of them:

**Most important**
1. **Phone, Shop mode:** Products & stock isn't in the bottom bar, so on a phone you can only reach it through the low-stock banner. Idea: swap "Closing" for "Stock" (Closing is already on the dashboard). I checked every other page and button at phone size: everything else is reachable, nothing is cut off, and nothing hides behind the bottom bar. Nice work on the mobile layout! Only small thing: on Products, the New/Edit product Save button is below the screen, so you have to scroll to it.
2. **The notifications bell is always empty,** even when budgets are overspent. Could it show budget over, low stock and closing not done?
3. **Edit transaction** has no date or Personal/Shared field, so a wrong date can't be fixed.

**Small text and look (still open)**
- Grocery: an empty list says "All pending items checked off!" even when nothing was added; "Share link" copies the household join code (full membership), so the label could say that. The Priority tag never shows (needs a database column from Anas first).
- Empty shop: "Recent shop records" shows only table headers. Could it show a "no records yet" message?
- Transactions in an empty month says "Try clearing your filters" when no filter is on.
- A below-cost warning in the normal Record sale form (the AI check screen has one now).

**What I already changed in your screens (small fixes, so you know):**
- Number boxes select their value on click, so typing replaces it (Shopping mode turned 400 → 420400).
- Shop records show and search the customer/supplier name, and the Shop CSV has that column.
- Duplicate product names are blocked.
- On a phone, the AI sentence box shrinks so the Fill button fits.
- Daily closing label now says "non-cash sales not counted".
- Error messages now show an error icon instead of the green ✓ (`showToast(message, 'error')`; success is still the default).
- Budget: shows the real % when over (e.g. 150% spent), and "No budget set" instead of a negative Remaining when there's no budget.
- Workspace switcher card: "Over budget by Rs. X" in red.
- Grocery: the unit resets to kg after adding an item; "1 family phone" (singular).
- Home Reports: "N recorded entries" under expenses counts expenses only. Shop phone dashboard: "1 entry".
- Reload now reopens the page you were on, and the old `hisabsaathi_state_v1` demo data is removed from local storage.
- The "Voiding would reduce stock…" error now reads "Deleting this would make X stock go below zero."
- AI screen on phones: the camera button now offers "Take photo" or "Choose from gallery", and AI-drafted sales below cost get a warning.

Thanks!
