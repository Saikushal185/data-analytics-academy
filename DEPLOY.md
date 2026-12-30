# Deploying Data Analytics Academy

The Express server serves the built React app and the API. PostgreSQL holds accounts, course progress and coaching history. The SQL playground uses a separate in-memory SQLite database.

## Local development

Use Node 22 or 24 and a dedicated PostgreSQL database. Set `DATABASE_URL` to its connection string. A role that can create and alter tables is required on startup. Run `npm install` at the root and then `npm run dev`. Set `COACH_ENABLED=true` before starting the server to try the coach.

## Production

1. Back up the existing learner database. Set `DATABASE_URL` and a strong `JWT_SECRET` in the hosting environment. Keep secrets out of source control. The application adds its tables and the per-course permission field at startup. Existing course progress stays in place.
2. Build with `npm run build` and start with `npm start`. For a container, build with `docker build -t daa .` and then use `docker run -p 3001:3001 -e DATABASE_URL -e JWT_SECRET -e COACH_ENABLED -e COACH_OLLAMA_URL -e COACH_CLOUD -e OLLAMA_MODEL daa`. Supply a PostgreSQL endpoint reachable from inside the container. The Render blueprint expects an existing database and does not provision a model.
3. Check `/api/health` and sign in as a test learner. Save a quiz, restart the service and confirm the progress persists. The health endpoint checks database connectivity. Model readiness requires a separate test.
4. Enable coaching in a staging environment first. Point `COACH_OLLAMA_URL` at a trusted private Ollama endpoint reachable from Express. Its default is a loopback `OLLAMA_URL` or `http://127.0.0.1:11434`. The coach does not reuse a non-loopback tutor URL automatically. Configure `OLLAMA_MODEL` with an installed model. The default is `qwen3-coder:latest`.
5. Choose an incorrect answer in a quiz. Inspect the response to `POST /api/coach/next`. Confirm `mode` is `local` at least once. Stop the test provider and confirm `rules` still offers a useful next step. The model timeout defaults to 4.5 seconds per request and `COACH_TIMEOUT_MS` can raise it to 15 seconds. Feedback and quiz navigation remain available during this wait.
6. Deploy to the intended audience after the checks pass. Use a single server instance or sticky sessions for guest practice. Guest attempts expire after 45 minutes. The server bounds guest storage and limits generation requests in memory. Signed-in records live in PostgreSQL.

## AI boundaries

The local model may recommend an action from a list. The server controls scoring, review dates, mastery, XP and permissions. The coach does not send account details or answer histories to cloud providers.

Set `COACH_CLOUD=off` to disable cloud calls by the coach. Otherwise, a configured Gemini key or, in its absence, a Grok key allows fallback practice generation and validation. Built-in lessons share the skill and difficulty. A custom course requires explicit opt-in on its quiz screen before the coach shares the concept and explanation. The validation request includes the proposed question and options. Permission is checked on each request. The separate chat tutor and custom course creation features retain their own provider behavior.

When no valid question is available, the coach can offer a lesson or a recall exercise. AI questions and recalled answers never verify mastery. Only the private assessment bank can do so. Keep a new item in practice until its answer has a separate check in the test suite.

## Tests and release checks

Create a separate, disposable local PostgreSQL database with a name ending in `_test`. Set `TEST_DATABASE_URL` to its connection string. The tests create and remove a unique schema and use a simulated provider. Run `npm test` from the repository root. Port 3999 must be free, or set `COACH_TEST_PORT`.

For desktop and phone browser coverage, first run `npm run build`. Set `TEST_BROWSER=true` and `CHROMIUM_PATH` to an installed Chromium executable, then run `npm test` again. The test signs up a temporary account in the isolated schema and also checks guest practice.

Measure improvement among learners who missed a skill by checking the first later independent assessment. Report learners who did not return separately. The following read-only query uses the first miss for each learner and skill. A missing check can mean that a skill lacks coverage or the learner has not attempted the check.

```sql
WITH missed AS (
  SELECT user_id, skill_id, min(answered_at) AS missed_at
  FROM coach_attempts
  WHERE question->>'kind' = 'base' AND outcome->>'correct' = 'false'
  GROUP BY user_id, skill_id
)
SELECT count(*) AS missed_skills,
       count(follow.correct) AS independently_checked,
       count(*) FILTER (WHERE follow.correct) AS passed_first_check
FROM missed m
LEFT JOIN LATERAL (
  SELECT (a.outcome->>'correct')::boolean AS correct
  FROM coach_attempts a
  WHERE a.user_id = m.user_id AND a.skill_id = m.skill_id
    AND a.question->>'kind' = 'check' AND a.answered_at > m.missed_at
  ORDER BY a.answered_at LIMIT 1
) follow ON true;
```

## Personalized learning journey

The journey interface is enabled by default. Set `JOURNEY_ENABLED=false` and restart to restore the earlier layout independently of coaching. Refresh open tabs after a switch. Keep the additive `learning_journeys` table during rollback.

Guests keep their plan in the browser. At sign-in, importing guest work is optional. Signed-in learners save their time zone, preferences, plan, quiz positions and practice drafts to PostgreSQL. Use a private database and include this table in account backups. A revision conflict loads the latest saved state and shows the unsent changes for review. Retry failed saves before leaving the tab.

With `COACH_ENABLED=true`, the coach can schedule skill reviews. Local rules and the question bank work without a model. A configured local model may suggest a plan priority when a learner asks to rebalance. Only the remaining time and counts of due and unfinished work are used for that decision.

## Rollback

Set `COACH_ENABLED=false` and `COACH_CLOUD=off`, restart the server and refresh the client. Standard quizzes, XP and flashcards remain available. Retain the additive tables so a later rollout can restore coaching history.

## Public site checks

- Set `SITE_URL` to the verified HTTPS site origin at build time. On Vercel the production project URL is the fallback. With no configured origin the build emits an empty sitemap, blocks crawlers and marks pages noindex. Vercel previews are also marked noindex. Check the final canonical links, `/social.png`, `/robots.txt`, `/sitemap.xml` and HTTP status for an unknown course after deployment.
- Set `VITE_CONTACT_EMAIL` to a monitored public contact before building. For Docker builds, pass both public values with `--build-arg SITE_URL --build-arg VITE_CONTACT_EMAIL` from your environment. The footer and privacy page omit the email link when this is unset. Confirm the operator, target regions, intended ages, data-request process, retention and backup handling. Review the actual host, AI providers, CDN, permissions and asset licenses with the owner before publishing the notices. The in-app pages describe product behavior and do not establish legal compliance.
- Verify the guest and account deletion flows on the intended host. Optional study counts are two browser-only totals. They start off. Choosing Essential only on `/cookies` clears the totals without removing saved work. Reassess consent and policy text before adding external analytics, marketing, payments or children's accounts.
- Email recovery is unavailable. Both reset routes return 503. Before re-enabling recovery, invalidate legacy reset tokens, configure private delivery and test single-use expiry, abuse prevention and uniform request responses. Never return a reset credential in an API response.
- Run `npm run build` before the browser tests. Serve the generated per-route HTML, including the private custom course shell, and return `404.html` with HTTP 404 for unknown pages. Preserve the API proxy. Avoid a catch-all rewrite to the home page.
