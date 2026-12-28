# 14. Your T001–T111 controls in this project

Your Backend and Frontend rules need a record for every control. This is the starting record. The evidence column is filled in as work is done.

- **Applies:** we build and prove it.
- **Platform:** the hosting company provides it, and we verify it.
- **Not now:** not needed for one restaurant. Reason given.

| ID | Control | Status | Where or why | Evidence |
|---|---|---|---|---|
| T001 | Rate Limiting | Applies | API-19, API-20 | Test machine only: `tests/cloudApi.test.ts` |
| T002 | Caching | Applies | PWA-02, PWA-03. No server cache | Not yet |
| T003 | Load Balancing | Platform | Host | Not yet |
| T004 | Reverse Proxies | Platform | API-21 | Not yet |
| T005 | API Gateways | Not now | One service | Not yet |
| T006 | CI/CD | Applies | 10 | Not yet |
| T007 | Docker | Not now | Only if the chosen host needs it | Not yet |
| T008 | Kubernetes | Not now | One service | Not yet |
| T009 | Service Discovery | Not now | One API address | Not yet |
| T010 | Circuit Breakers | Not now | No outside service in the sale path. Review with tax integration | Not yet |
| T011 | Timeouts | Applies | 05 time limits | Not yet |
| T012 | Retries | Applies | SYN-06, SYN-07 | Test machine only: `tests/connectionCuts.test.ts`, `tests/serverFailures.test.ts` |
| T013 | Exponential Backoff | Applies | SYN-07 | Test machine only: `desktop-app/backend/src/sync/syncWorker.test.ts` |
| T014 | Idempotency | Applies | API-11 to API-13, SQL-16 | Test machine only: `tests/repeatedSends.test.ts` |
| T015 | Message Queues | Applies | Database outbox only, 07 | Not yet |
| T016 | Pub/Sub | Not now | Devices ask for changes | Not yet |
| T017 | Event-Driven Architecture | Not now | Sync facts only, 07 | Not yet |
| T018 | Distributed Transactions | Not now | One database transaction | Not yet |
| T019 | Saga Pattern | Not now | Review with tax integration | Not yet |
| T020 | Dead Letter Queues | Applies | SYN-08 | Not yet |
| T021 | Cron Jobs | Applies | API-03. Nightly checks | Not yet |
| T022 | WebSockets | Not now | Polling is enough | Not yet |
| T023 | Long Polling | Not now | Short requests | Not yet |
| T024 | Server-Sent Events | Not now | Polling is enough | Not yet |
| T025 | Database Indexing | Applies | SQL-19, PG-18 | Not yet |
| T026 | Query Optimization | Applies | SQL-19, PG-17 | Not yet |
| T027 | N+1 Queries | Applies | PG-16 | Not yet |
| T028 | Connection Pooling | Applies | PG-20 | Not yet |
| T029 | Read Replicas | Not now | Size does not need it | Not yet |
| T030 | Sharding | Not now | Size does not need it | Not yet |
| T031 | Partitioning | Not now | Size does not need it | Not yet |
| T032 | Replication | Platform | Database host | Not yet |
| T033 | Leader Election | Not now | One job process | Not yet |
| T034 | CAP Theorem | Applies | ARC-01. Devices keep selling | Not yet |
| T035 | Eventual Consistency | Applies | UI-13, SYN-16 | Not yet |
| T036 | Optimistic Locking | Applies | PG-11 | Not yet |
| T037 | Pessimistic Locking | Applies | PG-14 | Not yet |
| T038 | Distributed Locks | Not now | Database locks are enough | Not yet |
| T039 | Race Conditions | Applies | SQL-16, PWA-15, 07 tests | Test machine only: `tests/repeatedSends.test.ts`, `tests/cloudApi.test.ts` |
| T040 | Deadlocks | Applies | PG-12 | Not yet |
| T041 | Memory Leaks | Applies | Gate G6, long-run test | Not yet |
| T042 | Garbage Collection | Applies | Gate G6, long-run test | Not yet |
| T043 | Thread Safety | Applies | ELE-05, SQL-05 | Not yet |
| T044 | Backpressure | Applies | SYN-04, API-07 | Not yet |
| T045 | Autoscaling | Not now | Fixed small size | Not yet |
| T046 | Horizontal Scaling | Not now | One instance, but no state in memory | Not yet |
| T047 | Vertical Scaling | Platform | Host plan | Not yet |
| T048 | CDN | Platform | Phone app files | Not yet |
| T049 | Edge Caching | Not now | API answers are private | Not yet |
| T050 | Cache Invalidation | Applies | PWA-05 app versions | Not yet |
| T051 | Feature Flags | Not now | Add only for a real release need | Not yet |
| T052 | Blue-Green Deployment | Not now | Releases are small | Not yet |
| T053 | Canary Releases | Applies | REL-06 spare devices | Not yet |
| T054 | Rolling Deployments | Platform | Host. SYN-17 | Not yet |
| T055 | Rollbacks | Applies | REL-07 | Not yet |
| T056 | Health Checks | Applies | API-24 | Not yet |
| T057 | Liveness & Readiness Probes | Applies | API-24 | Not yet |
| T058 | Monitoring | Applies | 11 alerts | Not yet |
| T059 | Logging | Applies | API-25 | Not yet |
| T060 | Distributed Tracing | Applies | Request and mutation IDs | Not yet |
| T061 | Metrics | Applies | 11 | Not yet |
| T062 | Alerts | Applies | OPS-05 | Not yet |
| T063 | SLOs (Service Level Objectives) | Applies | OPS-06 | Not yet |
| T064 | SLIs (Service Level Indicators) | Applies | OPS-06 | Not yet |
| T065 | Error Budgets | Applies | OPS-06 | Not yet |
| T066 | Observability | Applies | 11 | Not yet |
| T067 | Secrets Management | Applies | SEC-20, ELE-16 | Not yet |
| T068 | IAM (Identity and Access Management) | Applies | PG-02, PG-21 | Not yet |
| T069 | OAuth | Applies | SEC-05, through the login service | Not yet |
| T070 | JWT Rotation | Applies | SEC-03, random logins instead of JWT | Not yet |
| T071 | TLS | Applies | PG-27, PWA-01 | Not yet |
| T072 | Encryption at Rest | Applies | OPS-01, SEC-08 | Not yet |
| T073 | Encryption in Transit | Applies | PG-27 | Not yet |
| T074 | WAF (Web Application Firewall) | Platform | Host, if available | Not yet |
| T075 | DDoS Protection | Platform | Host | Not yet |
| T076 | CORS | Applies | API-22 | Not yet |
| T077 | CSRF | Applies | PWA-26 | Not yet |
| T078 | SQL Injection | Applies | SQL-17, PG-15 | Not yet |
| T079 | XSS (Cross-Site Scripting) | Applies | ELE-10, PWA-27 | Not yet |
| T080 | SSRF (Server-Side Request Forgery) | Applies | PRN-08. No URL-fetch route | Not yet |
| T081 | Database Migrations | Applies | SQL-22 to SQL-25, PG-21 to PG-24 | Not yet |
| T082 | Schema Versioning | Applies | SYN-17 | Not yet |
| T083 | Disaster Recovery | Applies | 11 | Not yet |
| T084 | Backups | Applies | SQL-26, OPS-01 | Not yet |
| T085 | Failover | Platform | Database host | Not yet |
| T086 | Multi-Region Deployment | Not now | One restaurant | Not yet |
| T087 | Chaos Engineering | Applies | 07 failure tests, power cuts | Not yet |
| T088 | Cost Optimization | Applies | OPS-09 | Not yet |
| T089 | Cold Starts | Platform | API-26 | Not yet |
| T090 | Serverless Limits | Platform | Record the host limits | Not yet |
| T091 | Latency | Applies | UI-29, 05 | Not yet |
| T092 | Throughput | Applies | TST-06 | Not yet |
| T093 | P99 Latency | Applies | TST-06 | Not yet |
| T094 | Tail Latency | Applies | TST-06 | Not yet |
| T095 | Network Partitions | Applies | 07 | Not yet |
| T096 | Clock Skew | Applies | TIM-02, TIM-03 | Not yet |
| T097 | DNS | Platform | Domain provider | Not yet |
| T098 | TCP vs UDP | Platform | HTTPS. LAN printing uses TCP | Not yet |
| T099 | HTTP/2 & HTTP/3 | Platform | Host | Not yet |
| T100 | gRPC | Not now | HTTP and JSON | Not yet |
| T101 | Webhooks | Not now | Until tax or payments need it | Not yet |
| T102 | API Versioning | Applies | API-02, SYN-17 | Not yet |
| T103 | Semantic Versioning | Applies | REL-04 | Not yet |
| T104 | Infrastructure as Code | Applies | Keep host settings in the repository | Not yet |
| T105 | Terraform | Not now | Too small | Not yet |
| T106 | Helm Charts | Not now | No Kubernetes | Not yet |
| T107 | Build Caching | Applies | REL-03 | Not yet |
| T108 | Dependency Hell | Applies | VER-01 | Not yet |
| T109 | Production Incidents | Applies | 11 | Not yet |
| T110 | On-Call | Applies | OPS-07 | Not yet |
| T111 | Postmortems | Applies | 11 | Not yet |
