INSERT INTO sites (name, type, max_occupancy, has_hookups, nightly_price_cents)
VALUES
  ('Fern Hollow', 'tent', 4, false, 3200),
  ('Cedar Nook', 'tent', 2, false, 2800),
  ('Lakeview Point', 'tent', 6, false, 4200),
  ('Owl''s Perch', 'tent', 4, false, 3400),
  ('Pine Ridge', 'rv', 6, true, 5500),
  ('Aspen Bend', 'rv', 4, true, 5200),
  ('Trailhead Pull-Through', 'rv', 8, true, 6200),
  ('Quiet Hollow', 'tent', 3, false, 3000);

-- Reservations name the site they belong to; the join finds its id, so this
-- file does not depend on which ids the sites happened to receive.
INSERT INTO reservations (site_id, check_in, check_out)
SELECT s.id, r.check_in::date, r.check_out::date
FROM (VALUES
  ('Fern Hollow',            '2027-07-10', '2027-07-14'),
  ('Pine Ridge',             '2027-07-08', '2027-07-12'),
  ('Pine Ridge',             '2027-07-14', '2027-07-18'),
  ('Lakeview Point',         '2027-07-11', '2027-07-13'),
  ('Trailhead Pull-Through', '2027-07-01', '2027-08-01'),
  ('Cedar Nook',             '2027-08-01', '2027-08-05')
) AS r (site_name, check_in, check_out)
JOIN sites s ON s.name = r.site_name;
