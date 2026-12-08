# Orbis → Covase CRM feed — what we're asking for

> **From.** Simon Homer, Covase Ltd
>
> **To.** Alan, Orbis
>
> **Date.** 8 December 2026
>
> **Status.** Draft v0.1 — for Alan's review. Modelled on the *Orbis DVLA Licence Check: Partner API Specification v0.3*, which we built against and have running live (partner `orbis-son`, first live check 1 Dec 2026).

## 1. What we want to do

Covase keeps its own operations system (Covase Tools: bookings, driver onboarding, lease fleet, licence checks). We want to **read the customer records Orbis already holds** — organisations, drivers, vehicles and who drives what — and keep our copy up to date, so we stop re-typing them and both systems agree.

- **Direction:** Orbis → Covase only. We read; we don't write back in this phase.
- **Scope:** only the organisations Covase manages (allow-listed on your side, the same way DVLA checks are limited to `organisation_id` 18 for Woodland Trust today).
- **Nothing changes automatically on a guess.** Where we can't tie an Orbis record to one of ours with certainty, it goes into a review list for a person to match. So stable IDs from you matter more than anything else in this document.

## 2. How we'd like to connect

Re-use everything from the DVLA API so there's nothing new to set up:

- Same base URL, partner ID `orbis-son`, key ID header `X-Orbis-Key-Id`, and the same HMAC-SHA256 signing (`X-Orbis-Timestamp` + `X-Orbis-Signature: sha256=<hex of ts + "." + body>`). For a GET the signed body is the empty string — please confirm.
- The same signing secret is fine, or a separate one if you'd rather keep read-access separate. Either way it lives only in our server-side secrets.
- **Read-only, paged GET endpoints**, one per record type, with an `updated_since` filter so we only fetch what changed. Suggested shape (names are yours to choose):

```
GET /api/partner/crm/organisations?updated_since=2026-12-01T00:00:00Z&cursor=…&limit=200
GET /api/partner/crm/drivers?organisation_id=18&updated_since=…&cursor=…
GET /api/partner/crm/vehicles?organisation_id=18&updated_since=…&cursor=…
GET /api/partner/crm/assignments?organisation_id=18&updated_since=…&cursor=…
GET /api/partner/crm/mileage?organisation_id=18&since=…&cursor=…   (if available)
```

Each response: `{ "data": [ … ], "next_cursor": "…" | null, "server_time": "…" }`. We store `server_time` and send it back as `updated_since` next run, so nothing slips through a gap.

- **Deletions / leavers:** please don't drop records silently — either return them with a `deleted_at` / `status: "inactive"`, or offer a small `…/deleted?since=` list. Otherwise we can't tell "left the scheme" from "not changed".
- **How often we'd call:** once a night, plus an on-demand refresh button. A few hundred requests a month at most. Happy to work to any rate limit (DVLA is 30/min; that's plenty).
- **Webhooks** (you push to us when something changes) would be nice later, not needed now.

If an API is a long way off, an interim **nightly CSV/JSON export per organisation** dropped somewhere we can collect it would work — same fields as below.

## 3. The fields we'd like

Everything below is a wish-list. Send what you have; tell us what you don't. Every record needs **a permanent Orbis ID** and an **`updated_at`** timestamp.

### 3.1 Organisations
| Field | Notes |
|---|---|
| `organisation_id` / tenant ID | Permanent. We understand Orbis identifies each client by a **tenant ID** — we'll use that as the key for the client, stored against our account record, so the link is made once by hand and never guessed. Every driver, vehicle and assignment should carry it. |
| name | Trading name. |
| company_number, vat_number | If held — best for matching to our accounts. |
| address (line1, line2, line3, town, county, postcode, country) | Separate lines please, not one block. |
| main phone, website | |
| main contact name / email / phone | |
| status | Active / inactive. |
| your reference for Covase's own ID, if you store one | Lets us match with no guessing. |

### 3.2 Drivers (people)
| Field | Notes |
|---|---|
| `driver_id` | Permanent. |
| `organisation_id` | Which client they belong to. |
| first name, last name, preferred name | |
| email, mobile | Our main matching keys after the ID. |
| employee number | The client's own staff number, if held. |
| job title, department / cost centre | |
| home address (lines, town, county, postcode) | Separate lines. |
| status + start / leave dates | Active, leaver, on leave… with dates if you have them. |
| licence check summary | Last check date, outcome, points, next due — **summary only**, not the licence number. We already hold full results for checks we run through you; this is so checks done elsewhere show too. Optional. |

### 3.3 Vehicles
| Field | Notes |
|---|---|
| `vehicle_id` | Permanent. |
| `organisation_id` | |
| registration | |
| VIN | If held — reg plates change, VINs don't. |
| make, model, derivative, fuel type, colour | |
| CO2 (g/km), P11D value, engine cc / battery kWh, date of first registration | |
| funder / lease company, contract start, term (months), annual mileage allowance, contract end | If Orbis holds contract details. |
| status | On fleet / off fleet / in build… |

### 3.4 Who drives what (assignments)
| Field | Notes |
|---|---|
| `assignment_id` | |
| `vehicle_id`, `driver_id` | |
| start date, end date (blank = current) | |
| type | Permanent / temporary / pool, if you distinguish. |
| odometer at handover | If recorded. |

### 3.5 Mileage (the connected-car bit — high value to us)
| Field | Notes |
|---|---|
| `vehicle_id` | |
| reading date/time, odometer (miles) | One reading a day per car is plenty. |
| source | Telematics / driver-entered / MOT… |

We already have a place for these (our mileage log has an "Orbis" source waiting), and they feed our end-of-contract mileage forecasting straight away.

## 4. How we'll match records, and look-alikes that aren't duplicates

Some records look like duplicates but aren't: two different drivers both called Fred Smith, a pool phone or a shared `fleet@` mailbox used by several drivers, the same person working for two clients, or a private plate that moves from one car to another. So we follow these rules:

1. **A name on its own never links anything.** Two Fred Smiths stay two people unless something stronger says otherwise.
2. **Your ID is the link.** Once an Orbis record is tied to one of ours, every later update uses that ID and nothing else. One Orbis ID links to one Covase record, and the other way round.
3. **First-time matching needs a strong key, checked within the same organisation:**
   - Drivers: a personal email, or else a mobile number, and the name has to agree as well. Emails and numbers we know are shared (generic mailboxes, pool phones) don't count as keys.
   - Vehicles: VIN first. A registration only counts together with the organisation and dates, because plates get transferred and cars change hands.
   - Organisations: **your tenant ID**, linked once by hand when a client is switched on. Company number or exact name only help us suggest which of our accounts it is.
   - Every driver and vehicle match is limited to the client it belongs to (by tenant ID), so Fred Smith at one client can never be matched to a Fred Smith at another.
4. **Anything uncertain goes to a review list:** no match, more than one possible match, or keys that disagree (for example, the email matches one person and the mobile matches another). Simon picks the right record or says "this is someone new".
5. **"Not the same person" is remembered.** Once Simon marks two records as different people, that pair is never suggested again.
6. **The same person at two clients gets two records,** one under each organisation, marked as the same person.
7. **Merging is never automatic.** A merge is done by hand. It moves bookings, cases and documents to the record being kept, keeps the other record hidden rather than deleting it, and logs who merged what, so it can be undone.

**From Orbis we need:** permanent IDs that are never reused. If you merge two duplicates on your side, please tell us which ID was kept (for example, a `merged_into` field on the retired record), so we can follow the merge rather than see one person vanish and another appear.

## 5. Data protection

- This is personal data (names, addresses, contact details, possibly mileage tied to a named driver). We'd like it covered in the data-sharing terms between Covase and Orbis — please say if the existing DVLA arrangement extends to it or if we need an addendum.
- Held in our Supabase database (UK/EU region), behind staff sign-in; client logins never see other clients' data. Nothing is published.
- Only organisations on the allow-list are visible to us; please make that a hard limit on your side as with DVLA.
- Is there any per-call or per-record **charge**? We assume none for reads — please confirm.

## 6. Questions for Alan

1. Which of the record types in §3 does Orbis hold today, and is there an API for any of them already?
2. Are your IDs permanent (never re-used, survive edits)? Do you ever merge duplicates, and can you tell us when you do?
2a. Do you stop the same email or mobile being used twice within an organisation, or are shared ones allowed?
3. Can you include `updated_at` and soft-deletes / inactive status?
4. Same signing secret and key ID, or a new pair for CRM reads?
5. Rate limits, page size, and is there a test organisation we can read without touching real clients?
6. Mileage: how often is it captured, and is it per vehicle or per driver?
6a. Is the tenant ID the same number as the `organisation_id` used by the DVLA API (18 for Woodland Trust), or a different identifier? Does every record come tagged with it?
7. Which organisations, besides Woodland Trust (18), should be on the allow-list?
8. Rough timescale — and would an interim file export be quicker?

## 7. What we'll do on our side

Once you confirm the endpoints: a server-side function on our side (as for DVLA) fetches nightly, signs the calls, files changes, and puts anything uncertain on a review screen. We'll test against one organisation first and tell you before switching on the rest.
