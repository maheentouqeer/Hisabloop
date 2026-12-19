# HisabSaathi test log

Fixed items are ticked `[x]` (fixes in commits caddc92 and a26f625 on `feat/integration`). The below-cost warning is done in the AI check screen; the normal sale form still has none (Maheen).

Full app test on Dec 19, 2026 (localhost:3000, test workspaces "testing" and "test businness").
Tick items off (`[x]`) as they are done.

## 1. Issues still open

### Real problems
- [x] **Phone: Products & stock is almost unreachable in Shop mode.** It is not in the bottom bar; the only way in is the low-stock banner, which only shows when something is low. Fix idea: swap "Closing" for "Stock" in the bar (Closing is already on the dashboard). Phone check on Dec 19 confirmed this is the **only** page you can't always reach on a phone. *(Maheen)*
- [ ] **Grocery "Mark as urgent / Priority" is never saved.** The database has no column for it, so the Priority tag never shows. *(Anas: column, Maheen: show tag)*
- [ ] **Products cannot be deleted or hidden.** A wrong or test product stays forever. *(Anas)*
- [ ] **Workspaces cannot be renamed or deleted.** *(Anas + Maheen)*
- [x] **Future dates are accepted.** An expense dated Dec 25 was saved on Dec 19. *(Maheen, optionally Anas)*
- [ ] **Edit has no Personal/Shared field.** The date field is now editable; visibility still needs a matching backend RPC update. *(Maheen)*
- [x] **The notifications bell is always empty,** even with two budgets overspent. *(Maheen)*
- [x] **AI reads prices inconsistently.** "3 sabun 120 ke beche" read 120 as the total (Rs. 40 each); "50 sabun 90 ke khareede" read 90 as each. The check screen shows it before saving. *(Usman, AI prompt)*
- [x] **On a phone, receipt photos can only be taken with the camera, not picked from the gallery.** The photo box uses `capture="environment"`, so an older receipt photo can't be chosen. Fix: two buttons, Camera and Gallery. *(Usman, AI)*
- [x] **No warning when selling below cost** (in the AI check screen or the sale form). *(Usman / Maheen)*
- [ ] **Voiding a business record leaves the average cost wrong.** A fix exists in migration `20261218184611_void_restores_avg_cost.sql`, but it isn't pushed yet. *(Anas)*

### Small wording and look
- [x] Error messages show a green ✓ icon (e.g. "Enter an amount", "Count the cash first"). *(Maheen)*
- [x] Budget page shows "Remaining −Rs. 5,970" when no budget is set. *(Maheen)*
- [x] Budget says "100% spent" when you're really at 109%. *(Maheen)*
- [x] Workspace switcher card says "Budget Rs. 0 left" when the budget is over. *(Maheen)*
- [x] Grocery: the unit dropdown isn't reset after adding, so the next item keeps the old unit ("Eggs 1 litres"). *(Maheen)*
- [x] Grocery: an empty list says "All pending items checked off!" when nothing was ever added. *(Maheen)*
- [x] Grocery: "Synced across 1 family phones". *(Maheen)*
- [x] Grocery "Share link" actually copies the household join code, which gives full membership, not just list access. Button now says "Copy household invite code". *(Maheen: label or wording)*
- [x] Home Reports: "4 recorded entries" under Monthly expenses counts the income too. *(Maheen)*
- [x] Shop phone dashboard: "1 entries". *(Maheen)*
- [x] Delete error says "Voiding would reduce stock…" while the button says Delete. *(Anas or Maheen)*
- [x] Empty shop: "Recent shop records" shows table headers with no "nothing yet" message. *(Maheen)*
- [x] Transactions in a month with no records says "Try clearing your filters" when no filter is set. *(Maheen)*
- [x] Reload always returns to the Dashboard, not the page you were on. *(Maheen, minor)*
- [x] Phone: on Products & stock, the New/Edit product form's Save button sits below the screen, so you have to scroll to it (it works, just not obvious). Save actions now stick near the bottom on mobile. *(Maheen, minor)*
- [x] Old demo data (`hisabsaathi_state_v1`) is still in the browser's local storage, unused. *(Maheen, cleanup)*

## 2. Features worth adding next
1. **Delete or hide products** (and rename/delete workspaces). *(Anas + Maheen)*
2. **Stock tab in the phone bottom bar** for Shop mode. *(Maheen)*
3. **Date field when editing a record**, and block future dates. *(Maheen)*
4. **Real notifications:** budget over, low stock, daily closing not done. *(Maheen)*
5. **Below-cost warning** in the sale form and the AI check screen. *(Usman / Maheen)*
6. **Save grocery priority** (new database column, then show the tag). *(Anas + Maheen)*
7. **Ask the AI** questions about your own numbers. *(Usman, planned for later)*

## 3. To test by hand (Usman)
- [ ] Sign up, log in, sign out and password flows. Claude can't use your password.
- [ ] **A second person joins the household** with the join code; check both phones see shared records and the grocery list, and personal records stay private.
- [ ] **Voice on a real phone** (Urdu and English). It already works on the PC.
- [ ] **Grocery item buttons on a phone** (tick, remove, Shopping mode prices). The phone check ran with an empty list, so these weren't seen at phone size.
- [ ] **A quick look on a real phone:** touch, the phone keyboard covering the inputs, and small screens like 360 px wide. The check used a 375 px frame inside Chrome.
- [ ] **Receipt photo from a real phone camera.** It was only tested with sample images.
- [ ] **Ask the AI** questions, once it is built.
- [ ] **After Anas pushes the migration:** buy stock at two prices, delete one purchase, and check the cost goes back to the other price.
