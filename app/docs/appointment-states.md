# Appointment states and actions

The appointment is a full page (`#appointment/<id>`), never a popup. One main action per state sits in the bottom bar;
everything else is listed under the details. The rules below are enforced in `lib/store.js`.

| State | Salon: main | Salon: other | Customer: main | Customer: other |
| --- | --- | --- | --- | --- |
| Payment pending | none | none | Retry payment | Cancel booking |
| Requested | Confirm request (Decline only once the date has passed) | Decline | none | Cancel request |
| Confirmed, before the day | none | Move, change services, cancel | none | Reschedule (until the free period ends), cancel |
| Confirmed, on the day | Check in (no code for walk-ins) | Move, change, cancel, delay; No-show after 15 min | I am here | Running late, cancel |
| Checked in | Start the first service | Cancel visit, delay, take payment | Pay balance, if due | Receipt |
| In service | Finish / start the current service | Take payment | Pay balance, if due | Receipt |
| All services done | Collect or capture, then Complete visit | | Pay balance, if due | Receipt |
| Completed | none | History | Rate visit | Book again, receipt, refund request, report |
| Cancelled, Declined, No-show | none | History | Book again | Receipt, refund request if money was kept |

Rules:

- Starting a visit starts its first service; a visit closes only when every service is done and nothing is owed.
- A checked-in visit can be cancelled by the salon until a service starts. Money already taken is refunded.
- Once the free cancellation period has passed the customer cannot move the appointment (unless the salon moved it first). They can still cancel.
- A delay can be reported before the service starts, not during it.
- Check-in opens only on the appointment day, on the screen and on the server.
- Free cancellation is counted from the current time to the start time (salon's time zone).
- Five wrong check-in codes block code entry for that booking for 15 minutes (`CODE_TRIES`, `CODE_LOCK_MIN` in `lib/booking.js`).
- A refund can be requested only once the visit is over, on the screen and on the server.
