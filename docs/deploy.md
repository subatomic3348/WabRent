# Hosting PIXELSTRIKE online

One container serves both the game page and the WebSocket game server on a single port (`$PORT`, default 8420).
Players open the site's URL, create a room and share the code. Health check: `GET /health`.

All rooms live in one Node process, so run exactly **one** instance. Scaling out needs room routing (Phase 7).

## Render (simplest, free tier)

1. Sign in at https://render.com with GitHub and give Render access to this repository.
2. **New > Blueprint**, pick the repository. Render reads `render.yaml` and creates the `pixelstrike` web service.
3. Wait for the first build (about 3 minutes). Open `https://<service>.onrender.com`.

The free plan sleeps after 15 idle minutes; the first visit afterwards takes about a minute to wake it. Render deploys
the default branch on every push (`autoDeploy`). Starter plan ($7/month) removes the sleep.

## Fly.io (closer servers, small cost)

```bash
fly auth login
fly launch --copy-config --no-deploy   # accept the config, choose a unique app name and a region near your players
fly deploy
```

`fly.toml` stops the machine when idle and starts it on the next visit. Pick `primary_region` close to your players:
latency matters more than anything else for a shooter.

## Any Docker host

```bash
docker build -t pixelstrike .
docker run -p 8420:8420 pixelstrike   # http://localhost:8420
```

Behind your own reverse proxy, forward WebSocket upgrades on `/ws` and use HTTPS (the page connects with `wss://`
when served over HTTPS).
