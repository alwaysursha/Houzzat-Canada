# Mobile API gaps

The native app calls `https://app.houzzatpro.com/api/mobile/v2` with a bearer token and `x-workspace-id`.

Website CRM routes under `/api/agent` and `/api/admin` call `auth()` through `requireAgentContextFromRequest`. That session is a staff cookie. It does not read the mobile bearer token. A native client cannot call those routes with the token it already has.

Additive mobile handlers now exist for reactions, voice notes, voice audio, server search, typing, saved quick replies, saved searches, property watches, area monitors, listing notes, Command Centre summary, and the signed-in user’s profile photo. They are not deployed. Website cookie routes were not changed.

Existing fallbacks stay in place: text and SMS chat, local message search, local quick replies, the on-demand “Rich messages” web workflow, and the on-demand Command Centre overview. Listing-share send, inquiry tags, staff presence, mass SMS, CSV import, image attachments, and document attachments remain blocked.

## What a secure mobile route needs

Each missing capability needs a new handler under `/api/mobile/v2` that:

1. Verifies the bearer token with `authenticateMobileRequest`.
2. Requires `x-workspace-id` and checks an active membership in that workspace.
3. Checks the same lead, role, and tenant rules the website handler already uses.
4. Returns only that workspace’s records.
5. Reuses the existing service function. It does not add a second database path.

## Chat

| Capability | Website route | Mobile v2 | Current native behavior |
| --- | --- | --- | --- |
| Voice notes | `POST /api/agent/leads/{id}/conversation/voice-notes` | `POST /api/mobile/v2/leads/{leadId}/conversation/voice-notes` | Record, cancel, and send on the conversation screen when `HouzzatProVoice` is in the installed build. |
| Reactions | `POST /api/agent/leads/{id}/conversation/messages/{messageId}/reactions` | `POST /api/mobile/v2/leads/{leadId}/conversation/messages/{messageId}/reactions` | One message’s reactions update from the response. |
| Typing | `POST /api/agent/leads/{id}/conversation/typing` | `POST /api/mobile/v2/leads/{leadId}/conversation/typing` | Foreground composer only, at most once every 3 seconds, plus a stop on blur. No Launchpad heartbeat. |
| Attachment audio | `GET .../attachments/{attachmentId}/audio` | Same path under `/api/mobile/v2/leads/{leadId}/conversation/messages/{messageId}/attachments/{attachmentId}/audio` | One note is downloaded when Play is tapped. The object key is not returned. |
| Server message search | `GET /api/agent/leads/{id}/conversation/search` | `GET /api/mobile/v2/leads/{leadId}/conversation/search` | “Search all messages” runs once on tap. The field still filters loaded rows. |
| Saved quick replies | `GET/POST /api/agent/quick-replies` and `.../{id}` | `GET/POST /api/mobile/v2/quick-replies` and `PATCH/DELETE /api/mobile/v2/quick-replies/{id}` | The replies sheet loads the account list when opened. Device replies remain. |
| Listing share card | `POST /api/agent/leads/{id}/conversation/listing-share` | None | Property link stays text. A mobile workspace id is not listing entitlement. |
| Staff presence | `POST /api/agent/presence` | None | Not sent. A heartbeat would add write traffic without a CRM action. |

Text send, inbox, and mark-read already exist:

- `GET /api/mobile/v2/conversations`
- `GET/POST /api/mobile/v2/leads/{leadId}/conversation/messages`
- `POST /api/mobile/v2/leads/{leadId}/conversation/read`

Chat notification hrefs are already `/agent/chats?lead={leadId}`. The app now routes that path to the conversation. That was a native routing gap, not a missing endpoint. A phone still has to confirm the tap.

## Leads

| Capability | Website route | Mobile v2 | Current native behavior |
| --- | --- | --- | --- |
| CSV import | `POST /api/agent/leads/import` | None | Not offered. |
| Mass SMS | `POST /api/agent/leads/sms-mass` and preview | None | Not offered. |
| Inquiry tags | `POST /api/agent/inquiry-tag` | None | Not offered. The transaction is inside the cookie route and also assigns the lead. |
| Saved searches | `GET /api/agent/leads-v2/{id}/saved-searches` | `GET /api/mobile/v2/leads/{leadId}/saved-searches` | Shown from the existing engagement payload. The new read is for a caller that does not want the full payload. No editor. |
| Property watches | `GET /api/agent/leads-v2/{id}/property-watches` | `GET /api/mobile/v2/leads/{leadId}/property-watches` | Shown from the existing engagement payload. No editor. |
| Area monitors | `GET /api/agent/leads-v2/{id}/area-monitors` | `GET /api/mobile/v2/leads/{leadId}/area-monitors` | Shown from the existing engagement payload. No editor. |
| Listing notes | `GET /api/agent/leads-v2/{id}/listing-notes` | `GET /api/mobile/v2/leads/{leadId}/listing-notes` | Shown from the existing engagement payload. No editor. |
| Online lead cohort | Website list `GET /api/agent/leads/list` | `GET /api/mobile/v2/leads` returns the normal page | Launchpad Online opens the first 500. The full list stays the on-demand leads page. |

Lead read, status, notes, tasks, appointments, engagement, contact, and profile flags already have mobile v2 routes. Calling, call outcome, direct email, shortlist email, CMA, and route planner stay on their current native flows.

## Profile and desk

| Capability | Website route | Mobile v2 | Current native behavior |
| --- | --- | --- | --- |
| Profile photo | `POST /api/agent/profile/photo` | `POST/DELETE /api/mobile/v2/profile/photo` | More can replace or remove the signed-in user’s photo when `HouzzatProPhoto` is in the installed build. The token user id is the only owner. |
| Service areas | Website profile | `GET/PUT /api/mobile/v2/profile/service-areas` | Editable in More. |
| Notification preferences | Account settings | `GET/PUT /api/mobile/v2/notification-preferences` | Editable in More. |
| Live brokerage figures | `/admin` page and `/api/admin/*` cookie routes | `GET /api/mobile/v2/command-centre/summary` | Owner and admin only. The request runs when Command Centre overview is open, not at login. The card shows the loader’s counts. |

## Appointments and tasks

Create, update, and complete already use:

- `/api/mobile/v2/appointments`
- `/api/mobile/v2/tasks`
- `/api/mobile/v2/leads/{leadId}/appointments`
- `/api/mobile/v2/leads/{leadId}/tasks`

Staff push events for tasks use `/agent/tasks`. Appointment catalog entries do not currently publish a calendar href, so a tap cannot open a specific appointment until the sender includes one. No new polling was added.

## Not an API gap

- Owners, administrators, and agents start on Agent Launchpad. Command Centre opens from More.
- Hardware Back on Launchpad does not open Command Centre.
- Listings, Shortlist, Direct Email, Shortlist Email, CMA, Route Planner, native calling, call outcomes, and Contacted Leads were not changed.
- Dev package `com.houzzat.pro.dev` is not a Firebase client. Production push stays on `com.houzzat.pro`. That is a Firebase client registration limit, not a mobile route.
