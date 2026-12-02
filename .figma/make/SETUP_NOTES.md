# Initial import setup notes

## Deployment blocker

The application runs as an Express server backed by a writable SQLite database.
Its API, admin tools, checkout flow, uploads, and persistence cannot be served
from a static build directory. Figma Make's static deploy script contract is
therefore not safe for this repository without an application architecture
change. Deploy-preview verification was explicitly skipped as required for an
unsupported runtime server, and no misleading deploy script was generated.

Use a runtime/container host for the current application, or migrate the backend
and persistence layer before configuring Figma Make publishing.

## Runtime observation

Bootstrap verification succeeds and `/` responds successfully. The development
log also reports that the startup migration cannot add `reviews.user_id`
because the `reviews` table does not exist. This does not prevent startup, but
review functionality may require an application-level database migration fix.
