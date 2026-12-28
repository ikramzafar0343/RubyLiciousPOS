# 05. Cloud API: Node.js and Fastify rules

**Owns:** permissions, combined records, device enrolment, reports.
**Also in force:** your Backend Production Rules.

## Shape

- **API-01 MUST** One Fastify service, organised by feature with `domain`, `application`, `http` and `infrastructure`. Domain code knows nothing about Fastify or SQL. [O]
- **API-02 MUST** Register routes explicitly under `/api/v1`. [O]
- **API-03 MUST** No scheduled job or background promise runs inside a request. Jobs run in a separate process from the same code. [O]
- **API-04 MUST** Check all required settings at start-up and stop if one is missing. No default passwords or `localhost` in production. [O]

## Input and output

- **API-05 MUST** Every route has JSON Schemas for path, query, headers, body and each response. Unknown fields in writes are refused, not silently dropped. [O] Fastify's validator removes extra fields by default, so configure it. *Check:* an extra field returns 400.
- **API-06 NEVER** Use a schema supplied by a user, or do database checks inside the schema validator. [O]
- **API-07 MUST** Body limit is 256 KB. A sync request holds 50 items or fewer. [O]
- **API-08 MUST** Errors use the RFC 9457 format with a stable code and request ID. No stack trace or SQL text. [O]
- **API-09 MUST** Lists default to 20 and stop at 100, using cursors. [O]
- **API-10 MUST** `200` or `201` means committed. `202` means stored for later, with a status address. Never answer success before the commit. [O]

## Writes that may be repeated

- **API-11 MUST** Every write carries a mutation ID made on the device. The same ID with the same content returns the first result. The same ID with different content returns `409`. [O]
- **API-12 MUST** The business change and its saved result commit in one transaction. [O]
- **API-13 MUST** Protect the business fact too: order ID, payment ID and refund ID are unique, whatever the mutation ID. [O]

## Offline sales

- **API-14 MUST** A completed offline sale is a fact that already happened. The server recalculates it, stores it, and flags a difference for the manager. It never rejects a finished sale because a price changed. [P]
- **API-15 MUST** A request for something new, such as a refund or role change made online, is checked against current rules and may be refused. [P]
- **API-16 MUST** The server records who acted, on which device, when the device says it happened, and when the server received it. [P]

## Protection

- **API-17 MUST** Work out the restaurant, device and staff from the verified login. Never from a body field or `x-user-id` header. [O]
- **API-18 MUST** Check permission in the use case for every action, including reports. [O]
- **API-19 MUST** Limit requests per device and per address with an atomic PostgreSQL counter. Start at 60 reads and 30 writes a minute. Sync has its own limit so 10 offline hours can upload quickly. Return `429` with `Retry-After`. [O]
- **API-20 MUST** If the limiter is down, protected routes return `503`. They are not left open. [O]
- **API-21 MUST** Set the trusted proxy explicitly. Do not trust forwarded addresses from anyone. [O]
- **API-22 MUST** Allow no cross-origin browser access. The phone app uses the same site and the PC calls from its main process. [P]

## Time limits

| Limit | Value |
|---|---|
| Read / write answer, slowest 5% | 300 ms / 500 ms |
| Whole request | 3 s read, 8 s write |
| Device gives up | 5 s read, 10 s write |
| Wait for a database connection | 250 ms |
| Database statement / lock | 1,000 ms / 250 ms |

All from your Backend rules. A timeout means **unknown**, not failed: the device asks again with the same mutation ID.

## Running

- **API-23 MUST** On shutdown stop accepting requests, finish current ones, close the pool, then exit. On an uncaught error, log and restart. [O]
- **API-24 MUST** Separate a cheap "alive" check from a "ready" check. [O]
- **API-25 MUST** Logs are structured and hide PINs, tokens, phone numbers and addresses. [O]
- **API-26 MUST** Use a hosting plan that keeps the service running. Choose the host only after comparing current prices and distance from Pakistan. [P]
