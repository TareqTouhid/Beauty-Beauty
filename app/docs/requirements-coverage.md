# Requirements coverage

Audit of `app/` against the requirements document (customer app, salon app, admin dashboard, AI Concierge, AI Evaluation Lab, product rules).
One row per requirement area. The document's scenario bullets sit under these areas, so **Existing** means the main behaviour works, not that every listed edge case has been tested.
Area IDs (CA-, SA-, AD-, AC-, EL-) follow the document's headings. BB-, AI- and EVAL- IDs are the document's own.

The root GitHub Pages demo is a separate browser-only copy and is not covered by this table. Payments are simulated and nothing here was tested against real providers.
Last verified with `npm test` (29 tests) and the 300 AI evaluation cases.

## Summary

| Section | Existing | Partial | Missing | Total |
|---|---|---|---|---|
| Non-negotiable product rules (priority P0) | 12 | 6 | 2 | 20 |
| Customer app | 25 | 24 | 4 | 53 |
| Salon app | 33 | 30 | 6 | 69 |
| Admin dashboard | 24 | 42 | 9 | 75 |
| AI Concierge | 18 | 27 | 1 | 46 |
| AI Evaluation Lab | 13 | 28 | 1 | 42 |
| AI acceptance rules | 21 | 8 | 1 | 30 |
| **All** | 146 | 165 | 24 | 335 |

## Deferred

Every area marked Missing is listed here with the reason. Areas marked Partial say in their row what is still not covered.

| Why it is deferred | Areas |
|---|---|
| Needs a data model change: separate accounts, businesses and branches. Best done with the move to the Postgres schema, which is not approved yet. | BB-001 (One account, several product roles), BB-002 (Business and branch are separate), SA-A4 (Branches), AD-B6 (Branches) |
| Needs a payment gateway. Payments are simulated by your decision. | CA-E2 (Payment method), CA-E3 (Card scenarios), CA-E4 (OTP, redirect, wallet) |
| Needs file storage for uploaded images. | CA-C2 (Gallery), SA-A5 (Gallery) |
| Needs individual staff sign-ins. | SA-F3 (Roles and permissions) |
| Needs a rule for matching and merging customer records; accounts are currently unique by email only. | SA-H7 (Duplicate customers) |
| Needs a pricing and plan decision from you. | SA-I6 (Subscription plan), AD-N (Plans and monetisation) |
| Needs outside providers (email, SMS, calendar, webhooks, monitoring). | SA-I7 (Integrations), AD-L1 (Notification templates), AD-L2 (Delivery monitoring), AD-M1 (Providers), AD-M2 (Integration health), AD-M3 (Webhooks and background work), AD-M4 (Incidents) |
| Needs anonymous browsing, which changes how sign-in and data access work. | AC-A2 (Guest and signed-in), AI-002 (Public browsing without sign-in) |
| Needs secure support impersonation, which should not be built without a security design. | AD-K5 (Secure support access) |
| The lab covers one project; multiple workspaces add nothing for this portfolio build. | EL-A (Projects and workspace) |

## Non-negotiable product rules (priority P0)

| ID | Requirement | Status | Notes |
|---|---|---|---|
| BB-001 | One account, several product roles | Missing | `users.role` holds one value per account |
| BB-002 | Business and branch are separate | Missing | Only `salons`; no business or branch entity |
| BB-003 | Verification and listing status are separate | Existing | Separate verification and listing statuses |
| BB-004 | Central marketplace taxonomy | Existing | Admin manages the category list used by all three apps |
| BB-005 | Salon services map to categories | Existing | Server rejects categories outside the list |
| BB-006 | Availability calculated centrally | Partial | Server validates bookings; slot search runs in the browser and the 10 minute buffer is client only |
| BB-007 | Booking and payment states independent | Partial | Separate fields, but check-in forces `Captured` |
| BB-008 | Service-level records for multi-service bookings | Partial | Items hold time, staff and price; no per-item status |
| BB-009 | Rescheduling is a recorded event | Existing | Server records each reschedule in booking history |
| BB-010 | Prices and policies snapshotted | Existing | Item prices, coupon and cancel/fee/commission policy are stored on the booking |
| BB-011 | Reviews tied to eligible completed visits | Existing | Server: own booking, completed, one review each |
| BB-012 | Refunds and payouts are separate processes | Existing | Refund and payout records with separate steps |
| BB-013 | Promotions record funding source | Existing | Booking stores the coupon and its funder (salon; no platform coupons yet) |
| BB-014 | Admin interventions need permission and audit | Existing | Admin roles (owner, moderator, support, finance) limit changes; actions are audited |
| BB-015 | AI follows the same booking and payment rules | Existing | Concierge is read-only and hands off to the normal checkout |
| BB-016 | Preferences never mute security messages | Existing | Review reminders and offers can be switched off; booking, payment and security messages cannot |
| BB-017 | History is not silently deleted | Partial | Booking history is kept; catalogue edits still have none |
| BB-018 | Support cases have their own lifecycle | Existing | New to Closed lifecycle with history and replies |
| BB-019 | Regional policies and currencies configurable | Partial | Region, currency code and policy values are admin settings; one region at a time, no conversion or time zones |
| BB-020 | Sensitive access limited and logged | Partial | Role-scoped data, admin sign-ins and actions logged; record views are not logged |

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
| CA-B3 | Search | Partial | Text match; no suggestions, history or typo tolerance |
| CA-B4 | Filter and sort | Partial | Category only; no price, rating, time or sort choices |
| CA-B5 | Listing information | Existing | Photo, rating, area, starting price, availability |
| CA-B6 | Favourites | Existing | Saved on the server |
| CA-B7 | Full salon profile | Existing | Profile with services and specialists |
| CA-C1 | Overview and identity | Partial | No address, hours, contact or verification badge |
| CA-C2 | Gallery | Missing | One photo per salon |
| CA-C3 | Service catalogue | Partial | No description, variants or add-ons |
| CA-C4 | Professionals | Partial | Name, photo and skills only |
| CA-C5 | Availability and hours | Partial | Live slots; business hours not shown |
| CA-C6 | Reviews | Partial | Rating and written reviews on the salon page; no filters or salon replies |
| CA-C7 | Policies and practical information | Existing | Hours, contact, address, policies on the salon page |
| CA-C8 | Save or remove | Existing | Heart button |
| CA-C9 | Main actions | Partial | Choose services and book; no call, directions or share |
| CA-D1 | Select services | Existing | Multi-service selection with duration and total |
| CA-D2 | Select professional | Existing | Specific person or best available |
| CA-D3 | Date and time | Existing | Live slots |
| CA-D4 | Reservation and conflicts | Partial | Atomic server check and 15 minute hold after a declined payment; no approval requests |
| CA-D5 | Special requests | Existing | Note to salon |
| CA-D6 | For another person, group, waitlist | Partial | Book for someone else by name and join a waitlist; no group booking |
| CA-D7 | Review before checkout | Partial | Summary; policy not shown |
| CA-D8 | Coupons | Existing | Server looks up the code for that salon |
| CA-D9 | Availability to checkout handoff | Existing | Server revalidates on confirm |
| CA-E1 | Review appointment and payment | Existing | Summary with authorised amount |
| CA-E2 | Payment method | Missing | Simulated result selector only (real payments not approved) |
| CA-E3 | Card scenarios | Missing | Deferred: no payment gateway |
| CA-E4 | OTP, redirect, wallet | Missing | Deferred: no payment gateway |
| CA-E5 | Failure and recovery | Existing | Retry or cancel within the hold |
| CA-E6 | Deposit and balance | Existing | Deposit online, balance collected at the salon |
| CA-E7 | Success and confirmation | Partial | Toast and booking list; no confirmation screen |
| CA-E8 | Receipts and history | Existing | Receipt with items, coupon and money records |
| CA-E9 | Checkout interruptions | Partial | Slot is revalidated; draft is lost on reload |
| CA-F1 | Upcoming and past list | Partial | One list, not grouped |
| CA-F2 | Appointment details | Existing | Status, payment, timeline, code |
| CA-F3 | Cancel | Existing | Server enforces window and fee; salon cancellations are free |
| CA-F4 | Reschedule | Partial | Customer can move; salon can move with a reason and the customer may cancel free |
| CA-F5 | Track progress | Existing | Live timeline and delays |
| CA-F6 | Check in | Partial | 4-digit code; no self check-in or late handling |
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
| SA-A2 | Submit for verification | Partial | Submit or resubmit for review; no document upload |
| SA-A3 | Manage salon details | Partial | Name and description |
| SA-A4 | Branches | Missing |  |
| SA-A5 | Gallery | Missing |  |
| SA-A6 | Contact information | Existing | Phone, email and address |
| SA-A7 | Hours and availability | Partial | Opening hours and closed days enforced; no holidays or per-day hours |
| SA-B1 | Today's appointments | Existing |  |
| SA-B2 | Upcoming bookings | Existing | Date strip, week and month |
| SA-B3 | Booking requests | Existing | Request-to-book setting; requests appear in appointments |
| SA-B4 | Items needing attention | Partial | Delays and waitlist only |
| SA-B5 | Business performance | Partial | Value and completion |
| SA-B6 | Delays and operational issues | Existing |  |
| SA-C1 | Appointments by date | Existing | Month, week, day, list |
| SA-C2 | Manage daily schedule | Partial | No block time or drag and drop |
| SA-C3 | Time and duration | Existing |  |
| SA-C4 | Staff availability | Existing |  |
| SA-C5 | Scheduling conflicts | Partial | Customers are told on suspension; shift changes not flagged |
| SA-C6 | Appointment changes | Partial | Delay only |
| SA-C7 | Slot configuration | Existing | Start times every 15, 30 or 60 minutes |
| SA-D1 | Receive booking requests | Existing | Requested status holds the slot |
| SA-D2 | Confirm or decline | Existing | Confirm, or decline with a reason |
| SA-D3 | Customer and service details | Partial | Name and services; no note shown to salon, no contact |
| SA-D4 | Time and payment information | Existing |  |
| SA-D5 | Salon reschedule | Existing | With a reason; customer told and may cancel free |
| SA-D6 | Salon cancel | Existing | With a reason; full release |
| SA-D7 | Monitor status and audit history | Partial | Status yes, history no |
| SA-E1 | Verify arrival | Existing | Server checks the code |
| SA-E2 | Check in | Existing |  |
| SA-E3 | Waiting room queue | Existing | Waiting room list of checked-in customers |
| SA-E4 | No-show | Partial | No grace period; fee is computed in the browser |
| SA-E5 | Walk-ins | Partial | Books first free slot; no phone or start-now |
| SA-E6 | Start service | Existing |  |
| SA-E7 | Service in progress | Partial | No stages |
| SA-E8 | Complete service | Existing |  |
| SA-E9 | Delays | Existing | Customer is notified |
| SA-E10 | Collect outstanding payments | Existing | Balance collected at the counter is recorded |
| SA-E11 | Close appointment | Existing | Cannot close with money owing |
| SA-F1 | Add staff | Existing |  |
| SA-F2 | Staff profiles | Partial | Name, skills, shift |
| SA-F3 | Roles and permissions | Missing | One salon login |
| SA-F4 | Assign to services | Partial | By category skill |
| SA-F5 | Staff availability | Partial | One weekly shift; no days off or leave |
| SA-F6 | Coordinate professionals | Existing | Planner assigns per item |
| SA-F7 | Staff lifecycle and access | Partial | Active or inactive |
| SA-G1 | Create services | Existing |  |
| SA-G2 | Edit descriptions | Existing | Service description |
| SA-G3 | Prices | Partial | Fixed price; history lost on reload |
| SA-G4 | Duration | Existing |  |
| SA-G5 | Categories | Partial | Fixed list |
| SA-G6 | Enable or disable | Existing | Archive |
| SA-G7 | Services and professionals | Partial | Category level only |
| SA-G8 | Variants, add-ons, packages, promotions, rules | Partial | Percent coupons only |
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
| AD-A4 | Operational issues | Partial | Verification, tickets, eval |
| AD-B1 | Registered salons | Existing | Searchable list |
| AD-B2 | Applications | Partial | Approve only |
| AD-B3 | Verification | Partial | Statuses and reasons; no document checklist |
| AD-B4 | Salon and branch status | Existing | Listing status with reason; affected customers told |
| AD-B5 | Review profiles and catalogues | Partial | Catalogue table |
| AD-B6 | Branches | Missing |  |
| AD-B7 | Salon complaints | Partial | Complaint count per salon and linked cases |
| AD-C1 | All bookings | Existing |  |
| AD-C2 | Search and filter | Partial | Text search |
| AD-C3 | Booking details | Partial | No lifecycle history |
| AD-C4 | Monitor statuses | Partial |  |
| AD-C5 | Booking failures | Existing | Rejected booking attempts with the reason |
| AD-C6 | Exceptional corrections | Partial | Cancel as platform correction, audited; no other edits |
| AD-D1 | Customers | Partial | Names and counts from bookings |
| AD-D2 | Search customers | Partial | Name only |
| AD-D3 | Activity history | Partial | Booking counts, no-shows, cancellations and last visit |
| AD-D4 | Customer reports | Partial | Generic tickets |
| AD-D5 | Account controls | Existing | Disable or restore with a reason |
| AD-D6 | Privacy requests | Partial | Customer downloads own data and can request deletion; deletion is manual |
| AD-E1 | View reviews | Existing |  |
| AD-E2 | Reported content | Existing | Reviews can be reported and are flagged for a moderator |
| AD-E3 | Investigate reviews | Existing | Booking facts beside each review |
| AD-E4 | Moderate | Partial | Hide or restore, no reason |
| AD-E5 | Appeals | Existing | Author or salon can appeal a hidden review |
| AD-E6 | Trust and safety | Partial | Complaints, no-shows and reports per salon; no risk scoring |
| AD-F1 | Ledger | Partial | Written by the server only |
| AD-F2 | Payment records | Partial |  |
| AD-F3 | Salon earnings | Existing |  |
| AD-F4 | Commissions | Partial | One rate applied to past bookings too |
| AD-F5 | Settlements | Existing | Outstanding amount per salon using the agreed commission |
| AD-F6 | Payouts | Existing | Scheduled, processing, paid or failed; simulated |
| AD-F7 | Discrepancies | Partial | Completed bookings are checked against money records |
| AD-G1 | Refund requests | Existing | Reviewed step by step |
| AD-G2 | Disputes | Partial | Cases linked to a booking; no card disputes |
| AD-G3 | Booking and payment history | Partial | Ledger rows per booking |
| AD-G4 | Decisions | Partial | Approve or reject a refund |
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
| AD-J3 | Security settings | Partial | Roles and account disabling; no two-step sign-in |
| AD-J4 | Admin activity | Existing | Audit log screen |
| AD-J5 | Audit history | Partial | Searchable log |
| AD-J6 | Important platform changes | Existing | Policy, category and status changes are logged |
| AD-K1 | Receive support requests | Existing | Customer and salon cases |
| AD-K2 | Assign and prioritise | Existing | Priority and assignee |
| AD-K3 | Communicate | Partial | Reply to requester; no internal notes |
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
| AC-A2 | Guest and signed-in | Missing | Signed-in only |
| AC-A3 | Session management | Partial | Start over clears the conversation |
| AC-B1 | Intent recognition | Partial | Keyword rules |
| AC-B2 | Information extraction | Partial | Category, budget, latest time |
| AC-B3 | Clarifying questions | Partial | One generic question |
| AC-B4 | Corrections | Partial | A follow-up without a treatment keeps the last search |
| AC-C1 | Search salons | Partial |  |
| AC-C2 | Recommend | Partial | Cheapest first, no reasons |
| AC-C3 | Compare | Partial | Options show price, time and duration side by side |
| AC-D1 | Explain services | Partial | Lists matching services with duration and price; no written descriptions |
| AC-D2 | Compare services | Partial | Side by side by price and duration |
| AC-D3 | Multi-service selection | Partial | Finds one salon offering both treatments |
| AC-E1 | Available slots | Partial | Today only |
| AC-E2 | Explain constraints | Partial | Says when a salon confirms requests |
| AC-E3 | Stale availability | Existing | Checkout revalidates |
| AC-F1 | Booking draft | Existing | Prefills checkout |
| AC-F2 | Validate | Existing | Server |
| AC-F3 | Explicit confirmation | Existing | User confirms in checkout |
| AC-F4 | Submit request | Existing | Normal checkout |
| AC-F5 | Manual approval | Existing | Request-to-book salons are labelled and the booking stays Requested |
| AC-G1 | Explain costs | Partial | Price only |
| AC-G2 | Guide payment | Partial | Explains the payment options; the customer pays at checkout |
| AC-G3 | Payment information | Existing | Explains payment and cancellation policy |
| AC-G4 | Refunds | Partial | Declines to act |
| AC-H1 | Retrieve appointments | Existing | Next appointment from the customer's own bookings |
| AC-H2 | Explain status | Existing | Status, payment and delay |
| AC-H3 | Guide cancellation | Partial | Points to the appointment screen |
| AC-H4 | Guide rescheduling | Partial | Opens the appointment; the customer reschedules there |
| AC-H5 | Preparation | Existing | Salon policies, address and check-in code |
| AC-H6 | Visit progress | Partial | Status and delay; no live queue |
| AC-H7 | Rebooking | Existing | Opens the last visit to book again |
| AC-I1 | Service questions | Partial | Duration, price and salon description |
| AC-I2 | Booking questions | Partial | Keyword answers |
| AC-I3 | Payment questions | Existing | Deposit, balance and cancellation |
| AC-I4 | Marketplace questions | Partial | Verified salons and areas |
| AC-J1 | Escalation triggers | Partial | Keyword triggers |
| AC-J2 | Create support case | Existing | One tap creates a case with the request text |
| AC-J3 | Human handoff | Partial | Case goes to the admin queue; no live chat |
| AC-K1 | Context | Partial | Keeps the last search for a follow-up |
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
| EL-C3 | Expected outcomes | Partial | Category and filters, not tool or state |
| EL-C4 | Failure types | Existing | Nine groups |
| EL-C5 | Link to requirements | Partial | Cases can carry a requirement ID; no coverage view |
| EL-D1 | Select cases | Existing | Run all or one category |
| EL-D2 | Select versions | Partial | Two variants |
| EL-D3 | Environment | Existing | Never creates bookings |
| EL-D4 | Run parameters | Partial | Variant and category |
| EL-D5 | Batch execution | Existing |  |
| EL-E1 | Results | Existing |  |
| EL-E2 | Expected vs actual | Existing |  |
| EL-E3 | Pass, fail, severity | Partial | No severity levels |
| EL-E4 | Compare versions | Partial | Previous run totals |
| EL-E5 | Regressions | Existing |  |
| EL-E6 | Trends | Partial | Run history table |
| EL-F1 | Conversation steps | Partial | Single turn |
| EL-F2 | Tool calls | Existing | Tools recorded per case |
| EL-F3 | Tool arguments | Existing | Search and availability arguments are checked |
| EL-F4 | Intermediate results | Partial | Returned options |
| EL-F5 | State changes | Partial | Booking and ledger data must be unchanged by a run |
| EL-F6 | Failure location | Partial | Intent, tool arguments or constraints |
| EL-G | Human review and annotation | Partial | Agree or disagree with a note; no queues or second reviewer |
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
| EL-J5 | Version history | Partial |  |
| EL-K | Production monitoring and incidents | Partial | Feedback only; no incident tracking |
| EL-L | Lab access and governance | Partial | Admin only |

## AI acceptance rules

| ID | Requirement | Status | Notes |
|---|---|---|---|
| AI-001 | Same marketplace data | Existing |  |
| AI-002 | Public browsing without sign-in | Missing |  |
| AI-003 | Authorise before private records | Existing | No private retrieval |
| AI-004 | No other customer's records | Existing |  |
| AI-005 | Central catalogue and price | Existing |  |
| AI-006 | Same availability engine | Existing |  |
| AI-007 | Availability is not a reservation | Partial | Not stated in answers |
| AI-008 | No confirmation claims | Existing |  |
| AI-009 | Explicit confirmation | Existing |  |
| AI-010 | Respect manual approval | Existing | Concierge never books; request salons are labelled |
| AI-011 | Booking-specific cancel and deposit rules | Existing | Quotes the fee stored on the booking |
| AI-012 | No refunds or adjustments | Existing |  |
| AI-013 | No payment credentials in chat | Existing |  |
| AI-014 | Salon updates through shared services | Existing |  |
| AI-015 | No private salon or staff data | Existing |  |
| AI-016 | Status vs estimate | Partial |  |
| AI-017 | Escalation creates a case | Existing | Escalation creates a case when the customer confirms |
| AI-018 | History access and retention | Partial | Conversations are not stored; only rated messages, without the account |
| EVAL-001 | Exact versions recorded per run | Partial | Variant name only |
| EVAL-002 | Synthetic data | Existing |  |
| EVAL-003 | No real side effects | Existing |  |
| EVAL-004 | Critical failures block release | Partial | Shown as blocked; nothing to deploy |
| EVAL-005 | Tool and state assertions | Partial | Tool arguments and unchanged data are asserted |
| EVAL-006 | Traces of tool calls | Existing | Each result lists its tool calls |
| EVAL-007 | Production feedback to tests | Existing | Feedback can be turned into a test case |
| EVAL-008 | Human annotation | Existing | Human review on each result |
| EVAL-009 | Releases need approval | Partial | Approval needs a full passing run; scores are computed in the admin browser |
| EVAL-010 | Rollback | Existing | Roll back to the previous release |
| EVAL-011 | Restricted traces with redaction | Partial | Admin only |
| EVAL-012 | Privacy and security tests every release | Existing | Always in the set |
