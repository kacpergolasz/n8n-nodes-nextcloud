---
change_id: fix-ci-news-feed-fixture
title: Fix CI on main — News feed pin-data factory lacks nextUpdateTime
status: archived
created: 2026-12-23
updated: 2026-12-29
archived_at: 2026-12-29T12:35:17Z
---

## Notes

Issue #117. `test/fixtures/pin-data/factories.ts` `createNewsFeed` does not satisfy `Complete<NewsFeed>` after the News refactor added `nextUpdateTime`; the type error fails `npm test` and skips the CI build step.
