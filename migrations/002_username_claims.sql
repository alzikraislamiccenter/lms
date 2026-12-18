CREATE TABLE username_claims (
  username text PRIMARY KEY CHECK (username=lower(username)),
  owner_kind text NOT NULL CHECK (owner_kind IN ('account','request')),
  owner_id text NOT NULL
);
INSERT INTO username_claims (username,owner_kind,owner_id)
  SELECT lower(username),'account',id FROM accounts;
INSERT INTO username_claims (username,owner_kind,owner_id)
  SELECT lower(username),'request',id FROM account_requests WHERE status='pending';
