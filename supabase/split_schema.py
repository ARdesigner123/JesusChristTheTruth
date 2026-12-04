"""Split schema.sql into smaller files that are easier to copy into the
Supabase SQL Editor. Run after editing schema.sql:  python3 supabase/split_schema.py
"""
import pathlib

here = pathlib.Path(__file__).parent
src = (here / "schema.sql").read_text()
# Each part starts at one of these top-level section headers.
cuts = [
    "-- ---------------------------------------------------------------------\n-- QUESTS",
    "-- ---------------- ACTIVE TIME / PROFILE ----------------",
    "-- ---------------- FORUM (topics / responses / comments / testimonies) ----------------",
]
pos = [0] + [src.index(c) for c in cuts] + [len(src)]
out = here / "parts"
out.mkdir(exist_ok=True)
n = len(pos) - 1
for i in range(n):
    body = src[pos[i]:pos[i + 1]].rstrip() + "\n"
    head = (f"-- PART {i + 1} OF {n} (made from schema.sql by split_schema.py; do not edit by hand)\n"
            f"-- Run the parts in order. The last line of this part is: -- END OF PART {i + 1}\n\n")
    if i < n - 1:
        body += "\n-- Pick up the new functions straight away.\nnotify pgrst, 'reload schema';\n"
    (out / f"part{i + 1}.sql").write_text(head + body + f"\n-- END OF PART {i + 1}\n")
    print(f"part{i + 1}.sql", len(head + body))
