---
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

The orders list in our admin area takes 4 seconds to load since we passed 200,000 rows. It is one Postgres query with `order by created_at desc limit 50 offset 5000`. How do I make it fast?
