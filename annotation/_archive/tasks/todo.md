# Label-fix tasks

Source: `tasks/plan.md`, based on the user's seven-task specification.

- [x] Draft guidelines; check all 30 examples belong to yt_ training rows.
- [x] Generate and verify independent blank A/B sheets and the agreement reporter.
- [ ] Humans approve guidelines and label both agreement sheets.
- [x] Obtain the supplied baseline source; implement/run train-only OOF (2,159 flags).
- [x] Implement and offline-test strict, resumable Groq labeling.
- [ ] Coordinator supplies environment key and runs labeling; no key is set here.
- [x] Implement/test blinded disagreement sheets and coordinator-only key.
- [ ] Generate real review sheets; humans fill every final_label.
- [x] Implement/test v2 conservation and human-review gates.
- [ ] Build actual v2 only after humans finish.
- [x] Import exact baseline functions and implement/test A/B/C/D comparison.
- [ ] Run real A/B/C/D after v2 is built from complete human decisions.
- [x] Review available code, run offline checks, and prepare diff/handoff.
- [ ] User reviews diff before any commit; do not push.

- [x] Fix/test Groq GPT-OSS request budget, CSV preamble parsing and bounded failure logs; prompt/guidelines unchanged.

- [x] Fix/test bare arrays, non-consuming 429 waits, daily/413 stops, safe runtime knobs and startup token estimates; no live calls or commits.
