# Mountain 1

A small daily tracker for a 90-day "master myself" challenge: morning ritual, training, food, copywriting practice and an evening check-in.

- Works offline and installs to your phone's home screen.
- No account, no server. All data stays on your own phone (with a backup button).
- Plain HTML, CSS and JavaScript. No build step.

Open it at **https://jadwarnzare.github.io/mountain1/**

## Gym and daily schedule

- **Today** shows the day's timeline (meals, gym, work, course, routine, sleep) with *now* and *next* highlighted. Ticking a meal adds its kcal to the Fuel meter. On course days there's a one-action note and the week's to-do list; prep days show the packing and meal-prep checklists.
- **Gym** tab: workout mode (one exercise at a time with picture, cues, rest and a double-progression hint), 2-tap set logging, a rest timer, swaps, history per exercise, morning check-in, the daily routine with a streak, the jiu-jitsu log, bodyweight trend, measurements, progress photos, charts and deload reminders.
- **Review** has a training-week summary. The Backup card exports CSV files and a calendar file with phone reminders.

### Editing the program

Everything about the program lives in [`docs/program.json`](docs/program.json): workouts and exercises, the timeline for each weekday, kcal per day, the daily routine, course blocks, prep lists, tracking and safety notes. Edit that file and the app picks it up the next time it opens with signal. Your logs are stored separately, so editing the program never deletes history.

- `media` maps an exercise name to its pictures and an optional `video` link (for example your own YouTube link). Each exercise can also have its own `video`.
- `step_kg` on an exercise sets its weight step for the progression hint (default `training_rules.weight_step_kg`).
- History is kept per exercise name, so renaming an exercise starts a new history.

Exercise pictures come from [Free Exercise DB](https://github.com/yuhonas/free-exercise-db) (public domain, Unlicense), resized and stored in `img/exercises/`.
