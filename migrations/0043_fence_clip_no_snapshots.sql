-- Blink's photo montages ("snapshot" in a clip's address) were kept and
-- shown as motion clips (user, 2026-12-22: "it's any clip that captured
-- motion"). The site no longer keeps them; these were kept before.
DELETE FROM fence_clip WHERE address LIKE '%-snapshot-%';
