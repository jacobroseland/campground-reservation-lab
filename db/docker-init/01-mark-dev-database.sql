-- Runs once, when Docker first creates an empty database volume.
--
-- Stamps campground_dev as "ours, for local development". Later, destructive
-- scripts (db:seed, db:reset) refuse to run against a database without this
-- stamp. It is one safety signal among several, not proof of anything.
ALTER DATABASE campground_dev SET campground.environment = 'local-dev';
