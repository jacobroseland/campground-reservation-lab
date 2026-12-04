-- btree_gist lets one GiST index handle both "equal" on a plain integer
-- (site_id) and "overlaps" on a range. The exclusion constraint below needs both.
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE reservations (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    -- A foreign key: the site must exist. With no ON DELETE clause, deleting a
    -- site that still has reservations is refused.
    site_id integer NOT NULL
        CONSTRAINT reservations_site_id_fkey REFERENCES sites (id),
    check_in date NOT NULL,
    check_out date NOT NULL,
    CONSTRAINT reservations_check_out_after_check_in
        CHECK (check_out > check_in),
    -- No two reservations for the same site may have overlapping stays.
    -- '[)' = check-in night included, check-out day excluded, so one stay may
    -- start on the day another ends.
    CONSTRAINT reservations_no_overlap EXCLUDE USING gist (
        site_id WITH =,
        daterange(check_in, check_out, '[)') WITH &&
    )
);
