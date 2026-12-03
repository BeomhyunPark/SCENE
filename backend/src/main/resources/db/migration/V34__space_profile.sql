-- An organization (space) made by someone without one (DEC-097, #584) keeps the four values its
-- creator entered: name (already on spaces), region, a contact number and the leader's name.
-- They are edited only on the organization settings page. Spaces made before this, like the
-- bootstrap space (DEC-069), have no values until their OWNER fills them in, so the columns stay
-- nullable. The "I may create this" confirmation is recorded on the SPACE_CREATED audit row.
ALTER TABLE spaces
  ADD COLUMN region varchar(100),
  ADD COLUMN contact_phone varchar(50),
  ADD COLUMN leader_name varchar(100);
