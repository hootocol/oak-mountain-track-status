-- The UTC day Cloudflare said the free Workers AI allowance was used up
-- (D31), so the page stops offering Talk to Moto until it starts again at
-- midnight UTC. Only today's row is kept.
CREATE TABLE ai_used_up (
  used_date TEXT PRIMARY KEY
);
