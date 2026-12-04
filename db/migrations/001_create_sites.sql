CREATE TABLE sites (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL
        -- At least one non-whitespace character.
        CONSTRAINT sites_name_not_blank CHECK (name ~ '\S')
        -- No leading or trailing whitespace of any kind (spaces, tabs, newlines).
        CONSTRAINT sites_name_no_edge_whitespace CHECK (name !~ '^\s|\s$'),
    type text NOT NULL
        CONSTRAINT sites_type_valid CHECK (type IN ('tent', 'rv')),
    max_occupancy integer NOT NULL
        CONSTRAINT sites_max_occupancy_greater_than_zero
            CHECK (max_occupancy > 0),
    has_hookups boolean NOT NULL,
    nightly_price_cents integer NOT NULL
        CONSTRAINT sites_nightly_price_cents_not_negative
            CHECK (nightly_price_cents >= 0)
);

-- Names are unique ignoring case: 'Fern Hollow' and 'fern hollow' collide.
-- This is a unique index on an expression, which also covers exact duplicates.
CREATE UNIQUE INDEX sites_name_lower_key ON sites (lower(name));
