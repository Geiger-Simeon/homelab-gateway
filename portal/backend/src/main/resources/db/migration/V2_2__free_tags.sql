-- tags are free text now, the fixed categories become tags; FRUEHSTUECK and HAUPTGERICHT are dropped

ALTER TABLE recipe_tag MODIFY tag VARCHAR(30) NOT NULL;

UPDATE recipe_tag SET tag = 'Einfrierbar' WHERE tag = 'EINFRIERBAR';
UPDATE recipe_tag SET tag = 'Kalt' WHERE tag = 'KALT';
UPDATE recipe_tag SET tag = 'Vegetarisch' WHERE tag = 'VEGETARISCH';

INSERT INTO recipe_tag (recipe_id, tag) SELECT id, 'Snack' FROM recipe WHERE category = 'SNACK';
INSERT INTO recipe_tag (recipe_id, tag) SELECT id, 'Dessert' FROM recipe WHERE category = 'DESSERT';

ALTER TABLE recipe DROP COLUMN category;
