# DocUSTP frontend

This is a Vite application with a plain HTML, CSS, and JavaScript frontend and Vercel API functions backed by the Registrar MySQL database.

## Local development

From the project directory on Windows, `npm.cmd run dev` starts the frontend only:

```powershell
npm.cmd install
npm.cmd run dev
```

To run the API locally as well, configure the database variables in `.env.local` and use `vercel dev` with the Vercel CLI. Run `npm.cmd test` for the Node test suite and `npm.cmd run build` to create the production bundle in `dist/`.

## Deployment

The root `vercel.json` deploys the Vite frontend and the `api/` functions together. Before the first deployment:

1. Back up the Railway database and apply `registrar-vercel/migrations/001_frontend_integration.sql` once. Do not apply it repeatedly.
2. Configure `SESSION_SECRET` in Vercel with a random value of at least 32 characters.
3. Configure either `MYSQL_URL` with Railway's public MySQL connection URL, or all of `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, and `DB_NAME`. Keep `DB_SSL=true` unless Railway explicitly requires otherwise.
4. Deploy and verify `/api/health`.

Never commit database credentials or session secrets. Payment images are not stored; only payment references and status are kept.
