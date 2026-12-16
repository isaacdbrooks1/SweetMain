-- Optional phone number, stored as 10 digits (US), shown with a tap-to-call button.
alter table businesses add column if not exists phone text;
