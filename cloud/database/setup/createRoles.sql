-- Run once per database server by its administrator, before the first migration.
-- Passwords are set by the administrator in the hosting panel or with \password, never in a file.
-- ruby_owner owns the tables and runs migrations. ruby_api is the only login the API uses.

CREATE ROLE ruby_owner LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE ROLE ruby_api LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOINHERIT;
