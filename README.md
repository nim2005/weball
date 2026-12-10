# WeBall

Pool-night color picker. Static pages in `public/`, Node serverless functions in `api/`, picks stored in Upstash Redis.

- `/` phone page (spin for a color)
- `/admin` owner check sheet (asks for `ADMIN_CODE`, with CSV download)
- `GET /api/picks?id=`, `POST /api/spin {id,name}`, `POST /api/retry {id}`, `GET /api/admin` (header `x-admin-code`)

Spin and retry run as single Lua scripts in Redis, so two people can never get the same color.

## Environment variables (Vercel project settings)
- `KV_REST_API_URL` and `KV_REST_API_TOKEN` (or `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`), added by the Upstash integration
- `ADMIN_CODE`: the code for `/admin` (you choose it; never committed)

## Start fresh for a new night
Delete the keys `weball:picks`, `weball:colors`, `weball:names` in the Upstash data browser.

## Local
`npm i -g vercel && vercel link && vercel env pull && vercel dev`
