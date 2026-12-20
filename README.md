# Poker Trainer

A personal poker study app that runs in the browser on a laptop or iPhone. There's no build step: it's plain HTML, CSS and JavaScript, hosted on GitHub Pages.

## What's in it

- **Train**: a preflop drill for 8-max (UTG, MP, LJ, HJ, CO, BTN, SB, BB), plus **range recall**, where you paint a whole range from memory and then check it.
- **Ranges**: edit any range by painting the 13×13 grid or pasting range text (`22+, A2s+, KTo+`). You can add your own spots: opens, facing an open, facing a 3-bet, or a custom situation with any actions. Hands can be "mixed", meaning either action counts as right.
- **Principles**: write down rules as you learn them. Put `[brackets]` around key words and they're hidden when you review.
- **Stats**: accuracy over time, mistake types (too loose, too tight, too passive, too aggressive), your weakest hands and spots, and a map of where you go wrong in each range.

### How it helps you remember

- **Spaced repetition**: every hand in every spot has a memory level. A right answer moves it up a level and pushes its next review out (1, 3, 7, 14, 30, then 60 days). A miss sends it back to level 0.
- **Re-asking misses**: a hand you miss comes back 3 to 5 hands later in the same session.
- **Speed counts**: a right answer that takes longer than 6 seconds (you can change this) doesn't move the hand up a level.
- **Focus on the close calls**: Smart mode mostly asks hands near the edge of a range, where mistakes actually happen, and asks more from your weaker spots.
- **Recall, not just recognition**: range recall makes you produce the whole range yourself, and any hands you get wrong go into your review list.

## Put it on GitHub Pages

1. Push this folder to a GitHub repository.
2. In the repository, go to **Settings → Pages → Build and deployment**, set **Source** to *Deploy from a branch*, pick `main` and `/ (root)`, and save.
3. After a minute the app is live at `https://<your-username>.github.io/<repo-name>/`.
4. **iPhone**: open that link in Safari, tap **Share → Add to Home Screen**. It then opens full-screen like an app, and it works offline.

## Sync between laptop and phone (optional, free)

Without sync, each device keeps its own data. **Settings → Backup** can move it between devices by hand. To sync automatically:

1. Create a free project at [supabase.com](https://supabase.com).
2. Open **SQL Editor**, paste this, and run it:

   ```sql
   create table public.trainer_state (
     user_id uuid primary key references auth.users(id) on delete cascade,
     data jsonb not null,
     updated_at timestamptz not null default now()
   );
   alter table public.trainer_state enable row level security;
   create policy "own row only" on public.trainer_state
     for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
   ```

3. Optional but easier: **Authentication → Sign In / Providers → Email**, turn off **Confirm email**. Otherwise you'll need to click a link in an email once.
4. **Project Settings → API**: copy the **Project URL** and the **anon public** key into `config.js`, then push. (You can paste them into Settings on each device instead.)
5. In the app, open **Settings → Sync** and create an account. Then sign in with the same account on your other device.

Sync runs when you open the app, about 20 seconds after you change something, and when you switch away from the app. If you used both devices offline, their work is merged, not overwritten. The dot in the top-right corner shows sync status: green means synced, amber means syncing, red means there was an error.

## Adding things later

The code is split into small files under `js/`:

| File | What it does |
|---|---|
| `defaults.js` | Positions, actions, starter ranges |
| `hands.js` | Hand grid, range text parsing |
| `srs.js` | Spaced repetition and choosing the next hand |
| `train.js` | Drill and range recall screens |
| `ranges.js` | Range editor |
| `principles.js` | Principles tab |
| `stats.js` | Stats tab |
| `sync.js` | Supabase sync |

To add a new kind of trainer (pot odds, postflop spots and so on), add a screen module and give it a tab in `index.html` and `js/main.js`. If you add new files under `js/`, also add them to the list in `sw.js` and change `CACHE` to a new name.

To run it locally, serve the folder with any static server, for example `python -m http.server`, then open `http://localhost:8000`.
