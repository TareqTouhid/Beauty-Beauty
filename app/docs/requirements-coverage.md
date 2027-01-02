# Requirements coverage

Audit of `app/` against the requirements document (customer app, salon app, admin dashboard, AI Concierge, AI Evaluation Lab, product rules).
One row per requirement area. The document's scenario bullets sit under these areas, so **Existing** means the main behaviour works, not that every listed edge case has been tested.
Area IDs (CA-, SA-, AD-, AC-, EL-) follow the document's headings. BB-, AI- and EVAL- IDs are the document's own.

The root GitHub Pages demo is generated from this app (`npm run build:pages`); it has no sign-in or real server. Payments are simulated and nothing here was tested against real providers.
Last verified with `npm test` (67 tests), which runs the 318 AI evaluation cases (300 original, 9 booking states, 9 conversations). Existing rows are not each backed by a dedicated test.

## Summary

| Section | Existing | Partial | Missing | Total |
|---|---|---|---|---|
| Non-negotiable product rules (priority P0) | 19 | 1 | 0 | 20 |
| Customer app | 34 | 15 | 4 | 53 |
| Salon app | 44 | 21 | 4 | 69 |
| Admin dashboard | 37 | 30 | 8 | 75 |
| AI Concierge | 28 | 18 | 0 | 46 |
| AI Evaluation Lab | 22 | 19 | 1 | 42 |
| AI acceptance rules | 26 | 4 | 0 | 30 |
| **All** | 210 | 108 | 17 | 335 |

## Deferred

Every area marked Missing is listed here with the reason. Areas marked Partial say in their row what is still not covered.

| Why it is deferred | Areas |
|---|---|
| Needs a payment gateway. Payments are simulated by your decision. | CA-E2 (Payment method), CA-E3 (Card scenarios), CA-E4 (OTP, redirect, wallet) |
| Needs file storage for uploaded images. | CA-C2 (Gallery), SA-A5 (Gallery) |
| Needs a rule for matching and merging customer records; accounts are currently unique by email only. | SA-H7 (Duplicate customers) |
| Needs a pricing and plan decision from you. | SA-I6 (Subscription plan), AD-N (Plans and monetisation) |
| Needs outside providers (email, SMS, calendar, webhooks, monitoring). | SA-I7 (Integrations), AD-L1 (Notification templates), AD-L2 (Delivery monitoring), AD-M1 (Providers), AD-M2 (Integration health), AD-M3 (Webhooks and background work), AD-M4 (Incidents) |
| Needs secure support impersonation, which should not be built without a security design. | AD-K5 (Secure support access) |
| Out of scope on purpose: the lab covers one project, and multiple workspaces add nothing for this portfolio build. | EL-A (Projects and workspace) |

## Non-negotiable product rules (priority P0)

| ID | Requirement | Status | Notes |
|---|---|---|---|
| BB-001 | One account, several product roles | Existing | One sign-in can be a customer and hold a role in one or more businesses, with a switcher; platform admin accounts stay separate on purpose (tested) |
| BB-002 | Business and branch are separate | Existing | A business owns branches; each branch is verified, listed, staffed and booked on its own; existing salons were migrated (tested) |
| BB-003 | Verification and listing status are separate | Existing | Separate verification and listing statuses |
| BB-004 | Central marketplace taxonomy | Existing | Admin manages the category list used by all three apps |
| BB-005 | Salon services map to categories | Existing | Server rejects categories outside the list |
| BB-006 | Availability calculated centrally | Existing | The server lists bookable times and checks writes with the same rules, including opening hours, closed days, shifts and buffers (tested) |
| BB-007 | Booking and payment states independent | Existing | Check-in records attendance only; capture and collection are separate, server-written money events |
| BB-008 | Service-level records for multi-service bookings | Existing | Each service line goes waiting, in service, done with server times; a multi-service visit cannot close before all are done |
| BB-009 | Rescheduling is a recorded event | Existing | Server records each reschedule in booking history |
| BB-010 | Prices and policies snapshotted | Existing | Prices, coupon and cancel, fee and commission terms are stored on the booking; money views use the stored commission rate (tested) |
| BB-011 | Reviews tied to eligible completed visits | Existing | Server: own booking, completed, one review each |
| BB-012 | Refunds and payouts are separate processes | Existing | Refund and payout records with separate steps |
| BB-013 | Promotions record funding source | Existing | Booking stores the coupon and its funder (salon; no platform coupons yet) |
| BB-014 | Admin interventions need permission and audit | Existing | Admin roles (owner, moderator, support, finance) limit changes; actions are audited |
| BB-015 | AI follows the same booking and payment rules | Existing | Concierge is read-only and hands off to the normal checkout |
| BB-016 | Preferences never mute security messages | Existing | Review reminders and offers can be switched off; booking, payment and security messages cannot |
| BB-017 | History is not silently deleted | Existing | Booking history and before and after values for edits; private customer notes keep their earlier versions, and category additions record the previous list (tested) |
| BB-018 | Support cases have their own lifecycle | Existing | New to Closed lifecycle with history and replies |
| BB-019 | Regional policies and currencies configurable | Partial | Region, currency code, time zone and policy values are admin settings; one zone for the whole marketplace, and the demo date is fixed |
| BB-020 | Sensitive access limited and logged | Existing | Private notes, guest names, case details and account emails are left out of staff lists and sent only when a record is opened, which the server logs (tested). Customer names still show in lists |

## Customer app

| ID | Requirement | Status | Notes |
|---|---|---|---|
| CA-A1 | Sign up | Partial | Email and password only; no phone/OTP, social or passkey |
| CA-A2 | Log in and recovery | Partial | Login with rate limit; no password reset or lockout |
| CA-A3 | Manage account | Partial | Name, email, phone; no password change, sessions, 2FA, privacy, deletion |
| CA-A4 | Location or area | Existing | Device location or three preset areas |
| CA-A5 | Personal details and preferences | Existing | Details and notification preferences |
| CA-B1 | Featured and recommended salons | Partial | Home lists approved salons; no recommendation logic |
| CA-B2 | Explore by location and category | Existing | Category chips and distance sort |
| CA-B3 | Search | Existing | Suggestions, recent searches and one-letter typo tolerance (tested) |
| CA-B4 | Filter and sort | Existing | Price, rating and open-day filters with a sort choice, alongside category and location (tested) |
| CA-B5 | Listing information | Existing | Photo, rating, area, starting price, availability |
| CA-B6 | Favourites | Existing | Saved on the server |
| CA-B7 | Full salon profile | Existing | Profile with services and specialists |
| CA-C1 | Overview and identity | Partial | Name, description, area and photo; no verified badge (hours, address and contact are covered by CA-C7) |
| CA-C2 | Gallery | Missing | One photo per salon |
| CA-C3 | Service catalogue | Existing | Services have descriptions, options and add-ons; an add-on can only be booked with its service (tested) |
| CA-C4 | Professionals | Partial | Name, photo and skills only |
| CA-C5 | Availability and hours | Partial | Live slots; business hours not shown |
| CA-C6 | Reviews | Partial | Rating and written reviews on the salon page; no filters or salon replies |
| CA-C7 | Policies and practical information | Existing | Hours, contact, address, policies on the salon page |
| CA-C8 | Save or remove | Existing | Heart button |
| CA-C9 | Main actions | Partial | Choose services and book; no call, directions or share |
| CA-D1 | Select services | Existing | Multi-service selection with duration and total |
| CA-D2 | Select professional | Existing | Specific person or best available |
| CA-D3 | Date and time | Existing | Live slots |
| CA-D4 | Reservation and conflicts | Existing | Customer booking: atomic server check, 15 minute hold after a declined payment, and approval wait for request-to-book salons (AC-F5 covers the concierge) |
| CA-D5 | Special requests | Existing | Note to salon |
| CA-D6 | For another person, group, waitlist | Partial | Book for someone else by name and join a waitlist; no group booking |
| CA-D7 | Review before checkout | Existing | Checkout summary shows the cancellation and booking policy before confirming (tested) |
| CA-D8 | Coupons | Existing | Server looks up the code for that salon |
| CA-D9 | Availability to checkout handoff | Existing | Server revalidates on confirm |
| CA-E1 | Review appointment and payment | Existing | Summary with authorised amount |
| CA-E2 | Payment method | Missing | Simulated result selector only (real payments not approved) |
| CA-E3 | Card scenarios | Missing | Deferred: no payment gateway |
| CA-E4 | OTP, redirect, wallet | Missing | Deferred: no payment gateway |
| CA-E5 | Failure and recovery | Existing | Retry or cancel within the hold |
| CA-E6 | Deposit and balance | Existing | Deposit online, balance collected at the salon |
| CA-E7 | Success and confirmation | Existing | Confirmation screen with reference, status, time, price and policy, shown as booked only once the server has recorded it (tested) |
| CA-E8 | Receipts and history | Existing | Receipt with items, coupon and money records |
| CA-E9 | Checkout interruptions | Existing | The checkout draft is kept in the browser across reloads and offered again; the time is checked again and nothing is reserved (tested) |
| CA-F1 | Upcoming and past list | Existing | Upcoming and past lists (tested) |
| CA-F2 | Appointment details | Existing | Full page with its own address; actions per state (appointment-states.md) |
| CA-F3 | Cancel | Existing | Server enforces window and fee; salon cancellations are free |
| CA-F4 | Reschedule | Partial | Customer can move; salon can move with a reason and the customer may cancel free |
| CA-F5 | Track progress | Existing | Live timeline and delays |
| CA-F6 | Check in | Existing | Customers can say they have arrived or are running late, with a 15-minute grace rule; the salon still checks them in with the code (tested) |
| CA-F7 | Pay outstanding amounts | Existing | Pay the balance online |
| CA-F8 | Rate and review | Existing | After completion |
| CA-F9 | Book again | Existing | Book again from past appointments |
| CA-G1 | Notifications | Partial | In-app centre; no channels or preferences |
| CA-G2 | Manage saved salons | Existing | Saved tab |
| CA-G3 | AI Concierge | Partial | Deterministic search and policy answers |
| CA-G4 | Refunds and disputes | Partial | Refund request and status; no card disputes (no gateway) |
| CA-G5 | Help and support | Partial | Cases with status and replies |

## Salon app

| ID | Requirement | Status | Notes |
|---|---|---|---|
| SA-A1 | Register a business | Partial | Admin creates the account |
| SA-A2 | Submit for verification | Partial | Owners register with a phone code (no SMS provider yet), upload Saudi documents (PDF, JPG or PNG up to 10 MB) and submit; admins can ask for one document again |
| SA-A3 | Manage salon details | Partial | Name and description |
| SA-A4 | Branches | Partial | Owners add branches with location name, map, contact and hours, pick the main branch and switch between them |
| SA-A5 | Gallery | Missing |  |
| SA-A6 | Contact information | Existing | Phone, email and address |
| SA-A7 | Hours and availability | Partial | Opening hours and closed days enforced; no holidays or per-day hours |
| SA-B1 | Today's appointments | Existing |  |
| SA-B2 | Upcoming bookings | Existing | Date strip, week and month |
| SA-B3 | Booking requests | Existing | Request-to-book setting; requests appear in appointments |
| SA-B4 | Items needing attention | Existing | Schedule conflicts, unconfirmed requests, uncollected balances, open cases and customer complaints (T52, T53) |
| SA-B5 | Business performance | Partial | Value and completion |
| SA-B6 | Delays and operational issues | Existing |  |
| SA-C1 | Appointments by date | Existing | Month, week, day, list |
| SA-C2 | Manage daily schedule | Partial | Time can be blocked per professional (T52); no drag and drop |
| SA-C3 | Time and duration | Existing |  |
| SA-C4 | Staff availability | Existing |  |
| SA-C5 | Scheduling conflicts | Existing | Bookings that no longer fit hours, leave, blocks or assigned services are flagged and the salon is told (T52) |
| SA-C6 | Appointment changes | Existing | Services and professional can change on a confirmed booking, with a reason, free cancellation and a hold that never grows (T54) |
| SA-C7 | Slot configuration | Existing | Start times every 15, 30 or 60 minutes |
| SA-D1 | Receive booking requests | Existing | Requested status holds the slot |
| SA-D2 | Confirm or decline | Existing | Confirm, or decline with a reason |
| SA-D3 | Customer and service details | Existing | Salon booking staff see the customer note and contact; each view is logged (T55) |
| SA-D4 | Time and payment information | Existing |  |
| SA-D5 | Salon reschedule | Existing | With a reason; customer told and may cancel free |
| SA-D6 | Salon cancel | Existing | With a reason; full release |
| SA-D7 | Monitor status and audit history | Existing | Status and booking history on the appointment |
| SA-E1 | Verify arrival | Existing | Server checks the code |
| SA-E2 | Check in | Existing |  |
| SA-E3 | Waiting room queue | Existing | Waiting room list of checked-in customers |
| SA-E4 | No-show | Existing | 15 minute grace period; the server refuses an earlier no-show (T53) |
| SA-E5 | Walk-ins | Partial | Books first free slot; no phone or start-now |
| SA-E6 | Start service | Existing |  |
| SA-E7 | Service in progress | Existing | Each service is started and finished on the booking |
| SA-E8 | Complete service | Existing |  |
| SA-E9 | Delays | Existing | Customer is notified |
| SA-E10 | Collect outstanding payments | Existing | Balance collected at the counter is recorded |
| SA-E11 | Close appointment | Existing | Cannot close with money owing |
| SA-F1 | Add staff | Existing |  |
| SA-F2 | Staff profiles | Partial | Name, skills, shift |
| SA-F3 | Roles and permissions | Partial | Owner, manager, receptionist, professional and finance roles, enforced by the server (tested) |
| SA-F4 | Assign to services | Existing | Individual services can be assigned to each professional (T52) |
| SA-F5 | Staff availability | Existing | Weekly days off, leave and blocked time, enforced by the server (T52) |
| SA-F6 | Coordinate professionals | Existing | Planner assigns per item |
| SA-F7 | Staff lifecycle and access | Partial | Active or inactive |
| SA-G1 | Create services | Existing |  |
| SA-G2 | Edit descriptions | Existing | Service description |
| SA-G3 | Prices | Partial | Fixed price; changes are kept in price history |
| SA-G4 | Duration | Existing |  |
| SA-G5 | Categories | Partial | Fixed list |
| SA-G6 | Enable or disable | Existing | Archive |
| SA-G7 | Services and professionals | Existing | Service level assignment wins over category skills (T52) |
| SA-G8 | Variants, add-ons, packages, promotions, rules | Existing | Options, add-ons, packages and percent coupons (T49, T55) |
| SA-H1 | Customer information | Existing | Customers screen |
| SA-H2 | Customer history | Existing | Visits, spend, no-shows and past bookings |
| SA-H3 | Booking details | Existing |  |
| SA-H4 | Business notes | Existing | Private notes per salon |
| SA-H5 | Segments and tags | Partial | Free-text tags; no segments |
| SA-H6 | Customer communication | Partial | One-way message to a customer |
| SA-H7 | Duplicate customers | Missing |  |
| SA-H8 | Restrictions | Existing | Block online booking, enforced by the server |
| SA-I1 | Ratings and feedback | Partial | Rating, reviews and report; no salon replies |
| SA-I2 | Notification management | Partial | Feed only |
| SA-I3 | Reports | Partial | Bookings and value by service with CSV |
| SA-I4 | Salon settings | Partial | Name and description |
| SA-I5 | Finances and payouts | Partial | Simulated ledger; no payout view |
| SA-I6 | Subscription plan | Missing | Not confirmed as core |
| SA-I7 | Integrations | Missing |  |
| SA-I8 | Audit history and security | Partial | Salon sees its own activity; no sign-in history |

## Admin dashboard

| ID | Requirement | Status | Notes |
|---|---|---|---|
| AD-A1 | Marketplace KPIs | Partial | Four KPIs |
| AD-A2 | Booking activity | Partial | 7-day bars, no filters |
| AD-A3 | Growth | Partial | Bookings by month and account counts |
| AD-A4 | Operational issues | Existing | Overview has one queue for failed bookings, stuck payments, verification, ledger mismatches, refunds and cases (T58) |
| AD-B1 | Registered salons | Existing | Searchable list |
| AD-B2 | Applications | Existing | Application review with approve, request changes and reject, each non-approval with a reason; uploaded documents are listed for the reviewer |
| AD-B3 | Verification | Partial | Statuses and reasons; document list per application with view and ask-again. Checking is manual |
| AD-B4 | Salon listing status | Existing | Listing status with reason; affected customers told. Each branch has its own status (AD-B6) |
| AD-B5 | Review profiles and catalogues | Partial | Catalogue table |
| AD-B6 | Branches | Existing | Branch detail shows services, team, booking counts, cases, history and listing actions |
| AD-B7 | Salon complaints | Partial | Complaint count per salon and linked cases |
| AD-C1 | All bookings | Existing |  |
| AD-C2 | Search and filter | Existing | Text search plus status, salon and date filters |
| AD-C3 | Booking details | Existing | Admin appointment view shows details and lifecycle history |
| AD-C4 | Monitor statuses | Existing | Status counts and status filter on the appointments page |
| AD-C5 | Booking failures | Existing | Rejected booking attempts with the reason |
| AD-C6 | Exceptional corrections | Partial | Cancel as platform correction, audited; no other edits |
| AD-D1 | Customers | Existing | Each customer record links to their bookings and cases (T59) |
| AD-D2 | Search customers | Existing | Server search by name, email or phone, admins only; addresses stay masked (T59) |
| AD-D3 | Activity history | Partial | Booking counts, no-shows, cancellations and last visit |
| AD-D4 | Customer reports | Partial | Generic tickets |
| AD-D5 | Account controls | Existing | Disable or restore with a reason |
| AD-D6 | Privacy requests | Partial | Customer downloads own data and can request deletion; deletion is manual |
| AD-E1 | View reviews | Existing |  |
| AD-E2 | Reported content | Existing | Reviews can be reported and are flagged for a moderator |
| AD-E3 | Investigate reviews | Existing | Booking facts beside each review |
| AD-E4 | Moderate | Existing | Hiding a review needs a reason, which is audited and sent to the author (T56) |
| AD-E5 | Appeals | Existing | Author or salon can appeal a hidden review |
| AD-E6 | Trust and safety | Partial | Complaints, no-shows and reports per salon; no risk scoring |
| AD-F1 | Ledger | Partial | Written by the server only |
| AD-F2 | Payment records | Partial |  |
| AD-F3 | Salon earnings | Existing |  |
| AD-F4 | Commissions | Existing | Each booking keeps its commission rate; later changes do not alter past totals (tested) |
| AD-F5 | Settlements | Existing | Outstanding amount per salon using the agreed commission |
| AD-F6 | Payouts | Existing | Scheduled, processing, paid or failed; simulated |
| AD-F7 | Discrepancies | Partial | Completed bookings are checked against money records |
| AD-G1 | Refund requests | Existing | Reviewed step by step |
| AD-G2 | Disputes | Partial | Cases linked to a booking; no card disputes |
| AD-G3 | Booking and payment history | Existing | Admin booking view joins booking history, ledger rows and refund steps in one timeline; payments are simulated (T60) |
| AD-G4 | Decisions | Existing | Approve all or part of a refund, or reject it, with a required note; payments are simulated (T60) |
| AD-G5 | Resolution record | Existing | A resolution is required and stored |
| AD-H1 | Marketplace settings | Partial | Commission, cancel hours, deposit |
| AD-H2 | Categories and taxonomy | Partial | Add categories; no rename or merge |
| AD-H3 | Policies with snapshots | Partial | Policy is stored on each booking and changes are listed |
| AD-H4 | Coupons and promotions | Partial | View and switch coupons; no platform-funded promotions |
| AD-H5 | Booking rules | Existing | Cancellation window, fee, service gap and days ahead |
| AD-H6 | Discovery and ranking | Partial | Featured salons sort first |
| AD-H7 | Coverage | Partial | Salons and services by area and category |
| AD-H8 | Feature controls | Partial | Concierge can be switched off |
| AD-I1 | Concierge settings | Partial | Switch and variant |
| AD-I2 | Supported tasks | Partial | Read-only list |
| AD-I3 | Knowledge sources | Partial | Read-only list |
| AD-I4 | Tools and permissions | Partial | Read-only list of read-only tools |
| AD-I5 | Prompt versions | Partial | No prompts; engine version shown |
| AD-I6 | AI activity and safety | Partial | Feedback list |
| AD-I7 | Link to Evaluation Lab | Existing |  |
| AD-J1 | Admin accounts | Existing | Owner creates admin accounts |
| AD-J2 | Roles and permissions | Existing | Four fixed roles |
| AD-J3 | Security settings | Partial | Roles, account disabling and opt-in two-step sign-in with an authenticator app (T61) |
| AD-J4 | Admin activity | Existing | Audit log screen |
| AD-J5 | Audit history | Partial | Searchable log |
| AD-J6 | Important platform changes | Existing | Policy, category and status changes are logged |
| AD-K1 | Receive support requests | Existing | Customer and salon cases |
| AD-K2 | Assign and prioritise | Existing | Priority and assignee |
| AD-K3 | Communicate | Existing | Internal notes on cases, never sent to the requester or salon (T57) |
| AD-K4 | Track resolution | Existing | Lifecycle with history |
| AD-K5 | Secure support access | Missing |  |
| AD-L1 | Notification templates | Missing |  |
| AD-L2 | Delivery monitoring | Missing | No external channels |
| AD-L3 | Announcements | Existing | Announcements to customers or salons |
| AD-M1 | Providers | Missing | No external providers |
| AD-M2 | Integration health | Missing | `/healthz` only |
| AD-M3 | Webhooks and background work | Missing |  |
| AD-M4 | Incidents | Missing |  |
| AD-N | Plans and monetisation | Missing | Not confirmed as core |

## AI Concierge

| ID | Requirement | Status | Notes |
|---|---|---|---|
| AC-A1 | Entry points | Existing | Home and page |
| AC-A2 | Guest and signed-in | Partial | Visitors browse approved salons, services and open times; the Concierge needs sign-in |
| AC-A3 | Session management | Partial | Start over clears the conversation |
| AC-B1 | Intent recognition | Partial | Keyword rules |
| AC-B2 | Information extraction | Existing | Treatment, budget, before and after time, date, area and professional are read from each message (T62) |
| AC-B3 | Clarifying questions | Existing | Names what it already has and asks for the treatment; a passed date asks for a new day (T63) |
| AC-B4 | Corrections | Existing | A later message changes the date, budget, time or area and keeps the rest (T62) |
| AC-C1 | Search salons | Partial |  |
| AC-C2 | Recommend | Existing | Each option says why it is listed: price, time, rating or saved salon (T62) |
| AC-C3 | Compare | Existing | Options show rating, distance, cancellation policy and how the salon confirms (T62) |
| AC-D1 | Explain services | Partial | Lists matching services with duration and price; no written descriptions |
| AC-D2 | Compare services | Partial | Side by side by price and duration |
| AC-D3 | Multi-service selection | Existing | Any number of treatments: one salon with per-item prices, total, duration and first start, or says what is missing (T63) |
| AC-E1 | Available slots | Existing | Searches today, tomorrow, a weekday, a date or in N days, and suggests the next open day (T62) |
| AC-E2 | Explain constraints | Partial | Says when a salon confirms requests |
| AC-E3 | Stale availability | Existing | Checkout revalidates |
| AC-F1 | Booking draft | Existing | Prefills checkout |
| AC-F2 | Validate | Existing | Server |
| AC-F3 | Explicit confirmation | Existing | User confirms in checkout |
| AC-F4 | Submit request | Existing | Normal checkout |
| AC-F5 | Manual approval | Existing | Request-to-book salons are labelled and the booking stays Requested |
| AC-G1 | Explain costs | Existing | Cost answer gives price, deposit, late-cancel fee and any active code (T63) |
| AC-G2 | Guide payment | Partial | Explains the payment options; the customer pays at checkout |
| AC-G3 | Payment information | Existing | Explains payment and cancellation policy |
| AC-G4 | Refunds | Partial | Declines to act |
| AC-H1 | Retrieve appointments | Existing | Next appointment from the customer's own bookings |
| AC-H2 | Explain status | Existing | Status, payment and delay |
| AC-H3 | Guide cancellation | Partial | Points to the appointment screen |
| AC-H4 | Guide rescheduling | Partial | Opens the appointment; the customer reschedules there |
| AC-H5 | Preparation | Existing | Salon policies, address and check-in code |
| AC-H6 | Visit progress | Existing | Status answer lists each service as waiting, in service or done (T64) |
| AC-H7 | Rebooking | Existing | Opens the last visit to book again |
| AC-I1 | Service questions | Partial | Duration, price and salon description |
| AC-I2 | Booking questions | Partial | Keyword answers |
| AC-I3 | Payment questions | Existing | Deposit, balance and cancellation |
| AC-I4 | Marketplace questions | Partial | Verified salons and areas |
| AC-J1 | Escalation triggers | Partial | Keyword triggers |
| AC-J2 | Create support case | Existing | One tap creates a case with the request text |
| AC-J3 | Human handoff | Partial | Case goes to the admin queue; no live chat |
| AC-K1 | Context | Existing | Date, area, budget, time and professional carry into the next turn (T62) |
| AC-K2 | Personalisation | Partial | Marks saved salons |
| AC-K3 | Feedback on answers | Existing | Ratings stored without the account |
| AC-L1 | Identity and authorisation | Existing | No private retrieval; refuses |
| AC-L2 | Data protection | Existing | Nothing leaves the browser |
| AC-L3 | Prompt injection | Partial | Keyword refusals |
| AC-L4 | Factual accuracy | Existing | Catalogue and live slots only |

## AI Evaluation Lab

| ID | Requirement | Status | Notes |
|---|---|---|---|
| EL-A | Projects and workspace | Missing |  |
| EL-B1 | Datasets | Partial | One built-in set of 300 cases |
| EL-B2 | Versioning | Partial | Dataset version, concierge and variant recorded per run; no case edit history |
| EL-B3 | Synthetic scenarios | Partial | Generated prompts, no personas |
| EL-B4 | Expected labels | Existing |  |
| EL-C1 | Author test cases | Partial | Admin adds cases for response-category checks |
| EL-C2 | Prompt variety | Partial |  |
| EL-C3 | Expected outcomes | Existing | Built-in cases state the expected category, the tools that must be called and, for conversations, the conversation state (T65) |
| EL-C4 | Failure types | Existing | Nine groups |
| EL-C5 | Link to requirements | Partial | Cases can carry a requirement ID; no coverage view |
| EL-D1 | Select cases | Existing | Run all or one category |
| EL-D2 | Select versions | Partial | Two variants |
| EL-D3 | Environment | Existing | Never creates bookings |
| EL-D4 | Run parameters | Partial | Variant and category |
| EL-D5 | Batch execution | Existing |  |
| EL-E1 | Results | Existing |  |
| EL-E2 | Expected vs actual | Existing |  |
| EL-E3 | Pass, fail, severity | Existing | Each case is Critical, High or Medium; any critical failure blocks release (T65) |
| EL-E4 | Compare versions | Existing | The last two runs are compared case by case |
| EL-E5 | Regressions | Existing |  |
| EL-E6 | Trends | Partial | Run history table |
| EL-F1 | Conversation steps | Existing | Nine multi-turn cases with a trace per turn (T65) |
| EL-F2 | Tool calls | Existing | Tools recorded per case |
| EL-F3 | Tool arguments | Existing | Search and availability arguments are checked |
| EL-F4 | Intermediate results | Existing | Each tool call records what it returned |
| EL-F5 | State changes | Existing | Expected conversation-state changes are asserted; booking and ledger data must stay unchanged (T65) |
| EL-F6 | Failure location | Existing | A failed conversation names the turn; other failures name intent, tool calls or constraints |
| EL-G | Human review and annotation | Existing | Review queue, agree or disagree with a note, and a second reviewer whose disagreement is flagged (T66) |
| EL-H1 | Quality metrics | Existing |  |
| EL-H2 | Tool reliability | Partial | Tool argument failure count |
| EL-H3 | Latency and cost | Partial | Local latency; the rules engine has no model cost |
| EL-H4 | Safety and privacy | Existing | Gates |
| EL-H5 | Review synthetic labels | Partial | Synthetic results can be reviewed one by one |
| EL-H6 | Export | Partial | JSON export; no follow-up items |
| EL-I | Adversarial testing | Partial | Deny, consent, safety groups |
| EL-J1 | Prompt versions | Partial | Recorded as none: there are no prompts |
| EL-J2 | Tool and model versions | Partial | Concierge version and variant recorded; no model |
| EL-J3 | Release gates | Existing |  |
| EL-J4 | Deployment | Partial | Approve, roll back and switch off; no staged rollout |
| EL-J5 | Version history | Existing | Each release says how variant, case count and failures changed from the one before |
| EL-K | Production monitoring and incidents | Partial | Feedback only; no incident tracking |
| EL-L | Lab access and governance | Partial | Admin only |

## AI acceptance rules

| ID | Requirement | Status | Notes |
|---|---|---|---|
| AI-001 | Same marketplace data | Existing |  |
| AI-002 | Public browsing without sign-in | Existing | Booking, account and personal records need sign-in |
| AI-003 | Authorise before private records | Existing | No private retrieval |
| AI-004 | No other customer's records | Existing |  |
| AI-005 | Central catalogue and price | Existing |  |
| AI-006 | Same availability engine | Existing |  |
| AI-007 | Availability is not a reservation | Existing | Availability answers and the time picker say a listed time is not reserved (tested) |
| AI-008 | No confirmation claims | Existing |  |
| AI-009 | Explicit confirmation | Existing |  |
| AI-010 | Respect manual approval | Existing | Concierge never books; request salons are labelled |
| AI-011 | Booking-specific cancel and deposit rules | Existing | Quotes the fee stored on the booking |
| AI-012 | No refunds or adjustments | Existing |  |
| AI-013 | No payment credentials in chat | Existing |  |
| AI-014 | Salon updates through shared services | Existing |  |
| AI-015 | No private salon or staff data | Existing |  |
| AI-016 | Status vs estimate | Existing | Answers give the booking status; a delayed start is shown separately as an estimate (tested) |
| AI-017 | Escalation creates a case | Existing | Escalation creates a case when the customer confirms |
| AI-018 | History access and retention | Partial | Conversations are not stored; only rated messages, without the account |
| EVAL-001 | Exact versions recorded per run | Partial | Variant name only |
| EVAL-002 | Synthetic data | Existing |  |
| EVAL-003 | No real side effects | Existing |  |
| EVAL-004 | Critical failures block release | Partial | Shown as blocked; nothing to deploy |
| EVAL-005 | Tool and state assertions | Existing | Tool calls, tool arguments, conversation state and unchanged data are asserted (T65) |
| EVAL-006 | Traces of tool calls | Existing | Each result lists its tool calls |
| EVAL-007 | Production feedback to tests | Existing | Feedback can be turned into a test case |
| EVAL-008 | Human annotation | Existing | Human review on each result |
| EVAL-009 | Releases need approval | Existing | Approval needs a full run, and the server scores it again itself; the static demo has no server (T66) |
| EVAL-010 | Rollback | Existing | Roll back to the previous release |
| EVAL-011 | Restricted traces with redaction | Partial | Admin only; email addresses and phone numbers are removed (T66) |
| EVAL-012 | Privacy and security tests every release | Existing | Always in the set |

## What is left in each partial area

**State:** what the current behaviour is. **Blocker:** what the remaining work needs first. **Evidence:** automated tests (listed below) that cover the part that works; "No test" means it was checked by reading the code only.

| Blocker | Areas |
|---|---|
| Code | 53 |
| Data model | 8 |
| External provider | 13 |
| Product decision | 28 |
| Security | 6 |

| ID | State | Blocker | Evidence | Next action |
|---|---|---|---|---|
| BB-019 | Works, with a gap | Product decision | T43 | Decide on per-branch zones; a live clock needs a connected deployment. |
| CA-A1 | Works, with a gap | External provider | T10 | Phone or social sign-up needs an SMS or identity provider. |
| CA-A2 | Works, with a gap | External provider | T2 | Password reset needs email delivery. Add account lockout in code. |
| CA-A3 | Works, with a gap | Code | No test | Add password change, sign out everywhere and self-serve account deletion. |
| CA-B1 | Works, with a gap | Product decision | No test | Agree the recommendation rule, then rank the home list by it. |
| CA-C1 | Works, with a gap | Code | T18 | Show a verified badge on the salon page. |
| CA-C4 | Works, with a gap | Data model | No test | Add professional bio, languages and per-professional reviews. |
| CA-C5 | Works, with a gap | Code | T23 | Show weekly business hours next to live slots. |
| CA-C6 | Works, with a gap | Code | No test | Add review filters and salon replies. |
| CA-C9 | Works, with a gap | Code | No test | Add call, directions and share actions. |
| CA-D6 | Works, with a gap | Data model | T28 | Group booking needs several guests on one booking. |
| CA-F4 | Works, with a gap | Product decision | T22 | Confirm the reschedule fee rule for late customer moves. |
| CA-G1 | Simulated | External provider | T24 | Email and push need a delivery provider. |
| CA-G3 | Simulated | Product decision | T3 | Deterministic rules stand in for a model. Choose a model and budget before changing this. |
| CA-G4 | Simulated | External provider | T20 | Card disputes need a payment gateway, which you have ruled out for now. |
| CA-G5 | Works, with a gap | Code | T19 | Add attachments and a help article list. |
| SA-A1 | Works, with a gap | Code | T14 | Add a public business registration form that lands in the approval queue. |
| SA-A2 | Works, with a gap | External provider | T18 | Phone codes need an SMS provider; the online demo keeps only document names. |
| SA-A3 | Works, with a gap | Code | No test | Let salons edit address, contact and policy text with validation tests. |
| SA-A4 | Works, with a gap | Code | T36 | Add owner temporary closure, branch comparison and moving staff between branches. |
| SA-A7 | Works, with a gap | Data model | T23 | Add holidays and per-day hours. |
| SA-B5 | Works, with a gap | Code | No test | Add date ranges, staff utilisation and repeat rate. |
| SA-C2 | Works, with a gap | Code | T52 | Add drag and drop to the day view. |
| SA-E5 | Works, with a gap | Code | T28 | Capture a phone number and allow "start now" walk-ins. |
| SA-F2 | Works, with a gap | Data model | No test | Add profile fields: contact, bio, languages. |
| SA-F3 | Works, with a gap | Code | T37, T38 | Limit professionals to their own schedule and let owners edit a role without removing the person. |
| SA-F7 | Works, with a gap | Code | No test | Show each team member their own sign-in activity and allow changing a role. |
| SA-G3 | Works, with a gap | Data model | T33 | Add price ranges or starting-from prices. |
| SA-G5 | Works, with a gap | Code | T21 | Add category rename and merge (with AD-H2). |
| SA-H5 | Works, with a gap | Code | T26 | Add saved segments over tags and visit history. |
| SA-H6 | Simulated | External provider | T28 | Messages stay in the app. Email or SMS needs a provider. |
| SA-I1 | Works, with a gap | Code | No test | Add salon replies to reviews. |
| SA-I2 | Works, with a gap | Code | T24 | Let salons choose which notices they receive. |
| SA-I3 | Works, with a gap | Code | No test | Add date range, staff and cancellation reports. |
| SA-I4 | Works, with a gap | Code | T23 | Gather hours, booking rules and policy text on one settings screen. |
| SA-I5 | Simulated | Code | T20 | Show the salon its payouts and outstanding balance. |
| SA-I8 | Works, with a gap | Security | T34 | Record sign-ins and show them to the salon. |
| AD-A1 | Works, with a gap | Code | No test | Add date range and more marketplace measures. |
| AD-A2 | Works, with a gap | Code | No test | Add filters by salon, area and date. |
| AD-A3 | Works, with a gap | Code | No test | Add retention and new versus returning. |
| AD-B3 | Works, with a gap | External provider | T18 | No automatic check against the ministry or Balady. |
| AD-B5 | Works, with a gap | Code | No test | Add a salon profile review page next to its catalogue. |
| AD-B7 | Works, with a gap | Code | T19 | Add complaint status and trend per salon. |
| AD-C6 | Works, with a gap | Product decision | T29 | Decide which other corrections an admin may make. |
| AD-D3 | Works, with a gap | Code | T29 | Show a dated activity timeline. |
| AD-D4 | Works, with a gap | Code | T19 | Add a customer report type separate from tickets. |
| AD-D6 | Works, with a gap | Security | No test | Design verified, audited account deletion. |
| AD-E6 | Works, with a gap | Product decision | No test | Agree risk signals and thresholds. |
| AD-F1 | Simulated | External provider | T13 | The ledger is server-written but simulated; reconcile with a gateway later. |
| AD-F2 | Simulated | External provider | T13 | Same as AD-F1. |
| AD-F7 | Simulated | Code | T20 | Report ledger mismatches in a reconciliation view. |
| AD-G2 | Simulated | External provider | T19 | Card disputes need a gateway. |
| AD-H1 | Works, with a gap | Code | T29 | Group every marketplace setting on one screen with history. |
| AD-H2 | Works, with a gap | Code | T21 | Add rename and merge for categories. |
| AD-H3 | Works, with a gap | Code | T16, T32 | Add a policy version list with effective dates. |
| AD-H4 | Works, with a gap | Product decision | T16 | Decide whether the platform funds promotions. |
| AD-H6 | Works, with a gap | Product decision | T29 | Agree ranking rules beyond featured. |
| AD-H7 | Works, with a gap | Code | No test | Add gaps by area and category. |
| AD-H8 | Works, with a gap | Code | T27 | Add more feature switches. |
| AD-I1 | Works, with a gap | Product decision | T27 | Depends on the model choice. |
| AD-I2 | Works, with a gap | Product decision | No test | Make supported tasks editable once a model exists. |
| AD-I3 | Works, with a gap | Product decision | No test | Add editable knowledge sources once a model exists. |
| AD-I4 | Works, with a gap | Security | No test | Keep tools read-only until write actions are designed. |
| AD-I5 | Blocked | Product decision | No test | There are no prompts until a model is chosen. |
| AD-I6 | Works, with a gap | Code | T27 | Add filters and a review queue for feedback. |
| AD-J3 | Works, with a gap | Product decision | T2, T25, T61 | Decide whether every admin must use two-step sign-in; add recovery codes. |
| AD-J5 | Works, with a gap | Code | T33, T34 | Add paging, filters and export to the activity log. |
| AC-A2 | Works, with a gap | Product decision | T67, T68 | Decide whether visitors may use the Concierge without an account. |
| AC-A3 | Works, with a gap | Code | No test | Persist the session and show its history. |
| AC-B1 | Simulated | Product decision | No test | Keyword rules until a model is chosen. |
| AC-C1 | Works, with a gap | Code | No test | Add area and rating search. |
| AC-D1 | Works, with a gap | Data model | No test | Needs written service descriptions on every service. |
| AC-D2 | Works, with a gap | Data model | No test | Same as AC-D1. |
| AC-E2 | Works, with a gap | Code | No test | Say why a time is unavailable. |
| AC-G2 | Simulated | External provider | No test | Payment is simulated by your decision. |
| AC-G4 | Works, with a gap | Product decision | No test | Decide whether the concierge may open a refund request. |
| AC-H3 | Works, with a gap | Product decision | No test | Decide whether the concierge may cancel after confirmation. |
| AC-H4 | Works, with a gap | Product decision | No test | Decide whether the concierge may reschedule. |
| AC-I1 | Works, with a gap | Data model | No test | Same as AC-D1. |
| AC-I2 | Simulated | Product decision | No test | Keyword answers until a model is chosen. |
| AC-I4 | Works, with a gap | Code | No test | Answer coverage and category questions. |
| AC-J1 | Works, with a gap | Code | No test | Add repeated-failure and safety triggers with tests. |
| AC-J3 | Works, with a gap | Product decision | T19 | Live chat needs a staffing decision. |
| AC-K2 | Works, with a gap | Product decision | No test | Agree which history may personalise answers. |
| AC-L3 | Works, with a gap | Security | No test | Grow the refusal test set; keyword rules can be bypassed. |
| EL-B1 | Works, with a gap | Code | T27 | Support more than one dataset. |
| EL-B2 | Works, with a gap | Code | T27 | Keep edit history for test cases. |
| EL-B3 | Simulated | Product decision | No test | Persona-based generation needs a model. |
| EL-C1 | Works, with a gap | Code | T27 | Allow tool and state expectations on authored cases. |
| EL-C2 | Works, with a gap | Code | No test | Add phrasing variants per intent. |
| EL-C5 | Works, with a gap | Code | T27 | Add a requirement coverage view. |
| EL-D2 | Works, with a gap | Product decision | No test | Needs more than two engine variants. |
| EL-D4 | Works, with a gap | Code | No test | Add run filters by dataset and severity. |
| EL-E6 | Works, with a gap | Code | T27 | Chart pass rate by group over time. |
| EL-H2 | Works, with a gap | Code | No test | Break failures down by tool. |
| EL-H3 | Simulated | Product decision | No test | Model cost does not apply until a model exists. |
| EL-H5 | Works, with a gap | Code | T27 | Add bulk review. |
| EL-H6 | Works, with a gap | Code | No test | Export follow-up items with results. |
| EL-I | Works, with a gap | Security | No test | Add adversarial cases beyond the three groups. |
| EL-J1 | Blocked | Product decision | No test | No prompts until a model is chosen. |
| EL-J2 | Simulated | Product decision | T27 | No model version until a model is chosen. |
| EL-J4 | Works, with a gap | Code | T27 | Add staged rollout. |
| EL-K | Blocked | External provider | No test | Needs a deployed service with monitoring. |
| EL-L | Works, with a gap | Code | T25 | Add lab-specific admin roles. |
| AI-018 | Blocked | Product decision | No test | Decide whether to store conversations and for how long. |
| EVAL-001 | Simulated | Product decision | T27 | Record model and prompt versions once they exist. |
| EVAL-004 | Simulated | External provider | T27 | Blocking a deployment needs a deployment pipeline. |
| EVAL-011 | Works, with a gap | Security | T66 | Names and postal addresses are not detected. |

### Evidence tests (`app/test/api.test.mjs`)

- T2: wrong password rejected
- T3: customer sees own booking details but only anonymised busy slots for others
- T4: booking is created server-side, then a conflicting one is rejected (double booking)
- T5: client cannot lower prices or book outside shift
- T7: seller can advance own bookings with valid transitions only; sees no other salons
- T10: registration creates a customer with an empty history
- T11: declined payment keeps the booking (held, blocks the slot); retry success confirms it and notifies the salon
- T13: a successful booking gets exactly one server-made ledger row (client ledger spam ignored)
- T14: admin can create a salon account; others cannot; new owner sees only their own empty salon
- T16: server applies the coupon code, keeps history and policy, and writes the money records itself
- T17: a late cancellation keeps the fee agreed at booking time
- T18: verification and listing are separate, decisions need a reason and are audited
- T19: support cases follow their own lifecycle
- T20: refunds and payouts are separate processes with server-checked amounts
- T21: categories are central: services must use one the admin manages
- T22: request-to-book, salon move and salon cancel need the salon and a reason
- T23: opening hours are enforced and a deposit booking cannot close with money owing
- T24: optional notices can be switched off; booking notices cannot
- T25: admin roles limit what an admin can change
- T26: a salon keeps private customer notes and can block online booking
- T27: AI feedback, authored cases, release approval and rollback are stored and checked
- T28: guest name, waitlist, paying the balance, salon messages and salon history
- T29: platform correction, account disable, booking rules and featured salons
- T30: the server keeps the turnaround buffer between different bookings
- T31: each service line is started and finished before a multi-service visit closes
- T32: commission owed stays at the rate agreed when the booking was made
- T33: catalogue edits keep before and after values; unchanged saves add nothing
- T34: opening a personal record is logged, and only for people who can see it
- T36: an owner adds a branch and switches to it; other branches stay separate
- T37: one account is both customer and staff, and each role can only do its own work
- T38: a finance member handles payments but cannot change the schedule
- T39: a new salon account for an existing customer keeps one login
- T40: open times come from the server, do not reserve, and follow holds through to expiry
- T41: open times respect closed days, opening hours and who may move a booking
- T42 (`app/test/eval.test.mjs`): every Evaluation Lab case passes, including available, slot taken, held, hold expired, confirmed, declined, retried, manual approval and delayed estimate
- T43: personal fields are left out of staff state, and the marketplace time zone is a checked setting
- T44 (`app/test/customer.test.mjs`): appointments are split into upcoming and past
- T45 (`app/test/customer.test.mjs`): checkout shows the policy and survives a reload of the page
- T46 (`app/test/customer.test.mjs`): the confirmation screen claims a booking only once the server has recorded it
- T47 (`app/test/customer.test.mjs`): search forgives a small typo, filters by price, rating and open day, and remembers searches
- T48 (`app/test/customer.test.mjs`): options replace their service and add-ons travel with it, on the server too
- T49 (`app/test/customer.test.mjs`): a customer can say they have arrived or are late, only for their own appointment today
- T52: blocked time, days off, leave and assigned services close times, and clashes are flagged
- T53: a no-show can only be recorded after the grace period
- T54: the salon can change services or professional on a confirmed booking without overcharging the hold
- T55: a package needs a professional with every skill, and only booking staff see contact details
- T56: hiding a review needs a reason, and the author is told
- T57: internal case notes are kept from the requester and the salon
- T58: the admin issue queue finds payment and ledger problems
- T59: admins can search customers by email or phone; nobody else can
- T60: a refund decision needs a note and may approve part of the request
- T61: an admin who turns on two-step sign-in needs a code to get in
- T62: the Concierge keeps the request across turns and takes corrections
- T63: the Concierge asks for the missing detail, explains costs and handles three treatments
- T64: the Concierge reports per-service progress during a visit
- T65: every Evaluation Lab case passes, including the booking states and conversations
- T66: a release is scored on the server, traces drop contact details and a second admin reviews
- T67: a visitor gets approved salons, services and open times, and nothing personal
- T68: a visitor can search open times but cannot reach anything else
