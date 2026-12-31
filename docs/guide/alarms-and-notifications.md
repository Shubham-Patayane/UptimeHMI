# Alarms and notifications

This page is for engineers and administrators. It explains how alarm rules evaluate, how to create them, how acknowledgement, shelving and history behave, and how to send alarm notifications by email and webhook. For the operator's view of alarms, see [Operating the HMI](operating.md#alarms).

![Alarms page with active alarms, rules and history](../images/alarms.png)

## Contents

- [How alarms work](#how-alarms-work)
- [Create a rule](#create-a-rule)
- [Acknowledge, shelve and history](#acknowledge-shelve-and-history)
- [Notifications](#notifications)
- [Limits and retention](#limits-and-retention)
- [Related](#related)

## How alarms work

- Rules watch simulator tags, OPC UA tags and calculated tags. They only monitor; they never issue control commands.
- The station checks rules about once a second.
- A numeric rule raises when the value reaches the threshold and resets when it returns past the reset point. A state rule raises when an on/off tag is on, or off, as configured.
- An **on-delay** requires the condition to hold for that time before the alarm raises. An **off-delay** requires it to be clear for that time before the alarm ends.
- An unavailable reading neither raises nor clears an alarm. An active alarm stays active with **Signal unavailable · holding active**.
- Each raise creates an occurrence with its own acknowledgement.

| Kind | Raises when | Resets when |
| --- | --- | --- |
| **HiHi**, **Hi** | Value ≥ threshold | Value ≤ threshold − hysteresis (value < threshold without hysteresis) |
| **Lo**, **LoLo** | Value ≤ threshold | Value ≥ threshold + hysteresis (value > threshold without hysteresis) |
| State | Tag is on (or off) | Tag returns to the other state |

Severities are **Info**, **Warning** and **Critical**.

## Create a rule

You need the Engineer or Admin role, an online station and no running sequence.

1. On **Alarms**, select **Add rule** under **Signal rules**.
2. Fill in the form:

   | Field | Notes |
   | --- | --- |
   | **Alarm label** | Up to 48 characters |
   | **Signal** | Any tag. The form adapts to numbers or on/off tags. |
   | **Severity** | **Info**, **Warning** or **Critical** |
   | **On-delay (s)**, **Off-delay (s)** | 0 to 3600 seconds |
   | **Raise when** | For numbers: **HiHi**, **Hi**, **Lo** or **LoLo**. For on/off tags: **On (true)** or **Off (false)**. |
   | **Threshold** | Within the tag's range |
   | **Hysteresis** | Distance back to the reset point; the reset point must stay inside the tag's range |
   | **Enabled** | Untick to keep the rule without evaluating it |
   | **Notify** | Send [notifications](#notifications) for this rule |

3. Select **Publish rule**.

> **Note**
> Disabling a rule or changing its trigger ends its active occurrence. A new trigger needs its own acknowledgement. Removing a rule ends its occurrence, which stays in history.

Before you remove an OPC UA mapping or a calculated tag, rebind or remove the rules that use it.

## Acknowledge, shelve and history

- **Acknowledge** records who saw an alarm and when. It does not clear it. The first acknowledgement wins.
- **Shelve** suppresses a rule for **15 min**, **1 h**, **8 h** or **Until unshelved**, with a required reason of up to 120 characters. Shelving ends the active occurrence; the rule neither raises nor notifies until the shelve ends or someone selects **Unshelve**. Expiry is logged as **Shelve expired**.
- **Recent alarm history** lists ended occurrences with the reason: **Returned to normal**, **Trigger changed**, **Rule removed**, **Rule disabled**, **Simulator restarted** or **Shelved**.
- After a station restart, active alarms on simulator and calculated tags end with the reason **Simulator restarted**. Active OPC UA alarms and their acknowledgements survive until a valid reading resets them.

Acknowledging and shelving need the Operator role or higher. All three actions are recorded in the activity log.

## Notifications

UptimeHMI can send an email or a webhook message when an alarm raises, and optionally when it clears. Notifications are configured per project by an admin (or the local user on a loopback server without accounts) in the **Notifications** section at the foot of the **Alarms** page. The section shows whether email and webhooks are on; select **Change settings** to open the form.

### Choose what is sent

- **Minimum severity**: only rules with this severity or higher notify. The default is **Warning**.
- **Also notify when alarms clear**.
- Only rules with **Notify** ticked send notifications.
- The same event of the same rule is sent at most once every 5 minutes.

### Email

Tick **Email (SMTP)** and fill in:

| Field | Notes |
| --- | --- |
| **SMTP host**, **Port** | Port 587 by default |
| **Security** | **STARTTLS**, **TLS** or **None** |
| **Username**, **Password** | The password is stored on the station and never shown again (**Stored · leave blank to keep**). Tick **Remove stored password** to delete it. |
| **From** | Sender address |
| **Recipients (one per line)** | Up to 16 addresses |

### Webhooks

Tick **Webhooks (Teams, Slack, JSON)** and enter up to 8 **Webhook URLs (one per line)**, each `http://` or `https://`.

Without a template, UptimeHMI posts `{"text": "<message>"}`. To shape the body for your service, enter a **JSON template (optional)** of up to 4096 characters. It must be a JSON object or array, and may contain these placeholders:

| Placeholder | Value |
| --- | --- |
| `{{event}}` | `raised` or `cleared` (`test` for a test message) |
| `{{label}}` | Alarm label |
| `{{severity}}` | Severity |
| `{{rule}}` | Rule ID |
| `{{tag}}` | Tag ID |
| `{{value}}` | Value at the event, or `unavailable` |
| `{{project}}` | Project name |
| `{{id}}` | Occurrence number |
| `{{at}}` | Event time in ISO 8601, UTC |
| `{{text}}` | Ready-made message, for example `Hot water & heat pump · CRITICAL alarm raised: Tank temperature HiHi (ua_TankTemp = 75.4)` |

Example:

```json
{ "title": "{{severity}}: {{label}}", "text": "{{text}}", "project": "{{project}}" }
```

### Save and test

1. Select **Save settings**. The activity log records **Changed notification settings**.
2. Select **Send test notification**. The result for each target appears below the form. A test needs email or webhooks enabled and saved first.

Each delivery waits up to 10 seconds per target and runs in the background, so a slow mail server never delays the station. Outcomes appear in the activity log as **Alarm notification sent** or **Alarm notification failed**. For webhooks only the host name is logged, never the full URL.

## Limits and retention

| Item | Limit |
| --- | --- |
| Rules per project | 64 |
| On-delay, off-delay | 3600 s |
| Shelve reason | 120 characters |
| Email recipients | 16 |
| Webhook URLs | 8 |
| Webhook template | 4096 characters |
| Alarms listed on the page | 100 |
| Ended alarms kept | 7 days |

## Related

- [Operating the HMI](operating.md#alarms)
- [Demo plant](demo-plants.md) (seeded alarm rules)
- [Administration](administration.md#permissions-matrix)
- [Project schema reference](../reference/project-schema.md)
