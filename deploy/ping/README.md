# Usage ping receiver

A Cloudflare Worker at `https://ping.uptimehmi.com/v1`. It receives the [usage ping](../../docs/guide/administration.md#usage-ping) of UptimeHMI servers and stores one row per server and day in a D1 database: random ID, day, version and minutes. It does not store the sender's address. Rows are deleted after 400 days.

Only the project owner needs this folder. Whoever runs UptimeHMI does not.

## Set it up

You need Node.js and the Cloudflare account that holds `uptimehmi.com`. In this folder:

1. Sign in: `npx wrangler login`
2. Create the database: `npx wrangler d1 create uptimehmi-ping`
3. Copy the `database_id` it prints into `wrangler.jsonc`. It is not a secret.
4. Create the table: `npx wrangler d1 execute uptimehmi-ping --remote --file schema.sql`
5. Publish: `npx wrangler deploy`. This also creates the DNS record for `ping.uptimehmi.com`.

Test it. The answer must be `204`:

```powershell
$day = (Get-Date).ToUniversalTime().ToString('yyyy-MM-dd')
$body = @{ id = '0' * 32; version = 'test'; days = @(@{ day = $day; minutes = 1 }) } | ConvertTo-Json -Depth 3
(Invoke-WebRequest https://ping.uptimehmi.com/v1 -Method Post -ContentType application/json -Body $body -UseBasicParsing).StatusCode
```

Then remove the test row:

```powershell
npx wrangler d1 execute uptimehmi-ping --remote --command "DELETE FROM days WHERE version = 'test'"
```

## Read the numbers

In the Cloudflare dashboard open **Storage & databases**, **D1**, `uptimehmi-ping`, **Console**.

Servers per version in the last 7 days:

```sql
SELECT version, count(*) AS servers FROM (
  SELECT id, version, max(day) FROM days WHERE day >= date('now', '-7 days') GROUP BY id
) GROUP BY version ORDER BY servers DESC;
```

Servers and average hours per day, for the last 30 days:

```sql
SELECT day, count(*) AS servers, round(avg(minutes) / 60.0, 1) AS hours
FROM days WHERE day >= date('now', '-30 days') GROUP BY day ORDER BY day DESC;
```
