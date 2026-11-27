-- Opening hours, by day: {"mon": ["09:00", "17:00"], ...}. A missing day means closed;
-- an empty object means the business hasn't added hours.
alter table businesses add column if not exists hours jsonb not null default '{}'::jsonb;
