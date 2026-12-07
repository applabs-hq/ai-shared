-- EXAMPLE. In a real kit this is the API's schema baseline (for example a
-- scripted copy of the production schema with no data), or this file is dropped
-- and reset.ps1 runs the API's migrations instead.
CREATE TABLE Venues (
  Id     INT IDENTITY PRIMARY KEY,
  Name   NVARCHAR(200) NOT NULL
);

CREATE TABLE Users (
  Id           INT IDENTITY PRIMARY KEY,
  Email        NVARCHAR(320) NOT NULL UNIQUE,
  PasswordHash NVARCHAR(400) NOT NULL,
  Role         NVARCHAR(50)  NOT NULL,
  VenueId      INT NOT NULL REFERENCES Venues(Id)
);
