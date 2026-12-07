-- EXAMPLE fake data, loaded by reset.ps1. Everything is prefixed "AB" or
-- "autobuild" so it is easy to spot.
--
-- Logins (local only, fake):
--   autobuild.manager@example.test / Autobuild-Local-1!
--   autobuild.staff@example.test   / Autobuild-Local-1!
--
-- The hash below must be what the API's own password hasher produces for that
-- password. Generate it once with the API's code (for example a small test that
-- prints the hash) and paste it here; never hand-roll a hashing scheme.

SET NOCOUNT ON;

INSERT INTO Venues (Name) VALUES ('AB Test Cafe');
DECLARE @venue INT = SCOPE_IDENTITY();

DECLARE @hash NVARCHAR(400) = N'<hash of Autobuild-Local-1! from the API''s hasher>';

INSERT INTO Users (Email, PasswordHash, Role, VenueId) VALUES
  ('autobuild.manager@example.test', @hash, 'Manager', @venue),
  ('autobuild.staff@example.test',   @hash, 'Staff',   @venue);
